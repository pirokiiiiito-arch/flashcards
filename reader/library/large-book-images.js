/* Local image sources for BookMaker's reader and its service worker. */
'use strict';
globalThis.LargeBookImages = (() => {
  const protocol = 'private-reader-images-v1';
  const route = '__local_reader_images__/';
  const bookIdPattern = /^[A-Za-z0-9_-]{1,90}$/;
  const shaPattern = /^[a-f0-9]{64}$/;
  const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

  function url(bookId, sha, index) {
    if (!bookIdPattern.test(bookId) || !shaPattern.test(sha) || !Number.isSafeInteger(index) || index < 0) {
      throw Error('原本画像の参照が正しくありません');
    }
    // In the cached HTML these identifiers have no network destination.
    return 'x-reader-image:' + index;
  }

  async function workerBase() {
    const workers = globalThis.navigator?.serviceWorker;
    const worker = workers?.controller;
    if (!worker || typeof MessageChannel !== 'function') return null;
    const scope = new URL('./', location.href).href;
    return new Promise(resolve => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => finish(null), 1500);
      function finish(base) {
        clearTimeout(timer);
        channel.port1.close();
        resolve(base);
      }
      channel.port1.onmessage = event => {
        const current = event.data?.protocol === protocol && event.data.scope === scope && workers.controller === worker;
        finish(current ? new URL(route, scope).href : null);
      };
      try { worker.postMessage({protocol}, [channel.port2]); }
      catch (_) { channel.port2.close(); finish(null); }
    });
  }

  async function displayMarkup(markup, bookId, sha) {
    const tag = '<script type="application/json" id="bookdata">';
    const start = markup.indexOf(tag) + tag.length;
    const end = markup.indexOf('</script>', start);
    if (start < tag.length || end < start) throw Error('書籍の画像一覧を読み込めません');
    const data = markup.slice(start, end);
    const source = /"src":"x-reader-image:(0|[1-9]\d*)"/g;
    if (!source.test(data)) return markup;
    url(bookId, sha, 0);
    const base = await workerBase();
    if (base) {
      return markup.slice(0, start) + data.replace(source, (_, n) =>
        '"src":"' + base + bookId + '/' + sha + '/' + n + '"') + markup.slice(end);
    }
    // Install in the book's new document, before its engine reads the src fields.
    // Saved HTML and its image identifiers remain independent of this session.
    const beforeTag = start - tag.length;
    const bridge = '<script>LargeBookImages.mount(' + JSON.stringify(bookId) + ',' + JSON.stringify(sha) + ')</script>';
    return markup.slice(0, beforeTag) + bridge + markup.slice(beforeTag);
  }

  // BookMaker preloads a detached Image, waits for load/decode, then swaps it
  // into the page. Its originals view also changes src on a persistent <img>.
  // Only the book's private identifiers need an asynchronous IndexedDB lookup.
  let unmount;
  function mount(bookId, sha) {
    url(bookId, sha, 0);
    unmount?.();
    const proto = HTMLImageElement.prototype;
    const source = Object.getOwnPropertyDescriptor(proto, 'src');
    const decode = proto.decode, remove = proto.removeAttribute, set = proto.setAttribute;
    const pending = new WeakMap(), live = new Set(), recent = new Set();
    let active = true;

    function release(state) {
      state.detach?.();
      if (live.delete(state)) URL.revokeObjectURL(state.href);
      recent.delete(state);
    }
    function forget(image) {
      const state = pending.get(image);
      if (state) { pending.delete(image); release(state); }
    }
    function assign(value) {
      const match = /^x-reader-image:(0|[1-9]\d*)$/.exec(String(value));
      if (!match) { forget(this); source.set.call(this, value); return; }
      const index = Number(match[1]);
      url(bookId, sha, index);
      const previous = pending.get(this);
      if (previous?.index === index && !previous.failed) return;
      forget(this);
      // Cancel an older native request so its event cannot finish this assignment.
      remove.call(this, 'src');
      const image = this, state = {index};
      pending.set(image, state);
      state.ready = (async () => {
        const blob = await LargeBookCache.getImage(bookId, sha, index);
        if (!active || pending.get(image) !== state) return;
        if (!blob || !imageTypes.has(blob.type)) throw Error('端末に保存した原本画像を読み込めません');
        state.href = URL.createObjectURL(blob);
        live.add(state);
        const complete = event => {
          state.detach();
          if (event.type === 'error') { state.failed = true; release(state); return; }
          // Keep current native sources usable (including decode or save-image),
          // plus a few recent figures. Older detached preloads release their URL.
          recent.add(state);
          if (recent.size > 4) release(recent.values().next().value);
        };
        state.detach = () => {
          image.removeEventListener('load', complete);
          image.removeEventListener('error', complete);
          state.detach = null;
        };
        image.addEventListener('load', complete);
        image.addEventListener('error', complete);
        source.set.call(image, state.href);
      })();
      state.ready.catch(() => {
        if (!active || pending.get(image) !== state) return;
        state.failed = true;
        release(state);
        image.dispatchEvent(new Event('error'));
      });
    }
    Object.defineProperty(proto, 'src', {...source, set:assign});
    if (decode) proto.decode = function () {
      const state = pending.get(this);
      if (!state) return decode.call(this);
      return state.ready.then(() => {
        if (pending.get(this) !== state) throw new DOMException('Image source changed', 'EncodingError');
        return decode.call(this);
      });
    };
    const originalSet = Object.getOwnPropertyDescriptor(proto, 'setAttribute');
    const originalRemove = Object.getOwnPropertyDescriptor(proto, 'removeAttribute');
    proto.setAttribute = function (name, value) {
      if (String(name).toLowerCase() === 'src') { assign.call(this, value); return; }
      return set.call(this, name, value);
    };
    proto.removeAttribute = function (name) {
      if (String(name).toLowerCase() === 'src') forget(this);
      return remove.call(this, name);
    };
    function leave(event) { if (!event.persisted) cleanup(); }
    function cleanup() {
      if (!active) return;
      active = false;
      for (const state of live) release(state);
      Object.defineProperty(proto, 'src', source);
      if (decode) proto.decode = decode;
      if (originalSet) Object.defineProperty(proto, 'setAttribute', originalSet); else delete proto.setAttribute;
      if (originalRemove) Object.defineProperty(proto, 'removeAttribute', originalRemove); else delete proto.removeAttribute;
      globalThis.removeEventListener('pagehide', leave);
      unmount = null;
    }
    globalThis.addEventListener('pagehide', leave);
    unmount = cleanup;
  }

  function answer(event, scope) {
    if (event.data?.protocol === protocol) event.ports?.[0]?.postMessage({protocol, scope});
  }

  function serve(event, scope) {
    const base = new URL(route, scope);
    const req = event.request, address = new URL(req.url);
    if (address.origin !== base.origin || !address.pathname.startsWith(base.pathname)) return false;
    // Always resolve this local path in the worker, including malformed or missing images.
    event.respondWith((async () => {
      const [bookId, sha, index, ...rest] = address.pathname.slice(base.pathname.length).split('/');
      const headers = {'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'};
      if (req.method !== 'GET') return new Response(null, {status:405, headers});
      if (address.search || rest.length || !bookIdPattern.test(bookId) || !shaPattern.test(sha) ||
          !/^(0|[1-9]\d*)$/.test(index) || !Number.isSafeInteger(Number(index))) {
        return new Response(null, {status:404, headers});
      }
      try {
        const blob = await LargeBookCache.getImage(bookId, sha, Number(index));
        if (!blob || !imageTypes.has(blob.type)) return new Response(null, {status:404, headers});
        return new Response(blob, {headers:{...headers, 'Content-Type':blob.type}});
      } catch (_) { return new Response(null, {status:503, headers}); }
    })());
    return true;
  }

  return {url, displayMarkup, mount, serve, answer};
})();
