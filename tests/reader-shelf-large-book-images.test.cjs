'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const {MessageChannel} = require('node:worker_threads');

const script = fs.readFileSync(path.join(__dirname, '../reader/library/large-book-images.js'), 'utf8');
const scope = 'https://reader.example/flashcards/reader/library/';
const id = 'book-test', sha = 'ab'.repeat(32);
function setup() {
  const reads = [], handles = [], revoked = [];
  class ObjectURLs extends URL {
    static createObjectURL(blob) { handles.push(blob); return 'blob:fixture-' + handles.length; }
    static revokeObjectURL(src) { revoked.push(src); }
  }
  class NativeElement extends EventTarget {
    setAttribute(name,value) { this[name] = value; }
    removeAttribute(name) { if (name === 'src') this.nativeSrc = ''; }
  }
  class NativeImage extends NativeElement {
    get src() { return this.nativeSrc || ''; }
    set src(value) { this.nativeSrc = value; }
    async decode() { if (!this.nativeSrc) throw Error('no native source'); }
  }
  const windowEvents = new EventTarget();
  const env = {HTMLImageElement:NativeImage, Event, DOMException,
    addEventListener:windowEvents.addEventListener.bind(windowEvents),
    removeEventListener:windowEvents.removeEventListener.bind(windowEvents),
    dispatchEvent:windowEvents.dispatchEvent.bind(windowEvents), URL:ObjectURLs, Blob, Response, MessageChannel, setTimeout, clearTimeout,
    location:{href:scope+'read.html?id='+id}, navigator:{serviceWorker:{}},
    LargeBookCache:{async getImage(book, version, index) {
      reads.push([book, version, index]);
      return new Blob([index ? 'cropped figure' : 'full scan'], {type:index ? 'image/png' : 'image/jpeg'});
    }}};
  let sessionNumber = 0;
  env.LargeBookCache.retain = async (book, version) => ({
    id:book, sha:version, token:'fixture-reader-' + (++sessionNumber),
    getImage:index=>env.LargeBookCache.getImage(book, version, index),
    bindLifecycle() {}, async release() {}
  });
  vm.runInNewContext(script, env);
  return {api:env.LargeBookImages, env, reads, handles, revoked};
}
const begin = '<script type="application/json" id="bookdata">';
function reader(api) {
  const book = {originals:[{scan:1, src:api.url(id,sha,0)}],
    entries:[{kind:'image', src:api.url(id,sha,1)},{kind:'image', src:api.url(id,sha,0)},
      {kind:'text', text:'"src":"x-reader-image:88"'}]};
  return begin + JSON.stringify(book) + '</script><script>const literal={"src":"x-reader-image:82"}</script>';
}
function bookData(markup) {
  const offset = markup.indexOf(begin) + begin.length;
  return JSON.parse(markup.slice(offset, markup.indexOf('</script>',offset)));
}
function serve(api, url, method='GET') {
  let pending = null;
  const local = api.serve({request:{url,method}, respondWith:value=>{pending=value;}},scope);
  return local ? pending : null;
}

test('no worker and an old worker read only requested originals or crops, even across thousands of sources', async () => {
  for (const worker of [null, {postMessage(_, ports) { ports[0].postMessage({protocol:'obsolete'}); }}]) {
    const {api, env, reads, handles} = setup();
    env.navigator.serviceWorker.controller = worker;
    const input = reader(api).replace('"entries":[', '"extra":' + JSON.stringify(
      Array.from({length:1267},(_, i) => ({src:api.url(id,sha,i)}))) + ',"entries":[');
    const markup = await api.displayMarkup(input,id,sha), book=bookData(markup);
    const bootstrap = markup.slice('<script>'.length,markup.indexOf('</script>'));
    vm.runInContext(bootstrap, env);
    assert.deepEqual(reads,[]);
    assert.equal(book.entries[2].text,'"src":"x-reader-image:88"');
    assert.match(markup, /const literal=\{"src":"x-reader-image:82"\}/);
    const cover = new env.HTMLImageElement();
    cover.src = book.originals[0].src;
    await cover.decode();
    assert.match(cover.src,/^blob:/);
    assert.equal(await handles[0].text(),'full scan');
    const crop = new env.HTMLImageElement();
    crop.setAttribute('src',book.entries[0].src);
    await crop.decode();
    assert.notEqual(crop.src,cover.src);
    assert.equal(await handles[1].text(),'cropped figure');
    assert.deepEqual(reads,[[id,sha,0],[id,sha,1]]);
  }
});

test('a current worker serves only requested originals/crops and does not send misses to the network', async () => {
  const {api, env, reads} = setup(), workers = env.navigator.serviceWorker;
  workers.controller = {postMessage(data, ports) { api.answer({data, ports},scope); }};
  const book = bookData(await api.displayMarkup(reader(api),id,sha));
  assert.deepEqual(reads,[]);
  const src = book.entries[0].src;
  assert.ok(src.startsWith(scope));
  const crop = await serve(api,src);
  assert.equal(crop.status,200); assert.equal(crop.headers.get('content-type'),'image/png');
  assert.equal(crop.headers.get('cache-control'),'no-store');
  assert.equal(await crop.text(),'cropped figure');
  assert.deepEqual(reads,[[id,sha,1]]);
  assert.equal(await (await serve(api,book.originals[0].src)).text(),'full scan');
  for (const bad of [src+'/extra',src.slice(0,-1)+'bad',src.replace(id,'wrong!')]) {
    assert.equal((await serve(api,bad)).status,404);
  }
  assert.equal((await serve(api,src+'?query=1')).status,404);
  assert.equal((await serve(api,src,'POST')).status,405);
  assert.equal(serve(api,scope+'read.html'),null);
  env.LargeBookCache.getImage=async()=>null;
  assert.equal((await serve(api,src)).status,404);
  env.LargeBookCache.getImage=async()=>{throw Error('storage unavailable');};
  assert.equal((await serve(api,src)).status,503);
});

test('an obsolete local read cannot replace a newer source or resurrect a cleared image', async () => {
  const {api, env, handles} = setup();
  const pending = [];
  env.LargeBookCache.getImage = () => new Promise(resolve => pending.push(resolve));
  api.mount(id,sha);
  const img = new env.HTMLImageElement();
  img.src=api.url(id,sha,0);
  const originalDecode = img.decode();
  img.src=api.url(id,sha,1);
  await Promise.resolve();
  assert.equal(pending.length,2);
  pending[1](new Blob(['second'],{type:'image/png'}));
  await img.decode();
  pending[0](new Blob(['first'],{type:'image/png'}));
  await assert.rejects(originalDecode,/source changed/);
  assert.equal(handles.length,1);
  assert.equal(await handles[0].text(),'second');
  img.src=api.url(id,sha,2);
  const cleared = img.decode();
  img.removeAttribute('src');
  await Promise.resolve();
  pending[2](new Blob(['third'],{type:'image/jpeg'}));
  await assert.rejects(cleared,/source changed/);
  assert.equal(img.src,'');
  assert.equal(handles.length,1);
  img.src='data:image/png;base64,AAA';
  assert.equal(img.src,'data:image/png;base64,AAA');
});

test('an unavailable local image reports native failure without a network source', async () => {
  const {api, env, handles} = setup();
  env.LargeBookCache.getImage=async()=>null;
  api.mount(id,sha);
  const img=new env.HTMLImageElement();
  const failed=new Promise(resolve=>img.addEventListener('error',resolve,{once:true}));
  img.src=api.url(id,sha,0);
  await Promise.all([failed,assert.rejects(img.decode(),/原本画像/)]);
  assert.equal(handles.length,0);
  assert.equal(img.src,'');
});

test('already-painted figures release older blob handles and leave no handles after navigating away', async () => {
  const {api, env, revoked, handles} = setup();
  api.mount(id,sha);
  for(let i=0;i<20;i++){
    const img=new env.HTMLImageElement();
    img.src=api.url(id,sha,i);
    await img.decode();
    img.dispatchEvent(new Event('load'));
    assert.ok(handles.length-revoked.length<=4);
  }
  env.dispatchEvent(new Event('pagehide'));
  assert.equal(new Set(revoked).size,20);
  const normal=new env.HTMLImageElement();
  normal.src='ordinary.jpg';
  assert.equal(normal.src,'ordinary.jpg');
});
