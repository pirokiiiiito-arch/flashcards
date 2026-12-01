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

  root.LargeStandalone = {unpack};
})(globalThis);
