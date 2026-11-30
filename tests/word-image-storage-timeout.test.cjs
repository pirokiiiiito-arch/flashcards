'use strict';
// Exercise the production storage operations with controllable IndexedDB events.
// No real user data, browser database, network, or shortened production deadline.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto, createHash } = require('node:crypto');

const source = fs.readFileSync(path.join(__dirname, '../word-images.js'), 'utf8');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jF9sAAAAASUVORK5CYII=', 'base64');
const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const image = { ref: 'local:' + sha(png), name: 'synthetic.png', type: 'image/png' };
const embedded = (bytes, type) => ({ name: 'synthetic.' + type.split('/')[1], type, data: 'data:' + type + ';base64,' + bytes.toString('base64') });
const tick = () => new Promise(resolve => setImmediate(resolve));

function clock() {
  let next = 0;
  const tasks = new Map(), requested = [];
  return {
    tasks, requested,
    setTimeout(fn, delay) {
      assert.equal(delay, 10000, 'the production storage deadline must be ten seconds');
      requested.push(delay); const id = ++next; tasks.set(id, fn); return id;
    },
    clearTimeout(id) { tasks.delete(id); },
    expire() {
      assert.equal(tasks.size, 1, 'only the currently pending storage operation has a timer');
      const [id, fn] = tasks.entries().next().value; tasks.delete(id); fn();
    }
  };
}

function memoryIDB({ fresh = false } = {}) {
  const stores = fresh ? new Map() : new Map([['states', new Map()], ['blobs', new Map()]]);
  const faults = { open: false, read: false, write: false, blocked: false };
  const opens = [], connections = [], transactions = [], created = [];
  function connection() {
    const db = {
      closes: 0,
      objectStoreNames: { contains: name => stores.has(name) },
      createObjectStore(name) { created.push(name); stores.set(name, new Map()); },
      close() { db.closes++; },
      transaction(name, mode) {
        assert.equal(name, 'blobs'); assert.ok(stores.has(name));
        const operations = [];
        const tx = {
          mode, operations, aborted: false, completes: 0, error: null,
          abort() { if (tx.aborted) return; tx.aborted = true; queueMicrotask(() => tx.onabort?.()); },
          objectStore(actual) {
            assert.equal(actual, name);
            return {
              get(key) { const request = {}; operations.push({ method: 'get', key, request }); return request; },
              put(value, key) {
                assert.equal(mode, 'readwrite');
                const request = {}; operations.push({ method: 'put', key, value, request }); return request;
              },
              clear() { assert.fail('image storage must not be cleared'); },
              delete() { assert.fail('existing images must not be deleted'); }
            };
          },
          complete() {
            if (tx.aborted || tx.completes) return;
            tx.completes++;
            const next = new Map(stores.get(name));
            for (const op of operations) if (op.method === 'put') next.set(op.key, op.value);
            if (mode === 'readwrite') stores.set(name, next);
            for (const op of operations) {
              op.request.result = op.method === 'get' ? next.get(op.key) : op.key;
              op.request.onsuccess?.();
            }
            tx.oncomplete?.();
          }
        };
        transactions.push(tx);
        setImmediate(() => {
          if (mode === 'readonly' ? faults.read : faults.write) return;
          tx.complete();
        });
        return tx;
      }
    };
    connections.push(db); return db;
  }
  function releaseOpen(request, upgrade = false) {
    request.result = connection();
    if (upgrade) {
      request.transaction = { aborted: false, abort() { this.aborted = true; } };
      request.onupgradeneeded?.();
      if (request.transaction.aborted) {
        request.error = new DOMException('synthetic upgrade aborted', 'AbortError');
        request.onerror?.(); return;
      }
    }
    request.onsuccess?.();
  }
  const indexedDB = {
    open(name, version) {
      assert.equal(name, 'flashcards_drive_cache_v3'); assert.equal(version, 1);
      const request = {}; opens.push(request);
      queueMicrotask(() => {
        if (faults.blocked) { request.onblocked?.(); return; }
        if (faults.open) return;
        releaseOpen(request, !stores.size);
      });
      return request;
    },
    deleteDatabase() { assert.fail('the image database must never be deleted'); }
  };
  return { indexedDB, stores, faults, opens, connections, transactions, created, releaseOpen };
}

function setup(options) {
  const memory = memoryIDB(options), timers = clock();
  const root = { Blob, crypto: webcrypto, indexedDB: memory.indexedDB, btoa, atob,
    setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout };
  vm.runInNewContext(source, { window: root });
  return { images: root.WordImages, memory, timers };
}
async function until(predicate) {
  const end = Date.now() + 2000;
  while (!predicate()) { if (Date.now() > end) assert.fail('synthetic operation did not reach its expected stage'); await tick(); }
}
async function savedBytes(memory) {
  return Promise.all([...memory.stores.get('blobs') || []].map(async ([key, blob]) => [key, blob.type, Buffer.from(await blob.arrayBuffer()).toString('base64')]));
}
function seed(memory) { memory.stores.get('blobs').set('word-image:' + sha(png), new Blob([png], { type: 'image/png' })); }
const timeout = error => error.code === 'IMAGE_STORAGE_TIMEOUT';

test('normal file storage, reading and portable export keep original bytes and clear every storage timer', async () => {
  const f = setup(), stored = await f.images.storeFile(new File([png], 'synthetic.png', { type: 'image/png' }));
  assert.equal(stored.ref, image.ref);
  assert.deepEqual(Buffer.from(await (await f.images.getBlob(stored)).arrayBuffer()), png);
  const exported = await f.images.exportCards([{ word: 'synthetic', meaning: 'example', images: [stored] }]);
  assert.equal(exported[0].images[0].data, embedded(png, 'image/png').data);
  assert.equal(f.timers.tasks.size, 0); assert.ok(f.timers.requested.length >= 6);
  assert.ok(f.memory.connections.every(db => db.closes === 1));
});

test('a stalled database open times out, closes late success without starting a transaction, and can retry', async () => {
  const f = setup(); seed(f.memory); const before = await savedBytes(f.memory);
  f.memory.faults.open = true;
  const rejected = assert.rejects(f.images.getBlob(image), timeout);
  f.timers.expire(); await rejected;
  f.memory.releaseOpen(f.memory.opens[0]); await tick();
  assert.equal(f.memory.connections[0].closes, 1);
  assert.equal(f.memory.transactions.length, 0);
  assert.equal(f.timers.tasks.size, 0);
  assert.deepEqual(await savedBytes(f.memory), before);
  f.memory.faults.open = false;
  assert.deepEqual(Buffer.from(await (await f.images.getBlob(image)).arrayBuffer()), png);
  assert.equal(f.timers.tasks.size, 0);
});

test('an upgrade delivered after open timeout is aborted before creating stores or writing images', async () => {
  const f = setup({ fresh: true }); f.memory.faults.open = true;
  const rejected = assert.rejects(f.images.getBlob(image), timeout);
  f.timers.expire(); await rejected;
  const request = f.memory.opens[0]; f.memory.releaseOpen(request, true); await tick();
  assert.equal(request.transaction.aborted, true);
  assert.equal(request.result.closes, 1);
  assert.deepEqual(f.memory.created, []); assert.equal(f.memory.stores.size, 0);
  assert.equal(f.memory.transactions.length, 0); assert.equal(f.timers.tasks.size, 0);
});

test('a stalled local-image read aborts and closes without uploading, losing bytes or changing references; retry succeeds', async () => {
  const f = setup(); seed(f.memory); f.memory.faults.read = true;
  const before = await savedBytes(f.memory), list = [structuredClone(image)], original = JSON.stringify(list);
  let uploads = 0;
  const api = { async putBlob(blob) { uploads++; assert.deepEqual(Buffer.from(await blob.arrayBuffer()), png); return 'gdrive:synthetic_file:' + sha(png); } };
  const rejected = assert.rejects(f.images.toCloudImages(list, api), timeout);
  await until(() => f.memory.transactions.length === 1); f.timers.expire(); await rejected;
  const tx = f.memory.transactions[0];
  assert.equal(tx.aborted, true); assert.equal(f.memory.connections[0].closes, 1);
  tx.complete(); await tick();
  assert.equal(tx.completes, 0); assert.equal(uploads, 0);
  assert.equal(JSON.stringify(list), original); assert.deepEqual(await savedBytes(f.memory), before);
  assert.equal(f.timers.tasks.size, 0);
  f.memory.faults.read = false;
  assert.equal((await f.images.toCloudImages(list, api))[0].ref, 'gdrive:synthetic_file:' + sha(png));
  assert.equal(uploads, 1); assert.equal(JSON.stringify(list), original);
});

test('a stalled multi-image import aborts atomically, cannot commit late, and preserves prior images through retry', async () => {
  const f = setup(); seed(f.memory); f.memory.faults.write = true;
  const before = await savedBytes(f.memory);
  const cards = [{ word: 'synthetic pair', meaning: 'two images', images: [embedded(png, 'image/png'), embedded(gif, 'image/gif')] }];
  const original = JSON.stringify(cards), rejected = assert.rejects(f.images.importCards(cards), timeout);
  await until(() => f.memory.transactions.length === 1);
  const tx = f.memory.transactions[0]; assert.equal(tx.operations.length, 2);
  f.timers.expire(); await rejected;
  assert.equal(tx.aborted, true); assert.equal(f.memory.connections[0].closes, 1);
  tx.complete(); await tick();
  assert.equal(tx.completes, 0); assert.deepEqual(await savedBytes(f.memory), before);
  assert.equal(JSON.stringify(cards), original); assert.equal(f.timers.tasks.size, 0);
  f.memory.faults.write = false;
  const imported = await f.images.importCards(cards), exported = await f.images.exportCards(imported);
  assert.equal(f.memory.stores.get('blobs').size, 2);
  assert.equal(JSON.stringify(exported), original); assert.equal(JSON.stringify(cards), original);
  assert.equal(f.timers.tasks.size, 0);
});

test('a blocked open clears its deadline and closes a later connection without starting image operations', async () => {
  const f = setup(); seed(f.memory); f.memory.faults.blocked = true;
  await assert.rejects(f.images.getBlob(image), error => error.code === 'IMAGE_STORAGE_BLOCKED');
  assert.equal(f.timers.tasks.size, 0);
  f.memory.releaseOpen(f.memory.opens[0]);
  assert.equal(f.memory.connections[0].closes, 1); assert.equal(f.memory.transactions.length, 0);
});
