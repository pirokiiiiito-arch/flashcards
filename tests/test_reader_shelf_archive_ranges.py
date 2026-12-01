"""Check real IndexedDB range access and signed-block hashing without a multi-GB fixture."""
import os
import shutil
import tempfile
import unittest
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


ASSETS = Path(__file__).resolve().parents[1] / 'reader/library'


class ArchiveRanges(unittest.TestCase):
    def test_archive_ranges(self):
        with sync_playwright() as pw, tempfile.TemporaryDirectory() as profile:
            # A persistent profile is also needed for WebKit's disk-backed Blobs.
            if os.environ.get('READER_WEBKIT_PATH'):
                context = pw.webkit.launch_persistent_context(profile, executable_path=os.environ['READER_WEBKIT_PATH'])
            else:
                exe = os.environ.get('CHROME_PATH') or shutil.which('chromium') or pw.chromium.executable_path
                context = pw.chromium.launch_persistent_context(profile, executable_path=exe, args=['--no-sandbox'])
            try:
                def serve(route):
                    url = urlsplit(route.request.url)
                    name = url.path.strip('/')
                    if name == 'storage.js':
                        code = (ASSETS / name).read_text()
                        if url.query == 'scaled':
                            code = code.replace('850 * 1024 * 1024', '24')
                        route.fulfill(body=code, content_type='application/javascript')
                    elif name == 'policy.mjs':
                        route.fulfill(path=ASSETS / 'shelf-registration.mjs', content_type='application/javascript')
                    elif name == 'shelf-registration.mjs':
                        route.fulfill(body="""import {blobRoot} from './policy.mjs';
                          export async function ledger(){}
                          export async function admitBlob(book, data){
                            const root=await blobRoot(data);
                            if(root!==globalThis.fixtureRoot) throw Error('fixture registration mismatch');
                            return {chunkRoot:root};
                          }""", content_type='application/javascript')
                    elif name == 'large-book-cache.js':
                        route.fulfill(path=ASSETS / name, content_type='application/javascript')
                    else:
                        route.fulfill(body=f'<meta charset="utf-8"><script src="/storage.js?{url.query}"></script>', content_type='text/html')
                context.route('http://localhost/**', serve)
                page = context.new_page()
                page.goto('http://localhost/')
                page.evaluate(TRACE)
                page.evaluate(LARGE)
                page.goto('http://localhost/?scaled')
                page.evaluate(TRACE)
                page.evaluate(WRITE_AND_LEGACY)
            finally:
                context.close()


TRACE = """() => {
    window.trace=[];
    const all=IDBObjectStore.prototype.getAll, get=IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.getAll=function(...args){
      if(this.name==='chunks') throw Error('getAll on large archive');return all.apply(this,args);
    };
    IDBObjectStore.prototype.get=function(k){
      if(this.name==='chunks') trace.push(k);return get.call(this,k);
    };
    window.expect=(v,s)=>{if(!v) throw Error(s)};
    window.openBookDB=async()=>{await LibraryDB.getMeta('probe');return new Promise((ok,no)=>{
      const r=indexedDB.open('private-bookshelf-v1');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);
    });};
    window.change=(db,fn)=>new Promise((ok,no)=>{
      const tx=db.transaction(['books','chunks'],'readwrite'); fn(tx.objectStore('books'),tx.objectStore('chunks'));
      tx.oncomplete=ok;tx.onabort=()=>no(tx.error);
    });
}"""

LARGE = """async () => {
    const db=await openBookDB(), chunk=LibraryDB.CHUNK, size=3098949278, count=Math.ceil(size/chunk);
    const id='sparse-fixture', generation='g1', key=i=>id+'|g1|'+String(i).padStart(6,'0');
    const block=n=>{const v=new Uint8Array(chunk);v.fill(n);return new Blob([v])};
    const a=block(5), b=block(8), tail=new Blob([new Uint8Array(size%chunk).fill(13)]);
    // Store real 4 MiB chunks at the accessed locations and cheap placeholders
    // elsewhere. The latter deliberately fail if a read uses unrelated keys.
    await change(db,(books,chunks)=>{
      books.put({id,generation,count,size,registrationRoot:'fixture'},id);
      for(let i=0;i<count;i++) chunks.put(i===0?a:i===1?b:i===count-1?tail:new Blob(['x']),key(i));
    });
    const {blob}=await LibraryDB.readBlob(id);
    expect(blob.size===size && trace.join(',')===key(count-1),'opening fetched unrelated records');
    expect(LibraryDB.isRegisteredRead(id,blob),'admitted identity lost');
    const bytes=async v=>Array.from(new Uint8Array(await v.arrayBuffer()));
    expect((await bytes(blob.slice(-3))).join(',')==='13,13,13','64-bit tail slice');
    const cross=blob.slice(chunk-2,chunk+2,'application/octet-stream');
    expect((await bytes(cross)).join(',')==='5,5,8,8' && (await cross.toBlob()) instanceof Blob,'cross-chunk read');
    for(const f of [()=>blob.toBlob(),()=>blob.arrayBuffer()]){
      let rejected=false;try{await f()}catch(e){rejected=true}expect(rejected,'full allocation allowed');
    }
    const reader=blob.stream().getReader(); trace.length=0;
    await new Promise(r=>setTimeout(r,25)); expect(trace.length===0,'unsolicited reads before demand');
    let iter=0;while(iter<chunk){const {value}=await reader.read();expect(value.length<=65536,'giant stream output');iter+=value.length;}
    await new Promise(r=>setTimeout(r,25));expect(trace.length===1&&trace[0]===key(0),'pressure read ahead');
    await reader.cancel(); const fresh=await LibraryDB.readBlob(id);
    await LibraryDB.removeBook(id);
    let missing=false;try{await fresh.blob.slice(0,2).arrayBuffer()}catch(e){missing=true}
    expect(missing,'removed generation used new bytes');
    db.close();
}"""

WRITE_AND_LEGACY = """async () => {
    const policy=await import('./policy.mjs'), db=await openBookDB(), id='parts-fixture', book={id};
    const chunks=[new Blob(['short-part']),new Blob([new Uint8Array(LibraryDB.CHUNK).fill(99)]),new Blob(['last-part'])];
    const native=new Blob(chunks), ends=[chunks[0].size,chunks[0].size+chunks[1].size,native.size];
    fixtureRoot=await policy.blobRoot(native);
    const writer=await LibraryDB.newWriter(book);
    for(const part of chunks) await writer.write(part);
    const saved=await writer.commit(native.size,async data=>{
      expect(data.size===native.size&&data.stream&&data.toBlob,'save validation materialized archive');
      expect(await (await data.slice(-9).toBlob()).text()==='last-part','commit ZIP-tail check');
    });
    expect(saved.chunkEnds.join()===ends.join() && saved.registrationRoot===fixtureRoot,'saved layout/hash mismatch');
    const key=i=>id+'|'+saved.generation+'|'+String(i).padStart(6,'0');
    delete saved.chunkEnds; await change(db,books=>books.put(saved,id));trace.length=0;
    const {blob}=await LibraryDB.readBlob(id);
    expect(trace.length===3 && trace[0]===key(2),'irregular old layout index discovery');
    expect((await LibraryDB.getMeta(id)).chunkEnds.join()===ends.join(),'legacy layout not recorded');
    expect(await policy.blobRoot(blob)===fixtureRoot,'signed-block hashes changed through ranges');
    trace.length=0; await LibraryDB.readBlob(id); expect(!trace.length,'unnecessary repeat scan');
    const copy=await LibraryDB.saveBlob({id:'copy'},blob);
    expect(copy.size===native.size && copy.registrationRoot===fixtureRoot,'range source re-save');
    const wrong=await LibraryDB.newWriter(book); await wrong.write(new Blob([new Uint8Array(99)]));
    let rejected=false;try{await wrong.commit(99)}catch(e){rejected=true}await wrong.abort();
    expect(rejected && (await LibraryDB.getMeta(id)).generation===saved.generation,'invalid archive displaced saved copy');
    db.close();
}"""
