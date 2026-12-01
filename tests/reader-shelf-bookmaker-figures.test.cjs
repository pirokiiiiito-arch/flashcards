'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {apply} = require('../reader/library/bookmaker-figures.js');
const edition = 'b9a4bf14bf267ff042fa488c38235eeb0e81dc4d0c8b2f9b0690e257406b35e2';
const eager = `window.BookLayout = (() => {
  const figures = window.READER_BOOK.entries.filter(row => row.kind==='image').map(row => ({...row, units:[...row.caption]}));
  function paginateOneFigure(i,start){
    const f=figures[i];
    if(!f.units.length)return [{kind:'image',figure:i,caption:'',start,end:start+1,subpage:1,scan:f.scan}];
    return [{kind:'image',figure:i,caption:f.caption,start,end:start+f.units.length,subpage:1,scan:f.scan}];
  }
  return {paginateOneFigure,figures};
})();`;
const cooperative = eager + `
const largePages=true;
const figures=window.BookLayout.figures;
window.groupSpan = item => Math.max(1, figures[item.figure].units.length);`;

function fixture(markup) {
  const labels = ['01 水辺', '05 橋', '02 丘𠮷', 'み\u3099ち', '06 木'];
  const entries = [
    {kind:'text',type:'heading',scan:16,text:'公園'},
    ...labels.map((text,order)=>({kind:'text',type:'body',scan:16,order,text})),
    {kind:'image',id:'map',scan:16,src:'crop',caption:'',sourceScans:[16]},
    {kind:'image',id:'tower',scan:17,src:'tower',caption:'既存の図説',sourceScans:[17]}
  ];
  const book = {entries,originals:[{scan:16,src:'page'}]};
  const window = {READER_BOOK:book};
  vm.runInNewContext(apply(markup,edition), {window,Intl});
  return {labels, entries:book.entries, ...window.BookLayout, groupSpan:window.groupSpan};
}

for (const [name,markup] of [['eager',eager],['cooperative',cooperative]]) {
  test(name + ' pagination keeps one printed sheet and the original bookmark span', () => {
    const {labels,entries,paginateOneFigure,groupSpan} = fixture(markup);
    assert.deepEqual(Array.from(entries,row=>row.type||row.kind),['heading','image','image']);
    const figure = entries[1];
    assert.equal(figure.originalScan,16);
    assert.equal(figure.caption,'');
    assert.deepEqual(Array.from(figure.captionRows,row=>row.text),labels);
    assert.deepEqual(Array.from(figure.captionRows,row=>row.order),[0,1,2,3,4]);
    const nextPoint = 100 + 1 + labels.reduce((total,text) =>
      total + Array.from(new Intl.Segmenter('ja',{granularity:'grapheme'}).segment(text)).length, 0);
    const pages = paginateOneFigure(0,100);
    assert.equal(pages.length,1);
    assert.equal(pages[0].end,nextPoint);
    assert.equal(pages[0].caption,'');
    assert.equal(paginateOneFigure(1,nextPoint)[0].caption,'既存の図説');
    if (groupSpan) {
      assert.equal(groupSpan({figure:0}),nextPoint-100);
      assert.equal(groupSpan({figure:1}),5);
    }
  });
}

test('only the exact edition and supported engine are adapted, once', () => {
  assert.equal(apply(eager,'other'),eager);
  const prepared = apply(cooperative,edition);
  assert.equal(apply(prepared,edition),prepared);
  assert.equal(apply('<p>Other layout</p>',edition),'<p>Other layout</p>');
  const different = cooperative.replace('Math.max(1, figures[item.figure].units.length)','1');
  assert.equal(apply(different,edition),different);
});
