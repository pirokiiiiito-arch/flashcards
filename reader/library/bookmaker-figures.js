// Compatibility for an existing BookMaker edition whose printed illustration
// sheets were exported as body rows followed by an empty figure. Run only
// after the shelf has authenticated the standalone HTML.
(function (root) {
  'use strict';

  function prepareIllustrations(book) {
    const linesByFigure = new Map();
    const segmenter = typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter('ja', {granularity:'grapheme'}) : null;
    const units = value => segmenter
      ? Array.from(segmenter.segment(value), item => item.segment) : Array.from(value);
    const removed = new Set();
    for (let scan = 15; scan <= 20; scan++) {
      const rows = book.entries.filter(row => row.scan === scan);
      const figure = rows.at(-1);
      const original = book.originals.find(row => row.scan === scan);
      if (!original?.src || figure?.kind !== 'image' || !figure.src || figure.caption !== '' ||
          figure.captionRows?.length || figure.sourceScans?.length !== 1 || figure.sourceScans[0] !== scan) continue;
      const first = rows.findIndex(row => row.type === 'body');
      if (first < 1 || rows.slice(0, first).some(row => row.type !== 'heading')) continue;
      const labels = rows.slice(first, -1);
      if (!labels.length || labels.some(row => row.kind !== 'text' || row.type !== 'body' ||
          !row.text || row.joinPrevious || row.ruby?.length || row.printedRuby?.length || row.draftRuby?.length)) continue;

      // Keep the logical positions of every printed character, including the
      // one position formerly occupied by the trailing captionless image.
      // Line breaks are rendered from source row boundaries, without adding
      // characters between adjacent rows in the bookmark coordinate system.
      const starts = [];
      let length = 0;
      for (const row of labels) {
        starts.push(length);
        length += units(row.text).length;
      }
      const caption = labels.map(row => row.text).join('') + '\n';
      if (units(caption).length !== length + 1) continue;
      figure.originalScan = scan;
      figure.caption = caption;
      figure.captionRows = labels.map(row => ({...row, type:'caption', joinPrevious:false}));
      linesByFigure.set(figure.id, starts);
      for (const row of labels) removed.add(row);
    }
    book.entries = book.entries.filter(row => !removed.has(row));

    // Use the same line layout for the hidden measurer and the visible caption.
    // The standard engine retains the image while the caption pages turn.
    return function paintLines(el, figure, start, text) {
      const starts = linesByFigure.get(figure.id);
      if (!starts) return false;
      const chars = units(text), end = start + chars.length;
      let offset = 0;
      const fragment = document.createDocumentFragment();
      for (const next of starts) {
        if (next <= start) continue;
        if (next >= end) break;
        fragment.append(chars.slice(offset, next - start).join(''), document.createElement('br'));
        offset = next - start;
      }
      fragment.append(chars.slice(offset).join(''));
      el.replaceChildren(fragment);
      return true;
    };
  }

  function apply(markup, sha256) {
    if (sha256 !== 'b9a4bf14bf267ff042fa488c38235eeb0e81dc4d0c8b2f9b0690e257406b35e2') return markup;
    const hook = 'window.BookLayout = (() => {';
    const start = markup.lastIndexOf(hook);
    const caption = 'function caption(el, figure, start, text, write) {';
    if (start < 0 || markup.lastIndexOf('const paintIllustrationLines = ', start) >= 0) return markup;
    const tail = markup.slice(start);
    if (!tail.includes(caption)) return markup;
    return markup.slice(0, start) + 'const paintIllustrationLines = (' + prepareIllustrations +
      ')(window.READER_BOOK);\n' + tail.replace(caption, caption +
      '\n    if (paintIllustrationLines(el, figure, start, text)) return;');
  }

  const api = {apply};
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BookmakerFigures = api;
})(typeof window === 'object' ? window : null);
