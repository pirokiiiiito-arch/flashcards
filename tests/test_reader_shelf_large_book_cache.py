"""Large-reader IDB generations, interruption, integrity checking and cleanup."""
import os
import shutil
import unittest
from pathlib import Path

from playwright.sync_api import sync_playwright


ASSETS = Path(__file__).resolve().parents[1] / 'reader/library'
SHELL = '<meta charset="utf-8"><script src="/standalone-stream-check.js"></script><script src="/large-book-cache.js"></script>'


class LargeBookCache(unittest.TestCase):
    def test_cache_generations(self):
        with sync_playwright() as pw:
            executable = (os.environ.get('CHROME_PATH') or shutil.which('google-chrome')
                          or shutil.which('chromium') or pw.chromium.executable_path)
            browser = pw.chromium.launch(executable_path=executable, args=['--no-sandbox'])
            try:
                context = browser.new_context()
                def serve(route):
                    name = route.request.url.rsplit('/', 1)[-1]
                    if name in ('standalone-stream-check.js', 'large-book-cache.js'):
                        route.fulfill(path=ASSETS / name, content_type='application/javascript')
                    else:
                        route.fulfill(body=SHELL, content_type='text/html')
                context.route('http://localhost/**', serve)
                page = context.new_page()
                page.goto('http://localhost/')
                # Simulate a producer dying between two verified image writes.
                detached = context.new_page()
                detached.goto('http://localhost/')
                detached.evaluate("""() => {LargeBookCache.prepare('demo','a'.repeat(64), async write => {
                    await write(0,new Blob(['abandoned'])); window.staged=true; await new Promise(()=>{});
                });}""")
                detached.wait_for_function('window.staged')
                detached.close()
                page.evaluate(self.exercise())
            finally:
                browser.close()

    @staticmethod
    def exercise():
        return r"""async () => {
          const cache=LargeBookCache, a='a'.repeat(64), b='b'.repeat(64), c='c'.repeat(64), id='demo';
          function expect(v,why){ if (!v) throw Error(why); }
          const image = body => new Blob([body],{type:'image/jpeg'});
          const markup = label => '<main>'+label+'</main>';
          const fixture = label => async write => {
            await write(0,image(label)); await write(1,image(label+'2'));
            return markup(label);
          };
          const db=await new Promise((ok,no)=>{
            const r=indexedDB.open('private-bookshelf-large-reader-v2');
            r.onsuccess=()=>ok(r.result); r.onerror=()=>no(r.error);
          });
          const mutate = (name, fn) => new Promise((ok,no)=>{
            const tx=db.transaction(name,'readwrite'), req=fn(tx.objectStore(name));
            tx.oncomplete=()=>ok(req.result); tx.onabort=()=>no(tx.error);
          });
          const count=()=>mutate('images',s=>s.count());
          const getReady=async()=>(await mutate('books',s=>s.get(id))).ready;
          const prep=(sha,fn)=>cache.prepare(id,sha,fn);
          const fail=()=>{throw Error('unexpected cache miss')};
          const first=await prep(a,fixture('first'));
          expect(first.markup===markup('first') && await (await first.getImage(0)).text()==='first','initial build');
          expect(await count()===2,'interrupted stage remained');
          expect((await prep(a,fail)).markup===first.markup,'warm read');
          await cache.prepare('demo-neighbor',a,fixture('neighbor'));

          let bad=false;
          try {await prep(b,async write=>{ await write(0,image('partial')); throw Error('CRC failure'); });}
          catch(e){bad=e.message==='CRC failure';}
          expect(bad && await count()===4 && (await prep(a,fail)).markup===first.markup,'rollback');
          let quota=false;
          try {await prep(b,async write=>{ await write(0,image('partial')); throw new DOMException('full','QuotaExceededError'); });}
          catch(e){if(!e.message.includes('空き容量')) throw Error('quota error: '+e.name+' '+e.message);quota=true;}
          expect(quota && await count()===4 && (await prep(a,fail)).markup===first.markup,'quota recovery');
          let runs=0;
          const results=await Promise.all([1,2].map(()=>prep(b,async write=>{
            runs++; return fixture('new')(write);
          })));
          expect(runs===1 && results.every(x=>x.markup===markup('new')),'parallel prepare');
          expect(await (await first.getImage(1)).text()==='first2' && await count()===6,'active previous edition lost');

          // Corruption in compact markup or loss of an image triggers a rebuild.
          const ready=await getReady();
          await mutate('markup',s=>s.put(markup('wrong'),[id,ready.generation]));
          expect((await prep(b,fixture('repaired'))).markup===markup('repaired'),'corrupt markup reused');
          const current=await getReady();
          await mutate('images',s=>s.delete([id,current.generation,1]));
          expect((await prep(b,fixture('fixed'))).markup===markup('fixed'),'missing image ignored');

          // Removing a book invalidates a running writer even before it finishes.
          let unblock, staged;
          const reached=new Promise(r=>{staged=r}), resume=new Promise(r=>{unblock=r});
          const pending=prep(c,async write=>{
            await write(0,image('one')); staged(); await resume; await write(1,image('two')); return markup('deleted');
          }).then(()=>false,()=>true);
          await reached;
          const queued=prep(c,fixture('queued')).then(()=>false,()=>true);
          while (!(await navigator.locks.query()).pending.length) await new Promise(done=>setTimeout(done,5));
          await cache.remove(id); unblock();
          expect(await pending && await queued && await count()===2,'removed book resurrected');
          expect(await cache.getImage(id,b,0)===null && await (await cache.getImage('demo-neighbor',a,0)).text()==='neighbor','wrong book cleared');
          db.close();
        }"""
