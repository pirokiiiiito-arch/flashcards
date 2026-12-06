"""Real IndexedDB, two reader tabs, worker/blob routes and suspended reader retention."""
import base64
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import shutil
import struct
import tempfile
import threading
import unittest
import zlib

from playwright.sync_api import sync_playwright

ROOT = Path(os.environ.get('SHELF_CACHE_ROOT', Path(__file__).resolve().parents[1] / 'reader/library'))
BROWSER = os.environ.get('SHELF_BROWSER', 'chromium')
DB = 'private-bookshelf-large-reader-v2'
RESULTS = []


def png(red, green, blue):
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))
    return base64.b64encode(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 1, 1, 8, 2, 0, 0, 0)) +
                            chunk(b'IDAT', zlib.compress(bytes((0, red, green, blue)))) + chunk(b'IEND', b'')).decode()


PIXELS = dict(a=png(255, 0, 0), b=png(0, 255, 0), c=png(0, 0, 255), d=png(255, 255, 0))
SHELL = '''<!doctype html><meta charset="utf-8"><title>Cache lifecycle test</title>
<script src="./standalone-stream-check.js"></script><script src="./large-book-cache.js"></script>
<script src="./large-book-images.js"></script><p>Fixture</p>'''
WORKER = '''importScripts('./large-book-cache.js','./large-book-images.js');
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('message',e=>LargeBookImages.answer(e,self.registration.scope));
self.addEventListener('fetch',e=>LargeBookImages.serve(e,self.registration.scope));'''
OLD_WORKER = '''self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('message',e=>{if(e.data?.protocol==='private-reader-images-v1')
 e.ports?.[0]?.postMessage({protocol:'private-reader-images-v1',scope:self.registration.scope});});'''
PREPARE = '''async ({letter,pixels,display})=>{
 const sha=letter.repeat(64), source={originals:[{src:'x-reader-image:0'},{src:'x-reader-image:1'}],entries:[]};
 const html='<!doctype html><html><head><meta charset="utf-8"><script type="application/json" id="bookdata">'+
  JSON.stringify(source)+'</scr'+'ipt></head><body><img id="unread"><p id="edition">'+letter+'</p></body></html>';
 const lease=await LargeBookCache.prepare('demo',sha,async put=>{
  const bytes=Uint8Array.from(atob(pixels),c=>c.charCodeAt(0));
  await put(0,new Blob([bytes],{type:'image/png'}));await put(1,new Blob([bytes],{type:'image/png'}));return html;
 });
 if(display){
  const markup=await LargeBookImages.displayMarkup(lease.markup,'demo',sha,lease);
  document.open();document.write(markup);document.close();
 }else await lease.release();
 return {generation:lease.generation,token:lease.token};
}'''


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        name = self.path.split('?', 1)[0].rsplit('/', 1)[-1]
        if name == 'probe.html':
            body, kind = SHELL.encode(), 'text/html; charset=utf-8'
        elif name in ('worker.js', 'old-worker.js'):
            body, kind = (WORKER if name == 'worker.js' else OLD_WORKER).encode(), 'text/javascript'
        elif name in ('standalone-stream-check.js', 'large-book-cache.js', 'large-book-images.js'):
            body, kind = (ROOT / name).read_bytes(), 'text/javascript'
        else:
            self.send_response(404); self.end_headers(); return
        self.send_response(200); self.send_header('Content-Type', kind)
        self.send_header('Cache-Control', 'no-store'); self.end_headers(); self.wfile.write(body)

    def log_message(self, *args):
        pass


class LargeCacheLifecycle(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True); cls.thread.start()
        cls.base = f'http://127.0.0.1:{cls.server.server_port}/reader/library/'
        cls.manager = sync_playwright().start()
        options = {}
        if BROWSER == 'chromium':
            executable = os.environ.get('CHROME_PATH') or shutil.which('google-chrome') or shutil.which('chromium')
            if executable:
                options['executable_path'] = executable
        # WebKit's non-persistent contexts intentionally reject IndexedDB Blob
        # values (https://bugs.webkit.org/show_bug.cgi?id=286561). Exercise its
        # regular storage mode in a separate temporary profile for each case.
        cls.browser = None if BROWSER == 'webkit' else getattr(cls.manager, BROWSER).launch(**options)

    @classmethod
    def tearDownClass(cls):
        if cls.browser is not None:
            cls.browser.close()
        cls.manager.stop(); cls.server.shutdown(); cls.server.server_close()
        if os.environ.get('SHELF_CACHE_BROWSER_REPORT'):
            Path(os.environ['SHELF_CACHE_BROWSER_REPORT']).write_text(json.dumps(
                dict(engine=BROWSER,
                     storageMode='persistent_profile' if BROWSER == 'webkit' else 'nonpersistent_context',
                     method='Real browser IndexedDB and service worker; not an iPhone certification', cases=RESULTS),
                ensure_ascii=False, indent=2) + '\n')

    def new_reader_context(self):
        if BROWSER == 'webkit':
            profile = tempfile.TemporaryDirectory(prefix='bookmaker-image-cache-webkit-')
            # Existing test finally blocks close the context (and its browser)
            # before unittest runs this profile cleanup, including on failures.
            self.addCleanup(profile.cleanup)
            return self.manager.webkit.launch_persistent_context(profile.name)
        return self.browser.new_context()

    def exercise_route(self, route, repair=False):
        context = self.new_reader_context()
        try:
            old = context.new_page(); old.goto(self.base + 'probe.html')
            worker = 'worker.js' if route == 'worker-v2' else 'old-worker.js'
            old.evaluate('async name=>{await navigator.serviceWorker.register(name,{scope:"./"});await navigator.serviceWorker.ready}', './' + worker)
            old.wait_for_function('navigator.serviceWorker.controller !== null')
            old.evaluate(PREPARE, dict(letter='a', pixels=PIXELS['a'], display=True))
            old.wait_for_function('document.getElementById("edition")?.textContent==="a"')
            raw = old.evaluate('JSON.parse(document.getElementById("bookdata").textContent).originals[1].src')
            self.assertTrue(raw.startswith(self.base + '__local_reader_images__/') if route == 'worker-v2' else raw == 'x-reader-image:1', raw)
            newer = context.new_page(); newer.goto(self.base + 'probe.html'); newer.bring_to_front()
            newer.evaluate('Date.now=()=>new Date("2040-01-01T00:00:00Z").getTime()')
            session = context.new_cdp_session(old) if BROWSER == 'chromium' else None
            if session:
                session.send('Page.setWebLifecycleState', {'state': 'frozen'})
            if repair:
                newer.evaluate('''async()=>{
                  const db=await new Promise((ok,no)=>{const r=indexedDB.open('private-bookshelf-large-reader-v2',1);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
                  await new Promise((ok,no)=>{const tx=db.transaction(['books','markup'],'readwrite');
                    const r=tx.objectStore('books').get('demo');r.onsuccess=()=>tx.objectStore('markup').put('corrupt compact markup',['demo',r.result.ready.generation]);
                    tx.oncomplete=ok;tx.onabort=()=>no(tx.error)});db.close();
                }''')
                newer.evaluate(PREPARE, dict(letter='a', pixels=PIXELS['a'], display=False))
            for letter in ('b', 'c', 'd'):
                newer.evaluate(PREPARE, dict(letter=letter, pixels=PIXELS[letter], display=False))
            newer.evaluate('LargeBookCache.collect("demo")')
            # A different reader can join the old edition despite a blocked probe
            # against the first reader's unique guard database.
            newer.evaluate('async()=>{const reader=await LargeBookCache.retain("demo","a".repeat(64));await reader.release()}')
            if session:
                session.send('Page.setWebLifecycleState', {'state': 'active'}); session.detach()
            pixels = old.evaluate('''async()=>{
              const src=JSON.parse(document.getElementById('bookdata').textContent).originals[1].src;
              const image=document.getElementById('unread');image.src=src;await image.decode();
              const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
              const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
              return {rgba:Array.from(ctx.getImageData(0,0,1,1).data),src:image.src};
            }''')
            self.assertEqual(pixels['rgba'], [255, 0, 0, 255])
            self.assertTrue(pixels['src'].startswith(self.base) if route == 'worker-v2' else pixels['src'].startswith('blob:'), pixels)
            old.close()
            newer.wait_for_function('''async()=>{
              await LargeBookCache.collect('demo');return await LargeBookCache.getImage('demo','a'.repeat(64),1)===null;
            }''')
            count = newer.evaluate('''async()=>{
              const db=await new Promise((ok,no)=>{const r=indexedDB.open('private-bookshelf-large-reader-v2',1);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
              const info=await new Promise((ok,no)=>{const r=db.transaction('books').objectStore('books').get('demo');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
              db.close();return info.editions.length;
            }''')
            self.assertEqual(count, 2)
            RESULTS.append(dict(route=route, oldUnreadImage='red_original_preserved', newEditions=3,
                                sameShaRepair=repair,
                                suspended='chromium_frozen' if session else 'background_tab',
                                clockAdvancedTo=2040, newReaderAfterBlockedProbe='passed',
                                oldEditionAfterClose='collected', retainedIdleEditions=count))
        finally:
            context.close()

    def test_current_worker_old_reader_and_collection(self):
        self.exercise_route('worker-v2')

    def test_old_worker_uses_blob_fallback_and_preserves_old_reader(self):
        self.exercise_route('old-worker-blob-fallback')

    def test_worker_same_sha_repair_is_retained_until_the_old_reader_leaves(self):
        self.exercise_route('worker-v2', repair=True)

    def test_native_guard_close_before_notification_cannot_return_a_reader(self):
        context = self.new_reader_context()
        try:
            page = context.new_page(); page.goto(self.base + 'probe.html')
            page.evaluate(PREPARE, dict(letter='a', pixels=PIXELS['a'], display=False))
            checks = page.evaluate('''async pixels=>{
              const observations=[];
              for(const mode of ['prepare','retain']){
                const original=indexedDB.open.bind(indexedDB);let guards=0,closed=false;
                indexedDB.open=(name,...args)=>{
                  const request=original(name,...args);
                  if(name.includes('-guard-')&&++guards===(mode==='prepare'?2:1))
                    request.addEventListener('success',()=>Promise.resolve().then(()=>{
                      // Native close() changes the connection state immediately
                      // and does not emit onclose: a JS flag alone cannot detect it.
                      request.result.close();closed=true;
                    }));
                  return request;
                };
                let rejected=false,message='';
                try{
                  const handle=mode==='retain'?await LargeBookCache.retain('demo','a'.repeat(64)):
                    await LargeBookCache.prepare('demo','b'.repeat(64),async put=>{
                      const bytes=Uint8Array.from(atob(pixels),c=>c.charCodeAt(0));
                      await put(0,new Blob([bytes],{type:'image/png'}));return '<main>next</main>';
                    });
                  await handle.release();
                }catch(error){rejected=true;message=error.message;}
                finally{indexedDB.open=original;}
                const db=await new Promise((ok,no)=>{const r=indexedDB.open('private-bookshelf-large-reader-v2',1);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
                const info=await new Promise((ok,no)=>{const r=db.transaction('books').objectStore('books').get('demo');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
                db.close();observations.push({mode,closed,rejected,message,readers:info.editions.flatMap(row=>row.readers).length,stage:!!info.stage});
              }
              return observations;
            }''', PIXELS['b'])
            for check in checks:
                self.assertTrue(check['closed'] and check['rejected'], check)
                self.assertIn('保持が中断', check['message'])
                self.assertEqual(check['readers'], 0, check)
                self.assertFalse(check['stage'], check)
            RESULTS.append(dict(route='native_guard_close_before_notification', checks=checks))
        finally:
            context.close()


if __name__ == '__main__':
    unittest.main()
