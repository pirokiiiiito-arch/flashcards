// Display BookMaker's two narrow annotation columns as a single inline unit.
// The shelf calls apply only after authenticating the private, standalone HTML.
(function (root) {
  'use strict';

  // Return verified layout plans for this reading copy before it is paginated.
  // Each descriptor identifies the rows before and after a printed note, its paired
  // columns, and duplicate OCR rows to remove. This table contains no book excerpts.
  function verifiedNotePlans(book) {
    if (book?.id !== 'book-bc518083d7d54ac39bf095839c71bc38' || !Array.isArray(book.entries)) return [];
    const layouts = [
      [7, 5, [[6,7]], 8, [], 0xb691b824],
      [7, 17, [[19,20],[21,23]], 22, [18], 0x94d45abc],
      [39, 2, [[1,4],[5,null]], 6, [3], 0xa9e85e76],
      [39, 17, [[18,19]], 20, [], 0xe9c9df2],
      [40, 17, [[18,19]], 20, [], 0x9c103db2],
      [45, 15, [[16,17]], 18, [], 0x3d1c84fe],
      [63, 15, [[14,17],[18,20]], 19, [16], 0x74cda308],
      [68, 12, [[11,17]], 13, [], 0x6527318b],
      [68, 13, [[15,16],[18,20]], 19, [14], 0x6c61dcd8],
      [68, 21, [[22,23]], 24, [], 0xd515a083],
      [71, 5, [[7,8],[9,11]], 10, [6], 0x1462ead0],
      [77, 11, [[14,15]], 16, [12,13], 0x786a6e1d],
      [88, 7, [[6,9],[10,12]], 11, [8], 0x1b3395aa],
      [113, 18, [[19,20]], 21, [], 0x32e20dd3],
      [162, 15, [[14,17],[18,19]], 20, [16], 0x5665c0b0],
      [169, 8, [[9,10]], 11, [], 0xc0de78e2],
      [171, 3, [[4,5]], 6, [], 0x3ce64435],
      [186, 17, [[20,21]], 22, [18,19], 0xe4735371],
      [195, 2, [[3,4]], 6, [5], 0xe8619eff],
      [195, 9, [[10,11]], 12, [], 0x1a35a18a],
      [196, 5, [[6,7]], 8, [], 0x2707800c],
      [206, 2, [[3,4]], 5, [], 0x1fe2ab3d],
      [208, 1, [[2,3]], 4, [], 0x93111805],
    ];
    const byId = new Map(book.entries.filter(row => row.kind === 'text').map(row => [row.id, row]));
    function fingerprint(rows) {
      let value = 2166136261;
      for (const row of rows) {
        const input = [row.id, row.type, row.text].join('\x00') + '\x01';
        for (let i = 0; i < input.length; i++) value = Math.imul(value ^ input.charCodeAt(i), 16777619);
      }
      return value >>> 0;
    }

    // Resolve every group before normalizing shared rows. A later edition or a manual
    // edit to any participating text must leave that group's reading untouched.
    const plans = [];
    for (const [scan, preceding, lanes, following, obsolete, expected] of layouts) {
      const row = n => byId.get('p' + String(scan).padStart(5, '0') + '-l' + String(n).padStart(3, '0'));
      const before = row(preceding), after = row(following), redundant = obsolete.map(row);
      const pairs = lanes.map(pair => pair.map(n => n === null ? null : row(n)));
      const sources = [before, ...pairs.flat().filter(r => r !== null), after, ...redundant];
      if (sources.some(r => !r || r.scan !== scan) || fingerprint(sources) !== expected) continue;
      plans.push({before, pairs, after, redundant});
    }

    const projected = new Map();
    const read = row => projected.get(row) ?? row.text;
    return Object.freeze(plans.map(({before, pairs, after, redundant}) => {
      const edits = new Map();
      function edit(row, next) {
        if (next === read(row)) return;
        projected.set(row, next);
        edits.set(row, next);
      }
      const first = pairs[0][0];
      switch (before.scan) {
        case 39:
          if (pairs[1] && !pairs[1][1]) {
            // The scan contains a two-character left column missing from the OCR.
            const right = pairs[1][0];
            pairs[1][1] = {...right, id: right.id + '-left', type: 'note', text: 'こと'};
          }
          break;
        case 63: edit(first, read(first).replace(/^、/, '')); break;
        case 68:
          if (pairs.length === 2) {
            const left = pairs[0][1];
            edit(left, read(left).replace('ハ', 'パ'));
          }
          break;
        case 71: edit(before, read(before).replace(/」」$/, '』')); break;
        case 88: edit(before, read(before).slice(0, read(before).indexOf('(') + 1)); break;
        case 162: edit(first, read(first).replace(/院$/, '駝')); break;
        case 171: edit(after, read(after).replace(/^い\)/, ')')); break;
        case 195:
          if (read(first).startsWith('一')) {
            edit(before, read(before).replace(/一$/, ''));
            edit(first, read(first).slice(1));
          }
          break;
      }
      if (!read(before).endsWith('(')) edit(before, read(before) + '(');
      return Object.freeze({
        before, after,
        pairs: Object.freeze(pairs.map(pair => Object.freeze(pair))),
        redundant: Object.freeze(redundant),
        edits: Object.freeze(Array.from(edits, e => Object.freeze(e)))
      });
    }));
  }

  function contiguousPlans(entries, reserved) {
    const plans = [];
    for (let i = 1; i + 2 < entries.length; i++) {
      const first = entries[i];
      if (first.type !== 'note' || reserved.has(first) || !/^\s*訳\s*注/u.test(first.text)) continue;
      const opener = entries[i - 1];
      if (opener.type !== 'body' || opener.scan !== first.scan || !/[（(]$/u.test(opener.text)) continue;
      const notes = [];
      let end = i;
      while (entries[end]?.type === 'note' && entries[end].scan === first.scan && !reserved.has(entries[end])) {
        notes.push(entries[end++]);
      }
      const after = entries[end];
      if (!after || after.scan !== first.scan || after.type !== 'body' || !/^[）)]/u.test(after.text) ||
          notes.length % 2 || notes.some(row => !row.text.trim() || Array.from(row.text).length > 32)) continue;
      let before = opener, redundant = [], edits = [];
      if (/^[（(]$/u.test(opener.text)) {
        before = entries[i - 2];
        if (before?.type !== 'body' || before.scan !== first.scan) continue;
        redundant = [opener];
        edits = [[before, before.text + opener.text]];
      }
      const pairs = [];
      for (let n = 0; n < notes.length; n += 2) pairs.push(notes.slice(n, n + 2));
      plans.push({before, after, redundant, edits, pairs});
      i = end;
    }
    return plans;
  }

  function prepareWarichu(book, verifiedPlans, findAdjacent) {
    const known = verifiedPlans(book).filter(plan => plan.edits.every(([row, text]) =>
      text.startsWith(row.text) || ![row.ruby, row.printedRuby, row.draftRuby].some(spans => spans?.length)));
    const reserved = new Set(known.flatMap(plan => plan.pairs.flat()));
    const plans = [...known, ...findAdjacent(book.entries, reserved)];
    const rightToLeft = new Map();
    const omit = new Set();
    const project = new Map();
    const following = new Map();
    const transcriptOrder = new Map();
    function rowView(row) {
      if (!project.has(row)) project.set(row, {...row});
      return project.get(row);
    }
    for (const {before, after, pairs, redundant, edits} of plans) {
      for (const [row, text] of edits || []) rowView(row).text = text;
      for (const row of redundant || []) omit.add(row);
      const members = pairs.flat();
      for (const [index, row] of members.entries()) {
        // The side-by-side original comparison independently sorts OCR rows.
        // Position the smaller columns between their surrounding body rows there too.
        transcriptOrder.set(row.id, before.order + (index + 1) / (members.length + 1));
        omit.add(row);
        Object.assign(rowView(row), {joinPrevious:true, quoteMode:'inline'});
      }
      for (const [right, left] of pairs) rightToLeft.set(right.id, left.id);
      rowView(after).joinPrevious = true;
      following.set(before, members);
    }
    // Use a display projection. The OCR and image data embedded in the book stay intact.
    if (plans.length) {
      book.entries = book.entries.flatMap(row => omit.has(row) ? [] :
        [project.get(row) || row, ...(following.get(row) || []).map(rowView)]);
    }
    function ranges(sourceRanges) {
      const notes = [];
      for (let i = 0; i + 1 < sourceRanges.length; i++) {
        const a = sourceRanges[i], b = sourceRanges[i + 1];
        if (rightToLeft.has(a.id) && rightToLeft.get(a.id) === b.id) {
          notes.push({start:a.start, middle:b.start, end:b.end});
        }
      }
      return notes.length ? notes : undefined;
    }
    function slice(notes, off, size) {
      if (!notes) return;
      const out = [];
      for (const r of notes) {
        if (r.start >= off + size || r.end <= off) continue;
        const clip = at => Math.max(0, Math.min(size, at - off));
        out.push({start:clip(r.start), middle:clip(r.middle), end:clip(r.end)});
      }
      return out.length ? out : undefined;
    }
    function crossing(block, at) {
      return block.warichu?.find(r => {
        // Keep the opening and closing brackets attached to their own pair.
        const start = r.start - Number(/[（(]/u.test(block.units[r.start - 1] || ''));
        const end = r.end + Number(/[）)]/u.test(block.units[r.end] || ''));
        return start < at && at < end;
      });
    }
    const segmenter = typeof Intl.Segmenter === 'function' ?
      new Intl.Segmenter('ja', {granularity:'grapheme'}) : null;
    function paint(el, part, write) {
      if (!part.warichu) return false;
      const text = part.displayText ?? part.text;
      const units = segmenter ? [...segmenter.segment(text)].map(x => x.segment) : Array.from(text);
      function append(parent, start, end, className) {
        if (start >= end && !className) return;
        const node = document.createElement('span');
        if (className) node.className = className;
        const value = units.slice(start, end).join('');
        const ruby = part.ruby?.filter(r => r.start >= start && r.end <= end)
          .map(r => ({...r, start:r.start - start, end:r.end - start}));
        write(node, value, {displayText:value, ruby,
          before:(part.before + units.slice(0, start).join('')).slice(-3),
          after:(units.slice(end).join('') + part.after).slice(0, 3)});
        parent.append(node);
      }
      let at = 0;
      for (const r of part.warichu) {
        append(el, at, r.start);
        const note = document.createElement('span');
        note.className = 'book-warichu';
        note.style.setProperty('--warichu-units', Math.max(1, r.middle - r.start, r.end - r.middle));
        append(note, r.start, r.middle, 'warichu-lane');
        append(note, r.middle, r.end, 'warichu-lane');
        el.append(note);
        at = r.end;
      }
      append(el, at, units.length);
      return true;
    }
    return {ranges, slice, crossing, paint, order: row => transcriptOrder.get(row.id) ?? row.order};
  }

  const css = `.text-flow .book-warichu{display:inline-flex;writing-mode:vertical-rl;flex-direction:column;
    align-items:flex-start;vertical-align:baseline;font-size:.54em;line-height:1;letter-spacing:0;
    text-indent:0;white-space:nowrap}.text-flow .warichu-lane{display:block;white-space:pre}`;

  // The measuring flow has the same vertical inline size as the visible flow.
  // Reserve room for the brackets, and use the regular note size whenever it fits.
  const responsive = '@supports (font-size:1cqi){.text-flow{container-type:inline-size}' +
    '.text-flow .book-warichu{font-size:min(.54em,calc((100cqi - 2.5 * var(--size)) / var(--warichu-units,1)))}}';
  function styleScript(value) {
    return "document.head.appendChild(document.createElement('style')).textContent=" + JSON.stringify(value) + ";\n";
  }

  function apply(markup) {
    // Work on the scripts following the private book JSON (which can exceed 60 MB).
    const start = markup.lastIndexOf('window.BookLayout = (() => {');
    if (start < 0) return markup;
    let tail = markup.slice(start);
    if (!tail.includes("version:'novel-v1'")) return markup;
    const embedded = markup.lastIndexOf('const bookWarichu = ', start);
    if (embedded >= 0) {
      // Older PC exports already contain the two-lane renderer.
      const existing = markup.slice(embedded, start);
      const mark = "note.className = 'book-warichu';";
      if (existing.includes('--warichu-units') || !existing.includes(mark)) return markup;
      const sized = existing.replace(mark, mark +
        "\n        note.style.setProperty('--warichu-units', Math.max(1, r.middle - r.start, r.end - r.middle));");
      return markup.slice(0, embedded) + sized + styleScript(responsive) + tail;
    }
    const hooks = [
      ['.sort((a,b)=>a.order-b.order)', '.sort((a,b)=>bookWarichu.order(a)-bookWarichu.order(b))'],
      ['    if (row.printedContents || row.printedContentsText) {',
       '    if (bookWarichu.paint(el, p, write)) return true;\n    if (row.printedContents || row.printedContentsText) {'],
      ['{start,end:preceding.units.length,scan:b.scan}', '{start,end:preceding.units.length,scan:b.scan,id:b.id}'],
      ['{start:0,end:b.units.length,scan:b.scan}', '{start:0,end:b.units.length,scan:b.scan,id:b.id}'],
      [' for(const block of logical){', ' for(const block of logical){\n  block.warichu=bookWarichu.ranges(block.sourceRanges);'],
      [' return {ruby,type:b.type,id:b.id,', ' return {ruby,warichu:bookWarichu.slice(b.warichu,off,n),type:b.type,id:b.id,'],
      ['function g404Protected(b,point){', 'function g404Protected(b,point){\n if(bookWarichu.crossing(b,point))return true;'],
      ['if(b.ruby&&rubyInside(b.ruby,point))continue;', 'if(bookWarichu.crossing(b,point)||(b.ruby&&rubyInside(b.ruby,point)))continue;'],
    ];
    if (!hooks.every(([needle]) => tail.includes(needle))) return markup;
    for (const [needle, replacement] of hooks) tail = tail.split(needle).join(replacement);
    const init = 'const bookWarichu = (' + prepareWarichu + ')(window.READER_BOOK,' +
      verifiedNotePlans + ',' + contiguousPlans + ');\n';
    // Place the shared state in the outer script scope for both BookLayout and the pager.
    return markup.slice(0, start) + init + styleScript(css + responsive) + tail;
  }

  const api = {apply};
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BookmakerWarichu = api;
})(typeof window === 'object' ? window : null);
