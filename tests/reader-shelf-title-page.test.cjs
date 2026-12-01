const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {apply} = require('../reader/library/bookmaker-title-page.js');

const bookId = 'book-bc518083d7d54ac39bf095839c71bc38';
const name = 'O・ヘンリ短編集';
const title = name + '（一）';
const titleId = 'p00004-l001';
const titleRow = {kind:'text', type:'heading', id:titleId, scan:4, order:0, level:2, text:name + '〕'};
const book = rows => ({id:bookId, totalScans:272, originals:[], entries:rows});

const engine = `window.BookLayout = (() => {
  const rows = window.READER_BOOK.entries;
  function decorate(el, p, write = (node, text, part) => { node.textContent = text; node.ruby = part.ruby; }) {
    const row = rows.find(r => r.id === p.id);
    if (row.type === 'heading') {
      el.dataset.headingId = row.id;
      el.dataset.sourceHeadingId = row.id;
      el.dataset.headingLevel = row.level;
    }
    return false;
  }
  return {version:'novel-v1', decorate};
})();
`;

function element() {
  return {dataset:{}, children:[],
    append(child) { this.children.push(child); },
    appendChild(child) { this.append(child); return child; },
    get textContent() { return this.children.map(c => typeof c === 'string' ? c : c.textContent).join(''); },
    set textContent(value) { this.children = [value]; }};
}

function open(source) {
  const markup = '<script type="application/json" id="bookdata">' + JSON.stringify(source)
    + '</script>\n<script>\n' + engine + '</script>';
  const patched = apply(markup);
  assert.equal(apply(patched), patched);
  assert.equal(patched.slice(0, patched.indexOf('</script>')), markup.slice(0, markup.indexOf('</script>')));
  const head = element();
  const document = {createElement:element, head};
  const ctx = vm.createContext({document, window:{READER_BOOK:structuredClone(source)}});
  vm.runInContext(patched.match(/<script>\n([\s\S]*?)<\/script>/)[1], ctx);
  return {layout:ctx.window.BookLayout, reader:ctx.window.READER_BOOK, head};
}

test('the verified title is corrected on the reading copy while the original JSON and neighbor are retained', () => {
  const neighbor = {...titleRow, id:'p00004-l002', order:1};
  const source = book([{...titleRow}, neighbor]);
  const {reader, layout, head} = open(source);
  assert.equal(source.entries[0].text, titleRow.text);
  assert.equal(reader.entries[0].text, title);
  assert.deepEqual(reader.entries[1], neighbor);
  const page = element();
  assert.equal(layout.decorate(page, {id:titleId, type:'heading', text:title, headingFrom:0}), true);
  assert.equal(page.textContent, title);
  assert.deepEqual(page.children.map(node => [node.className, node.textContent]),
    [['book-title-initial','O'], [undefined,name.slice(1)], ['book-title-volume','（一）']]);
  assert.match(head.textContent, /book-title-initial\{[^}]*text-orientation:upright/);
  assert.match(head.textContent, /book-title-volume\{[^}]*writing-mode:horizontal-tb/);

  const partial = element();
  const from = name.length - 1;
  const ruby = [{start:0, end:1, reading:'しゅう'}];
  assert.equal(layout.decorate(partial, {id:titleId, type:'heading', text:title.slice(from), headingFrom:from, ruby}), true);
  assert.equal(partial.textContent, title.slice(from));
  assert.equal(partial.children[0].ruby[0].reading, 'しゅう');
  assert.equal(partial.children[1].className, 'book-title-volume');
  assert.equal(layout.decorate(element(), {id:titleId, type:'body', text:title, headingFrom:0}), false);
  assert.equal(layout.decorate(element(), {id:titleId, type:'heading', text:'別の文', headingFrom:0}), false);
});

test('a different book, row, type, original number or source reading cannot adopt the title correction', () => {
  for (const change of [{id:'other'}, {kind:'image'}, {scan:5}, {type:'body'}, {text:name + '（四）'}]) {
    const r = {...titleRow, ...change};
    const {reader} = open(book([r]));
    assert.equal(reader.entries[0].text, r.text);
  }
  const source = {...book([{...titleRow}]), id:'other-book'};
  const {reader} = open(source);
  assert.equal(reader.entries[0].text, titleRow.text);
});

test('the appendix references identify separate volumes and are checked independently', () => {
  const reference = (id, volume) => ({kind:'text', type:'body', scan:256, id,
    text:'*新潮文庫『' + name + volume + '』収録作品'});
  const first = reference('p00256-l004', '二〕'), second = reference('p00256-l009', '(二)');
  const colophon = {...titleRow, id:'p00271-l002', scan:271, text:name + '(一)'};
  const {reader} = open(book([first, second, colophon]));
  const [a,b,c] = reader.entries;
  assert.equal(a.text, reference(first.id, '（二）').text);
  assert.equal(b.text, reference(second.id, '（三）').text);
  assert.deepEqual(c, colophon);

  const manuallyEdited = {...first, text:'独自の追記'};
  const revised = open(book([manuallyEdited, second])).reader.entries;
  assert.equal(revised[0].text, manuallyEdited.text);
  assert.equal(revised[1].text, reference(second.id, '（三）').text);
});

test('a new book ID requires the native flag and exact source scan even with an already-correct title', () => {
  const hash = 'bd8ea4dc0d14d9a97f6975e796c77bf8275a95325ae6cedd594a0e0c437c0e32';
  const native = {...titleRow, text:title, printedTitleVolume:'（一）'};
  for (const [row, scan, sourceHash, expected] of [
    [native, 4, hash, true], [native, 4, '0'.repeat(64), false],
    [native, 3, hash, false], [{...native, printedTitleVolume:undefined}, 4, hash, false]
  ]) {
    const source = {...book([row]), id:'new-book', originals:[{scan, sha256:sourceHash}]};
    const {reader, layout} = open(source);
    assert.equal(reader.entries[0].text, title);
    assert.equal(layout.decorate(element(), {id:titleId, type:'heading', text:title, headingFrom:0}), expected);
  }
});

test('a current project with the same id retains manually selected readings', () => {
  const reference = {kind:'text', type:'body', scan:256, id:'p00256-l009',
    text:'*新潮文庫『' + name + '(二)』収録作品'};
  const source = {...book([{...titleRow}, reference]), sourceVolumeReferences:1};
  const {reader} = open(source);
  assert.deepEqual(reader.entries, source.entries);
});

test('unrelated reader templates are returned exactly as supplied', () => {
  for (const other of ['<p>別の形式</p>', engine.replace('window.BookLayout', 'window.AnotherLayout')]) {
    assert.equal(apply(other), other);
  }
});
