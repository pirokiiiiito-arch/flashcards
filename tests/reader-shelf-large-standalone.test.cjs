'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {crc32, deflateRawSync} = require('node:zlib');
const fs = require('node:fs');
const vm = require('node:vm');
const {resolve} = require('node:path');
const dir = resolve(__dirname, '../reader/library');
const host = fs.readFileSync(resolve(dir, 'read.html'), 'utf8');
const pako = host.split('<script>\n!function(e)')[1].split('</script>')[0];
const crcCode = host.slice(host.indexOf('function makeCrcTable()'), host.indexOf('class ZipBook'));
function runtime(native) {
  const scope = {Blob, Uint8Array, TextDecoder, DataView, DecompressionStream: native ? DecompressionStream : undefined,
    atob, StandaloneStreamHash: require('../reader/library/standalone-stream-check.js')};
  scope.window = scope;
  vm.createContext(scope);
  if (!native) vm.runInContext('!function(e)' + pako, scope);
  vm.runInContext(fs.readFileSync(resolve(dir, 'large-standalone.js'), 'utf8'), scope);
  return {unpack: scope.LargeStandalone.unpack, table: vm.runInContext(crcCode + '\nCRC_TABLE', scope)};
}
const pictures = ['jpeg', 'png', 'webp'].map((type, n) => {
  const bytes = Buffer.alloc(74001 + n);
  for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 97 + n) % 256;
  return {bytes, uri: 'data:image/' + type + ';base64,' + bytes.toString('base64'), type: 'image/' + type};
});
const data = {originals: pictures.slice(0, 2).map((p, i) => ({scan: i + 1, src: p.uri})),
  entries: [{text: '合成の本文。「画像」を確認。'}, {src: pictures[2].uri}], title: '合成書籍'};
const html = '<html><head><script type="application/json" id="bookdata">' + JSON.stringify(data) +
  '</script><title>合成</title></head><body>合成テスト</body></html>';
const raw = Buffer.from(html);
const sha = createHash('sha256').update(raw).digest('hex');
const entry = {uncompressed: raw.length, crc: crc32(raw)};
function fixedChunks(bytes, width) {
  let pos = 0;
  return {stream: () => new ReadableStream({
    pull(controller) {
      if (pos === bytes.length) { controller.close(); return; }
      const end = Math.min(pos + width, bytes.length);
      controller.enqueue(new Uint8Array(bytes.subarray(pos, end)));
      pos = end;
    }
  })};
}
for (const mode of ['stored-split', 'native-deflate', 'pako-deflate']) {
  test('streamed BookMaker originals, cropped figures and text round trip: ' + mode, async () => {
    const stored = mode === 'stored-split';
    const runtimeAPI = runtime(mode !== 'pako-deflate');
    const archive = {entry: {...entry, method: stored ? 0 : 8},
      blob: stored ? fixedChunks(raw, 37) : new Blob([deflateRawSync(raw)])};
    const images = [];
    const markup = await runtimeAPI.unpack(archive, sha, runtimeAPI.table, async (i, blob) => {
      assert.equal(i, images.length);
      assert.equal(blob.type, pictures[i].type);
      images.push(Buffer.from(await blob.arrayBuffer()));
    }, i => 'x-reader-image:' + i);
    let expected = html;
    for (let i = 0; i < pictures.length; i++) {
      expected = expected.replace(pictures[i].uri, 'x-reader-image:' + i);
      assert.deepEqual(images[i], pictures[i].bytes);
    }
    assert.equal(markup, expected);
  });
}
test('untrusted HTML cannot be returned after an inconsistent digest, size or CRC', async () => {
  const {unpack, table} = runtime(true);
  for (const [hash, changes] of [['0'.repeat(64), {}], [sha, {uncompressed: raw.length - 1}], [sha, {crc: 1234}]]) {
    await assert.rejects(unpack({entry: {method: 0, ...entry, ...changes}, blob: new Blob([raw])},
      hash, table, async () => {}, i => 'x-reader-image:' + i), /一致しません/);
  }
});

test('an unmeasured source jump prefers its first text over a later primary group or a secondary figure caption',()=>{
  const src=fs.readFileSync(resolve(dir,'large-standalone.js'),'utf8');
  const from=src.indexOf('    function ensureScan(n)'),to=src.indexOf('    function menu()',from);
  assert.ok(from>0 && to>from);
  const secondary=[{kind:'image',scan:5,figure:0}];
  const mixed=[{kind:'text',scan:6,parts:[{sourceSpans:[{scan:6},{scan:7}]}]}];
  const direct=[{kind:'text',scan:7,parts:[{sourceSpans:[{scan:7}]}]}];
  function locate(candidates,positionForPage) {
    let selected;
    const ctx={window:{BookLayout:{positionForPage}},complete:false,scans:new Map([[7,candidates]]),
      figures:[{id:'plate'}],figureScans:new Map([['plate',[5,7]]]),measure:g=>g,choose:g=>{selected=g;}};
    vm.runInNewContext(src.slice(from,to)+'\nensureScan(7);',ctx);
    return selected;
  }
  assert.equal(locate([secondary,mixed,direct],()=>{}),mixed);
  assert.equal(locate([secondary,direct],()=>{}),direct);
  assert.equal(locate([secondary],()=>{}),secondary);
  assert.equal(locate([secondary,mixed,direct],undefined),direct);
});
