'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const shelf = path.join(__dirname, '../reader/library');

test('private self-read OCR admission binds the issuer, all part IDs and the entire blob', async () => {
  const canonical = pathToFileURL(path.join(shelf,'shelf-registration.mjs')).href;
  const {BLOCK, blobRoot, admitEntry} = await import(canonical);
  const draftSource = fs.readFileSync(path.join(shelf,'ocr-draft.mjs'),'utf8');
  const officialSource = fs.readFileSync(path.join(shelf,'shelf-registration.mjs'),'utf8');
  const pinned = script => script.match(/const publicSPKI\s*=\s*'([^']+)'/)[1];
  assert.equal(pinned(draftSource), pinned(officialSource));
  const {publicKey, privateKey} = crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const spki = publicKey.export({type:'spki',format:'der'}).toString('base64');
  // Install an ephemeral test key in a separate, in-memory copy of the actual verifier.
  const testSource = draftSource.replace(pinned(draftSource),spki).replace("'./shelf-registration.mjs'", JSON.stringify(canonical));
  const fixturePolicy = await import('data:text/javascript;base64,'+Buffer.from(testSource).toString('base64'));
  const production = await import(pathToFileURL(path.join(shelf,'ocr-draft.mjs')).href);
  const data = Buffer.alloc(BLOCK + 3, 19);
  const blob = new Blob([data]);
  const record = {version:1,revision:4,chunkRoot:await blobRoot(blob),sha256:crypto.hash('sha256',data)};
  const book = {format:'unified-zip-v1',id:'book-'+'a'.repeat(32),title:'庭の四季',subtitle:'全冊',
    status:fixturePolicy.draftStatus,scans:1005,totalBytes:data.length,
    parts:[{id:'fixture_private_001',size:BLOCK},{id:'fixture_private_002',size:3}],draftV1:record};
  record.signature=crypto.sign('sha256',Buffer.from(fixturePolicy.draftSigningText(book,record)),{
    key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64');
  assert.equal((await fixturePolicy.admitDraftEntry(book)).channel,'auto-ocr');
  assert.equal((await fixturePolicy.admitDraftBlob(book,blob)).chunkRoot,record.chunkRoot);
  assert.equal(await production.admitDraftEntry(book),null);
  assert.equal(await admitEntry(book,new Map()),null);
  for(const alter of [
    b=>{b.id='book-'+'b'.repeat(32);}, b=>{b.title+='別版';}, b=>{b.status='照合済';},
    b=>{b.scans--;}, b=>{b.parts.reverse();}, b=>{b.draftV1.revision++;},
    b=>{b.draftV1.sha256='a'.repeat(64);}, b=>{delete b.draftV1.signature;},
  ]){
    const copy=structuredClone(book);alter(copy);
    assert.equal(await fixturePolicy.admitDraftEntry(copy),null);
  }
  data[data.length-1]^=1;
  await assert.rejects(fixturePolicy.admitDraftBlob(book,new Blob([data])));
});
