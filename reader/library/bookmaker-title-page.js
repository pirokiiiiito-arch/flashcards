// Apply the title and volume readings checked against this edition's printed pages.
(function (root) {
  'use strict';

  function prepareTitle(book) {
    const title = 'O・ヘンリ短編集', volume = '（一）';
    const legacy = book.sourceVolumeReferences !== 1 && book.id === 'book-bc518083d7d54ac39bf095839c71bc38';
    const source = 'bd8ea4dc0d14d9a97f6975e796c77bf8275a95325ae6cedd594a0e0c437c0e32';
    let heading;
    if (!Array.isArray(book.entries)) return {paint: () => false};
    book.entries = book.entries.map(row => {
      if (row.kind !== 'text') return row;
      if (row.scan === 4 && row.id === 'p00004-l001' && row.type === 'heading') {
        const native = row.printedTitleVolume === volume &&
          book.originals?.some(o => o.scan === 4 && o.sha256 === source);
        const corrected = title + volume;
        const knownMisread = legacy && row.text === title + '〕';
        if (!knownMisread && !(row.text === corrected && (legacy || native))) return row;
        if (row.text !== corrected && [row.ruby, row.printedRuby, row.draftRuby].some(spans => spans?.length)) return row;
        heading = row.text === corrected ? row : {...row, text:corrected};
        return heading;
      }
      if (legacy && row.scan === 256 && row.type === 'body' &&
          ![row.ruby, row.printedRuby, row.draftRuby].some(spans => spans?.length)) {
        const prefix = '*新潮文庫『' + title, suffix = '』収録作品';
        if (row.id === 'p00256-l004' && row.text === prefix + '二〕' + suffix)
          return {...row, text:prefix + '（二）' + suffix};
        if (row.id === 'p00256-l009' && row.text === prefix + '(二)' + suffix)
          return {...row, text:prefix + '（三）' + suffix};
      }
      return row;
    });
    function paint(el, row, part, write) {
      if (!heading || row !== heading || part.type !== 'heading') return false;
      const from = part.headingFrom ?? 0, to = from + part.text.length;
      if (heading.text.slice(from, to) !== part.text) return false;
      // Preserve any custom ruby spanning a style boundary with the normal ruby renderer.
      const spans = part.ruby || [];
      if (spans.some(r => [1, title.length].some(edge => from + r.start < edge && edge < from + r.end))) return false;
      function run(lo, hi, className) {
        const start = Math.max(lo, from), end = Math.min(hi, to);
        if (end <= start) return;
        const node = document.createElement('span');
        if (className) node.className = className;
        const ruby = spans.filter(r => from + r.start >= start && from + r.end <= end)
          .map(r => ({...r, start:from + r.start - start, end:from + r.end - start}));
        const text = heading.text.slice(start, end);
        write(node, text, {displayText:text, ruby});
        el.append(node);
      }
      run(0, 1, 'book-title-initial');
      run(1, title.length, '');
      run(title.length, heading.text.length, 'book-title-volume');
      return true;
    }
    return {paint};
  }

  const css = '.text-flow .book-title-initial{text-orientation:upright}' +
    '.text-flow .book-title-volume{display:inline-block;writing-mode:horizontal-tb;font-size:.67em;' +
    'line-height:1;vertical-align:baseline;white-space:nowrap;margin-top:1.1em;font-feature-settings:"palt"}';

  function apply(markup) {
    const start = markup.lastIndexOf('window.BookLayout = (() => {');
    if (start < 0 || markup.lastIndexOf('const bookmakerTitlePage = ', start) >= 0) return markup;
    const tail = markup.slice(start);
    const hook = '      el.dataset.headingLevel = row.level;';
    if (!tail.includes(hook) || !tail.includes("version:'novel-v1'")) return markup;
    const init = 'const bookmakerTitlePage = (' + prepareTitle + ')(window.READER_BOOK);\n' +
      "document.head.appendChild(document.createElement('style')).textContent=" + JSON.stringify(css) + ';\n';
    return markup.slice(0, start) + init + tail.replace(hook, hook +
      '\n      if (bookmakerTitlePage.paint(el, row, p, write)) return true;');
  }
  const api = {apply};
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BookmakerTitlePage = api;
})(typeof window === 'object' ? window : null);
