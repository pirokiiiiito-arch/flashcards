// Compact BookMaker's embedded image sources while reading the authenticated entry.
// Keep only the text for the reader and the bytes for one image in working memory.
(function (root) {
  'use strict';
  const bookTag = '<script type="application/json" id="bookdata">';
  const srcOrEnd = /"src":"data:image\/(jpeg|png|webp);base64,|<\/script>/;
  const textLimit = 210000000;
  const imageLimit = 210000000;

  function imageBytes(encoded) {
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded);
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function collector(writeImage, imageSource) {
    const pieces = [];
    let mode = 'head', pending = '', markupSize = 0, count = 0;
    let data, mime, remainder, padded, bytesRead;

    function append(text) {
      if (!text) return;
      markupSize += text.length;
      if (markupSize > textLimit) throw Error('画像を除いた本文が大きすぎます');
      pieces.push(text);
    }
    function decodeImage(text, end) {
      const encoded = remainder + text;
      const n = end ? encoded.length : encoded.length - encoded.length % 4;
      const group = encoded.slice(0, n);
      remainder = encoded.slice(n);
      if (!group) return;
      if (padded || group.length % 4) throw Error('原本画像のデータが途中で切れています');
      const bytes = imageBytes(group);
      padded = group.endsWith('=');
      bytesRead += bytes.length;
      if (bytesRead > imageLimit) throw Error('1枚の画像が大きすぎます');
      data.push(bytes);
    }
    return {
      async write(text) {
        let rest = pending + text;
        pending = '';
        while (rest.length) {
          if (mode === 'image') {
            const end = rest.indexOf('"');
            decodeImage(end < 0 ? rest : rest.slice(0, end), end >= 0);
            if (end < 0) return;
            if (!bytesRead) throw Error('空の原本画像があります');
            const image = new Blob(data, {type: mime});
            data = null;
            await writeImage(count, image);
            append(imageSource(count++));
            rest = rest.slice(end); // The JSON string's closing quote belongs to the markup.
            mode = 'book';
          } else if (mode === 'tail') {
            append(rest);
            return;
          } else {
            const inHead = mode === 'head';
            const match = inHead ? null : srcOrEnd.exec(rest);
            const at = inHead ? rest.indexOf(bookTag) : (match?.index ?? -1);
            if (at < 0) {
              // Retain enough to recognize a tag or src prefix divided across chunks.
              const cut = Math.max(0, rest.length - 48);
              append(rest.slice(0, cut));
              pending = rest.slice(cut);
              return;
            }
            append(rest.slice(0, at));
            if (inHead) {
              append(bookTag);
              rest = rest.slice(at + bookTag.length);
              mode = 'book';
            } else {
              rest = rest.slice(at + match[0].length);
              if (!match[1]) {
                append(match[0]);
                mode = 'tail';
              } else {
                append('"src":"');
                mime = 'image/' + match[1];
                data = [];
                remainder = '';
                padded = false;
                bytesRead = 0;
                mode = 'image';
              }
            }
          }
        }
      },
      finish() {
        if (mode !== 'tail' || !count) throw Error('大容量書籍の画像または本文の構成を確認できません');
        return pieces.join('');
      }
    };
  }

  async function forEachChunk(blob, method, consume) {
    let stream;
    if (method === 0) stream = blob.stream();
    else if (method === 8) {
      if (typeof DecompressionStream === 'function') {
        let inflate;
        try { inflate = new DecompressionStream('deflate-raw'); } catch (_) {}
        if (inflate) stream = blob.stream().pipeThrough(inflate);
      }
      if (!stream) {
        // Older WebKit provides no raw DEFLATE stream. Bound pako's synchronous
        // output per push, then wait for IndexedDB before inflating more input.
        const inflate = new root.pako.Inflate({raw: true, chunkSize: 65536});
        const emitted = [];
        inflate.onData = bytes => emitted.push(bytes);
        for (let offset = 0; offset < blob.size;) {
          const input = new Uint8Array(await blob.slice(offset, offset + 65536).arrayBuffer());
          for (let at = 0; at < input.length; at += 4096) {
            const chunk = input.subarray(at, at + 4096);
            offset += chunk.length;
            if (!inflate.push(chunk, offset === blob.size) || inflate.err) throw Error('本文を展開できません');
            for (const bytes of emitted) await consume(bytes);
            emitted.length = 0;
          }
        }
        return;
      }
    } else throw Error('未対応のZIP圧縮形式です');

    const reader = stream.getReader();
    try {
      for (;;) {
        const {done, value} = await reader.read();
        if (done) break;
        await consume(value);
      }
    } finally {
      try { await reader.cancel(); } finally { reader.releaseLock(); }
    }
  }

  async function unpack({entry, blob}, expectedHash, crcTable, writeImage, imageSource, progress) {
    const hash = new root.StandaloneStreamHash();
    const decoder = new TextDecoder('utf-8', {fatal: true});
    const result = collector(writeImage, imageSource);
    let total = 0, crc = 0xffffffff, lastPercent = -1;
    await forEachChunk(blob, entry.method, async bytes => {
      total += bytes.length;
      if (total > entry.uncompressed) throw Error('本文の展開サイズが一致しません');
      hash.update(bytes);
      for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
      await result.write(decoder.decode(bytes, {stream: true}));
      const percent = Math.floor(100 * total / entry.uncompressed);
      if (percent !== lastPercent) { progress?.(percent); lastPercent = percent; }
    });
    await result.write(decoder.decode());
    if (total !== entry.uncompressed || ((crc ^ 0xffffffff) >>> 0) !== entry.crc || hash.hex() !== expectedHash) {
      throw Error('統合確認版の本文ファイルが一致しません');
    }
    return result.finish();
  }

  // The function is inserted into the standard engine's closure, where it can
  // call its original measurer and renderer without serializing private data.
  function createLargeBookPagination() {
    const groups = [], scans = new Map(), defer = flow.some(row => row.deferUntilContinuation);
    let items = [], sourceEnd = 0, start = 0;
    function closeGroup() {
      if (!items.length) return;
      const group = {items, start, end:sourceEnd, index:groups.length, pages:null};
      groups.push(group);
      const seen = new Set();
      for (const item of items) {
        const entry = item.kind === 'text' ? blocks[item.block] : figures[item.figure];
        for (const n of [entry.scan, ...(book.entries?.[0] && item.kind === 'image' ? figureScans.get(entry.id) || [] : [])]) {
          if (seen.has(n)) continue;
          seen.add(n);
          if (!scans.has(n)) scans.set(n, []);
          scans.get(n).push(group);
        }
      }
      start = sourceEnd;
      items = [];
    }
    const figureScans = new Map((book.entries || []).filter(e => e.kind === 'image' && e.sourceScans).map(e => [e.id, e.sourceScans]));
    for (const item of flow) {
      if (item.kind === 'break') { closeGroup(); continue; }
      // A deferred figure is tied to its next logical paragraph. When any are
      // present, only the engine's explicit break is an independent boundary.
      if (!defer && item.kind === 'image') closeGroup();
      items.push(item);
      sourceEnd += item.kind === 'text' ? blocks[item.block].units.length : Math.max(1, figures[item.figure].units.length);
      if (!defer && item.kind === 'image') closeGroup();
    }
    closeGroup();

    let current, complete = false, geometry = '', cursor = 0, timer, hidden = false;
    let failedGroup, failedMessage;
    function measure(group) {
      if (!group.pages) {
        const result = paginateAll(group.items, group.start);
        if (!result?.length || result.at(-1).end !== group.end) throw Error('読書位置と組版結果が一致しません');
        group.pages = result;
      }
      if (group === failedGroup) {
        if (warning === failedMessage) warning = '';
        const status = $('shelf-status');
        if (status.textContent === failedMessage) status.textContent = warning || String(book.status || '見本・原本未登録');
        failedGroup = failedMessage = undefined;
      }
      return group.pages;
    }
    function choose(group) {
      if (group === current) return;
      const result = measure(group);
      pendingPaint = null;
      current = group;
      pages = result;
      index = -1;
    }
    function countLabel() {
      if (complete) return (index + 1) + ' / ' + pages.length;
      let before = 0;
      for (const group of groups) {
        if (group === current) return (before + index + 1) + ' / …';
        if (!group.pages) break;
        before += group.pages.length;
      }
      return 'ページ数を計算中';
    }
    function refreshCounter() {
      if (!shownPage || pages[index] !== shownPage) return;
      $('page-major').textContent = countLabel();
      $('progress-fill').style.width = (100 * (complete ? (index+1)/pages.length : shownPage.end/sourceEnd)).toFixed(2) + '%';
      updatePageButtons(index);
    }
    function finish() {
      const target = pages[index], ticket = pendingPaint;
      pages = groups.flatMap(group => group.pages);
      complete = true;
      index = Math.max(0, pages.indexOf(shownPage || target));
      if (ticket) ticket.target = pages.indexOf(ticket.page);
      refreshCounter();
      menuRefresh();
    }
    function queue() {
      if (!complete && !hidden && !document.hidden && timer == null) timer = setTimeout(pump, 20);
    }
    function pump() {
      timer = null;
      if (hidden || document.hidden || complete) return;
      try {
        const until = performance.now() + 10;
        do {
          if (cursor >= groups.length) { finish(); return; }
          measure(groups[cursor]);
          cursor++;
        } while (performance.now() < until);
        // As earlier pages become known, the current page number can be shown.
        if (shownPage && pages[index] === shownPage && $('page-major').textContent === 'ページ数を計算中')
          refreshCounter();
        queue();
      } catch (error) {
        warning = String(error.message || error);
        failedGroup = groups[cursor];
        failedMessage = warning;
        $('shelf-status').textContent = warning;
      }
    }
    function rebuild(point) {
      const box = sheet.getBoundingClientRect(), style = getComputedStyle(measureText);
      const next = JSON.stringify([font, box.width, box.height, style.fontFamily, style.fontSize,
        style.lineHeight, style.letterSpacing, style.writingMode, style.paddingTop, style.paddingLeft]);
      if (geometry === next) { queue(); return; }
      geometry = next;
      clearTimeout(timer); timer = null;
      for (const group of groups) group.pages = null;
      current = null;
      cursor = 0;
      complete = groups.length === 0;
      if (complete) { pages = []; index = 0; render(); menuRefresh(); return; }
      const group = groups.find(g => g.end > point) || groups.at(-1);
      choose(group);
      index = pageAt(point);
      warning = '';
      render();
      if (groups.length === 1) { finish(); return; }
      if (!$('menu-backdrop').hidden) menuRefresh();
      queue();
    }
    function ensureScan(n) {
      if (complete) return;
      const candidates = scans.get(n) || [];
      let indirect;
      for (const group of candidates) {
        const result = measure(group);
        const sourceText = result.some(p => p.parts?.some(part => part.sourceSpans?.some(span => span.scan === n)));
        if (result.some(p => p.scan === n) || (window.BookLayout?.positionForPage && sourceText)) {
          choose(group); return;
        }
        if (!indirect && (sourceText || result.some(p => p.kind === 'image' &&
            figureScans.get(figures[p.figure].id)?.includes(n)))) indirect = group;
      }
      if (indirect) choose(indirect);
    }
    function menu() {
      if (complete) return false;
      const list = $('menu-items');
      list.replaceChildren();
      for (const n of scans.keys()) {
        const button = document.createElement('button');
        button.type = 'button'; button.className = 'menu-item'; button.textContent = '原本 ' + n;
        button.onclick = () => {
          if (window.StandardReader.gotoScan) window.StandardReader.gotoScan(n);
          else { ensureScan(n); gotoPage(Math.max(0, pages.findIndex(p => p.scan === n))); }
          closeDialogs();
        };
        list.append(button);
      }
      return true;
    }
    function step(delta) {
      if (complete || !current) return false;
      const next = (pendingPaint?.target ?? index) + delta;
      if (next >= 0 && next < pages.length) return false;
      const neighbor = groups[current.index + Math.sign(delta)];
      if (neighbor) { choose(neighbor); render(delta > 0 ? 0 : pages.length - 1); }
      return true;
    }
    function first() { if (!complete && groups.length) choose(groups[0]); gotoPage(0); }
    window.addEventListener('pagehide', () => { hidden = true; clearTimeout(timer); timer = null; });
    window.addEventListener('pageshow', () => { hidden = false; if (geometry) queue(); });
    document.addEventListener('visibilitychange', () => { if (geometry) queue(); });
    document.fonts?.addEventListener?.('loadingdone', () => { geometry = ''; schedule(); });
    return {get complete() { return complete; }, rebuild, ensureScan, step, first, menu, refreshCounter,
      before:() => !complete && current?.index > 0,
      after:() => !complete && current?.index < groups.length - 1};
  }

  function prepareLayout(markup) {
    const at = markup.indexOf(bookTag);
    const end = at < 0 ? -1 : markup.indexOf('</script>', at + bookTag.length);
    if (end < 0) return markup;
    const head = markup.slice(0, end + 9), tail = markup.slice(end + 9);
    // Only install when all of the shipped standard engine hooks match, within
    // the same script. Novel, poetry and other reader engines retain their code.
    const fits = `function fitsParts(existing,additional){
 const fragment=document.createDocumentFragment();
 for(const p of existing)fragment.append(partNode(p));
 if(additional)fragment.append(partNode(additional));
 measureText.replaceChildren(fragment);return fitsInk(measureText);
}`;
    const replacements = [
      [fits, `const largePages=(${createLargeBookPagination.toString()})();
let measuredParts=[];
function fitsParts(existing,additional){
 let same=0;
 while(same<existing.length && same<measuredParts.length && existing[same]===measuredParts[same])same++;
 if(!same)measureText.replaceChildren();
 else for(let i=measuredParts.length;i>same;i--)measureText.lastChild.remove();
 measuredParts.length=same;
 for(let i=same;i<existing.length;i++){measureText.append(partNode(existing[i]));measuredParts.push(existing[i]);}
 if(additional){measureText.append(partNode(additional));measuredParts.push(additional);}
 return fitsInk(measureText);
}`],
      ['function paginateAll(){\n const out=[];let at=0,pending=[]', 'function paginateAll(items=flow,firstPoint=0){\n const out=[];let at=firstPoint,pending=[]'],
      [' for(const item of flow){\n  if(item.kind===\'text\'){\n   const b=blocks[item.block];', ' for(const item of items){\n  if(item.kind===\'text\'){\n   const b=blocks[item.block];'],
      [`  const point=pages[index]?.start??readPoint();
  syncMeasure();
  pages=paginateAll();
  index=pageAt(point);warning='';render();menuRefresh();`, `  const point=shownPage?.start??readPoint();
  syncMeasure();
  largePages.rebuild(point);`],
      ["$('prev').disabled=target===0&&index===0;","$('prev').disabled=target===0&&index===0&&!largePages.before();"],
      ["$('next').disabled=target===pages.length-1&&index===pages.length-1;","$('next').disabled=target===pages.length-1&&index===pages.length-1&&!largePages.after();"],
      [" updatePageButtons(index);\n $('shelf-status')", " updatePageButtons(index);largePages.refreshCounter();\n $('shelf-status')"],
      ['function stepPage(delta){gotoPage(', 'function stepPage(delta){if(largePages.step(delta))return;gotoPage('],
      ["$('first').addEventListener('click',()=>gotoPage(0));","$('first').addEventListener('click',()=>largePages.first());"],
      ['function menuRefresh(){','function menuRefresh(){if(largePages.menu())return;'],
      ["cancelPageTurn();$('menu-backdrop').hidden=false", "cancelPageTurn();if(!largePages.complete)menuRefresh();$('menu-backdrop').hidden=false"],
      ["window.StandardReader=Object.freeze({version:'v2',kind:mode,bookId,inspect:()=>({","window.StandardReader=Object.freeze({version:'v2',kind:mode,bookId,ensureLayoutScan:n=>largePages.ensureScan(n),inspect:()=>({layoutComplete:largePages.complete,"]
    ];
    let applied = false;
    let body = tail.replace(/<script>([\s\S]*?)<\/script>/g, (tag, engine) => {
      if (!replacements.every(([from]) => engine.indexOf(from) !== -1 && engine.indexOf(from) === engine.lastIndexOf(from))) return tag;
      for (const [from, to] of replacements) engine = engine.replace(from, () => to);
      applied = true;
      return '<script>' + engine + '</script>';
    });
    if (!applied) return markup;
    body = body.replace('function goToScan(n) {\n    const pages = api.pageManifest();',
      'function goToScan(n) {\n    api.ensureLayoutScan?.(n);\n    const pages = api.pageManifest();');
    return head + body;
  }

  root.LargeStandalone = {unpack, prepareLayout};
})(globalThis);
