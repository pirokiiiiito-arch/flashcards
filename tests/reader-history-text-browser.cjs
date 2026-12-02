'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const textAdapter = require('../reader/library/bookmaker-history-text.js');
require('../reader/library/large-standalone.js');
const root = path.resolve(__dirname, '..');

function candidate(entries, cooperative) {
  const read = p => fs.readFileSync(path.join(root,p),'utf8');
  const base = 'templates/reader/v2/';
  const book = {kind:'mixed',id:'public-history-text-test',title:'公園の記録',status:'校正中',
    totalScans:1, originals:[], entries:entries.map((e,i)=>({...e,kind:'text',scan:1,id:'garden-'+i}))};
  const packaged = 'if(!window.BookLayout.decorate(el,p,setVerticalText))setVerticalText(el,p.text,p);return el;';
  const engine = read(base+'standard.js').replace('setVerticalText(el,p.text,p);return el;',packaged);
  const layout = `
window.READER_BOOK = JSON.parse(document.getElementById('bookdata').textContent);
window.BookLayout = (() => {
  const rows=window.READER_BOOK.entries;
  function decorate(el,p) {
    const row=rows[p.sourceSpans[0].sourceBlock];
    if(row.type==='heading'){
      el.dataset.headingLevel = row.level;
    } else el.classList.add('book-paragraph');
    return false;
  }
  return {decorate};
})();`;
  const css = read(base+'standard.css') + '\n' +
    '.text-flow .paragraph.book-paragraph{display:block!important}' +
    '.text-flow .section-heading[data-heading-level="1"]{font-size:1.4em}\n' +
    read('reader/library/bookmaker-history-body.css');
  const shell = read(base+'mixed.html')
    .replace('<link rel="stylesheet" href="./standard.css">',()=>'<style>'+css+'</style>')
    .replace(/<script>window\.READER_BOOK=[\s\S]*?<\/script>/,()=>
      '<script type="application/json" id="bookdata">'+JSON.stringify(book)+'</script><script>'+layout+'</script>')
    .replace('<script src="./standard.js"></script>',()=>'<script>'+engine+'</script>');
  const native = textAdapter.apply(shell);
  assert.notEqual(native,shell); assert.equal(textAdapter.apply(native),native);
  if (!cooperative) return native;
  const after = globalThis.LargeStandalone.prepareLayout(native);
  assert.equal(after,textAdapter.apply(globalThis.LargeStandalone.prepareLayout(shell)));
  assert.ok(after.includes('const largePages='));
  return after;
}

async function reference(golden, rows) {
  return golden.evaluate(source => {
    blocks.splice(0,blocks.length,...source.map(b=>({type:b.type,text:b.text,scan:1})));
    ILLUSTRATION_BY_START.clear(); ILLUSTRATION_CONSUMED.clear();
    currentPage=0;buildPages();showPage();
    return pages.map(p=>p.parts.reduce((n,part)=>n+part.text.length,0));
  },rows);
}

function boxes(selector) {
  const flow=document.querySelector(selector), origin=flow.getBoundingClientRect();
  const glyphs=[];
  for(const el of flow.children) {
    const nodes=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),range=new Range();
    let node;while(node=nodes.nextNode()) {
      for(let i=0;i<node.length;i++) {
        range.setStart(node,i);range.setEnd(node,i+1);const r=range.getBoundingClientRect();
        glyphs.push([r.left-origin.left,r.top-origin.top,r.width,r.height]);
      }
    }
  }
  return glyphs;
}

module.exports = async function checkHistoryText(browser, referenceShell, fixture) {
  const viewport={width:390,height:666};
  const host=await browser.newPage({viewport});
  try {
    await host.setContent(referenceShell);
    await host.evaluate(html=>{
      document.querySelector('#setup').hidden=true;
      const frame=document.querySelector('#reader');frame.style.display='block';frame.srcdoc=html;
    },fixture);
    const golden=await (await host.locator('#reader').elementHandle()).contentFrame();
    await golden.waitForFunction(()=>window.__FIXTURE_READY__&&pages.length>0);
    const phrase='公園の木々を眺めて歩く子どもたちの姿が見える';
    const paragraphs=[113,49,86,71,72,26].map(n=>({type:'body', text:phrase.repeat(Math.ceil(n/phrase.length)).slice(0,n)}));
    paragraphs[2].text=paragraphs[2].text.slice(0,48)+'、'+paragraphs[2].text.slice(49);
    const mixed=[{type:'heading',text:'第2章　庭の記録',level:1,printedHeadingStyle:'ordinary'},
      {type:'body',text:'花壇Aで数えた花は1輪、Bでは12輪。午後3時に記録した。'}];
    for(const [rows,testGlyphs] of [[paragraphs,false],[mixed,true]]) {
      const cuts=await reference(golden,rows);
      if(!testGlyphs) assert.deepEqual(cuts,[211,202,4],'registered WH1 Japanese phrase breaks at 20px');
      if(testGlyphs) await golden.evaluate(()=>{
        // The reference book predates G7-02. Apply only its three isolated
        // digits to this comparison so every other character keeps its golden position.
        for(const el of document.querySelector('#reader-page .text-flow').children){
          const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT), nodes=[];
          let n;while(n=walker.nextNode()) nodes.push(n);
          for(const node of nodes){
            const parts=node.data.split(/(2(?=章)|1(?=輪)|3(?=時))/u);
            if(parts.length===1) continue;
            node.replaceWith(...parts.map((part,i)=>{
              if(i%2===0)return document.createTextNode(part);
              const digit=document.createElement('span');
              digit.style.textOrientation='upright';
              digit.style.textCombineUpright='all';
              digit.style.webkitTextCombine='horizontal';
              digit.textContent=part;return digit;
            }));
          }
        }
      });
      for(const cooperative of [false,true]) {
        const page=await browser.newPage({viewport});
        try {
          await page.setContent(candidate(rows,cooperative));
          await page.waitForFunction(c=>window.StandardReader?.inspect().pages>0 && (!c||StandardReader.inspect().layoutComplete),cooperative);
          await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
          assert.deepEqual(await page.evaluate(()=>StandardReader.pageManifest().map(p=>p.end-p.start)),cuts);
          if(testGlyphs) {
            await page.waitForFunction(()=>document.querySelector('#text-flow h2')?.textContent==='第2章　庭の記録');
            const actual=await page.evaluate(boxes,'#text-flow');
            const expected=await golden.evaluate(boxes,'#reader-page .text-flow');
            assert.equal(actual.length,expected.length);
            for(const [i,box] of actual.entries()) {
              assert.ok(box.every((value,axis)=>Math.abs(value-expected[i][axis])<0.01),
                'glyph '+i+' follows the reference within a hundredth of a CSS pixel');
            }
            assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('#text-flow h2')).fontSize),'22.4px');
            assert.deepEqual(await page.locator('#text-flow [style*="text-orientation"]').evaluateAll(nodes=>
              nodes.map(el=>[el.textContent,getComputedStyle(el).textOrientation,getComputedStyle(el).textCombineUpright])),
              [['2','upright','all'],['1','upright','all'],['3','upright','all']]);
          }
        } finally { await page.close(); }
      }
    }
    const manual=await browser.newPage({viewport});
    try {
      await manual.setContent(candidate([{type:'heading',text:'章の指定',level:1}],false));
      await manual.locator('#text-flow h2').waitFor();
      assert.equal(await manual.evaluate(()=>getComputedStyle(document.querySelector('#text-flow h2')).fontSize),'28px');
      // A saved edit overrides a stale inferred size in both the visible and measuring columns.
      const edited={type:'heading',text:'章の指定',level:1,manualHeadingSize:true,printedHeadingStyle:'ordinary'};
      await manual.setContent(candidate([edited],false));
      await manual.locator('#text-flow h2[data-manual-heading-size]').waitFor();
      assert.deepEqual(await manual.evaluate(()=>{
        const visible=document.querySelector('#text-flow h2'), probe=visible.cloneNode(true);
        document.querySelector('#measure-text').append(probe);
        const sizes=[visible,probe].map(h=>[h.dataset.headingLevel,getComputedStyle(h).fontSize]);
        probe.remove();return sizes;
      }),[['1','28px'],['1','28px']]);
    } finally { await manual.close(); }
  } finally { await host.close(); }
};
