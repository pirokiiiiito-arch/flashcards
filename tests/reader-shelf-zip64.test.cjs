'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const {crc32} = require('node:zlib');

const html = fs.readFileSync(path.join(__dirname, '../reader/library/read.html'), 'utf8');
const parser = html.slice(html.indexOf('function makeCrcTable()'), html.indexOf('const POSITION_KEY='));
const ZipBook = vm.runInNewContext(parser + '\nZipBook', {TextDecoder});
const sentinel = 0xffffffff;

// A slice retains offsets just like a Blob. Allocating its bytes is allowed only for
// small ranges so a regression that reads a complete large member fails immediately.
function sparseBlob(size, ranges, base = 0) {
  return {
    size,
    slice(start = 0, end = size) {
      assert.ok(start >= 0 && start <= end && end <= size);
      return sparseBlob(end - start, ranges, base + start);
    },
    async arrayBuffer() {
      assert.ok(size <= 70000, 'attempted to materialize a large byte range');
      const out = Buffer.alloc(size);
      for (const [at, bytes] of ranges) {
        const from = Math.max(base, at), to = Math.min(base + size, at + bytes.length);
        if (from < to) bytes.copy(out, from - base, from - at, to - at);
      }
      return out.buffer;
    }
  };
}

function fixture({dataSize = 4, zip64 = false, offsetOnly = false, member = 'reader.html',
                  badExtra = false, badLocator = false, badDisk = false, badLocal = false} = {}) {
  const ranges = [], records = [];
  let next = 0;
  function entry(name, length, content, values) {
    const at = next, nameBytes = Buffer.from(name), crc = content ? crc32(content) : 0;
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50);
    head.writeUInt32LE(Math.min(sentinel, length), 18);
    head.writeUInt32LE(Math.min(sentinel, length), 22);
    head.writeUInt16LE(nameBytes.length, 26);
    if (badLocal && name === 'manifest.json') head.writeUInt16LE(60000, 28);
    ranges.push([at, head], [at + head.length, nameBytes]);
    const start = at + head.length + nameBytes.length;
    if (content) ranges.push([start, content]);
    next = start + length;
    const numbers = {uncompressed:length, compressed:length, localOffset:at};
    const extra = Buffer.alloc(values.length ? 4 + 8 * values.length : 0);
    if (values.length) {
      extra.writeUInt16LE(1);
      extra.writeUInt16LE(extra.length - (badExtra ? 3 : 4), 2);
      for (const [i, key] of values.entries()) extra.writeBigUInt64LE(BigInt(numbers[key]), 4+i*8);
    }
    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50);
    record.writeUInt32LE(crc, 16);
    for (const [key, pos] of [['compressed',20],['uncompressed',24],['localOffset',42]]) {
      record.writeUInt32LE(values.includes(key) ? sentinel : numbers[key], pos);
    }
    record.writeUInt16LE(nameBytes.length, 28);
    record.writeUInt16LE(extra.length, 30);
    records.push(record, nameBytes, extra);
  }
  entry(member, dataSize, null, zip64 && !offsetOnly ? ['uncompressed','compressed'] : []);
  const manifest = Buffer.from('{"schema":1}');
  entry('manifest.json', manifest.length, manifest, zip64 ? ['localOffset'] : []);
  const directory = Buffer.concat(records);
  const directoryOffset = next;
  ranges.push([next, directory]);
  next += directory.length;
  if (zip64) {
    const record = Buffer.alloc(56), locator = Buffer.alloc(20);
    record.writeUInt32LE(0x06064b50);
    record.writeBigUInt64LE(44n, 4);
    record.writeBigUInt64LE(2n, 24);
    record.writeBigUInt64LE(2n, 32);
    record.writeBigUInt64LE(BigInt(directory.length), 40);
    record.writeBigUInt64LE(BigInt(directoryOffset), 48);
    locator.writeUInt32LE(0x07064b50);
    locator.writeBigUInt64LE(BigInt(next + (badLocator ? 1 : 0)), 8);
    locator.writeUInt32LE(1, 16);
    ranges.push([next, record], [next+56, locator]);
    next += 76;
  }
  const footer = Buffer.alloc(22);
  footer.writeUInt32LE(0x06054b50);
  footer.writeUInt16LE(badDisk ? 1 : 0, 4);
  for (const p of [8,10]) footer.writeUInt16LE(2, p);
  footer.writeUInt32LE(directory.length, 12);
  footer.writeUInt32LE(Math.min(directoryOffset, sentinel), 16);
  ranges.push([next, footer]);
  return sparseBlob(next+22, ranges);
}

test('book ZIP admits classic, ZIP64 2 GiB offsets and ZIP64 sizes above 4 GiB', async () => {
  for (const config of [{}, {dataSize:2400000000, zip64:true, offsetOnly:true},
                        {dataSize:5100000000, zip64:true}]) {
    const book = await new ZipBook(fixture(config)).index();
    assert.equal(await book.readText('manifest.json'), '{"schema":1}');
    const {entry, blob} = await book.dataSlice('reader.html');
    assert.equal(entry.uncompressed, config.dataSize ?? 4);
    assert.equal(blob.size, entry.uncompressed);
    if (config.dataSize) await assert.rejects(book.readBytes('reader.html'), /分割/);
  }
});

test('malformed ZIP64, multi-disk, and oversized ordinary members are rejected', async () => {
  for (const options of [{badExtra:true}, {badLocator:true}, {badDisk:true}]) {
    await assert.rejects(new ZipBook(fixture({zip64:true,...options})).index(), /ZIP/);
  }
  await assert.rejects(new ZipBook(fixture({member:'thumbnail.jpg', dataSize:2400000000})).index(), /大きすぎ/);
  const overlapping = await new ZipBook(fixture({badLocal:true})).index();
  await assert.rejects(overlapping.readText('manifest.json'), /データ領域/);
});
