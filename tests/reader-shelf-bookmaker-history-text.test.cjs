'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const adapter=require('../reader/library/bookmaker-history-text.js');

test('refreshes the inline pager in saved history books and preserves the book data',()=>{
  const data='<script id="bookdata">{"text":"庭の花が2輪。"}</script>\n';
  const layout='window.BookLayout = (() => {\n      el.dataset.headingLevel = row.level;\n})();\n';
  const engine='/* WH1-based standard reader v2 */\n';
  const legacyPager='const bookmakerHistoryTextPager=(function createHistoryPager() { /* previous implementation */ })'+
    '(joinLogicalContinuations,textPart,fitsParts,writePrintedRuby,split);\n';
  const tail='function paginateBlocks(group,start){return bookmakerHistoryTextPager.paginate(group,start);}\nfunction captionFits(){}';
  const saved=data+layout+engine+legacyPager+tail;
  const updated=adapter.apply(saved);
  assert.notEqual(updated,saved);
  assert.ok(updated.startsWith(data+layout+engine));
  assert.ok(updated.endsWith(tail));
  assert.match(updated,/split,verticalReaderSymbols,typeof protectedPageBoundary[^\n]+\);\nfunction paginateBlocks/);
  assert.equal(adapter.apply(updated),updated);
  assert.equal(adapter.apply(saved.replace('writePrintedRuby,split);','customRuby,split);')),
    saved.replace('writePrintedRuby,split);','customRuby,split);'));
});

test('a name carries onto the next page without dropping a grapheme, including after a paragraph',()=>{
  const shell='\nwindow.BookLayout = (() => {\n      el.dataset.headingLevel = row.level;\n})();\n'+
    '/* WH1-based standard reader v2 */\n'+
    'const bookmakerHistoryTextPager=(function createHistoryPager() {})(joinLogicalContinuations,textPart,fitsParts,writePrintedRuby,split);\n'+
    'function paginateBlocks(group,start){return bookmakerHistoryTextPager.paginate(group,start);}\nfunction captionFits(){}';
  const runtime=adapter.apply(shell).split('/* WH1-based standard reader v2 */')[1];
  const engine=fs.readFileSync(path.join(__dirname,'../templates/reader/v2/standard.js'),'utf8');
  const boundaries=engine.slice(engine.indexOf('function protectedPageBoundary('),engine.indexOf('function paginateBlocks('));
  const pageSize=8;
  const context=vm.createContext({Intl,split:Array.from,verticalReaderSymbols:{},writePrintedRuby(){},
    joinLogicalContinuations:blocks=>blocks,textPart:(block,off,n)=>({text:block.units.slice(off,off+n).join(''),scan:1}),
    fitsParts:(parts,next)=>parts.reduce((n,p)=>n+p.text.length,next.text.length)<=pageSize});
  const paginate=vm.runInContext(boundaries+'\n'+runtime+'\npaginateBlocks',context);
  for(const sample of [['庭で見たアルミニウムの札。'],['庭の草花。','ラベンダー。'],['ABCDEFGHIJKLMNO。']]){
    const pages=paginate(sample.map(s=>({units:Array.from(s),type:'body'})),0);
    const text=Array.from(pages,p=>Array.from(p.parts,part=>part.text).join(''));
    assert.equal(text.join(''),sample.join(''));
    if(sample[0][0]==='A')assert.ok(text[0].length===pageSize);
    else assert.ok(text.some(page=>page.includes(sample.length===1?'アルミニウム':'ラベンダー')),text.join('|'));
  }
});


test('registered history headings keep their semantic level and common reference size',()=>{
  const root=process.env.READER_AUDIT_ROOT || path.join(__dirname,'..');
  const css=fs.readFileSync(path.join(root,'reader/library/bookmaker-history-body.css'),'utf8');
  assert.match(css,/\.text-flow \.section-heading\[data-template-heading-size\]:not\(\[data-manual-heading-size\], \[data-printed-running-heading\]\)\s*\{\s*font-size:\s*1\.12em;\s*\}/);
});
