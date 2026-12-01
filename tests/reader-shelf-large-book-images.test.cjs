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
  const env = {URL:ObjectURLs, Blob, Response, MessageChannel, setTimeout, clearTimeout,
    location:{href:scope+'read.html?id='+id}, navigator:{serviceWorker:{}},
    LargeBookCache:{async getImage(book, version, index) {
      reads.push([book, version, index]);
      return new Blob([index ? 'cropped figure' : 'full scan'], {type:index ? 'image/png' : 'image/jpeg'});
    }}};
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
function bookData(markup) { return JSON.parse(markup.slice(begin.length, markup.indexOf('</script>'))); }
function serve(api, url, method='GET') {
  let pending = null;
  const local = api.serve({request:{url,method}, respondWith:value=>{pending=value;}},scope);
  return local ? pending : null;
}

test('without a controlling image worker, preloads, originals and figures have native Blob sources', async () => {
  const {api, env, reads, handles} = setup();
  for (const worker of [null, {postMessage(_, ports) { ports[0].postMessage({protocol:'obsolete'}); }}]) {
    env.navigator.serviceWorker.controller = worker;
    const markup = await api.displayMarkup(reader(api),id,sha), book=bookData(markup);
    assert.match(book.originals[0].src,/^blob:/);
    assert.equal(book.entries[1].src,book.originals[0].src);
    assert.notEqual(book.entries[0].src,book.originals[0].src);
    assert.equal(book.entries[2].text,'"src":"x-reader-image:88"');
    assert.match(markup, /const literal=\{"src":"x-reader-image:82"\}/);
    assert.equal(await handles.at(-2).text(),'full scan');
    assert.equal(await handles.at(-1).text(),'cropped figure');
  }
  assert.deepEqual(reads,[[id,sha,0],[id,sha,1],[id,sha,0],[id,sha,1]]);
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

test('if a fallback cannot read a later figure, it releases prior handles', async () => {
  const {api, env, revoked} = setup();
  env.LargeBookCache.getImage=async(book,version,index)=>index ? null : new Blob(['scan'],{type:'image/webp'});
  await assert.rejects(api.displayMarkup(reader(api),id,sha),/原本画像/);
  assert.deepEqual(revoked,['blob:fixture-1']);
});
