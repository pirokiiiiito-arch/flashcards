// One owner's private, machine-proofread reading copies. This signature makes no editorial approval claim.
import {blobRoot} from './shelf-registration.mjs';

export const draftStatus = '自動校正済み・目視未確認';
const publicSPKI = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEIplDryA9HQEYXBj+RKvCmS9F7Plv8h/csCzjJ938ax3Z07ikPuA5+d80bYUAl2MUdh/zVVFRDsqfmVpz17K/YA==';
const decode = value => Uint8Array.from(atob(value), ch => ch.charCodeAt(0));
const positive = value => Number.isSafeInteger(value) && value > 0;
const hash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
let signingKey;

export function draftSigningText(book, record) {
  return JSON.stringify(['private-shelf-auto-ocr-v1', book.id, book.title, book.subtitle || '',
    book.status, book.scans, book.totalBytes, book.parts.map(part => [part.id, part.size]),
    record.version, record.revision, record.sha256, record.chunkRoot]);
}

export async function admitDraftEntry(book) {
  const record = book?.draftV1;
  if (!record || record.version !== 1 || !Number.isSafeInteger(record.revision) || record.revision < 0 ||
      book.status !== draftStatus ||
      book.format !== 'unified-zip-v1' || !/^book-[a-f0-9]{32}$/.test(book.id) ||
      typeof book.title !== 'string' || !book.title.trim() || !positive(book.scans) ||
      !positive(book.totalBytes) || !Array.isArray(book.parts) || !book.parts.length ||
      !hash(record.sha256) || !hash(record.chunkRoot) || typeof record.signature !== 'string' ||
      !/^[A-Za-z0-9+/]{85}[AQgw]==$/.test(record.signature)) return null;
  const ids = new Set();
  let bytes = 0;
  for (const part of book.parts) {
    if (!part || typeof part.id !== 'string' || !/^[A-Za-z0-9_-]{12,128}$/.test(part.id) ||
        ids.has(part.id) || !positive(part.size)) return null;
    ids.add(part.id);
    bytes += part.size;
  }
  if (bytes !== book.totalBytes) return null;
  signingKey ||= crypto.subtle.importKey('spki', decode(publicSPKI),
    {name:'ECDSA', namedCurve:'P-256'}, false, ['verify']);
  const valid = await crypto.subtle.verify({name:'ECDSA', hash:'SHA-256'}, await signingKey,
    decode(record.signature), new TextEncoder().encode(draftSigningText(book, record)));
  return valid ? {channel:'auto-ocr', bytes, sha256:record.sha256, chunkRoot:record.chunkRoot} : null;
}

export async function admitDraftBlob(book, blob) {
  const admitted = await admitDraftEntry(book);
  if (!admitted || admitted.bytes !== blob.size || await blobRoot(blob) !== admitted.chunkRoot) {
    throw new Error('自動校正した本の署名または書籍データが一致しません。');
  }
  return admitted;
}
