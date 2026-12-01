// Compatibility for the signed BookMaker edition that exported numbered
// illustration sheets as ordinary text followed by an uncaptioned crop.
(function (root) {
  'use strict';

  function prepareSourceSheets(book) {
    const sourceSpans = new Map(), removed = new Set();
    const segmenter = typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter('ja', {granularity:'grapheme'}) : null;
    const length = text => segmenter
      ? Array.from(segmenter.segment(text)).length : Array.from(text).length;

    for (let scan = 15; scan <= 20; scan++) {
      const rows = book.entries.filter(row => row.scan === scan);
      const figure = rows.at(-1), original = book.originals.find(row => row.scan === scan);
      if (!original?.src || figure?.kind !== 'image' || !figure.src || figure.caption !== '' ||
          figure.captionRows?.length || figure.sourceScans?.length !== 1 || figure.sourceScans[0] !== scan) continue;
      const first = rows.findIndex(row => row.type === 'body');
      if (first < 1 || rows.slice(0, first).some(row => row.type !== 'heading')) continue;
      const labels = rows.slice(first, -1);
      if (!labels.length || labels.some(row => row.kind !== 'text' || row.type !== 'body' ||
          !row.text || row.joinPrevious || row.ruby?.length || row.printedRuby?.length || row.draftRuby?.length)) continue;

      // This export lacks the column coordinates and wrapped-line links needed
      // to reflow the printed table. Keep the OCR in the comparison view and
      // use the intact original as the single reading page.
      figure.originalScan = scan;
      figure.captionRows = labels;
      let span = 1; // the trailing image's original position
      for (const row of labels) {
        span += length(row.text);
        removed.add(row);
      }
      sourceSpans.set(figure.id, span);
    }
    book.entries = book.entries.filter(row => !removed.has(row));
    // Both typesetters must account for the same source range. Old bookmarks
    // inside a sheet resolve to its single page; points beyond it do not move.
    return figure => sourceSpans.get(figure.id) ?? Math.max(1, figure.units.length);
  }

  function apply(markup, sha256) {
    if (sha256 !== 'b9a4bf14bf267ff042fa488c38235eeb0e81dc4d0c8b2f9b0690e257406b35e2') return markup;
    const start = markup.lastIndexOf('window.BookLayout = (() => {');
    if (start < 0 || markup.lastIndexOf('const figureSourceSpan = ', start) >= 0) return markup;
    let tail = markup.slice(start);
    const barePage = "if(!f.units.length)return [{kind:'image',figure:i,caption:'',start,end:start+1,subpage:1,scan:f.scan}];";
    const groupSpan = 'Math.max(1, figures[item.figure].units.length)';
    if (!tail.includes(barePage)) return markup;
    if (tail.includes('const largePages=')) {
      if (!tail.includes(groupSpan)) return markup;
      tail = tail.replace(groupSpan, 'figureSourceSpan(figures[item.figure])');
    }
    tail = tail.replace(barePage, barePage.replace('end:start+1', 'end:start+figureSourceSpan(f)'));
    return markup.slice(0, start) + 'const figureSourceSpan = (' + prepareSourceSheets +
      ')(window.READER_BOOK);\n' + tail;
  }

  const api = {apply};
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BookmakerFigures = api;
})(typeof window === 'object' ? window : null);
