'use strict';
// Real sync/image modules; every card, image, account and Drive response is synthetic.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), crypto = require('node:crypto');
const {Element, driveServer, tick} = require('./mock-runtime.cjs');
const Core = require('../drive-core.js');
const coreSource = fs.readFileSync(require.resolve('../drive-core.js'), 'utf8');
const imageSource = fs.readFileSync(require.resolve('../word-images.js'), 'utf8');
const DB_NAME = 'flashcards_drive_cache_v3', NAMESPACE = 'word-flashcards';
const TIMEOUT_MS = 25;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jF9sAAAAASUVORK5CYII=', 'base64');
const hash = crypto.createHash('sha256').update(png).digest('hex');
const image = {ref: 'local:' + hash, name: 'synthetic.png', type: 'image/png'};

function faultDatabase() {
  const dbs = new Map([[DB_NAME, new Map([['states', new Map()], ['blobs', new Map()]])]]);
  const calls = [], pendingOpens = [], stalledTransactions = [];
  const faults = {open: '', transaction: null};
  let nextConnection = 0;
  function connection(name) {
    const id = ++nextConnection, stores = dbs.get(name);
    return {
      objectStoreNames: {contains: store => stores.has(store)},
      createObjectStore: store => stores.set(store, new Map()),
      close() {calls.push({method: 'close', id, name});},
      transaction(storeName, mode) {
        const operations = [], record = {method: 'transaction', id, name, store: storeName, mode, operations};
        calls.push(record);
        let aborted = false, completed = false;
        const tx = {
          error: null,
          abort() {
            if (aborted || completed) return;
            aborted = true; calls.push({method: 'abort', id, name, store: storeName, mode});
            setImmediate(() => tx.onabort?.());
          },
          objectStore(requested) {
            assert.equal(requested, storeName);
            const operation = (method, key, value) => {
              const request = {}; operations.push({method, key, value: structuredClone(value), request}); return request;
            };
            return {get: key => operation('get', key), put: (value, key) => operation('put', key, value)};
          }
        };
        function finish() {
          if (aborted || completed) return;
          const store = stores.get(storeName);
          for (const operation of operations) {
            if (operation.method === 'put') store.set(operation.key, structuredClone(operation.value));
            operation.request.result = operation.method === 'get' ? structuredClone(store.get(operation.key)) : operation.key;
            operation.request.onsuccess?.();
          }
          completed = true; tx.oncomplete?.();
        }
        setImmediate(() => {
          if (aborted) return;
          if (faults.transaction?.(record)) {
            // Request success is not transaction completion. Model Safari returning
            // the value while leaving the enclosing transaction unresolved.
            for (const operation of operations) if (operation.method === 'get') {
              operation.request.result = structuredClone(stores.get(storeName).get(operation.key));
              operation.request.onsuccess?.();
            }
            calls.push({method: 'stalled', id, name, store: storeName, mode});
            stalledTransactions.push(finish); return;
          }
          finish();
        });
        return tx;
      }
    };
  }
  function completeOpen(request, name) {
    if (!dbs.has(name)) dbs.set(name, new Map([['states', new Map()], ['blobs', new Map()]]));
    request.result = connection(name); request.onsuccess?.();
  }
  const indexedDB = {open(name) {
    calls.push({method: 'open', name}); const request = {};
    const fault = faults.open;
    setImmediate(() => {
      if (fault) {
        pendingOpens.push(() => completeOpen(request, name));
        if (fault === 'blocked') request.onblocked?.();
        return;
      }
      completeOpen(request, name);
    });
    return request;
  }};
  return {indexedDB, dbs, calls, faults,
    completeLateOpens() {for (const finish of pendingOpens.splice(0)) finish();},
    completeLateTransactions() {for (const finish of stalledTransactions.splice(0)) finish();}
  };
}

function replica(server, initial = {}, options = {}) {
  const db = options.db || faultDatabase(), storage = options.storage || new Map();
  const body = new Element('body'), toolbar = new Element(), timers = new Set();
  let local = structuredClone(initial), primary = false, authCallback;
  const document = {body, head: new Element('head'), visibilityState: 'visible', createElement: tag => new Element(tag), querySelector: () => toolbar, addEventListener() {}};
  const context = {console, document, indexedDB: db.indexedDB, crypto: crypto.webcrypto, TextEncoder, TextDecoder, Blob, Headers, Response, URL, URLSearchParams, AbortController, structuredClone, atob, btoa,
    location: {protocol: 'https:', hostname: 'synthetic.invalid'},
    localStorage: {getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key), key: index => [...storage.keys()][index] ?? null, get length() {return storage.size;}},
    fetch: (url, init) => server.fetch(url, init),
    setTimeout(fn, ms) {
      // WordImages deliberately uses a fixed 10 s production deadline.
      const delay = ms === 10000 ? TIMEOUT_MS : ms;
      const timer = setTimeout(() => {timers.delete(timer); fn();}, delay); timers.add(timer);
      if (delay > 1000) timer.unref();
      return timer;
    },
    clearTimeout(timer) {timers.delete(timer); clearTimeout(timer);},
    addEventListener() {}, FLASHCARDS_DRIVE_CONFIG: {clientId: 'synthetic.apps.googleusercontent.com'},
    google: {accounts: {oauth2: {hasGrantedAllScopes: () => true, initTokenClient: config => {
      authCallback = config.callback;
      return {requestAccessToken: () => authCallback({access_token: 'synthetic-token', expires_in: 3600})};
    }}}}
  };
  context.window = context; vm.createContext(context);
  vm.runInContext(coreSource, context); vm.runInContext(imageSource, context);
  const api = context.FlashcardsDrive.install({namespace: NAMESPACE, toolbar: '.toolbar', ready: Promise.resolve(),
    storageTimeoutMs: TIMEOUT_MS,
    primary: () => primary, enablePrimary: () => {primary = true;},
    explicitDeletions: true, deletionKeyPrefix: 'card:', verifyUploads: true,
    read: () => structuredClone(local), legacy: [],
    toCloudValue: async (key, value, sync) => key.startsWith('card:') ? {...value, images: await context.WordImages.toCloudImages(value.images, sync)} : value,
    isEditing: options.isEditing,
    prepareApply: async view => view.data, apply: data => {local = structuredClone(data); options.onApply?.();}
  });
  return {api, context, db, storage, get local() {return local;}, set local(value) {local = structuredClone(value); api.changed();},
    async connect() {toolbar.children[0].onclick(); await tick(); await body.children[0].querySelector('[data-connect]').onclick(); await api.sync();},
    dispose() {for (const timer of timers) clearTimeout(timer); timers.clear();}
  };
}
const state = client => client.db.dbs.get(DB_NAME).get('states').get(NAMESPACE);
const journals = server => [...server.files.values()].filter(file => file.appProperties.kind === 'journal');
function remoteView(server) {
  const events = {};
  for (const file of journals(server)) for (const event of JSON.parse(file.content).events) events[event.id] = event;
  return Core.materialize(events);
}
function cards(count) {
  return Object.fromEntries(Array.from({length: count}, (_, index) => {
    const id = 'synthetic-word-' + String(index).padStart(3, '0');
    return ['card:' + id, {id, word: 'Synthetic term ' + index, meaning: 'Synthetic meaning ' + index, images: [], sort_order: index, updated_at: null}];
  }));
}
async function until(predicate, label) {
  for (let attempt = 0; attempt < 200; attempt++) {if (predicate()) return; await tick();}
  assert.ok(predicate(), label);
}
async function pendingFixture(t, {images = false, pcOptions = {}} = {}) {
  const server = driveServer(), phone = replica(server, cards(105)), pc = replica(server, {}, pcOptions);
  t.after(() => {phone.dispose(); pc.dispose();});
  await Promise.all([phone.api.ready, pc.api.ready]); await phone.connect(); await pc.connect();
  assert.equal(Object.keys(phone.local).length, 105); assert.equal(Object.keys(pc.local).length, 105);
  if (images) await phone.api.cache.put('blobs', 'word-image:' + hash, new Blob([png], {type: 'image/png'}));
  const edited = cards(119);
  for (let index = 0; index < 7; index++) {
    const item = edited['card:synthetic-word-' + String(index).padStart(3, '0')];
    item.meaning = 'Synthetic edited meaning ' + index;
    if (images) item.images = [image];
  }
  phone.local = edited;
  await until(() => state(phone)?.pending.length === 21, '14 additions and 7 edits must be durable before injecting a storage failure');
  assert.equal(phone.api.status().pending, 21); assert.equal(pc.api.status().pending, 0);
  return {server, phone, pc, edited};
}
function assertFailureStatus(client, code, lastSuccessAt) {
  const status = client.api.status();
  assert.equal(status.status, '同期エラー'); assert.equal(status.lastError.code, code);
  assert.equal(typeof status.lastError.message, 'string'); assert.ok(status.lastError.message.length);
  assert.equal(typeof status.lastError.at, 'number'); assert.equal(status.lastSuccessAt, lastSuccessAt);
  assert.equal(typeof status.progress.stage, 'string'); assert.ok(status.progress.stage.length);
  assert.equal(typeof status.progress.startedAt, 'number');
  assert.equal(typeof status.progress.stepStartedAt, 'number');
}
async function assertRecovered({server, phone, pc}) {
  await pc.api.sync();
  assert.equal(phone.api.status().pending, 0); assert.equal(pc.api.status().pending, 0);
  assert.equal(state(phone).pending.length, 0); assert.equal(state(pc).pending.length, 0);
  assert.equal(Object.keys(remoteView(server).data).length, 119);
  assert.equal(Object.keys(phone.local).length, 119); assert.deepEqual(phone.local, pc.local);
  for (let index = 0; index < 7; index++)
    assert.equal(pc.local['card:synthetic-word-' + String(index).padStart(3, '0')].meaning, 'Synthetic edited meaning ' + index);
  assert.equal(phone.api.status().lastError, null); assert.equal(pc.api.status().lastError, null);
  assert.equal(typeof phone.api.status().lastSuccessAt, 'number');
  assert.equal(typeof pc.api.status().lastSuccessAt, 'number');
}

test('cache open timeout closes a late success without starting a transaction; a fresh open can retry', {timeout: 3000}, async t => {
  const client = replica(driveServer()); t.after(() => client.dispose()); await client.api.ready;
  client.db.calls.length = 0; client.db.faults.open = 'hang';
  await assert.rejects(client.api.cache.get('states', 'synthetic-key'), error => error.code === 'drive_storage_timeout');
  client.db.completeLateOpens();
  assert.equal(client.db.calls.filter(call => call.method === 'transaction').length, 0);
  assert.equal(client.db.calls.filter(call => call.method === 'close').length, 1);
  client.db.faults.open = '';
  await client.api.cache.put('states', 'synthetic-key', {retained: true});
  assert.deepEqual(await client.api.cache.get('states', 'synthetic-key'), {retained: true});
});

test('a blocked cache open rejects with its explicit error and also closes a late connection', {timeout: 3000}, async t => {
  const client = replica(driveServer()); t.after(() => client.dispose()); await client.api.ready;
  client.db.calls.length = 0; client.db.faults.open = 'blocked';
  await assert.rejects(client.api.cache.get('states', 'synthetic-key'), error => error.code === 'drive_storage_blocked');
  client.db.completeLateOpens();
  assert.equal(client.db.calls.filter(call => call.method === 'transaction').length, 0);
  assert.equal(client.db.calls.filter(call => call.method === 'close').length, 1);
});

test('cache read and write deadlines abort and close stalled transactions; no delayed write can commit', {timeout: 3000}, async t => {
  const client = replica(driveServer()); t.after(() => client.dispose()); await client.api.ready;
  await client.api.cache.put('states', 'synthetic-key', {revision: 1});
  for (const mode of ['readonly', 'readwrite']) {
    client.db.calls.length = 0; client.db.faults.transaction = record => record.store === 'states' && record.mode === mode;
    const operation = mode === 'readonly' ? client.api.cache.get('states', 'synthetic-key') : client.api.cache.put('states', 'synthetic-key', {revision: 2});
    await assert.rejects(operation, error => error.code === 'drive_storage_timeout');
    const aborted = client.db.calls.find(call => call.method === 'abort'); assert.ok(aborted);
    assert.ok(client.db.calls.some(call => call.method === 'close' && call.id === aborted.id));
    client.db.completeLateTransactions();
    assert.deepEqual(client.db.dbs.get(DB_NAME).get('states').get('synthetic-key'), {revision: 1});
  }
  client.db.faults.transaction = null;
  await client.api.cache.put('states', 'synthetic-key', {revision: 3});
  assert.deepEqual(await client.api.cache.get('states', 'synthetic-key'), {revision: 3});
});

test('a startup cache timeout can reload the same durable 21 pending changes and then sync normally', {timeout: 5000}, async t => {
  const fixture = await pendingFixture(t), {server, phone, pc, edited} = fixture;
  phone.dispose(); phone.db.faults.open = 'hang';
  const reopened = replica(server, edited, {db: phone.db, storage: phone.storage}); t.after(() => reopened.dispose());
  await assert.rejects(reopened.api.ready, error => error.code === 'drive_storage_timeout');
  assert.deepEqual(reopened.local, edited); assert.equal(state(reopened).pending.length, 21);
  assert.equal(Object.keys(remoteView(server).data).length, 105);
  phone.db.faults.open = ''; phone.db.completeLateOpens();
  await reopened.api.ready;
  assert.equal(reopened.api.status().pending, 21);
  await reopened.connect();
  await assertRecovered({server, phone: reopened, pc});
});

test('sync state-write timeout retains 119 local cards and 21 changes, releases the running promise and retries', {timeout: 5000}, async t => {
  const fixture = await pendingFixture(t), {server, phone, edited} = fixture;
  const saved = structuredClone(state(phone)), lastSuccessAt = phone.api.status().lastSuccessAt;
  phone.db.faults.transaction = record => record.store === 'states' && record.mode === 'readwrite';
  const first = phone.api.sync(); assert.strictEqual(phone.api.sync(), first, 'concurrent sync calls share only the current run');
  await assert.rejects(first, error => error.code === 'drive_storage_timeout');
  assertFailureStatus(phone, 'drive_storage_timeout', lastSuccessAt);
  assert.equal(phone.api.status().pending, 21); assert.deepEqual(state(phone), saved); assert.deepEqual(phone.local, edited);
  assert.equal(Object.keys(remoteView(server).data).length, 105);
  phone.db.faults.transaction = null; phone.db.completeLateTransactions();
  const retried = phone.api.sync(); assert.notStrictEqual(retried, first); await retried;
  await assertRecovered(fixture);
});

test('real WordImages read timeout preserves all 21 changes and original bytes; retry converges 105 and 119 card devices', {timeout: 5000}, async t => {
  const fixture = await pendingFixture(t, {images: true}), {server, phone, edited} = fixture;
  const saved = structuredClone(state(phone)), lastSuccessAt = phone.api.status().lastSuccessAt;
  phone.db.calls.length = 0;
  phone.db.faults.transaction = record => record.store === 'blobs' && record.mode === 'readonly';
  await assert.rejects(phone.api.sync(), error => error.code === 'IMAGE_STORAGE_TIMEOUT');
  assertFailureStatus(phone, 'IMAGE_STORAGE_TIMEOUT', lastSuccessAt);
  assert.equal(phone.api.status().pending, 21); assert.deepEqual(state(phone).pending, saved.pending);
  assert.deepEqual(state(phone).events, saved.events); assert.deepEqual(phone.local, edited);
  assert.equal(Object.keys(remoteView(server).data).length, 105);
  const aborted = phone.db.calls.find(call => call.method === 'abort' && call.store === 'blobs'); assert.ok(aborted);
  assert.ok(phone.db.calls.some(call => call.method === 'close' && call.id === aborted.id));
  assert.deepEqual(Buffer.from(await phone.db.dbs.get(DB_NAME).get('blobs').get('word-image:' + hash).arrayBuffer()), png);
  phone.db.faults.transaction = null; phone.db.completeLateTransactions();
  await phone.api.sync(); await assertRecovered(fixture);
  const remoteImages = [...server.files.values()].filter(file => file.appProperties.kind === 'image');
  assert.equal(remoteImages.length, 1); assert.deepEqual(remoteImages[0].content, png);
  for (let index = 0; index < 7; index++)
    assert.match(phone.local['card:synthetic-word-' + String(index).padStart(3, '0')].images[0].ref, new RegExp('^gdrive:[^:]+:' + hash + '$'));
});

test('a stalled acknowledgement save keeps all pending IDs after remote success and later readback avoids duplicate upload', {timeout: 5000}, async t => {
  const fixture = await pendingFixture(t), {server, phone, edited} = fixture;
  const pending = [...state(phone).pending], lastSuccessAt = phone.api.status().lastSuccessAt;
  phone.db.faults.transaction = record => record.store === 'states' && record.mode === 'readwrite'
    && record.operations.some(operation => operation.key === NAMESPACE && operation.value?.pending?.length === 0);
  await assert.rejects(phone.api.sync(), error => error.code === 'drive_storage_timeout');
  assertFailureStatus(phone, 'drive_storage_timeout', lastSuccessAt);
  assert.equal(Object.keys(remoteView(server).data).length, 119, 'the immutable journal already reached Drive');
  assert.deepEqual(state(phone).pending, pending); assert.equal(phone.api.status().pending, 21);
  assert.deepEqual(phone.local, edited); const uploaded = journals(server).length;
  phone.db.faults.transaction = null; phone.db.completeLateTransactions();
  await phone.api.sync(); await assertRecovered(fixture);
  assert.equal(journals(server).length, uploaded, 'verified retry acknowledges the existing immutable journal');
});

test('an editing receiver keeps its displayed cards and last success time until received changes can actually apply', {timeout: 5000}, async t => {
  let editing = false, applicationCount = 0;
  const fixture = await pendingFixture(t, {pcOptions: {isEditing: () => editing, onApply: () => applicationCount++}});
  const {server, phone, pc} = fixture;
  const displayed = structuredClone(pc.local), lastSuccessAt = pc.api.status().lastSuccessAt, applicationsBefore = applicationCount;
  assert.equal(typeof lastSuccessAt, 'number'); assert.equal(Object.keys(displayed).length, 105);
  await phone.api.sync();
  assert.equal(Object.keys(remoteView(server).data).length, 119);
  editing = true;
  await pc.api.sync();
  assert.equal(Object.keys(pc.api.view().data).length, 119, 'remote changes reached the journal even while editing');
  assert.equal(pc.api.status().pending, 0);
  assert.deepEqual(pc.local, displayed, 'the active editing screen must remain untouched');
  assert.equal(applicationCount, applicationsBefore, 'cfg.apply must not run while cfg.isEditing is true');
  assert.equal(pc.api.status().status, '接続済み');
  assert.notEqual(pc.api.status().status, '同期済み');
  assert.equal(pc.api.status().progress.stage, 'editing');
  assert.equal(pc.api.status().lastSuccessAt, lastSuccessAt, 'receiving without applying is not a newer successful sync');
  assert.match(pc.api.status().detail, /編集中/);
  editing = false;
  await pc.api.sync();
  assert.equal(applicationCount, applicationsBefore + 1);
  assert.equal(pc.api.status().status, '同期済み');
  assert.equal(pc.api.status().progress.stage, 'complete');
  assert.ok(pc.api.status().lastSuccessAt >= lastSuccessAt);
  assert.equal(Object.keys(pc.local).length, 119); assert.deepEqual(pc.local, phone.local);
  assert.equal(pc.api.status().pending, 0); assert.equal(pc.api.status().lastError, null);
});
