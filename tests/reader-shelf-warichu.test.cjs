const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {apply} = require('../reader/library/bookmaker-warichu.js');

const pager = fs.readFileSync(path.join(__dirname, '../templates/reader/v2/novel.js'), 'utf8');
const layout = `window.BookLayout = (() => {
  function order(rows) { return [...rows].sort((a,b)=>a.order-b.order); }
  function decorate(el, row, p, write) {
    if (row.printedContents || row.printedContentsText) { return false; }
    return false;
  }
  return {order, decorate};
})();
`;
const markup = layout + pager;
const graphemes = new Intl.Segmenter('ja', {granularity:'grapheme'});
const units = s => [...graphemes.segment(s)].map(it => it.segment);
const row = (order, type, text, scan = 1) => ({kind:'text', id:'test-' + order, order, type, text, scan});

function node() {
  return {children:[], style:{setProperty(name, value) { this[name] = value; }},
    append(child) { this.children.push(child); }};
}
function open(book) {
  const document = {createElement:node, head:{appendChild:child => child}};
  const ctx = vm.createContext({window:{READER_BOOK:book}, document, Intl});
  const patched = apply(markup);
  const pagerStart = patched.indexOf(pager.slice(0, 70));
  assert.ok(pagerStart > 0);
  vm.runInContext(patched.slice(0, pagerStart), ctx);
  return {api:vm.runInContext('bookWarichu', ctx), layout:ctx.window.BookLayout};
}

test('paired notes and adjacent body form one stream while standalone notes retain their line', () => {
  const original = [row(0, 'body', '花'), row(1, 'body', '（'), row(2, 'note', '訳注'),
    row(3, 'note', 'か\u3099字'), row(4, 'body', '）へ。'), row(5, 'note', '巻末の注')];
  const book = {id:'synthetic', entries:original};
  const {api, layout} = open(book);
  assert.deepEqual(Array.from(book.entries, r => r.text), ['花（', '訳注', 'か\u3099字', '）へ。', '巻末の注']);
  assert.deepEqual(Array.from(book.entries, r => !!r.joinPrevious), [false, true, true, true, false]);
  assert.equal(original[0].text, '花');
  assert.equal(original[2].joinPrevious, undefined);
  assert.equal(book.entries.at(-1), original.at(-1));

  const ranges = [];
  let length = 0;
  for (const r of book.entries.slice(0, -1)) {
    const start = length;
    length += units(r.text).length;
    ranges.push({id:r.id, start, end:length});
  }
  const text = book.entries.slice(0, -1).map(r => r.text).join('');
  const paired = api.ranges(ranges), block = {units:units(text), warichu:paired};
  assert.equal(paired.length, 1);
  assert.deepEqual([paired[0].start, paired[0].middle, paired[0].end], [2,4,6]);
  for (const boundary of [2,3,4,5,6]) assert.ok(api.crossing(block, boundary));
  for (const boundary of [1,7]) assert.equal(api.crossing(block, boundary), undefined);
  assert.equal(api.slice(paired, 7, 1), undefined);

  // Start this page at the opening bracket. The left lane has a combining
  // character before its ruby base. Relative offsets must count graphemes.
  const part = {text:units(text).slice(1).join(''), before:'花', after:'',
    warichu:api.slice(paired, 1, length - 1), ruby:[{start:4,end:5,reading:'じ'}]};
  const root = node();
  function write(target, text, part) { target.text = text; target.ruby = part.ruby; }
  assert.equal(layout.decorate(root, original[0], part, write), true);
  const [opening, note, following] = root.children;
  assert.equal(opening.text, '（');
  assert.equal(note.className, 'book-warichu');
  assert.equal(note.style['--warichu-units'], 2);
  assert.deepEqual(note.children.map(r => [r.className, r.text]), [['warichu-lane','訳注'],['warichu-lane','か\u3099字']]);
  const ruby = note.children[1].ruby[0];
  assert.deepEqual([ruby.start,ruby.end,ruby.reading], [1,2,'じ']);
  assert.equal(following.text, '）へ。');
  assert.equal(layout.decorate(node(), original.at(-1), {text:'巻末の注'}, write), false);
});

test('an unmatched note or one across an original-page boundary stays independent', () => {
  for (const notes of [[row(1,'note','訳注')], [row(1,'note','訳注'), row(2,'note','備考', 2)]]) {
    const original = [row(0,'body','花('), ...notes, row(3,'body',')へ。')];
    const book = {id:'synthetic', entries:original};
    open(book);
    assert.equal(book.entries, original);
  }
});

test('only a compatible BookMaker template is patched and the operation is idempotent', () => {
  const patched = apply(markup);
  assert.notEqual(patched, markup);
  assert.equal(apply(patched), patched);
  for (const other of [pager, layout, markup.replace("version:'novel-v1'", "version:'other'")]) {
    assert.equal(apply(other), other);
  }
});

test('previously embedded two-lane notes acquire responsive sizing once', () => {
  const modern = apply(markup);
  const legacy = modern.replace(/\s*note\.style\.setProperty\('--warichu-units'[^;]+;/, '')
    .replace(/@supports \(font-size:1cqi\)[^"]*/, '');
  assert.ok(!legacy.includes('--warichu-units'));
  const upgraded = apply(legacy);
  assert.match(upgraded, /note\.style\.setProperty\('--warichu-units'/);
  assert.match(upgraded, /100cqi/);
  assert.equal(upgraded.split('const bookWarichu = ').length, 2);
  assert.equal(apply(upgraded), upgraded);
});
