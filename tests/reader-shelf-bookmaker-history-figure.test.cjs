'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=process.env.READER_AUDIT_ROOT || path.join(__dirname,'..');
const source=fs.readFileSync(path.join(root,'reader/library/bookmaker-history-figure.js'),'utf8');
const api=require(path.join(root,'reader/library/bookmaker-history-figure.js'));

test('adapts the historical BookMaker engine once and keeps the native asset and navigation lifecycle',()=>{
  const prefix='<script id="bookdata" type="application/json">{"kind":"mixed"}</script>\n' +
    'window.BookLayout = (() => {})();\n/* WH1-based standard reader v2 */\n';
  const paginate='function paginateOneFigure(i,start){return [];}\n';
  const render='function paginateAll(){return [];}\nfunction setFigure(p,image){\n' +
    ' keepDecodedOriginal(image);\n' +
    " $('figure-caption-label').textContent=f.title;\n" +
    " BookLayout.caption(caption,f,0,'',write);\n" +
    " $('figure-stage').classList.toggle('no-caption',!f.caption);\n}\n";
  const old=prefix+paginate+render;
  const changed=api.apply(old);
  assert.ok(changed.startsWith(prefix));
  assert.match(changed,/function paginateAll\(\)\{return \[\];\}/);
  assert.match(changed,/keepDecodedOriginal\(image\);\n historyFigureCard.show\(p\);/);
  assert.equal(api.apply(changed),changed);
  assert.equal(api.apply(old.replace('window.BookLayout =','window.NovelLayout =')), old.replace('window.BookLayout =','window.NovelLayout ='));
  assert.equal(api.apply(old.replace('BookLayout.caption(caption','otherHint(caption')),old.replace('BookLayout.caption(caption','otherHint(caption'));
});

test('card rules remain synchronized with the published WH1 audited figure geometry',()=>{
  const real=fs.readFileSync(path.join(root,'reader/wh1/all/wh1-exact-pagination.js'),'utf8');
  const css=JSON.parse(real.match(/const AUDIT_CSS=([^\n]+);/)[1]);
  const rules=css.split('\n').filter(s=>s.startsWith('.wh1-') || s.startsWith('.figure-bundle') || s.startsWith('@media'));
  assert.ok(rules.length>=12);
  for(const rule of rules) assert.ok(source.includes(rule.replace('max-height:560px','max-height:604px')),rule);
});

test('promoted title points, Unicode graphemes and the terminal image point remain addressable',()=>{
  const ids=new Map();
  let capText='';
  function element() {
    const classes=new Set();
    return {children:[],dataset:{},style:{},hidden:false,parentElement:{scrollLeft:0},
      classList:{add:s=>classes.add(s),contains:s=>classes.has(s),toggle:(s,on)=>on?classes.add(s):classes.delete(s)},
      append(...items){for(const item of items){this.children.push(item);item.parentElement=this;}},
      replaceChildren(...items){this.children=[];this.append(...items);},
      querySelector(){return element();},addEventListener(){},
      getBoundingClientRect(){
        if(this.className==='figure-bundle-caption-content') return {left:5,top:5,right:75,bottom:5+capText.length*3};
        if(this.className==='figure-bundle-caption-text') return {left:2,top:2,right:98,bottom:68};
        if(this.className==='figure-bundle wh1-audited-figure') return {left:0,top:0,right:100,bottom:100};
        return {left:2,top:2,right:98,bottom:98};
      },clientWidth:96,scrollWidth:96,clientHeight:66,scrollHeight:66
    };
  }
  const document={head:element(),body:element(),createElement:element,
    createRange:()=>({selectNodeContents(){},getClientRects:()=>[]}),
    getElementById(id){if(!ids.has(id))ids.set(id,element());return ids.get(id);}};
  const window={addEventListener(){},BookLayout:{caption(el,figure,off,text){capText=text;el.textContent=text;},safeCaptionEnd:(f,off,n)=>n}};
  vm.runInNewContext(source,{window,document,Intl});
  const title='春の庭園', printed='庭の木々は朝日を受けて静かに光る。'.repeat(4)+'𠮷。';
  const split=s=>[...new Intl.Segmenter('ja',{granularity:'grapheme'}).segment(s)].map(x=>x.segment);
  const fig={id:'park',scan:16,title:'庭園図',alt:'庭園全景',caption:title+printed,units:[...split(title+printed),''],readablePlate:{}};
  const cover={id:'cover',scan:1,title:'表紙',caption:'',units:new Array(18)};
  const book={entries:[{kind:'image',id:fig.id,sourceHeadingRows:[{kind:'text',type:'heading',text:title}]},
    {kind:'image',id:cover.id,originalScan:1,captionRows:[{type:'heading',text:'庭園'}]}]};
  const card=window.BookmakerHistoryFigure.install(book,[fig,cover],split,x=>x,()=>{});
  const coverPages=card.paginate(1,0);
  assert.equal(coverPages.length,1);
  assert.equal(coverPages[0].kind,'image');
  assert.equal(coverPages[0].start,0);
  assert.equal(coverPages[0].end,18);
  card.show(coverPages[0]);
  assert.equal(document.getElementById('figure-caption').textContent,'');
  const start=512;
  const pages=card.paginate(0,start);
  assert.ok(pages.length>2);
  assert.equal(pages[0].start,start);
  assert.equal(pages[0].captionOffset,split(title).length);
  assert.equal(pages.at(-1).end,start+fig.units.length);
  assert.equal(pages.map(p=>p.caption).join(''),printed);
  for (const [i,p] of pages.entries()) {
    assert.equal(p.captionCount,pages.length);
    assert.equal(p.subpage,i+1);
    if(i)assert.equal(p.start,pages[i-1].end);
    card.show(p);
    assert.equal(document.getElementById('figure-caption').textContent,p.caption);
  }
  assert.equal(book.entries[0].sourceHeadingRows[0].text,title);
});
