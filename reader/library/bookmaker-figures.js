// Restore readable captions in older authenticated BookMaker exports. Printing
// order is never inferred from OCR item numbers or from the text of a label.
(function (root) {
  'use strict';

  function prepareCaptions(book, legacy) {
    const linesByFigure = new Map();
    const segmenter = typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter('ja', {granularity:'grapheme'}) : null;
    const units = value => segmenter
      ? Array.from(segmenter.segment(value), item => item.segment) : Array.from(value);
    function displayText(row) {
      // One source-checked subtitle glyph in the signed legacy edition.
      if (legacy && row.scan === 20 && row.id === 'p00020-l002' &&
          row.type === 'heading' && row.text.length === 14 && row.text[3] === 'パ') {
        return row.text.slice(0,3) + 'バ' + row.text.slice(4);
      }
      return row.text;
    }

    const sheets = new Map(), removed = new Set();
    for (const row of book.entries) {
      if (row.kind !== 'image') continue;
      if (legacy ? (row.scan >= 15 && row.scan <= 20) :
          (book.sourceLayoutVersion === 1 && Array.isArray(row.sourceLayoutRows))) {
        sheets.set(row.scan, []);
      }
    }
    for (const row of book.entries) sheets.get(row.scan)?.push(row);

    for (const [scan, rows] of sheets) {
      const figure = rows.at(-1);
      if (figure.kind !== 'image' || (!figure.src && figure.originalScan !== scan) ||
          rows.slice(0,-1).some(row => row.kind !== 'text') ||
          figure.sourceScans?.length !== 1 || figure.sourceScans[0] !== scan) continue;

      const headings = rows.slice(0, -1).filter(row => row.type === 'heading');
      let printed, groupedHeadings;
      if (legacy) {
        const labels = rows.slice(headings.length, -1);
        if (figure.caption !== '' || figure.captionRows?.length || !labels.length ||
            headings.some((row,i) => rows[i] !== row) ||
            labels.some(row => row.type !== 'body' || row.joinPrevious)) continue;
        printed = labels;
        groupedHeadings = headings;
      } else {
        if (rows.length !== headings.length + 1 || !Array.isArray(figure.sourceLayoutRows)) continue;
        printed = figure.sourceLayoutRows.filter(row => row.kind === 'text');
        // A local title immediately followed by a same-level parenthesized
        // subtitle belongs to the plate. Leave unqualified chapter heads alone.
        groupedHeadings = headings.length === 2 && headings[0].level === headings[1].level &&
          /^[（(].*[）)]$/u.test(headings[1].text.trim()) ? headings : [];
      }

      const prefix = [...groupedHeadings, ...printed];
      const nativeCaption = figure.caption || '';
      if ((!prefix.length && !nativeCaption) || prefix.some(row => !row.text)) continue;
      const runs = [], ruby = [];
      let count = 0, points = 0;
      for (const row of prefix) {
        runs.push({start:count, heading:row.type === 'heading' ? row.level || 2 : 0});
        for (const span of row.printedRuby || row.ruby || []) {
          ruby.push({...span, start:points + span.start, end:points + span.end});
        }
        count += units(row.text).length;
        points += Array.from(row.text).length;
      }
      if (nativeCaption) runs.push({start:count, native:true});
      for (const span of figure.captionRuby || []) {
        ruby.push({...span, start:points + span.start, end:points + span.end});
      }
      // Keep the old grapheme coordinates. Row breaks are painted from the
      // ledger; a trailing newline occupies the old captionless image's point.
      const joined = prefix.map(displayText).join('') + (nativeCaption || '\n');
      if (units(joined).length !== count + Math.max(1, units(nativeCaption).length)) continue;
      figure.caption = joined;
      figure.captionRows = [...prefix, ...(figure.captionRows || [])];
      figure.captionRuby = ruby;
      figure.title = (figure.title || '図版 ' + scan) + '（読取順未確認）';
      delete figure.sourceLayoutRows;
      linesByFigure.set(figure.id, runs);
      for (const row of groupedHeadings) removed.add(row);
      if (legacy) for (const row of printed) removed.add(row);
    }
    if (removed.size) book.entries = book.entries.filter(row => !removed.has(row));

    // Used by both the hidden measurer and the live pane. The standard
    // caption routine still draws ruby and the reader still owns pagination.
    return function paint(el, figure, start, text, write, nativePaint) {
      const runs = linesByFigure.get(figure.id);
      if (!runs) return false;
      const chars = units(text), end = start + chars.length;
      const fragment = document.createDocumentFragment();
      let written = false;
      for (let i = 0; i < runs.length; i++) {
        const run = runs[i], from = Math.max(start, run.start);
        const to = Math.min(end, runs[i + 1]?.start ?? end);
        if (to <= from) continue;
        const node = document.createElement(run.heading ? 'strong' : 'span');
        if (run.heading) {
          node.setAttribute('role','heading');
          node.setAttribute('aria-level',String(run.heading));
        }
        nativePaint(node, figure, from, chars.slice(from-start,to-start).join(''), write);
        node.style.whiteSpace = run.native ? 'pre-line' : 'normal';
        if (written) fragment.append(document.createElement('br'));
        fragment.append(node);
        written = true;
      }
      el.replaceChildren(fragment);
      return true;
    };
  }

  function apply(markup, sha256) {
    const legacy = sha256 === 'b9a4bf14bf267ff042fa488c38235eeb0e81dc4d0c8b2f9b0690e257406b35e2';
    const hook = 'window.BookLayout = (() => {', start = markup.lastIndexOf(hook);
    if (start < 0 || markup.lastIndexOf('const paintSheetCaption = ', start) >= 0) return markup;
    const tail = markup.slice(start);
    const signature = 'function caption(el, figure, start, text, write) {';
    if (!tail.includes(signature) || (!legacy && !(tail.includes('BookLayout.useSourceLayout(f,entry);') &&
        tail.includes("figure.caption = '';\n    figure.units.length = span;")))) return markup;
    const init = 'const paintSheetCaption = (' + prepareCaptions + ')(window.READER_BOOK,' + legacy + ');\n';
    return markup.slice(0,start) + init + tail.replace(signature, signature +
      '\n    if (!paintSheetCaption(el, figure, start, text, write, paintNativeCaption))' +
      ' paintNativeCaption(el, figure, start, text, write);\n  }\n  ' +
      signature.replace('function caption(', 'function paintNativeCaption('));
  }

  const api = {apply};
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BookmakerFigures = api;
})(typeof window === 'object' ? window : null);
