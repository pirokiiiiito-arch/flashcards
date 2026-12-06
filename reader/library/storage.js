/* Private Bookshelf: user book bytes are stored only on this device. */
'use strict';
const LibraryDB = (() => {
  const DB = 'private-bookshelf-v1';
  const VERSION = 2;
  const rulesURL = new URL('./shelf-registration.mjs', document.currentScript.src).href;
  const draftsURL = new URL('./ocr-draft.mjs', rulesURL).href;
  const admittedReads = new WeakMap();
  async function authorizeFile(book, blob) {
    if (book.draftV1) {
      const drafts = await import(draftsURL);
      return drafts.admitDraftBlob(book, blob);
    }
    if (!book.parts?.length) {
      const saved = await getMeta(book.id).catch(()=>null);
      if (saved?.draftBook?.id === book.id && saved.size === blob.size) {
        const drafts = await import(draftsURL);
        try { return {...await drafts.admitDraftBlob(saved.draftBook, blob), draftBook:saved.draftBook}; }
        catch (_) { /* A file with this ID may also be an officially reviewed edition. */ }
      }
    }
    const policy = await import(rulesURL);
    return policy.admitBlob(book, blob, await policy.ledger(true));
  }
  async function catalogFilter(entries) {
    const policy = await import(rulesURL), admitted = [];
    let active;
    for (const book of entries) {
      let record;
      if (book.draftV1) {
        const drafts = await import(draftsURL);
        record = await drafts.admitDraftEntry(book);
      } else {
        active ||= await policy.ledger(true);
        record = await policy.admitEntry(book, active);
      }
      if (record) admitted.push({...book, registrationRoot:record.chunkRoot, registrationChannel:record.channel || 'existing',
        sourceProof:record.evidence?.sourceProof || null});
    }
    return admitted;
  }
  async function savedEditionState(meta,requireCurrent=false) {
    if(!meta?.id)return 'unknown';
    // Only the connected owner's Drive catalogue identifies the latest private edition.
    if(meta.draftBook)return 'unknown';
    try {
      const policy=await import(rulesURL);
      let registry;
      if(requireCurrent){
        // A previously cached ledger can identify an obsolete edition, but cannot confirm freshness.
        if(!navigator.onLine)return 'unknown';
        const url=new URL('../quality/shelf-registration.json?current=1',rulesURL);
        const response=await fetch(url,{cache:'no-store'});
        if(!response.ok)return 'unknown';
        registry=await policy.parseLedger(await response.json());
      }else{registry=await policy.ledger();}
      const records=registry.get(await policy.textHash(meta.id));
      if(!records?.length)return 'unknown';
      if(meta.registrationRoot){
        return records.some(row=>row.chunkRoot===meta.registrationRoot)?'current':'changed';
      }
      // Records saved before admission tracking have sizes but no verified root.
      return records.every(row=>row.bytes!==meta.size)?'changed':'unknown';
    } catch (_) {return 'unknown';}
  }
  const CHUNK = 4 * 1024 * 1024;
  const SAFE_ID = /^[a-zA-Z0-9_-]{1,90}$/;
  const GUARD_PREFIX = DB + '-writer-';
  const STORES = ['books', 'chunks', 'stages'];
  function checkId(id) { if (!SAFE_ID.test(id)) throw new Error('書籍IDが不正です'); return id; }
  function open() { return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, VERSION);
    let rejected = false;
    r.onupgradeneeded = event => {
      const db = r.result;
      if (!db.objectStoreNames.contains('books')) db.createObjectStore('books');
      if (!db.objectStoreNames.contains('chunks')) db.createObjectStore('chunks');
      if (!db.objectStoreNames.contains('stages')) db.createObjectStore('stages').createIndex('guard', 'guard', {unique: true});
      if (event.oldVersion && event.oldVersion < 2) {
        // An upgrade cannot run while any v1 writer still holds its connection.
        // Retain every committed generation and reclaim only unreferenced keys.
        const tx = r.transaction, books = tx.objectStore('books').getAll();
        books.onsuccess = () => {
          const kept = new Set(books.result.map(book => book.id + '|' + book.generation));
          const chunks = tx.objectStore('chunks'), scan = chunks.openKeyCursor();
          scan.onsuccess = () => {
            const cursor = scan.result;
            if (!cursor) return;
            const match = typeof cursor.key === 'string' && cursor.key.match(/^([a-zA-Z0-9_-]{1,90})\|([^|]+)\|[0-9]{6}$/);
            if (match && !kept.has(match[1] + '|' + match[2])) chunks.delete(cursor.key);
            cursor.continue();
          };
        };
      }
    };
    r.onsuccess = () => {
      if (rejected) { r.result.close(); return; }
      r.result.onversionchange = () => r.result.close();
      resolve(r.result);
    };
    r.onerror = () => reject(r.error || new Error('端末の保存領域を開けません'));
    r.onblocked = () => {
      rejected = true;
      reject(new Error('同じ本棚を開いている別のタブを閉じてください'));
    };
  }); }
  async function storeGet(db, store, key) { return new Promise((resolve, reject) => {
    const req = db.transaction(store, 'readonly').objectStore(store).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  }); }
  function chunkKey(id, generation, index) {
    return `${checkId(id)}|${generation}|${String(index).padStart(6, '0')}`;
  }
  async function getMeta(id) { const db = await open(); try { return await storeGet(db, 'books', checkId(id)); } finally { db.close(); } }
  async function listMeta() { await collectGarbage(); const db = await open(); try { return await new Promise((resolve, reject) => {
    const r = db.transaction('books', 'readonly').objectStore('books').getAll();
    r.onsuccess = () => resolve(r.result || []); r.onerror = () => reject(r.error);
  }); } finally { db.close(); } }
  function generationRange(id, generation) {
    const prefix=checkId(id)+'|'+generation+'|';
    return IDBKeyRange.bound(prefix,prefix+'\uffff');
  }
  function generationBlob(chunks,meta) {
    return new Promise((resolve,reject)=>{
      const req=chunks.getAll(generationRange(meta.id,meta.generation));
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        if(req.result.length!==meta.count || req.result.some(piece=>!(piece instanceof Blob))){
          reject(new Error('保存中の書籍が一部欠落しています'));return;
        }
        const blob=new Blob(req.result,{type:'application/zip'});
        if(blob.size!==meta.size){reject(new Error('保存中の書籍のサイズが一致しません'));return;}
        resolve(blob);
      };
    });
  }
  // A native Blob assembled from every saved chunk can terminate WebKit's
  // content process before the ZIP parser even reads its first header.
  const LARGE_ARCHIVE = 850 * 1024 * 1024;
  const MATERIALIZE_LIMIT = 211000000; // Largest buffered member accepted by ZipBook.
  const STREAM_BLOCK = 65536;
  const missingChunk = () => new Error('保存した書籍の一部を読み込めません。本棚から書籍を開き直してください');
  async function storedChunk(db, meta, index) {
    const blob = await storeGet(db, 'chunks', chunkKey(meta.id, meta.generation, index));
    if (!(blob instanceof Blob) || !blob.size || blob.size > CHUNK) throw missingChunk();
    return blob;
  }
  async function chunkLayout(db, meta) {
    if (!Number.isInteger(meta.count) || meta.count < 1 || meta.count > 100000 ||
        !Number.isSafeInteger(meta.size) || meta.size <= 0 || meta.size > meta.count * CHUNK) throw missingChunk();
    const count = await new Promise((resolve, reject) => {
      const req = db.transaction('chunks').objectStore('chunks').count(generationRange(meta.id, meta.generation));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (count !== meta.count) throw missingChunk();
    if (meta.chunkEnds) {
      const ends = meta.chunkEnds;
      if (!Array.isArray(ends) || ends.length !== count || ends[count - 1] !== meta.size ||
          !ends.every((n, i) => Number.isSafeInteger(n) && n > (ends[i - 1] || 0) && n - (ends[i - 1] || 0) <= CHUNK)) throw missingChunk();
      return ends;
    }
    // All earlier chunks must be full when the last one accounts for the
    // entire size difference. This includes older 32 MiB-split PC archives.
    const tail = await storedChunk(db, meta, count - 1);
    if (tail.size === meta.size - (count - 1) * CHUNK) {
      return Array.from({length: count}, (_, i) => Math.min(meta.size, (i + 1) * CHUNK));
    }
    // Older Drive downloads could flush short chunks between parts. Determine
    // their exact ends once, reading one Blob handle at a time, never its bytes.
    const ends = [];
    let total = 0;
    for (let i = 0; i < count; i++) {
      total += (i === count - 1 ? tail : await storedChunk(db, meta, i)).size;
      ends.push(total);
    }
    if (total !== meta.size) throw missingChunk();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('books', 'readwrite'), books = tx.objectStore('books'), req = books.get(meta.id);
      req.onsuccess = () => {
        if (req.result?.generation === meta.generation && !req.result.chunkEnds) books.put({...req.result, chunkEnds: ends}, meta.id);
      };
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    }).catch(() => {}); // The index is optional for already admitted archives.
    return ends;
  }
  async function largeArchive(db, meta) {
    const ends = (await chunkLayout(db, meta)).slice();
    const version = {id: meta.id, generation: meta.generation};
    let lastIndex = -1, lastBlob;
    function locate(position) {
      let lo = 0, hi = ends.length;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (position < ends[mid]) hi = mid;
        else lo = mid + 1;
      }
      return lo;
    }
    async function piece(index) {
      if (lastIndex === index) return lastBlob;
      const connection = await open();
      try {
        const data = await storedChunk(connection, version, index);
        if (data.size !== ends[index] - (ends[index - 1] || 0)) throw missingChunk();
        lastIndex = index;
        lastBlob = data;
        return data;
      } finally { connection.close(); }
    }
    async function* pieces(start, end) {
      for (let index = locate(start); start < end; index++) {
        const blob = await piece(index), base = ends[index - 1] || 0, stop = Math.min(ends[index], end);
        yield blob.slice(start - base, stop - base);
        start = stop;
      }
    }
    function bound(value, fallback, length) {
      if (value === undefined) return fallback;
      const number = Math.trunc(Number(value)) || 0;
      return number < 0 ? Math.max(0, length + number) : Math.min(length, number);
    }
    function view(start, end, type) {
      const size = end - start;
      function checkBuffered() {
        if (size > MATERIALIZE_LIMIT) throw Error('大きな書籍データは分割して読み込んでください');
      }
      return Object.freeze({
        size, type,
        slice(from, to, mime = '') {
          const left = bound(from, 0, size), right = bound(to, size, size);
          return view(start + left, start + Math.max(left, right), mime);
        },
        async toBlob() {
          checkBuffered();
          const parts = [];
          for await (const part of pieces(start, end)) parts.push(part);
          return new Blob(parts, {type});
        },
        async arrayBuffer() {
          checkBuffered();
          let out, offset = 0;
          for await (const part of pieces(start, end)) {
            const bytes = await part.arrayBuffer();
            if (bytes.byteLength === size) return bytes;
            out ||= new Uint8Array(size);
            out.set(new Uint8Array(bytes), offset);
            offset += bytes.byteLength;
          }
          return out?.buffer || new ArrayBuffer(0);
        },
        stream() {
          const iterator = pieces(start, end);
          let pending, at = 0, stopped = false;
          return new ReadableStream({
            async pull(controller) {
              if (!pending) {
                const next = await iterator.next();
                if (stopped) return;
                if (next.done) { controller.close(); return; }
                const buffer = await next.value.arrayBuffer();
                if (stopped) return;
                pending = new Uint8Array(buffer);
                at = 0;
              }
              const next = Math.min(pending.length, at + STREAM_BLOCK);
              controller.enqueue(pending.subarray(at, next));
              at = next;
              if (at === pending.length) pending = null;
            },
            cancel() { stopped = true; pending = null; return iterator.return(); }
          }, {highWaterMark: 0});
        }
      });
    }
    return view(0, meta.size, 'application/zip');
  }
  const stageKey = stage => checkId(stage.id) + '|' + stage.generation;
  const validGuard = name => typeof name === 'string' && name.startsWith(GUARD_PREFIX) && /^g[0-9a-f]{32}$/.test(name.slice(GUARD_PREFIX.length));
  const validStage = stage => stage && SAFE_ID.test(stage.id) && /^g[0-9a-f]{32}$/.test(stage.generation) && stage.guard === GUARD_PREFIX + stage.generation;
  const endedWriter = () => new Error('保存処理は終了しています。書籍をもう一度保存してください');

  function transaction(db, stores, work, settled = null) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, 'readwrite');
      let value, failure;
      const fail = error => { failure = error; try { tx.abort(); } catch (_) {} };
      const on = (request, action) => {
        request.onsuccess = () => { try { action(request.result); } catch (error) { fail(error); } };
      };
      tx.oncomplete = () => { settled?.(true); resolve(value); };
      // Wait for the abort event so rollback is finished before the caller retries.
      tx.onabort = () => { settled?.(false); reject(failure || tx.error || new Error('端末保存に失敗しました')); };
      try { work(tx, on, result => { value = result; }); } catch (error) { fail(error); }
    });
  }

  async function writerGuard() {
    const random = crypto.getRandomValues(new Uint8Array(16));
    const generation = 'g' + Array.from(random, n => n.toString(16).padStart(2, '0')).join('');
    const name = GUARD_PREFIX + generation;
    const connection = await new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      let fresh = false;
      request.onupgradeneeded = () => { fresh = true; request.result.createObjectStore('owner'); };
      request.onsuccess = () => {
        if (!fresh) { request.result.close(); reject(new Error('保存処理の識別子が重複しました')); return; }
        resolve(request.result);
      };
      request.onerror = () => reject(request.error || new Error('保存処理を開始できません'));
    });
    let alive = true;
    connection.onclose = () => { alive = false; };
    // A frozen/background tab remains protected without timers or heartbeats.
    // Every writer uses a new name; a blocked delete never delays a new writer.
    connection.onversionchange = () => {};
    return {name, generation,
      assert() {
        if (!alive) throw endedWriter();
        // Detect a forced close even before its asynchronous close event arrives.
        try { connection.transaction('owner', 'readonly'); } catch (_) { alive = false; throw endedWriter(); }
      },
      close() { alive = false; connection.close(); }
    };
  }

  async function reclaimGuard(name) {
    const db = await open();
    try {
      return await transaction(db, STORES, (tx, on, result) => {
        const stages = tx.objectStore('stages');
        result(0);
        on(stages.index('guard').get(name), stage => {
          if (!validStage(stage) || stage.guard !== name) return;
          on(tx.objectStore('books').get(stage.id), current => {
            // A blocked delete can succeed long after the original GC pass.
            // Recheck the latest committed generation inside this transaction.
            if (current?.generation !== stage.generation)
              tx.objectStore('chunks').delete(generationRange(stage.id, stage.generation));
            stages.delete(stageKey(stage));
            result(1);
          });
        });
      });
    } finally { db.close(); }
  }

  const guardProbes = new Map();
  function probeGuard(name, waitForCleanup = false) {
    let probe = guardProbes.get(name);
    if (!probe) {
      let report, finish;
      probe = {observed:new Promise(resolve => { report = resolve; }),
               completed:new Promise(resolve => { finish = resolve; })};
      guardProbes.set(name, probe);
      // This timeout releases only the collector, never the writer or its bytes.
      // deleteDatabase cannot succeed until every guard connection has closed.
      const timer = setTimeout(() => report(null), 250);
      const done = result => {
        clearTimeout(timer); guardProbes.delete(name); report(result); finish(result);
      };
      try {
        const request = indexedDB.deleteDatabase(name);
        request.onblocked = () => { clearTimeout(timer); report(null); };
        request.onerror = () => done(null);
        request.onsuccess = () => {
          clearTimeout(timer);
          reclaimGuard(name).then(done, () => done(null));
        };
      } catch (_) { done(null); }
    }
    return waitForCleanup ? probe.completed : probe.observed;
  }

  let collection;
  function collectGarbage() {
    if (collection) return collection;
    collection = (async () => {
      const db = await open();
      let stages;
      try {
        stages = await new Promise((resolve, reject) => {
          const request = db.transaction('stages', 'readonly').objectStore('stages').getAll();
          request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
        });
      } finally { db.close(); }
      const names = new Set(stages.filter(validStage).map(stage => stage.guard));
      // Also remove empty guards left by termination before a stage was recorded.
      if (indexedDB.databases) {
        try { for (const item of await indexedDB.databases()) if (validGuard(item.name)) names.add(item.name); } catch (_) {}
      }
      const results = await Promise.all(Array.from(names, name => probeGuard(name)));
      return {checked: names.size, reclaimed: results.reduce((sum, n) => sum + (n || 0), 0), pending: results.filter(n => n === null).length};
    })().finally(() => { collection = null; });
    return collection;
  }

  function checkStage(current, stage, count, size) {
    if (!validStage(current) || current.guard !== stage.guard || current.state !== 'writing' || current.count !== count || current.size !== size)
      throw endedWriter();
  }

  async function newWriter(book) {
    checkId(book.id);
    await collectGarbage();
    const guard = await writerGuard();
    const generation = guard.generation;
    const stage = {id:book.id, generation, guard:guard.name, state:'writing', count:0, size:0, created:Date.now()};
    let db, original;
    try {
      db = await open(); guard.assert();
      original = await transaction(db, STORES, (tx, on, result) => {
        on(tx.objectStore('books').get(book.id), saved => {
          tx.objectStore('stages').add(stage, stageKey(stage)); result(saved);
        });
      });
      guard.assert();
    } catch (error) {
      db?.close(); guard.close(); await probeGuard(guard.name, true); throw error;
    }
    let count = 0, total = 0, active = true, closing = false, abortRequested = false, queue = Promise.resolve();
    let commitTransaction = null;
    const chunkEnds = [];
    const serial = work => { const task = queue.then(work); queue = task.catch(() => {}); return task; };
    const check = () => { if (!active || abortRequested) throw endedWriter(); guard.assert(); };
    return {
      write(blob) {
        if (closing) return Promise.reject(endedWriter());
        return serial(async () => {
          check();
          if (!(blob instanceof Blob) || blob.size < 1 || blob.size > CHUNK) throw new Error('チャンクのサイズが不正です');
          await transaction(db, ['stages', 'chunks'], (tx, on) => {
            on(tx.objectStore('stages').get(stageKey(stage)), current => {
              check();
              checkStage(current, stage, count, total);
              tx.objectStore('chunks').add(blob, chunkKey(book.id, generation, count));
              tx.objectStore('stages').put({...current, count:count + 1, size:total + blob.size}, stageKey(stage));
            });
          });
          count++; total += blob.size; chunkEnds.push(total);
        });
      },
      commit(expectedSize = null, validate = null) {
        if (closing) return Promise.reject(endedWriter());
        closing = true;
        return serial(async () => {
          try {
            check();
            if (!count || (expectedSize != null && total !== expectedSize)) throw new Error('書籍の保存サイズが一致しません');
            const meta = {id:book.id, title:String(book.title||book.id), subtitle:String(book.subtitle||''), scans:Number(book.scans)||null,
              generation, count, size:total, date:Date.now(), format:'unified-zip-v1'};
            if (meta.size > LARGE_ARCHIVE) meta.chunkEnds = chunkEnds;
            const blob = meta.chunkEnds ? await largeArchive(db, meta) :
              await generationBlob(db.transaction('chunks','readonly').objectStore('chunks'),meta);
            const admission = await authorizeFile(book, blob);
            if (validate) await validate(blob);
            check();
            meta.registrationRoot = admission.chunkRoot;
            if (admission.channel === 'auto-ocr') {
              const source = book.draftV1 ? book : admission.draftBook;
              meta.draftBook = {id:source.id,title:source.title,status:source.status,subtitle:source.subtitle,
                scans:source.scans,totalBytes:source.totalBytes,format:source.format,
                parts:source.parts.map(p=>({id:p.id,size:p.size})),draftV1:source.draftV1};
              meta.title=source.title;meta.subtitle=source.subtitle;meta.scans=source.scans;
            }
            await transaction(db, STORES, (tx, on) => {
              commitTransaction = tx;
              on(tx.objectStore('stages').get(stageKey(stage)), current => {
                check();
                checkStage(current, stage, count, total);
                const books = tx.objectStore('books');
                on(books.get(book.id), old => {
                  check();
                  if (old?.generation !== original?.generation && old?.registrationRoot !== meta.registrationRoot)
                    throw new Error('修正版を保存できません。別のタブで書籍が更新されました');
                  books.put(meta, book.id);
                  if (old?.generation && old.generation !== generation)
                    tx.objectStore('chunks').delete(generationRange(book.id, old.generation));
                  tx.objectStore('stages').delete(stageKey(stage));
                });
              });
            }, committed => {
              commitTransaction = null;
              // IDB complete is the publication boundary, before any later abort.
              if (committed) active = false;
            });
            db.close(); guard.close(); await probeGuard(guard.name, true);
            return meta;
          } finally { if (active) closing = false; }
        });
      },
      abort() {
        if (active) {
          abortRequested = true;
          closing = true;
          // Request success is not transaction completion. Roll back even when
          // books.put succeeded but the final atomic transaction is still live.
          try { commitTransaction?.abort(); } catch (_) { /* Already finished; its event settles the result. */ }
        }
        return serial(async () => {
          if (!active) return;
          active = false; db.close(); guard.close();
          // The persistent stage still makes this recoverable if cleanup fails.
          await probeGuard(guard.name, true);
        });
      },
      get size() { return total; }, get chunks() { return count; }
    };
  }
  async function removeBook(id) {
    checkId(id);
    if (!globalThis.LargeBookCache) await import(new URL('./large-book-cache.js', rulesURL).href);
    await globalThis.LargeBookCache.remove(id);
    const db = await open();
    let removed;
    try {
      removed = await transaction(db, STORES, (tx, on, result) => {
        const books = tx.objectStore('books'), stages = tx.objectStore('stages');
        on(books.get(id), old => {
          result(Boolean(old)); books.delete(id);
          if (old?.generation) tx.objectStore('chunks').delete(generationRange(id, old.generation));
        });
        const prefix = id + '|';
        on(stages.getAll(IDBKeyRange.bound(prefix, prefix + '\uffff')), pending => {
          for (const stage of pending) {
            if (!validStage(stage) || stage.id !== id) continue;
            // Fence even a suspended writer. It cannot recreate the deleted book.
            stages.put({...stage, state:'cancelled'}, stageKey(stage));
            tx.objectStore('chunks').delete(generationRange(id, stage.generation));
          }
        });
      });
    } finally { db.close(); }
    await collectGarbage();
    return removed;
  }
  async function readBlob(id) {
    await collectGarbage();
    const db=await open();
    try{
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction(['books','chunks'],'readonly');
        const req=tx.objectStore('books').get(checkId(id));
        req.onerror=()=>reject(req.error);
        req.onsuccess=()=>{
          const meta=req.result;
          if(!meta){resolve(null);return;}
          if(!Number.isInteger(meta.count)||meta.count<1||meta.count>100000){reject(new Error('書籍の保存情報が不正です'));return;}
          if (meta.size > LARGE_ARCHIVE) { resolve({meta}); return; }
          generationBlob(tx.objectStore('chunks'),meta).then(blob=>resolve({blob,meta}),reject);
        };
      }).then(async saved=>{
        if (saved && !saved.blob) saved.blob = await largeArchive(db, saved.meta);
        if(saved?.meta.draftBook){
          const draft=saved.meta.draftBook;
          const admitted=await (await import(draftsURL)).admitDraftEntry(draft);
          if(!admitted || draft.id!==id || admitted.chunkRoot!==saved.meta.registrationRoot || admitted.bytes!==saved.blob.size)
            throw new Error('端末に保存した自動校正版の情報を確認できません。');
        }
        if(saved?.meta.registrationRoot)admittedReads.set(saved.blob,id);
        return saved;
      });
    }finally{db.close();}
  }
  async function saveBlob(book, blob, onProgress) {
    const writer=await newWriter(book);
    try {
      for (let i = 0; i < blob.size; i += CHUNK) {
        const end = Math.min(i + CHUNK, blob.size), part = blob.slice(i, end);
        await writer.write(part.toBlob ? await part.toBlob() : part);
        onProgress?.(end, blob.size);
      }
      return await writer.commit(blob.size);
    }catch(e){await writer.abort();throw e;}
  }
  async function legacyWh1() {
    // Prior 274-scan reader used a different DB name. Preserve any book already saved there.
    const db=await new Promise((resolve,reject)=>{
      const r=indexedDB.open('wh1-unified-book');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
    });
    try {
      if(!db.objectStoreNames.contains('archive'))return null;
      const meta=await storeGet(db,'archive','active-v2');
      if(meta?.type==='chunks-v2'){
        if(!db.objectStoreNames.contains('chunks')||!Number.isInteger(meta.count)||meta.count<1||meta.count>400)throw new Error('従来の書籍保存情報が不正です');
        const chunks=[];let total=0;
        for(let i=0;i<meta.count;i++){
          const b=await storeGet(db,'chunks',`${meta.generation||'book'}:${i}`);
          if(!(b instanceof Blob))throw new Error('従来の保存書籍が一部欠落しています');
          chunks.push(b);total+=b.size;
        }
        if(total!==meta.size)throw new Error('従来の保存書籍のサイズが一致しません');
        return {blob:new Blob(chunks,{type:'application/zip'}),meta:{id:'wh1',title:'世界の歴史1',size:total,legacy:true}};
      }
      const old=await storeGet(db,'archive','full');
      return old?.blob instanceof Blob?{blob:old.blob,meta:{id:'wh1',title:'世界の歴史1',size:old.blob.size,legacy:true}}:null;
    } finally { db.close(); }
  }
  async function hasBook(id) {
    try {
      if(await getMeta(id))return true;
      if(id!=='wh1')return false;
      const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('wh1-unified-book');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
      try {if(!db.objectStoreNames.contains('archive'))return false;
        const m=await storeGet(db,'archive','active-v2');
        if(m?.type==='chunks-v2')return true;
        const old=await storeGet(db,'archive','full');return old?.blob instanceof Blob;
      }finally{db.close();}
    }catch(_){return false;}
  }
  async function findBlob(id) {
    const cached=await readBlob(id);if(cached || id!=='wh1')return cached;
    const legacy=await legacyWh1();if(legacy){await authorizeFile({id},legacy.blob);admittedReads.set(legacy.blob,id);}
    return legacy;
  }
  return {CHUNK,authorizeFile,catalogFilter,savedEditionState,isRegisteredRead:(id,blob)=>admittedReads.get(blob)===id,getMeta,listMeta,newWriter,readBlob,findBlob,legacyWh1,hasBook,removeBook,saveBlob,collectGarbage};
})();
