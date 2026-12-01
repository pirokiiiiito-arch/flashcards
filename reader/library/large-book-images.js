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
    const indices = new Set(Array.from(data.matchAll(source), match => Number(match[1])));
    if (!indices.size) return markup;
    const base = await workerBase();
    const sources = new Map();
    try {
      for (const index of indices) {
        url(bookId, sha, index);
        if (base) {
          sources.set(index, base + bookId + '/' + sha + '/' + index);
        } else {
          // A first visit or an older worker can still render the saved images.
          // Create handles to the stored Blobs without decoding their bytes.
          const blob = await LargeBookCache.getImage(bookId, sha, index);
          if (!blob || !imageTypes.has(blob.type)) throw Error('端末に保存した原本画像を読み込めません');
          sources.set(index, URL.createObjectURL(blob));
        }
      }
      return markup.slice(0, start) + data.replace(source, (_, n) => '"src":"' + sources.get(Number(n)) + '"') + markup.slice(end);
    } catch (error) {
      if (!base) for (const src of sources.values()) URL.revokeObjectURL(src);
      throw error;
    }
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

  return {url, displayMarkup, serve, answer};
})();
