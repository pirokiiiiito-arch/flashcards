'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {apply} = require('../reader/library/bookmaker-figures.js');
const edition = 'b9a4bf14bf267ff042fa488c38235eeb0e81dc4d0c8b2f9b0690e257406b35e2';
const layout = `window.BookLayout = (() => {
  function caption(el, figure, start, text, write) { el.ordinary = text; }
  return {caption};
})();`;

function fixture() {
  const entries = [
    {kind:'text',type:'heading',scan:16,text:'地図'},
    {kind:'text',type:'body',scan:16,text:'川𠮷'},
    {kind:'text',type:'body',scan:16,text:'み\u3099ち'},
    {kind:'image',id:'map',scan:16,src:'crop',caption:'',sourceScans:[16]},
    {kind:'image',id:'tower',scan:17,src:'tower',caption:'既存の図説',sourceScans:[17]}
  ];
  const book = {entries,originals:[{scan:16,src:'page'}]};
  const document = {
    createDocumentFragment:()=>({nodes:[],append(...parts) {this.nodes.push(...parts);}}),
    createElement:()=>'<br>'
  };
  const window = {READER_BOOK:book};
  vm.runInNewContext(apply(layout,edition), {window,document,Intl});
  return {entries:book.entries, caption:window.BookLayout.caption};
}

test('authenticated edition reuses caption layout with source order and stable text points', () => {
  const {entries,caption} = fixture();
  assert.deepEqual(Array.from(entries,row=>row.type||row.kind),['heading','image','image']);
  const figure = entries[1];
  assert.equal(figure.originalScan,16);
  assert.equal(figure.caption,'川𠮷み\u3099ち\n');
  assert.deepEqual(Array.from(figure.captionRows,row=>row.text),['川𠮷','み\u3099ち']);
  const el = {replaceChildren(part) {this.parts = [...part.nodes];}};
  caption(el,figure,1,'𠮷み\u3099ち');
  assert.deepEqual(el.parts,['𠮷','<br>','み\u3099ち']);
  caption(el,figure,2,'み\u3099ち');
  assert.deepEqual(el.parts,['み\u3099ち']);
  caption(el,entries[2],0,entries[2].caption);
  assert.equal(el.ordinary,'既存の図説');
});

test('adapts only the matching export, once', () => {
  assert.equal(apply(layout,'other'),layout);
  const prepared = apply(layout,edition);
  assert.equal(apply(prepared,edition),prepared);
  assert.equal(apply('<p>Other layout</p>',edition),'<p>Other layout</p>');
});
