/* Device-only, derived reader data. The admitted ZIP remains the source of truth. */
'use strict';
globalThis.LargeBookCache = (() => {
  // Keep v1 isolated: a still-running old writer replaces its entire book record.
  // The first v2 opening rebuilds from the saved ZIP, without changing that ZIP.
  const NAME = 'private-bookshelf-large-reader-v2';
  const LEGACY = 'private-bookshelf-large-reader-v1';
  const ALL = ['books', 'markup', 'images'];
  const IDLE_EDITIONS = 2;
  const pendingDeletes = new Map(), localReaders = new Set(), readerGuards = new WeakMap();
  const lostReader = () => Error('読書画像の保持が中断されました。本棚からもう一度開いてください');

  function open(name = NAME) {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => {
        for (const store of ALL) req.result.createObjectStore(store);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  function checkBook(id) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,90}$/.test(id)) throw Error('書籍IDが不正です');
  }
  function checkHash(sha) {
    if (typeof sha !== 'string' || !/^[0-9a-f]{64}$/.test(sha)) throw Error('読書データの識別情報が不正です');
  }
  function checkIndex(index) {
    if (!Number.isSafeInteger(index) || index < 0) throw Error('読書画像の番号が不正です');
  }
  function identifier() { return Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'); }
  function prefixRange(prefix) { return IDBKeyRange.bound(prefix, [...prefix, []], false, true); }
  function editions(info) { return info.editions || (info.ready ? [info.ready] : []); }
  function selected(info, sha) {
    const rows = editions(info);
    for (let n = rows.length - 1; n >= 0; n--) if (rows[n].sha === sha && !rows[n].damaged) return rows[n];
  }
  function selectedImage(info, sha) {
    const ready = selected(info, sha);
    if (ready) return ready;
    // During repair, a live reader may still use unaffected images from its
    // own verified edition. A missing image stays missing; never change SHA.
    const rows = editions(info);
    for (let n = rows.length - 1; n >= 0; n--)
      if (rows[n].sha === sha && rows[n].readers?.length) return rows[n];
  }
  function guardName(token) {
    if (typeof token !== 'string' || !/^\d+(?:-\d+){3}$/.test(token)) throw Error('読書セッションの識別情報が不正です');
    return NAME + '-guard-' + token;
  }

  // Each reader/writer opens a fresh, never-reused guard name. Backgrounding
  // does not expire it. The browser closes the connection when its context dies.
  function guard(token = identifier()) {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(guardName(token), 1);
      req.onupgradeneeded = () => req.result.createObjectStore('alive');
      req.onsuccess = () => {
        const db = req.result;
        let active = true;
        db.onclose = () => { active = false; };
        // Deliberately do not close on versionchange: that is a collector probe.
        resolve({token, alive() {
          if (!active) return false;
          // A forced close sets the native close-pending flag before its close
          // event is delivered. Probe it synchronously at each publication edge.
          try { db.transaction('alive', 'readonly'); return true; }
          catch (_) { active = false; return false; }
        }, close() { active = false; db.close(); }});
      };
      req.onerror = () => reject(req.error);
    });
  }
  function unusedGuard(token) {
    if (pendingDeletes.has(token)) return pendingDeletes.get(token);
    let request;
    const answer = new Promise(resolve => {
      let timer;
      const finish = value => { clearTimeout(timer); resolve(value); };
      try { request = indexedDB.deleteDatabase(guardName(token)); }
      catch (_) { finish(false); return; }
      request.onblocked = () => finish(false);
      request.onerror = () => { pendingDeletes.delete(token); finish(false); };
      request.onsuccess = () => { pendingDeletes.delete(token); finish(true); };
      timer = setTimeout(() => finish(false), 1500);
    });
    // A blocked delete cannot be cancelled. No later session opens this name,
    // so it cannot put a new reader behind that pending deletion request.
    if (request) pendingDeletes.set(token, answer);
    return answer;
  }

  // Dependent requests stay in native IDB callbacks for WebKit. Writes resolve
  // only after the entire transaction commits.
  function withBook(db, id, stores, mode, operation) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      let result, failure;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure || tx.error || Error('読書データの保存処理が中断されました'));
      const read = tx.objectStore('books').get(id);
      read.onsuccess = () => {
        try { operation(tx, read.result || {}, value => { result = value; }); }
        catch (e) { failure = e; tx.abort(); }
      };
    });
  }
  function discard(tx, id, generation) {
    tx.objectStore('images').delete(prefixRange([id, generation]));
    tx.objectStore('markup').delete([id, generation]);
  }
  function markupDigest(markup) {
    if (typeof markup !== 'string' || !markup.length || markup.length > 210000000) return null;
    const encoder = new TextEncoder(), hash = new globalThis.StandaloneStreamHash();
    for (let offset = 0; offset < markup.length;) {
      let end = Math.min(offset + 65536, markup.length);
      const last = markup.charCodeAt(end - 1);
      if (end < markup.length && last >= 0xd800 && last <= 0xdbff) end--;
      hash.update(encoder.encode(markup.slice(offset, end))); offset = end;
    }
    return hash.hex();
  }

  async function imageFrom(name, id, sha, index, generation) {
    const db = await open(name);
    try {
      return await withBook(db, id, ['books', 'images'], 'readonly', (tx, info, done) => {
        const row = generation ? editions(info).find(r => r.generation === generation && r.sha === sha) : selectedImage(info, sha);
        const result = {found: Boolean(row) || editions(info).some(r => r.sha === sha), blob: null}; done(result);
        if (!row || index >= row.count) return;
        const req = tx.objectStore('images').get([id, row.generation, index]);
        req.onsuccess = () => { result.blob = req.result || null; };
      });
    } finally { db.close(); }
  }
  async function getImage(id, sha, index) {
    checkBook(id); checkHash(sha); checkIndex(index);
    const result = await imageFrom(NAME, id, sha, index);
    if (result.found) return result.blob;
    // A newly activated worker may still serve a v1 document's exact old SHA.
    // Never return a different edition, or use v1 data to repair a damaged v2 row.
    return (await imageFrom(LEGACY, id, sha, index)).blob;
  }

  async function collect(id) {
    checkBook(id);
    const db = await open();
    try {
      const snapshot = await withBook(db, id, ['books'], 'readonly', (_, info, done) => done(info));
      const tokens = [...new Set(editions(snapshot).flatMap(row => row.readers || []))];
      const dead = new Set();
      await Promise.all(tokens.map(async token => { if (await unusedGuard(token)) dead.add(token); }));
      await withBook(db, id, ALL, 'readwrite', (tx, info) => {
        if (!info.epoch || info.epoch !== snapshot.epoch) return;
        const rows = editions(info);
        for (const row of rows) row.readers = (row.readers || []).filter(token => !dead.has(token));
        const keep = new Set(rows.filter(row => !row.damaged).slice(-IDLE_EDITIONS).map(row => row.generation));
        // Worker URLs address a SHA. If an old reader still holds a damaged
        // generation, retain that SHA's repaired generation as well.
        for (const row of rows) if (row.readers.length) {
          const usable = selected(info, row.sha);
          if (usable) keep.add(usable.generation);
        }
        info.editions = rows.filter(row => {
          if (keep.has(row.generation) || row.readers.length) return true;
          discard(tx, id, row.generation); return false;
        });
        tx.objectStore('books').put(info, id);
      });
    } finally { db.close(); }
  }

  function readerHandle(id, sha, generation, held, markup) {
    let released = false;
    const leave = event => { if (!event.persisted) handle.release().catch(() => {}); };
    const handle = {id, sha, generation, token: held.token, markup,
      bindLifecycle() { globalThis.addEventListener?.('pagehide', leave); },
      async getImage(index) {
        checkIndex(index);
        if (released || !held.alive()) return null;
        return (await imageFrom(NAME, id, sha, index, generation)).blob;
      },
      async release() {
        if (released) return;
        released = true; held.close(); localReaders.delete(handle); readerGuards.delete(handle);
        globalThis.removeEventListener?.('pagehide', leave);
        const db = await open();
        try {
          await withBook(db, id, ['books'], 'readwrite', (tx, info) => {
            const row = editions(info).find(r => r.generation === generation && r.sha === sha);
            if (!row) return;
            row.readers = (row.readers || []).filter(token => token !== held.token);
            tx.objectStore('books').put(info, id);
          });
        } finally { db.close(); }
        await unusedGuard(held.token);
        await collect(id);
      }};
    readerGuards.set(handle, held); localReaders.add(handle); handle.bindLifecycle(); return handle;
  }

  async function retainGeneration(db, id, sha, generation, markup) {
    const held = await guard();
    try {
      const attached = await withBook(db, id, ['books'], 'readwrite', (tx, info, done) => {
        if (!held.alive()) throw lostReader();
        const row = editions(info).find(r => r.generation === generation && r.sha === sha && !r.damaged);
        if (!row) { done(false); return; }
        row.readers = [...(row.readers || []), held.token];
        tx.objectStore('books').put(info, id); done(true);
      });
      if (attached) {
        if (!held.alive()) throw lostReader();
        return readerHandle(id, sha, generation, held, markup);
      }
    } catch (error) {
      held.close();
      await withBook(db, id, ['books'], 'readwrite', (tx, info) => {
        const row = editions(info).find(r => r.generation === generation && r.sha === sha);
        if (!row) return;
        row.readers = (row.readers || []).filter(token => token !== held.token);
        tx.objectStore('books').put(info, id);
      }).catch(() => {});
      unusedGuard(held.token); throw error;
    }
    held.close(); await unusedGuard(held.token); return null;
  }
  async function retain(id, sha) {
    checkBook(id); checkHash(sha);
    const db = await open();
    try {
      const row = await withBook(db, id, ['books'], 'readonly', (_, info, done) => done(selected(info, sha)));
      const handle = row && await retainGeneration(db, id, sha, row.generation);
      if (!handle) throw Error('この版の読書画像が見つかりません。本棚からもう一度開いてください');
      if (!readerGuards.get(handle)?.alive()) { await handle.release().catch(() => {}); throw lostReader(); }
      return handle;
    } finally { db.close(); }
  }

  async function claim(db, id, sha, generation, epoch, writer) {
    for (;;) {
      const state = await withBook(db, id, ALL, 'readwrite', (tx, info, done) => {
        if (info.epoch !== epoch || !writer.alive()) throw Error('この書籍の端末保存は取り消されました');
        const ready = selected(info, sha);
        if (ready) {
          const result = {ready}; done(result);
          const read = tx.objectStore('markup').get([id, ready.generation]);
          read.onsuccess = () => { result.markup = read.result; };
          const count = tx.objectStore('images').count(prefixRange([id, ready.generation]));
          count.onsuccess = () => { result.count = count.result; };
        } else if (info.stage) done({stage: info.stage});
        else {
          info.stage = {generation, guard: writer.token};
          tx.objectStore('books').put(info, id); done({claimed: true});
        }
      });
      if (state.ready) {
        if (state.count > 0 && state.count === state.ready.count && state.ready.markupHash &&
            markupDigest(state.markup) === state.ready.markupHash) {
          const handle = await retainGeneration(db, id, sha, state.ready.generation, state.markup);
          if (handle) return {handle};
        } else {
          await withBook(db, id, ['books'], 'readwrite', (tx, info) => {
            if (info.epoch !== epoch) return;
            const row = editions(info).find(r => r.generation === state.ready.generation);
            if (!row) return;
            row.damaged = true;
            if (info.ready?.generation === row.generation) delete info.ready;
            tx.objectStore('books').put(info, id);
          });
        }
        continue;
      }
      if (state.claimed) return state;
      if (state.stage.guard && await unusedGuard(state.stage.guard)) {
        await withBook(db, id, ALL, 'readwrite', (tx, info) => {
          if (info.epoch !== epoch || info.stage?.generation !== state.stage.generation) return;
          discard(tx, id, info.stage.generation); delete info.stage;
          tx.objectStore('books').put(info, id);
        });
      } else await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
  function requireStage(info, generation, epoch, writer) {
    if (info.epoch !== epoch || info.stage?.generation !== generation || !writer.alive())
      throw Error('書籍の保存状態が変更されました。本棚からもう一度開いてください');
  }

  async function prepare(id, sha, build) {
    checkBook(id); checkHash(sha);
    const generation = identifier(), writer = await guard();
    let db;
    try { db = await open(); }
    catch (error) { writer.close(); unusedGuard(writer.token); throw error; }
    const locks = globalThis.navigator?.locks;
    let newReader;
    try {
      const epoch = await withBook(db, id, ['books'], 'readwrite', (tx, info, done) => {
        if (!info.epoch) {
          info.epoch = generation; info.editions = [];
          tx.objectStore('books').put(info, id);
        }
        done(info.epoch);
      });
      const run = async () => {
        const state = await claim(db, id, sha, generation, epoch, writer);
        if (state.handle) return state.handle;
        let imageCount = 0;
        const writeImage = async (index, blob) => {
          checkIndex(index);
          if (index !== imageCount) throw Error('読書画像の番号が連続していません');
          if (!(blob instanceof Blob) || !blob.size) throw Error('読書画像が空です');
          await withBook(db, id, ['books', 'images'], 'readwrite', (tx, info) => {
            requireStage(info, generation, epoch, writer);
            tx.objectStore('images').add(blob, [id, generation, index]);
          });
          imageCount++;
        };
        const markup = await build(writeImage), markupHash = markupDigest(markup);
        if (!markupHash || !imageCount) throw Error('読書画面または画像を保存できません');
        newReader = await guard();
        await withBook(db, id, ALL, 'readwrite', (tx, info) => {
          requireStage(info, generation, epoch, writer);
          if (!newReader.alive()) throw lostReader();
          const ready = {sha, generation, count: imageCount, markupHash, readers: [newReader.token]};
          tx.objectStore('markup').put(markup, [id, generation]);
          info.editions = [...editions(info), ready]; info.ready = ready; delete info.stage;
          tx.objectStore('books').put(info, id);
        });
        if (!newReader.alive()) throw lostReader();
        const result = readerHandle(id, sha, generation, newReader, markup);
        newReader = null; return result;
      };
      const result = await (locks ? locks.request(NAME + '/' + id, run) : run());
      // Collection is best effort; its failure must not invalidate a committed book.
      await collect(id).catch(() => {});
      if (!readerGuards.get(result)?.alive()) { await result.release().catch(() => {}); throw lostReader(); }
      return result;
    } catch (error) {
      newReader?.close(); if (newReader) unusedGuard(newReader.token);
      await withBook(db, id, ALL, 'readwrite', (tx, info) => {
        let changed = false;
        const row = newReader && editions(info).find(r => r.generation === generation);
        if (row) { row.readers = (row.readers || []).filter(token => token !== newReader.token); changed = true; }
        if (info.stage?.generation === generation) {
          discard(tx, id, generation); delete info.stage; changed = true;
        }
        if (changed) tx.objectStore('books').put(info, id);
      }).catch(() => {});
      if (error?.name === 'QuotaExceededError') throw Error('読書画像を保存する空き容量が不足しています。端末の空き容量を増やしてから、もう一度開いてください');
      throw error;
    } finally { writer.close(); unusedGuard(writer.token); db.close(); }
  }

  async function remove(id) {
    checkBook(id);
    for (const reader of [...localReaders]) if (reader.id === id) reader.release().catch(() => {});
    for (const name of [NAME, LEGACY]) {
      const db = await open(name);
      try {
        const tokens = await withBook(db, id, ALL, 'readwrite', (tx, info, done) => {
          done([...editions(info).flatMap(row => row.readers || []), ...(info.stage?.guard ? [info.stage.guard] : [])]);
          tx.objectStore('books').delete(id);
          tx.objectStore('images').delete(prefixRange([id]));
          tx.objectStore('markup').delete(prefixRange([id]));
        });
        for (const token of tokens) unusedGuard(token);
      } finally { db.close(); }
    }
  }
  return {prepare, retain, getImage, collect, remove};
})();
