'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const StandaloneStreamHash = require('../reader/library/standalone-stream-check.js');

test('SHA-256 known vectors, partial blocks and offset views', () => {
  for (const [text, digest] of [
    ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad']
  ]) {
    const hash = new StandaloneStreamHash();
    hash.update(Buffer.from(text));
    assert.equal(hash.hex(), digest);
    assert.equal(hash.hex(), digest);
    assert.throws(() => hash.update(Buffer.alloc(1)), /finalized/);
  }
  const data = Buffer.from(Array.from({ length: 1024 }, (_, i) => (53 * i + 7) % 256));
  for (const length of [0, 1, 55, 56, 57, 63, 64, 65, 119, 120, 721, 998]) {
    const bytes = data.subarray(9, 9 + length);
    const expected = createHash('sha256').update(bytes).digest('hex');
    for (const stride of [1, 17, 64, 91, 1057]) {
      const hash = new StandaloneStreamHash();
      for (let start = 0; start < length; start += stride) hash.update(bytes.subarray(start, start + stride));
      assert.equal(hash.hex(), expected);
    }
  }
});

test('SHA-256 preserves the high length word above 512 MiB using bounded input buffers', () => {
  const chunk = Buffer.alloc(4 * 1024 * 1024, 0x5a);
  const hash = new StandaloneStreamHash(), native = createHash('sha256');
  for (let i = 0; i < 128; i++) {
    hash.update(chunk);
    native.update(chunk);
  }
  const final = chunk.subarray(1, 14);
  native.update(final);
  hash.update(final);
  assert.equal(hash.hex(), native.digest('hex'));
});
