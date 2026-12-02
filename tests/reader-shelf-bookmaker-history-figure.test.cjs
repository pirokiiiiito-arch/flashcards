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

function harness(capacity=20) {
  const split=s=>[...new Intl.Segmenter('ja',{granularity:'grapheme'}).segment(s)].map(x=>x.segment);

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
        if(this.className==='figure-bundle-caption-content') return {left:5,top:5,right:75,bottom:5+split(capText).length*60/capacity};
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
  return {document,split,install:window.BookmakerHistoryFigure.install};
}

test('promoted title points, Unicode graphemes and the terminal image point remain addressable',()=>{
  const {document,split,install}=harness();
  const title='春の庭園', printed='庭の木々は朝日を受けて静かに光る。'.repeat(4)+'𠮷。';
  const fig={id:'park',scan:16,title:'庭園図',alt:'庭園全景',caption:title+printed,units:[...split(title+printed),''],readablePlate:{}};
  const cover={id:'cover',scan:1,title:'表紙',caption:'',units:new Array(18)};
  const book={entries:[{kind:'image',id:fig.id,sourceHeadingRows:[{kind:'text',type:'heading',text:title}]},
    {kind:'image',id:cover.id,originalScan:1,captionRows:[{type:'heading',text:'庭園'}]}]};
  const card=install(book,[fig,cover],split,x=>x,()=>{});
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

test('saved history editions refresh older embedded installers exactly once and reuse current installers',()=>{
  const call='const historyFigureCard=window.BookmakerHistoryFigure.install(\n book,figures,split,verticalReaderSymbols.japanesePunctuation,setVerticalText);\nfunction paginateOneFigure(i,start){return historyFigureCard.paginate(i,start);}' +
    '\nfunction setFigure(p,image){ historyFigureCard.show(p);}';
  const shell='window.BookLayout = (() => {})();\n';
  const engine='\n/* WH1-based standard reader v2 */\n'+call;
  const old=shell+'(function createHistoryFigureCard() { return {install}; });'+engine;
  const updated=api.apply(old);
  assert.notEqual(updated,old);
  assert.ok(updated.includes('function numberedCut('));
  assert.equal(api.apply(updated),updated);
  assert.equal(api.apply(shell+source+engine),shell+source+engine);
  assert.equal(api.apply(old.replace('standard reader v2','novel reader')),old.replace('standard reader v2','novel reader'));
});

for (const route of ['concatenated','attached','readable']) {
  test('numbered caption rows use measured space and carry their complete label: '+route,()=>{
    const {split,install}=harness(12);
    // With 12 grapheme slots the generic prose cut backs off to the number
    // of the second row; both rows actually fit completely.
    function pagesFor(texts) {
      const rows=texts.map(text=>({type:'body',text}));
      const sep=route==='attached'?'\n':'';
      const caption=texts.join(sep);
      const f={id:'flowers',scan:2,title:'花',alt:'花',caption,units:split(caption)};
      if (route==='readable') {
        let at=0;
        f.readablePlate={lines:texts.map(text=>{
          const start=at;at+=split(text).length;return {start,end:at};
        })};
      }
      const card=install({entries:[{kind:'image',id:f.id,captionRows:rows}]},[f],split,x=>x,()=>{});
      const pages=card.paginate(0,31);
      assert.equal(pages.map(p=>p.caption).join(''),caption);
      assert.equal(pages.at(-1).end,31+f.units.length);
      return pages.map(p=>p.displayCaption);
    }
    const first=route==='attached'?'18春の若葉':'18庭園の若い木';
    // '19庭の木' has a two-digit label and three description graphemes.
    const preceding=route==='attached'?'18庭の若木':'18庭の若い木';
    const full=pagesFor([preceding,'19庭の木','20庭の大木']);
    assert.ok(full[0].endsWith('19庭の木'));
    const partial=pagesFor(['18庭園の大きな若い木','19庭の木','20庭の大木']);
    assert.ok(partial.some(part=>part.includes('19庭の木')));
    assert.ok(!partial.some(part=>part.trimEnd().endsWith('19')));
    const long=pagesFor([first,'１９𠮷野の森と春の川沿いの花が見える季節','20庭の木']);
    assert.ok(long.length>2);
    assert.ok(long.some(part=>part.includes('１９𠮷')));
  });
}

test('unmarked prose with consecutive quantities, dates or decimals keeps ordinary page cuts',()=>{
  const {split,install}=harness(14);
  for(const texts of [
    ['1914年には雨が降った。','1915年には晴れた。'],
    ['3匹の蝶が飛んでいる。','4匹の蝶が花にとまる。'],
    ['12.5センチ伸びた。','13.5センチを目指す。']
  ]) {
    const caption=texts.join('\n');
    const f={id:'notes',scan:4,title:'観察',caption,units:split(caption)};
    const source=captionRows=>({entries:[{kind:'image',id:f.id,captionRows}]});
    const pageCuts=book=>Array.from(install(book,[f],split,x=>x,()=>{}).paginate(0,0),p=>p.caption);
    assert.deepEqual(pageCuts(source(texts.map(text=>({type:'caption',text})))),pageCuts(source([])));
  }
});
