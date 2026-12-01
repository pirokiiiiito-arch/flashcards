/* Device-only, derived reader data. The admitted ZIP remains the source of truth. */
'use strict';
globalThis.LargeBookCache = (() => {
  const NAME = 'private-bookshelf-large-reader-v1';
  const ALL = ['books', 'markup', 'images'];
  const LEASE_MS = 120000;

  function open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, 1);
      req.onupgradeneeded = () => {
        for (const name of ALL) req.result.createObjectStore(name);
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
  function prefixRange(prefix) {
    return IDBKeyRange.bound(prefix, [...prefix, []], false, true);
  }

  // Issue all dependent requests in native IDB callbacks so the transaction
  // stays active on WebKit. Resolve writes only after the entire commit.
  function withBook(db, id, stores, mode, operation) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      let result, failure;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure || tx.error || Error('読書データの保存処理が中断されました'));
      const books = tx.objectStore('books'), read = books.get(id);
      read.onsuccess = () => {
        try {
          operation(tx, read.result || {}, value => { result = value; });
        } catch (e) {
          failure = e;
          tx.abort();
        }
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
      // Encode a surrogate pair in one chunk, as in the original UTF-8 HTML.
      const last = markup.charCodeAt(end - 1);
      if (end < markup.length && last >= 0xd800 && last <= 0xdbff) end--;
      hash.update(encoder.encode(markup.slice(offset, end)));
      offset = end;
    }
    return hash.hex();
  }

  async function getImage(id, sha, index) {
    checkBook(id); checkHash(sha); checkIndex(index);
    const db = await open();
    try {
      return await withBook(db, id, ['books', 'images'], 'readonly', (tx, info, done) => {
        done(null);
        if (info.ready?.sha !== sha) return;
        const req = tx.objectStore('images').get([id, info.ready.generation, index]);
        req.onsuccess = () => done(req.result || null);
      });
    } finally { db.close(); }
  }

  // A stage can outlive a tab reload. A Web Lock can be reclaimed immediately
  // after a crash. Older browsers use a lease renewed with each image write.
  async function claim(db, id, sha, generation, epoch, locked) {
    for (;;) {
      const result = await withBook(db, id, ALL, 'readwrite', (tx, info, done) => {
        if (info.epoch !== epoch) throw Error('この書籍の端末保存は取り消されました');
        if (info.stage && (locked || Date.now() - info.stage.touched >= LEASE_MS)) {
          discard(tx, id, info.stage.generation);
          delete info.stage;
          tx.objectStore('books').put(info, id);
        }
        if (info.ready?.sha === sha) {
          const candidate = {ready: info.ready};
          const req = tx.objectStore('markup').get([id, info.ready.generation]);
          req.onsuccess = () => { candidate.markup = req.result; };
          const count = tx.objectStore('images').count(prefixRange([id, info.ready.generation]));
          count.onsuccess = () => { candidate.count = count.result; };
          done(candidate);
          return;
        }
        if (info.stage) { done({wait: true}); return; }
        info.stage = {generation, touched: Date.now()};
        tx.objectStore('books').put(info, id);
        done({claimed: true});
      });
      if (result.ready) {
        if (result.count > 0 && result.count === result.ready.count && result.ready.markupHash &&
            markupDigest(result.markup) === result.ready.markupHash) return result;
        // Discard only the exact damaged derived generation. The archive can
        // rebuild it, while a newer generation in another tab stays intact.
        await withBook(db, id, ALL, 'readwrite', (tx, info) => {
          if (info.ready?.generation !== result.ready.generation) return;
          discard(tx, id, info.ready.generation);
          delete info.ready;
          tx.objectStore('books').put(info, id);
        });
        continue;
      }
      if (!result.wait) return result;
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }

  function requireStage(info, generation) {
    if (info.stage?.generation !== generation) throw Error('書籍の保存状態が変更されました。本棚からもう一度開いてください');
  }

  async function prepare(id, sha, build) {
    checkBook(id); checkHash(sha);
    const locks = globalThis.navigator?.locks;
    const generation = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
    const db = await open();
    try {
      // Register before waiting for another tab. Removing the book drops this
      // epoch and also invalidates queued producers that still hold its ZIP.
      const epoch = await withBook(db, id, ['books'], 'readwrite', (tx, info, done) => {
        if (!info.epoch) {
          info.epoch = generation;
          tx.objectStore('books').put(info, id);
        }
        done(info.epoch);
      });
      const run = async () => {
        const state = await claim(db, id, sha, generation, epoch, Boolean(locks));
        if (!state.claimed) {
          if (typeof state.markup !== 'string') throw Error('保存した読書画面が見つかりません');
          return {markup: state.markup, getImage: index => getImage(id, sha, index)};
        }

        let imageCount = 0;
        const writeImage = async (index, blob) => {
          checkIndex(index);
          if (index !== imageCount) throw Error('読書画像の番号が連続していません');
          if (!(blob instanceof Blob) || !blob.size) throw Error('読書画像が空です');
          await withBook(db, id, ['books', 'images'], 'readwrite', (tx, info) => {
            requireStage(info, generation);
            tx.objectStore('images').add(blob, [id, generation, index]);
            if (!locks) {
              info.stage.touched = Date.now();
              tx.objectStore('books').put(info, id);
            }
          });
          imageCount++;
        };
        const markup = await build(writeImage);
        const markupHash = markupDigest(markup);
        if (!markupHash || !imageCount) throw Error('読書画面または画像を保存できません');
        // The builder returns only after its structural and digest checks. An
        // aborted publication keeps the last verified edition readable.
        await withBook(db, id, ALL, 'readwrite', (tx, info) => {
          requireStage(info, generation);
          if (info.ready) discard(tx, id, info.ready.generation);
          tx.objectStore('markup').put(markup, [id, generation]);
          tx.objectStore('books').put({epoch, ready: {sha, generation, count: imageCount, markupHash}}, id);
        });
        return {markup, getImage: index => getImage(id, sha, index)};
      };
      return await (locks ? locks.request(NAME + '/' + id, run) : run());
    } catch (error) {
      // Never clear another writer's records after removal or lease takeover.
      await withBook(db, id, ALL, 'readwrite', (tx, info) => {
        if (info.stage?.generation !== generation) return;
        discard(tx, id, generation);
        delete info.stage;
        tx.objectStore('books').put(info, id);
      }).catch(() => {});
      if (error?.name === 'QuotaExceededError') throw Error('読書画像を保存する空き容量が不足しています。端末の空き容量を増やしてから、もう一度開いてください');
      throw error;
    } finally { db.close(); }
  }

  async function remove(id) {
    checkBook(id);
    const db = await open();
    try {
      await withBook(db, id, ALL, 'readwrite', tx => {
        tx.objectStore('books').delete(id);
        const range = prefixRange([id]);
        tx.objectStore('images').delete(range);
        tx.objectStore('markup').delete(range);
      });
    } finally { db.close(); }
  }
  return {prepare, getImage, remove};
})();
