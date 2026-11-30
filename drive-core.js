/* Private Drive appData sync. Immutable journals avoid cross-device overwrite races. */
(function (root) {
  'use strict';
  const SCHEMA = 'flashcards-drive-journal-v3';
  const CLIENT_KEY = 'flashcards_gdrive_client_id_v1';
  const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
  const API = 'https://www.googleapis.com/drive/v3/';
  const wordSyncLock = 'flashcards-drive-sync-word-v1';
  const clone = x => structuredClone(x);
  const stable = x => x === undefined ? 'null' : JSON.stringify(x, function (k, v) {
    return v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(n => [n, v[n]])) : v;
  });
  const uuid = () => root.crypto.randomUUID ? root.crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
  async function digest(value) {
    const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(n => n.toString(16).padStart(2, '0')).join('');
  }
  function heads(events) {
    const groups = new Map(), superseded = new Set();
    for (const e of Object.values(events)) {
      if (!e || typeof e.key !== 'string' || typeof e.id !== 'string' || !Array.isArray(e.parents)) throw new Error('同期履歴の形式が不正です。');
      for (const p of e.parents) superseded.add(p);
      if (!groups.has(e.key)) groups.set(e.key, []);
      groups.get(e.key).push(e);
    }
    const result = new Map();
    for (const [key, list] of groups) result.set(key, list.filter(e => !superseded.has(e.id)));
    return result;
  }
  function winner(list) {
    return [...list].sort((a, b) => Number(!!(a.deleted || a.value?.deleted)) - Number(!!(b.deleted || b.value?.deleted)) || (Number(a.clock) - Number(b.clock)) || a.id.localeCompare(b.id)).pop();
  }
  function materialize(events) {
    const data = {}, deleted = {}, conflicts = [];
    for (const [key, list] of heads(events)) {
      const e = winner(list); if (!e) continue;
      if (e.deleted) deleted[key] = e; else data[key] = clone(e.value);
      if (list.length > 1 && new Set(list.map(x => stable([x.deleted, x.value]))).size > 1)
        conflicts.push({ key, chosen: e.id, versions: clone(list) });
    }
    return { data, deleted, conflicts };
  }
  // Recover only the wire representation of the same word-image event. This
  // never treats changed text, metadata, ancestry, or a different image as equal.
  function wordImageEventEquivalent(localEvent, remoteEvent) {
    if (!localEvent || !remoteEvent || typeof localEvent.key !== 'string' || !localEvent.key.startsWith('card:')
        || localEvent.deleted || remoteEvent.deleted) return false;
    if (stable(localEvent) === stable(remoteEvent)) return true;
    const before = localEvent.value?.images, after = remoteEvent.value?.images;
    if (!Array.isArray(before) || !Array.isArray(after) || before.length !== after.length) return false;
    const converted = clone(localEvent);
    for (let index = 0; index < before.length; index++) {
      const a = before[index], b = after[index];
      if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
      if (a.ref === b.ref) continue;
      const local = typeof a.ref === 'string' && a.ref.match(/^local:([a-f0-9]{64})$/);
      const remote = typeof b.ref === 'string' && b.ref.match(/^gdrive:([A-Za-z0-9_-]{1,256}):([a-f0-9]{64})$/);
      if (!local || !remote || local[1] !== remote[2]) return false;
      converted.value.images[index].ref = b.ref;
    }
    return stable(converted) === stable(remoteEvent);
  }
  function storageFailure(code) {
    const error = new Error(code === 'drive_storage_blocked'
      ? '端末の保存先がほかの処理で使用中です。単語・画像・送信待ちを保持して再試行します。'
      : '端末の保存先からの応答が時間内に返りませんでした。単語・画像・送信待ちを保持して再試行します。');
    error.code = code; return error;
  }
  function openDB(timeoutMs = 0) {
    return new Promise((resolve, reject) => {
      let req, settled = false, timer;
      const finish = (error, db) => {
        if (settled) { db?.close(); return; }
        settled = true; clearTimeout(timer);
        if (error) {
          try { req?.transaction?.abort(); } catch (_) {}
          try { req?.result?.close(); } catch (_) {}
          reject(error);
        } else resolve(db);
      };
      if (timeoutMs) timer = setTimeout(() => finish(storageFailure('drive_storage_timeout')), timeoutMs);
      try { req = indexedDB.open('flashcards_drive_cache_v3', 1); }
      catch (error) { finish(error); return; }
      req.onupgradeneeded = () => {
        if (settled) { try { req.transaction?.abort(); } catch (_) {} req.result.close(); return; }
        try {
          if (!req.result.objectStoreNames.contains('states')) req.result.createObjectStore('states');
          if (!req.result.objectStoreNames.contains('blobs')) req.result.createObjectStore('blobs');
        } catch (error) { finish(error); }
      };
      req.onsuccess = () => {
        if (!settled) req.result.onversionchange = () => req.result.close();
        finish(null, req.result);
      };
      req.onerror = () => finish(req.error || new Error('端末の保存先を開けません。'));
      if (timeoutMs) req.onblocked = () => finish(storageFailure('drive_storage_blocked'));
    });
  }
  async function dbAction(store, mode, fn, timeoutMs = 0) {
    const db = await openDB(timeoutMs);
    try { return await new Promise((resolve, reject) => {
      let tx, req, timer, settled = false;
      const finish = error => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        if (error) reject(error); else resolve(req?.result);
      };
      try {
        tx = db.transaction(store, mode);
        tx.oncomplete = () => finish();
        tx.onerror = tx.onabort = () => finish(tx.error || new Error('端末キャッシュを保存できません。'));
        if (timeoutMs) timer = setTimeout(() => {
          finish(storageFailure('drive_storage_timeout'));
          // Abort the actual transaction; never leave a timed-out write running
          // behind the next attempt. Its later callbacks cannot acknowledge it.
          try { tx.abort(); } catch (_) {} db.close();
        }, timeoutMs);
        req = fn(tx.objectStore(store));
      } catch (error) { finish(error); try { tx?.abort(); } catch (_) {} }
    }); } finally { db.close(); }
  }
  function install(cfg) {
    const verifyUploads = cfg.verifyUploads === true && cfg.namespace === 'word-flashcards';
    const storageTimeoutMs = Number.isFinite(Number(cfg.storageTimeoutMs)) && Number(cfg.storageTimeoutMs) > 0 ? Number(cfg.storageTimeoutMs) : 0;
    const cache = { get: (store, key) => dbAction(store, 'readonly', s => s.get(key), storageTimeoutMs), put: (store, key, val) => dbAction(store, 'readwrite', s => s.put(val, key), storageTimeoutMs) };
    let token = '', expires = 0, authVersion = 0, tokenClient, gisPromise, running, timer, expiryTimer, applying = false, generation = 0, lastFocus = 0, state;
    let captureQueue = Promise.resolve(), blobQueue = Promise.resolve(), authRecovery = null;
    let status = '未接続', detail = '', stateWrite = Promise.resolve();
    let progress = { stage: 'idle', startedAt: null, stepStartedAt: null, completed: null, total: null }, lastError = null, lastSuccessAt = null;
    function step(stage, completed = null, total = null) {
      progress = { ...progress, stage, stepStartedAt: stage === progress.stage ? progress.stepStartedAt : Date.now(), completed, total };
    }
    const stateKey = cfg.namespace;
    const deviceKey = 'flashcards_drive_device_v3';
    let device = localStorage.getItem(deviceKey);
    if (!device) { device = uuid(); localStorage.setItem(deviceKey, device); }
    let localSnapshot = {};
    let readyPromise;
    function ensureReady() {
      if (!readyPromise) readyPromise = (async () => {
        await cfg.ready;
        state = await cache.get('states', stateKey) || { events: {}, pending: [], seen: {}, imports: {}, account: '', clock: 0, initialized: false };
        localSnapshot = await cfg.read();
        // Saved local changes made while offline must be compared to the last applied state.
        if (state.initialized) localSnapshot = state.snapshot || localSnapshot;
        await capture();
      })().catch(error => { readyPromise = null; throw error; });
      return readyPromise;
    }
    const initialReady = ensureReady();
    function persist() {
      const copy = clone(state);
      stateWrite = stateWrite.catch(() => {}).then(() => cache.put('states', stateKey, copy));
      return stateWrite;
    }
    function setStatus(text, message = '') {
      status = text; detail = message; button.textContent = 'Google Drive同期：' + text;
      messageEl.textContent = message || text; messageEl.dataset.state = text;
      cfg.onStatus?.(text, message);
    }
    function error(e) {
      // A response from an older connection must not undo a newer connection's state.
      if (e.authVersion !== undefined && e.authVersion !== authVersion) return;
      lastError = { message: String(e.message || e), code: typeof e.code === 'string' ? e.code : '', at: Date.now() };
      setStatus(e.auth ? '未接続' : '同期エラー', e.message || String(e));
    }
    function authError(message, version = authVersion) {
      const e = new Error(message); e.auth = true; e.authVersion = version; return e;
    }
    function valid() { return !!token && Date.now() < expires - 30000; }
    function canRenewAutomatically() {
      const auth = root.PersistentDriveAuth;
      return cfg.autoRecoverAuth === true && typeof auth?.getToken === 'function' && !auth.required?.();
    }
    function renewExpiredConnection() {
      if (!canRenewAutomatically() || authRecovery) return;
      const connection = authVersion, auth = root.PersistentDriveAuth;
      // Never wait for sync here: a token callback can itself be waiting for the
      // current sync to finish. The broker deduplicates requests and owns backoff.
      authRecovery = Promise.resolve().then(() => auth.getToken()).catch(() => {
        if (connection !== authVersion || valid() || !auth.required?.()) return;
        const state = auth.state?.();
        setStatus('未接続', auth.message?.(state?.reason || state?.phase) || 'Googleへの接続が必要です。画面の「接続する」から確認してください。端末の変更は保持しています。');
      }).finally(() => { authRecovery = null; });
    }
    function expire(renew = true) {
      token = ''; expires = 0;
      const automatic = canRenewAutomatically();
      setStatus('未接続', automatic
        ? 'Googleへの接続を自動更新しています。接続が戻ると同期と画像の読み込みを再開します。端末の変更は保持しています。'
        : '認証期限が切れました。「接続して同期」で再接続してください。端末の変更は保持しています。');
      if (automatic && renew) renewExpiredConnection();
    }
    async function fetchResponse(url, options) {
      const timeoutMs = Number(cfg.requestTimeoutMs);
      if (!(timeoutMs > 0) || !Number.isFinite(timeoutMs)) return fetch(url, options);
      const controller = new AbortController(), external = options.signal;
      let timeout, onAbort;
      const interrupted = new Promise((resolve, reject) => {
        const stop = e => { reject(e); controller.abort(e); };
        timeout = setTimeout(() => {
          const e = new Error('Driveへの通信が時間内に完了しませんでした。通信が戻ると再試行します。');
          e.code = 'drive_request_timeout'; stop(e);
        }, timeoutMs);
        if (external) {
          onAbort = () => stop(external.reason || new Error('Driveへの通信が中断されました。'));
          external.addEventListener('abort', onAbort, { once: true });
          if (external.aborted) onAbort();
        }
      });
      try {
        return await Promise.race([interrupted, (async () => {
          const response = await fetch(url, { ...options, signal: controller.signal });
          // A rejected token can be renewed immediately, even if its error body stalls.
          if (response.status === 401) { controller.abort(); return response; }
          const bytes = await response.arrayBuffer();
          return new Response(response.body === null ? null : bytes, { status: response.status, statusText: response.statusText, headers: response.headers });
        })()]);
      } finally {
        clearTimeout(timeout);
        if (onAbort) external.removeEventListener('abort', onAbort);
      }
    }
    async function request(url, options = {}) {
      const requestToken = token, requestVersion = authVersion;
      if (!valid()) { expire(); throw authError(detail, requestVersion); }
      const headers = new Headers(options.headers); headers.set('Authorization', 'Bearer ' + requestToken);
      const response = await fetchResponse(url, { ...options, headers, cache: 'no-store' });
      if (response.status === 401) {
        const e = authError('認証期限が切れました。接続を更新してから再試行します。端末の変更は保持しています。', requestVersion);
        if (requestToken === token && requestVersion === authVersion) {
          expire(false);
          // The broker owns retry/backoff and the authentication prompt. Do not
          // wait here: its token callback must be able to restart this sync.
          Promise.resolve().then(() => root.PersistentDriveAuth?.invalidateAccess?.(requestToken)).catch(() => {});
        }
        throw e;
      }
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        const e = new Error(body.error?.message || 'Drive APIエラー ' + response.status); e.status = response.status; throw e;
      }
      return response;
    }
    async function list(query) {
      const files = []; let next = '';
      do {
        const p = new URLSearchParams({ spaces: 'appDataFolder', q: query + ' and trashed=false', pageSize: '1000', fields: 'nextPageToken,files(id,name,md5Checksum,sha256Checksum,size,mimeType,appProperties)' });
        if (next) p.set('pageToken', next);
        const page = await (await request(API + 'files?' + p)).json(); files.push(...(page.files || [])); next = page.nextPageToken || '';
      } while (next);
      return files;
    }
    async function create(name, data, properties) {
      const boundary = 'cards_' + uuid().replaceAll('-', '');
      const metadata = { name, parents: ['appDataFolder'], mimeType: data.type || 'application/json', appProperties: { namespace: cfg.namespace, ...properties } };
      const body = new Blob(['--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n', JSON.stringify(metadata), '\r\n--' + boundary + '\r\nContent-Type: ' + metadata.mimeType + '\r\n\r\n', data, '\r\n--' + boundary + '--\r\n']);
      return (await request('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,md5Checksum', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body })).json();
    }
    const queryKind = kind => "appProperties has { key='namespace' and value='" + cfg.namespace + "' } and appProperties has { key='kind' and value='" + kind + "' }";
    async function putBlobImpl(blob, options = {}) {
      if (!(blob instanceof Blob) || !/^image\/(png|jpeg|webp|gif)$/.test(blob.type)) throw new Error('画像形式を確認できません。');
      const hash = await digest(await blob.arrayBuffer());
      const key = state.account + ':' + hash;
      const known = options.fresh ? null : await cache.get('blobs', 'ref:' + key);
      if (known) return known;
      const matches = await list(queryKind('image') + " and appProperties has { key='sha256' and value='" + hash + "' }");
      const file = matches[0] || await create('image-' + hash, blob, { kind: 'image', sha256: hash });
      const ref = 'gdrive:' + file.id + ':' + hash;
      await cache.put('blobs', 'ref:' + key, ref); await cache.put('blobs', ref, blob);
      return ref;
    }
    function putBlob(blob, options = {}) {
      // Serialize content-address lookups in this tab; no duplicate upload on repeated captures.
      const result = blobQueue.catch(() => {}).then(() => putBlobImpl(blob, options)); blobQueue = result; return result;
    }
    async function getBlob(ref, options = {}) {
      const parts = String(ref).match(/^gdrive:([\w-]+):([a-f0-9]{64})$/);
      if (!parts) throw new Error('Drive画像参照が不正です。');
      const existing = options.fresh ? null : await cache.get('blobs', ref); if (existing) return existing;
      const response = await request(API + 'files/' + encodeURIComponent(parts[1]) + '?alt=media');
      const blob = await response.blob();
      if (await digest(await blob.arrayBuffer()) !== parts[2]) throw new Error('Drive画像の検証に失敗しました。');
      await cache.put('blobs', ref, blob); return blob;
    }
    function newEvent(key, value, deleted, parents, id, updated_at) {
      const clock = Math.max(Date.now(), Number(state.clock || 0) + 1); state.clock = clock;
      return { id: id || device + ':' + uuid(), key, value: clone(value ?? null), deleted: !!deleted, parents, clock, updated_at: updated_at || new Date(clock).toISOString(), device_id: device };
    }
    function append(e) {
      const old = state.events[e.id];
      if (old && stable(old) !== stable(e)) throw new Error('同期履歴IDが競合しています。');
      if (!old) { state.events[e.id] = e; state.pending.push(e.id); }
    }
    const deletionPrefix = 'flashcards_drive_delete_intent_v1:' + cfg.namespace + ':';
    function cancelDeletions(receipt) {
      for (const entry of receipt || []) {
        if (!entry || typeof entry.storageKey !== 'string' || !entry.storageKey.startsWith(deletionPrefix)) continue;
        // A later operation has its own key. Never acknowledge a different receipt.
        if (localStorage.getItem(entry.storageKey) === entry.raw) localStorage.removeItem(entry.storageKey);
      }
    }
    function recordDeletions(keys) {
      if (!cfg.explicitDeletions || !state) throw new Error('削除を保存するための同期準備が完了していません。');
      if (!Array.isArray(keys) || keys.some(key => typeof key !== 'string' || !key || key.length > 512
          || (cfg.deletionKeyPrefix && !key.startsWith(cfg.deletionKeyPrefix))))
        throw new Error('削除するカードのIDを確認できません。');
      const receipt = [];
      try {
        for (const key of new Set(keys)) {
          const id = device + ':' + uuid();
          // Persist the complete event so two tabs replay the identical history ID.
          const event = newEvent(key, null, true, state.basis?.[key] || [], 'delete-intent:' + id);
          const entry = { storageKey: deletionPrefix + id, raw: JSON.stringify({ schema: 'flashcards-drive-delete-intent-v1', id, event }) };
          receipt.push(entry); localStorage.setItem(entry.storageKey, entry.raw);
          if (localStorage.getItem(entry.storageKey) !== entry.raw) throw new Error('削除操作を端末に保存できません。');
        }
      } catch (e) { cancelDeletions(receipt); throw e; }
      if (receipt.length) generation++;
      return receipt;
    }
    function deletionIntents() {
      if (!cfg.explicitDeletions) return [];
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i); if (key?.startsWith(deletionPrefix)) keys.push(key);
      }
      return keys.map(storageKey => {
        const raw = localStorage.getItem(storageKey); if (raw === null) return null;
        let intent; try { intent = JSON.parse(raw); } catch { throw new Error('保存済みの削除操作を確認できません。'); }
        const e = intent?.event;
        if (intent?.schema !== 'flashcards-drive-delete-intent-v1' || typeof intent.id !== 'string'
            || storageKey !== deletionPrefix + intent.id || !e || e.id !== 'delete-intent:' + intent.id
            || typeof e.key !== 'string' || !e.key || e.deleted !== true || e.value !== null
            || (cfg.deletionKeyPrefix && !e.key.startsWith(cfg.deletionKeyPrefix))
            || !Array.isArray(e.parents) || e.parents.some(id => typeof id !== 'string')
            || !Number.isFinite(e.clock) || typeof e.updated_at !== 'string' || typeof e.device_id !== 'string')
          throw new Error('保存済みの削除操作の形式を確認できません。');
        return { storageKey, raw, event: e };
      }).filter(Boolean);
    }
    async function capture() {
      const current = await cfg.read();
      if (!state.initialized) { state.snapshot = clone(current); return; }
      const basis = state.basis || {}, intents = deletionIntents();
      const intendedKeys = new Set(intents.map(entry => entry.event.key));
      for (const { event } of intents) {
        append(event); state.clock = Math.max(state.clock || 0, event.clock);
      }
      if (intents.length) {
        const currentHeads = heads(state.events);
        for (const key of intendedKeys) basis[key] = (currentHeads.get(key) || []).map(e => e.id);
      }
      const deleted = cfg.explicitDeletions ? materialize(state.events).deleted : {};
      for (const key of new Set([...Object.keys(localSnapshot), ...Object.keys(current)])) {
        if (intendedKeys.has(key)) continue;
        if (stable(current[key]) === stable(localSnapshot[key])) continue;
        // A stale/missing local copy is not a user deletion. A known tombstone
        // also cannot be undone merely by reopening an older local copy.
        if (cfg.explicitDeletions && (!(key in current) || key in deleted)) continue;
        const event = newEvent(key, current[key], !(key in current), basis[key] || []);
        append(event); basis[key] = [event.id];
      }
      state.basis = basis; localSnapshot = clone(current); state.snapshot = clone(current); await persist();
      // The journal and pending queue are durable before the exact intent is removed.
      cancelDeletions(intents);
    }
    function changed() {
      if (applying) return;
      generation++;
      captureQueue = captureQueue.catch(() => {}).then(ensureReady).then(capture).catch(error);
      clearTimeout(timer);
      if (valid()) timer = setTimeout(() => sync().catch(error), 1500);
      else if (cfg.primary()) setStatus('未接続', '変更を端末に保存しました。Driveへは再接続後に送信します。');
    }
    async function importValues(values, source, timestamps = {}, tombstones = {}) {
      const existing = heads(state.events);
      for (const key of new Set([...Object.keys(values), ...Object.keys(tombstones)])) {
        // Legacy variants remain concurrent history. Tombstones win concurrency;
        // unseen local edits must still be retained for conflict recovery.
        let value = values[key], deleted = key in tombstones;
        if (!deleted) value = await cfg.toCloudValue(key, value, api);
        const time = timestamps[key] || tombstones[key] || '';
        const id = 'legacy:' + await digest(stable([key, value ?? null, deleted, time]));
        if (state.events[id]) continue;
        const e = newEvent(key, value, deleted, [], id, time || '1970-01-01T00:00:00.000Z');
        e.clock = Date.parse(time) || 0; e.device_id = 'legacy'; append(e);
      }
    }
    function verifiedJournalShape(journal) {
      if (journal?.schema !== SCHEMA || journal.namespace !== cfg.namespace || !Array.isArray(journal.events)) return false;
      const ids = new Set();
      for (const e of journal.events) {
        if (!e || typeof e.id !== 'string' || !e.id || ids.has(e.id) || typeof e.key !== 'string' || !e.key
            || typeof e.deleted !== 'boolean' || !Number.isFinite(e.clock)
            || !Array.isArray(e.parents) || e.parents.some(id => typeof id !== 'string')) return false;
        ids.add(e.id);
      }
      return true;
    }
    async function verifyWordImageEvents(events) {
      const fetched = new Map();
      const total = events.reduce((n, e) => n + (!e.deleted && e.key.startsWith('card:') && Array.isArray(e.value?.images) ? e.value.images.length : 0), 0);
      let completed = 0; step('verify-images', completed, total);
      for (const e of events) {
        if (e.deleted || !e.key.startsWith('card:') || e.value?.images == null) continue;
        if (!Array.isArray(e.value.images)) throw new Error('単語の画像一覧を確認できません。送信待ちを保持しています。');
        for (const image of e.value.images) {
          if (!image || typeof image.ref !== 'string' || !/^gdrive:[A-Za-z0-9_-]{1,256}:[a-f0-9]{64}$/.test(image.ref)
              || !/^image\/(png|jpeg|webp|gif)$/.test(image.type || ''))
            throw new Error('Driveの画像参照を確認できません。送信待ちを保持しています。');
          if (!fetched.has(image.ref)) fetched.set(image.ref, await getBlob(image.ref, { fresh: true }));
          const blob = fetched.get(image.ref);
          if (blob.type !== image.type || !blob.size) throw new Error('Drive画像の形式が元の画像と一致しません。送信待ちを保持しています。');
          step('verify-images', ++completed, total);
        }
      }
    }
    async function acknowledgeVerifiedJournal(file, ids) {
      const before = [...state.pending], hadSeen = Object.prototype.hasOwnProperty.call(state.seen, file.id), previousSeen = state.seen[file.id];
      const acknowledged = new Set(ids);
      state.pending = state.pending.filter(id => !acknowledged.has(id));
      state.seen[file.id] = file.md5Checksum || '';
      try { await persist(); }
      catch (e) {
        state.pending = [...new Set([...before, ...state.pending])];
        if (hadSeen) state.seen[file.id] = previousSeen; else delete state.seen[file.id];
        throw e;
      }
    }
    async function acceptVerifiedJournal(file, journal) {
      if (!verifiedJournalShape(journal)) throw new Error('Driveの同期形式が一致しません。');
      const pending = new Set(state.pending), originals = new Map(), verified = [], acknowledged = [];
      for (const e of journal.events) {
        const old = state.events[e.id]; originals.set(e.id, stable(old));
        const changed = old && stable(old) !== stable(e);
        if (changed && !wordImageEventEquivalent(old, e)) throw new Error('Drive同期履歴が競合しています。');
        if (pending.has(e.id) && !old) throw new Error('送信待ち履歴を確認できません。保存データは保持しています。');
        if (changed || pending.has(e.id)) verified.push(e);
        if (pending.has(e.id)) acknowledged.push(e.id);
      }
      // The GET-proven journal is authoritative only after its referenced bytes
      // also match. A fake same-hash URL must not repair or acknowledge a queue.
      await verifyWordImageEvents(verified);
      for (const e of journal.events) if (stable(state.events[e.id]) !== originals.get(e.id))
        throw new Error('端末の同期履歴が更新されました。送信待ちを保持して再試行します。');
      state.events = { ...state.events, ...Object.fromEntries(journal.events.map(e => [e.id, e])) };
      for (const e of journal.events) state.clock = Math.max(state.clock || 0, e.clock);
      await acknowledgeVerifiedJournal(file, acknowledged);
    }
    async function pull() {
      step('pull');
      const files = await list(queryKind('journal'));
      const unread = files.filter(file => !(state.seen[file.id] === file.md5Checksum && file.md5Checksum));
      let completed = 0;
      for (const file of unread) {
        step('pull-journal', completed, unread.length);
        const journal = await (await request(API + 'files/' + encodeURIComponent(file.id) + '?alt=media')).json();
        if (journal.schema !== SCHEMA || journal.namespace !== cfg.namespace || !Array.isArray(journal.events)) throw new Error('Driveの同期形式が一致しません。');
        if (verifyUploads) { await acceptVerifiedJournal(file, journal); step('pull-journal', ++completed, unread.length); continue; }
        for (const e of journal.events) {
          if (state.events[e.id] && stable(state.events[e.id]) !== stable(e)) throw new Error('Drive同期履歴が競合しています。');
          state.events[e.id] = e; state.clock = Math.max(state.clock || 0, Number(e.clock) || 0);
        }
        state.seen[file.id] = file.md5Checksum || ''; await persist();
        step('pull-journal', ++completed, unread.length);
      }
    }
    async function push() {
      // Immutable uploads, including tombstones and all conflicting revisions. No PATCH of shared state.
      while (state.pending.length) {
        const ids = state.pending.slice(0, 250), events = [];
        const originals = verifyUploads ? new Map(ids.map(id => [id, stable(state.events[id])])) : null;
        step('upload-images', 0, ids.length);
        for (const id of ids) {
          const e = clone(state.events[id]);
          if (verifyUploads && (!e || e.id !== id)) throw new Error('送信待ち履歴を確認できません。保存データは保持しています。');
          if (!e.deleted) e.value = await cfg.toCloudValue(e.key, e.value, api);
          if (!verifyUploads) state.events[id] = e;
          events.push(e);
          step('upload-images', events.length, ids.length);
        }
        const doc = { schema: SCHEMA, namespace: cfg.namespace, saved_at: new Date().toISOString(), device_id: device, data: materialize(Object.fromEntries(events.map(e => [e.id, e]))).data, deleted: events.filter(e => e.deleted), events };
        if (verifyUploads) {
          if (!verifiedJournalShape(doc)) throw new Error('送信待ち履歴の形式を確認できません。');
          await verifyWordImageEvents(events);
          for (const e of events) if (stable(state.events[e.id]) !== originals.get(e.id))
            throw new Error('端末の同期履歴が更新されました。送信待ちを保持して再試行します。');
          for (const e of events) state.events[e.id] = e;
          // A lost POST response must leave exactly the same immutable event
          // bytes ready for a later pull/retry, with every pending ID retained.
          await persist();
        }
        step('upload-journal', 0, ids.length);
        const result = await create(cfg.namespace + '-journal-' + uuid() + '.json', new Blob([JSON.stringify(doc)], { type: 'application/json' }), { kind: 'journal' });
        if (verifyUploads) {
          if (typeof result.id !== 'string' || !result.id) throw new Error('Driveの保存結果を確認できません。送信待ちを保持しています。');
          step('verify-journal', 0, ids.length);
          const saved = await (await request(API + 'files/' + encodeURIComponent(result.id) + '?alt=media')).json();
          if (!verifiedJournalShape(saved) || stable(saved) !== stable(doc))
            throw new Error('Driveに保存した同期履歴の読み戻しが一致しません。送信待ちを保持しています。');
          await acknowledgeVerifiedJournal(result, ids);
          step('verify-journal', ids.length, ids.length);
        } else {
          state.seen[result.id] = result.md5Checksum || ''; state.pending = state.pending.filter(id => !ids.includes(id)); await persist();
        }
      }
    }
    async function recoverDeletedPrefix(prefix, options = {}) {
      await ensureReady();
      const view = materialize(state.events);
      const grouped = new Map();
      for (const e of Object.values(state.events)) {
        if (!e || typeof e.key !== 'string' || !e.key.startsWith(prefix)) continue;
        if (!grouped.has(e.key)) grouped.set(e.key, []);
        grouped.get(e.key).push(e);
      }
      let restored = 0;
      for (const [key, list] of grouped) {
        // Never overwrite a currently live value. Recovery only revives keys whose
        // current materialized head is a tombstone.
        if (!(key in view.deleted) || key in view.data) continue;
        const candidates = list.filter(e => !e.deleted && e.value != null)
          .sort((a,b) => Number(a.clock||0)-Number(b.clock||0) || String(a.id).localeCompare(String(b.id)));
        const prior = candidates[candidates.length - 1];
        if (!prior) continue;
        const parents = heads(state.events).get(key)?.map(e => e.id) || [];
        const e = newEvent(key, prior.value, false, parents);
        append(e);
        restored++;
      }
      if (restored) await persist();
      return restored;
    }

    async function doSync() {
      step('preparing');
      await ensureReady(); await captureQueue; await capture();
      if (!valid()) {
        if (cfg.autoRecoverAuth === true) expire();
        throw authError(detail || '「接続して同期」でGoogleに接続してください。');
      }
      setStatus('同期中');
      step('account');
      const account = (await (await request(API + 'about?fields=user(permissionId)')).json()).user?.permissionId;
      if (!account) throw new Error('Googleアカウントを確認できません。');
      if (state.account && state.account !== account) throw new Error('この端末のキャッシュと別のGoogleアカウントです。元のアカウントで接続してください。');
      state.account = account;
      await pull();
      if (!state.initialized) {
        await cfg.beforeInitial?.(api);
        const initial = await cfg.read();
        // Keep a complete private backup before first reconciliation.
        await cache.put('states', cfg.namespace + ':before-drive:' + Date.now(), initial);
        await importValues(initial, 'local', cfg.timestamps?.() || {}, cfg.tombstones?.() || {});
        state.initialized = true;
        state.basis = Object.fromEntries([...heads(state.events)].map(([k, v]) => [k, v.map(e => e.id)]));
        localSnapshot = clone(initial); state.snapshot = clone(initial); await persist();
      }
      // Import all duplicate legacy files, with remote checksums as shared migration evidence.
      step('legacy');
      for (const legacy of cfg.legacy || []) {
        for (const f of await list("name='" + legacy.file + "'")) {
          if (state.imports[f.id] === f.md5Checksum && f.md5Checksum) continue;
          const raw = await (await request(API + 'files/' + encodeURIComponent(f.id) + '?alt=media')).json();
          const imported = await legacy.convert(raw);
          await importValues(imported.data, 'drive-v2:' + f.id, imported.timestamps, imported.deleted);
          state.imports[f.id] = f.md5Checksum || ''; await persist();
        }
      }
      step('migration');
      const legacyData = await cfg.migrate?.(api, materialize(state.events));
      if (legacyData) await importValues(legacyData.data, 'supabase', legacyData.timestamps, legacyData.deleted);
      // Restore explicitly returned local-only keys into the durable journal.
      // Module repair functions must exclude remote tombstones and edits.
      step('repair');
      const repaired = await cfg.repair?.(api, materialize(state.events));
      if (repaired?.data && Object.keys(repaired.data).length)
        await importValues(repaired.data, 'local-repair', repaired.timestamps || {}, repaired.deleted || {});
      await captureQueue; await capture(); await push(); await pull();
      // A user may save while an image is downloading. Rebuild the apply plan if that occurs.
      let applied = false;
      for (let attempt = 0; attempt < 4; attempt++) {
        step('apply');
        await captureQueue; await capture(); const version = generation, view = materialize(state.events);
        const prepared = await cfg.prepareApply(view, api);
        if (generation !== version || cfg.isEditing?.()) { if (cfg.isEditing?.()) break; continue; }
        applying = true; let write;
        try { write = cfg.apply(prepared); } finally { applying = false; }
        const appliedSnapshot = cfg.read();
        localSnapshot = await appliedSnapshot;
        state.snapshot = clone(localSnapshot);
        state.basis = Object.fromEntries([...heads(state.events)].map(([k, v]) => [k, v.map(e => e.id)]));
        await write; await persist();
        applied = true;
        break;
      }
      if (verifyUploads && !applied) {
        const editing = cfg.isEditing?.(); step(editing ? 'editing' : 'preparing');
        setStatus('接続済み', editing ? '編集中の内容を保持しています。保存後に受信した変更を反映します。' : '新しい変更を保持しています。次の同期で端末への反映を再試行します。');
        return;
      }
      await cfg.afterSync?.(materialize(state.events), api);
      if (state.pending.length) { step('idle'); timer = setTimeout(() => sync().catch(error), 1500); setStatus('接続済み', '新しい変更を同期待ちです。'); }
      else { const n = materialize(state.events).conflicts.length; lastSuccessAt = Date.now(); lastError = null; step('complete'); setStatus('同期済み', n ? '同期しました。競合' + n + '件の両方の内容を履歴に保持しました。「競合・バックアップ保存」で確認できます。' : '同期しました。'); }
    }
    function sync() {
      if (running) return running;
      const locks = verifyUploads && root.navigator?.locks;
      const startedAt = Date.now();
      progress = { stage: typeof locks?.request === 'function' ? 'waiting-lock' : 'preparing', startedAt, stepStartedAt: startedAt, completed: null, total: null };
      const work = typeof locks?.request === 'function'
        ? locks.request(wordSyncLock, { mode: 'exclusive' }, doSync) : doSync();
      running = work.catch(e => { error(e); throw e; }).finally(() => { running = null; });
      return running;
    }
    const button = document.createElement('button'); button.className = 'btn'; button.type = 'button';
    (document.querySelector(cfg.toolbar) || document.body).appendChild(button);
    const dialog = document.createElement('dialog'); dialog.style.cssText = 'max-width:620px;width:92vw;box-sizing:border-box;border:1px solid #cbd1d9;border-radius:16px;padding:20px;max-height:90vh;overflow:auto';
    dialog.innerHTML = '<h2>Google Drive同期</h2><p>同じGoogleアカウントでPC・スマホの変更を共有します。変更履歴と削除履歴を保持します。</p><p>専用の非表示アプリデータ領域を使います。既存の「カード共通データ」フォルダは保持します。</p><label>OAuthクライアントID<input data-client style="display:block;width:100%;box-sizing:border-box;padding:10px" autocomplete="off"></label><div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0"><button data-connect type="button">接続して同期</button><button data-now type="button">今すぐ同期</button><button data-off type="button">この端末を切断</button><button data-backup type="button">競合・バックアップ保存</button><button data-close type="button">閉じる</button></div><p data-status role="status"></p>';
    document.body.appendChild(dialog);
    const input = dialog.querySelector('[data-client]'), messageEl = dialog.querySelector('[data-status]'), connect = dialog.querySelector('[data-connect]');
    const configured = () => root.FLASHCARDS_DRIVE_CONFIG?.clientId || localStorage.getItem(CLIENT_KEY) || '';
    function loadGIS() {
      if (root.PersistentDriveAuth) return Promise.resolve();
      if (root.google?.accounts?.oauth2) return Promise.resolve();
      if (!gisPromise) gisPromise = new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = resolve; s.onerror = () => { gisPromise = null; reject(new Error('Google認証を読み込めません。')); }; document.head.appendChild(s); });
      return gisPromise;
    }
    async function prepareAuth() {
      connect.disabled = true;
      try {
        await loadGIS();
        const oauth = root.PersistentDriveAuth || root.google?.accounts?.oauth2;
        if (!oauth) throw new Error('Google認証を読み込めません。');
        // Normal startup does not open the dialog, so its input starts empty.
        // Resolve the configured public client ID before registering the token listener.
        const id = input.value.trim() || configured();
        input.value = id;
        if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(id)) { setStatus('未接続', 'OAuthクライアントIDが未設定です。Google Cloudで発行後に設定します。'); return; }
        localStorage.setItem(CLIENT_KEY, id);
        tokenClient = oauth.initTokenClient({ client_id: id, scope: SCOPE, include_granted_scopes: false, callback: async response => {
          if (response.error) return error(new Error(response.error_description || response.error));
          if (!response.access_token || !oauth.hasGrantedAllScopes(response, SCOPE)) return error(new Error('Drive専用データ領域への許可を確認できません。'));
          const connection = ++authVersion, previous = running;
          token = response.access_token; expires = Date.now() + Number(response.expires_in || 3600) * 1000;
          clearTimeout(expiryTimer); expiryTimer = setTimeout(() => { if (connection === authVersion) expire(); }, Math.max(0, expires - Date.now() - 30000));
          try {
            await cfg.enablePrimary();
            if (connection !== authVersion || !valid()) return;
            setStatus('接続済み');
            // A fast refresh can arrive while the rejected request is still
            // unwinding. Start a fresh sync after that promise has settled.
            if (previous) await previous.catch(() => {});
            if (connection === authVersion && valid()) await sync();
          } catch (e) { if (connection === authVersion) error(e); }
        }, error_callback: e => error(new Error(e.type === 'popup_closed' ? 'Googleの認証画面が閉じられました。' : 'ポップアップを許可して再接続してください。')) });
        connect.disabled = false;
      } catch (e) { error(e); }
    }
    function open() {
      if (root.PersistentDriveAuth) { root.PersistentDriveAuth.open(); return; }
      input.value = configured(); input.hidden = !!root.FLASHCARDS_DRIVE_CONFIG?.clientId;
      if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', '');
      setStatus(status, detail); prepareAuth();
    }
    button.onclick = open; input.onchange = prepareAuth;
    connect.onclick = () => {
      if (!(location.protocol === 'https:' || (location.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(location.hostname)))) return error(new Error('HTTPSのページから接続してください。'));
      if (!tokenClient) return;
      // Directly inside the click handler: Safari must not lose the user gesture.
      tokenClient.requestAccessToken({ prompt: '' });
    };
    dialog.querySelector('[data-now]').onclick = () => sync().catch(() => {});
    dialog.querySelector('[data-off]').onclick = () => { authVersion++; token = ''; expires = 0; clearTimeout(timer); clearTimeout(expiryTimer); root.PersistentDriveAuth?.pause?.(); setStatus('未接続', 'この端末の自動接続を停止しました。Driveデータと端末の変更は保持しています。'); };
    dialog.querySelector('[data-close]').onclick = () => dialog.close ? dialog.close() : dialog.removeAttribute('open');
    dialog.querySelector('[data-backup]').onclick = async () => {
      await ensureReady(); await captureQueue; const backup = { schema: SCHEMA, namespace: cfg.namespace, saved_at: new Date().toISOString(), device_id: device, ...clone(state), ...materialize(state.events), local: await cfg.read() };
      const a = document.createElement('a'), url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
      a.href = url; a.download = cfg.namespace + '-backup.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    function onReturn() { if (document.visibilityState !== 'visible' || Date.now() - lastFocus < 15000) return; lastFocus = Date.now(); if (valid()) sync().catch(() => {}); else if (cfg.primary()) expire(); }
    window.addEventListener('focus', onReturn); document.addEventListener('visibilitychange', onReturn); window.addEventListener('online', onReturn);
    window.addEventListener('storage', e => {
      if (cfg.storageKeys?.includes(e.key)) { cfg.reload?.(); changed(); }
      else if (cfg.explicitDeletions && e.newValue && e.key?.startsWith(deletionPrefix)) changed();
    });
    const api = { get ready() { return ensureReady(); }, changed, sync, open, putBlob, getBlob, digest, cache, valid, request, list, create, queryKind, setStatus, recoverDeletedPrefix, view: () => state ? clone(materialize(state.events)) : {data:{},deleted:{},conflicts:[]}, get account() { return state?.account; }, get applying() { return applying; }, status: () => ({ status, detail, pending: state?.pending?.length || 0, conflicts: state ? materialize(state.events).conflicts.length : 0, progress: clone(progress), lastError: lastError ? clone(lastError) : null, lastSuccessAt }) };
    if (cfg.explicitDeletions) Object.assign(api, { recordDeletions, cancelDeletions });
    if (root.PersistentDriveAuth) { button.hidden = true; prepareAuth(); }
    setStatus('未接続', root.PersistentDriveAuth ? '自動接続を確認しています。' : (cfg.primary() ? 'Googleに再接続してください。Supabase同期は停止中です。' : '接続後にDriveへ移行します。'));
    initialReady.catch(error); return Object.freeze(api);
  }
  root.FlashcardsDrive = Object.freeze({ install, stable, digest, heads, materialize, wordImageEventEquivalent, wordSyncLock, schema: SCHEMA, scope: SCOPE });
  if (typeof module !== 'undefined' && module.exports) module.exports = root.FlashcardsDrive;
})(typeof window !== 'undefined' ? window : globalThis);
