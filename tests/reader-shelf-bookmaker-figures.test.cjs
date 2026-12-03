'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {apply} = require('../reader/library/bookmaker-figures.js');
const edition = 'b9a4bf14bf267ff042fa488c38235eeb0e81dc4d0c8b2f9b0690e257406b35e2';
const engine = `window.BookLayout = (() => {
  function caption(el, figure, start, text, write) { el.textContent = text; }
  return {caption};
})();`;
const v17 = engine + `
// V17 engine signatures are required in addition to the book-data marker.
function useSourceLayout(figure,entry,span) {
    figure.caption = '';
    figure.units.length = span;
}
function prepare(f,entry){BookLayout.useSourceLayout(f,entry);}
`;
function node(tagName) {
  return {
    tagName, children:[], style:{}, attributes:{},
    setAttribute(key,value) {this.attributes[key]=value;},
    append(...parts) {this.children.push(...parts);},
    replaceChildren(fragment) {this.children=fragment.children;}
  };
}
const document = {createElement:node, createDocumentFragment:()=>node('fragment')};
function heading(text,i) {
  return {kind:'text',type:'heading',level:2,text,id:'h'+i,order:i,scan:16};
}
function fixture(version, source, {singleHead=false, prebound=false}={}) {
  const heads = [heading('庭園',0)];
  if (!singleHead) heads.push(heading('（東側）',1));
  const rows = ['01 池', '05 橋𠮷', '02 み\u3099ち', '高台'].map((text,i)=>
    ({kind:'text',type:'body',scan:16,order:i+2,text}));
  const cut = {kind:'image',id:'park',scan:16,src:'crop',caption:'',title:'図版 16',sourceScans:[16]};
  const next = {kind:'image',id:'museum',scan:17,src:'museum',caption:'通常の説明',sourceScans:[17]};
  const legacy = version === 'legacy';
  if (!legacy) {
    if (prebound) {
      cut.sourceLayoutRows=[];
      cut.captionRows=rows.map(row=>({...row, type:'caption'}));
      cut.caption=rows.map(r=>r.text).join('\n');
      cut.numberedLegend=true;
    } else {
      cut.sourceLayoutRows=[{kind:'break'},...rows];
    }
  }
  const book = {originals:[{scan:16,src:'original'}],entries:[{kind:'break'}, ...heads,
    ...(legacy ? rows : []), cut, {kind:'break'}, next]};
  if (!legacy) book.sourceLayoutVersion=1;
  const window={READER_BOOK:book};
  vm.runInNewContext(apply(source,legacy ? edition : 'verified-v17'),{window,Intl,document});
  return {heads,rows,book,plate:cut,next,paint:window.BookLayout.caption};
}
function printableCount(text){
  return Array.from(new Intl.Segmenter('ja',{granularity:'grapheme'}).segment(text)).length;
}

test('the checked cover uses the complete original and preserves the next scan bookmark',()=>{
  const shell=engine+`
    const figures=[], flow=[], split=t=>[...new Intl.Segmenter('ja',{granularity:'grapheme'}).segment(t)];
    for(const entry of window.READER_BOOK.entries){
      if(entry.kind!=='image')continue;
      const f={units:split(entry.caption)};
   figures.push(f);flow.push({kind:'image'});
    }
    window.firstSpan=figures[0].units.length;
  `;
  const headings=['合成資料','春','庭の記録','み\u3099ち'].map((text,i)=>({
    kind:'text',type:'heading',text,scan:1,id:'p00001-l00'+(i+1),order:i,
  }));
  const entries=headings.flatMap(row=>[{kind:'break'},row]);
  const crop={kind:'image',id:'p00001-f001',scan:1,src:'crop',caption:'',sourceScans:[1]};
  const following={kind:'text',type:'heading',text:'次の原本',scan:2};
  entries.push(crop,{kind:'break'},following);
  function open(hash,originals) {
    const book={originals,entries:[...entries]}, window={READER_BOOK:book};
    vm.runInNewContext(apply(shell,hash),{window,Intl,document});
    return {book,window};
  }
  const originals=[{scan:1,src:'uncropped-original'}];
  const {book,window}=open(edition,originals);
  assert.equal(book.entries.length,3);
  const cover=book.entries[0];
  assert.equal(cover.originalScan,1);
  assert.equal(cover.src,undefined);
  assert.equal(cover.caption,'');
  assert.deepEqual(Array.from(cover.captionRows),headings);
  assert.equal(book.originals[0].src,'uncropped-original');
  assert.equal(book.entries.at(-1),following);
  assert.equal(window.firstSpan,1+headings.reduce((n,row)=>n+printableCount(row.text),0));
  assert.deepEqual(open('different-export',originals).book.entries,entries);
  assert.deepEqual(open(edition,[]).book.entries,entries);
});
for (const [label,version,source,prebound] of [
  ['legacy mixed sheet','legacy',engine,false],
  ['v17 unopened saved body rows','v17',v17,false],
  ['v17 previously linked rows','v17',v17,true]
]) {
  test(label+' reads headings and text in one native figure flow at stable offsets',()=>{
    const {heads,rows,book,plate,next,paint}=fixture(version,source,{prebound});
    assert.equal(plate.src,'crop');
    assert.equal(plate.originalScan,undefined);
    assert.equal(plate.sourceLayoutRows,undefined);
    assert.equal(book.originals[0].src,'original');
    assert.equal(book.entries.filter(e=>e.kind==='text').length,0);
    assert.equal(plate.title,'図版 16（読取順未確認）');
    const body=rows.map(r=>r.text).join(prebound?'\n':'')+(prebound?'':'\n');
    const headingText=heads.map(r=>r.text).join('');
    assert.equal(plate.caption,headingText+body);
    assert.deepEqual(Array.from(plate.captionRows,r=>r.text),[...heads,...rows].map(r=>r.text));
    assert.equal(printableCount(plate.caption),printableCount(headingText)+printableCount(body));
    const el=node('div');
    paint(el,plate,0,plate.caption);
    assert.equal(el.children[0].tagName,'strong');
    assert.equal(el.children[0].attributes.role,'heading');
    assert.equal(el.children[0].textContent,'庭園');
    assert.equal(el.children[2].textContent,'（東側）');
    assert.equal(el.children.filter(n=>n.tagName==='strong').length,2);
    assert.equal(el.children.filter(n=>n.tagName!=='br').map(n=>n.textContent).join(''),plate.caption);
    paint(el,plate,printableCount(headingText)+1,body.slice(1,4));
    assert.equal(el.children[0].tagName,'span');
    assert.equal(el.children[0].textContent,body.slice(1,4));
    paint(el,next,0,next.caption);
    assert.equal(el.textContent,'通常の説明');
    assert.equal(next.title,undefined);
  });
}
test('does not pull ordinary unqualified v17 chapter headings into the figure',()=>{
  const {book,plate}=fixture('v17',v17,{singleHead:true});
  assert.equal(book.entries.filter(row=>row.type==='heading').length,1);
  assert.equal(plate.caption.startsWith('庭園'),false);
});
const rowEngine = engine + `
    window.nativeRow = (b) => ({sourceJoined:b.joinPrevious===true});
    window.paint = function(row, p) {
      const classes = [];
      const el = {dataset:{},classList:{add:cls=>classes.push(cls)}};
      if (row.type === 'heading') {
      el.dataset.headingLevel = row.level;
      } else {
      el.classList.add('book-paragraph');
      }
      return {classes,text:p.displayText};
    };
  `;
function readRows(entries,sha=edition) {
  const book = {entries:structuredClone(entries)};
  const window = {READER_BOOK:book};
  vm.runInNewContext(apply(rowEngine,sha),{window,Intl,document});
  return {book,window};
}
test('verified OCR wraps and chapter title lines are display metadata only',()=>{
  const hd = (scan,i,text) => {
    const id = 'p000'+scan+'-l00'+i;
    return {kind:'text',id,sourceHeadingId:id,type:'heading',level:2,scan,order:i-1,text};
  };
  const heads = [hd(21,1,'第一部'),hd(21,2,'庭園'),hd(21,3,'Fublic')];
  const firstBreak = {kind:'break'};
  const figure = n => ({kind:'image',scan:22,id:'p00022-f00'+n,caption:'',src:'crop',sourceScans:[22]});
  const lines = Array.from({length:53},(_,i) => ({
    id:'p00022-l'+String(i < 10 ? i+1 : i+4).padStart(3,'0'),
    type:'body',kind:'text',scan:22,sourceRef:[22,i],text:'山と森'
  }));
  const after = hd(23,1,'後編');
  const other = {kind:'text',type:'body',id:'p00023-l002',scan:23,sourceRef:[23,1],text:'庭園'};
  const entries=[firstBreak, heads[0],{kind:'break'},heads[1],{kind:'break'},heads[2],
    ...lines.slice(0,10),figure(1),figure(2),...lines.slice(10),{kind:'break'},after,other];
  const {book,window}=readRows(entries);
  const rows = book.entries;
  assert.deepEqual(rows.slice(0,4).map(x=>x.id||x.kind),
    ['break',...heads.map(x=>x.id)]);
  assert.deepEqual(rows.slice(1,4).map(x=>!!x.continuesHeading),[false,true,true]);
  assert.equal(rows.find(x=>x.id===after.id).continuesHeading,undefined);
  assert.equal(rows.filter(x=>x.kind==='break').length,2);
  assert.equal(rows[3].text,heads[2].text);
  assert.equal(window.paint(rows[3],{displayText:rows[3].text}).text,'Public');
  assert.equal(window.paint(rows[3],{continued:true,displayText:'ublic'}).text,'ublic');
  const starts = [1,3,8,16,22,35,45,50];
  for (const original of lines) {
    const n=Number(original.id.slice(-3));
    const row=rows.find(x=>x.id===original.id);
    assert.deepEqual(row,original);
    assert.equal(window.nativeRow(row).sourceJoined,!starts.includes(n) && n!==14);
    assert.equal(window.paint(row,{displayText:row.text}).classes.includes('continued'),n===14);
  }
  assert.equal(window.nativeRow(rows.at(-1)).sourceJoined,false);
  const untouched=readRows(entries,'other');
  assert.deepEqual(untouched.book.entries,entries);
  assert.equal(untouched.window.nativeRow(untouched.book.entries.find(x=>x.id===lines[1].id)).sourceJoined,false);
});
test('certified wraps can resume after a figure without joining across it or changing a source row',()=>{
  const starts = new Set([7,14,17,22,27,36,46,56]);
  const flush = new Set([1,40,58]);
  const entries=[];
  let ordinal=0;
  for(let i=1;i<=60;i++) {
    if(i===39 || i===57) {
      entries.push({kind:'image',scan:23,id:'garden-'+i,caption:'庭園の図',src:'crop',sourceScans:[23]});
    } else if(i!==41) {
      entries.push({kind:'text',type:i===59?'heading':'body',scan:23,
        id:'p00023-l'+String(i).padStart(3,'0'),sourceRef:[23,ordinal++],text:'庭園の植生'});
    }
  }
  const {book,window}=readRows(entries);
  assert.deepEqual(book.entries,entries);
  for(const row of book.entries.filter(r=>r.kind==='text')) {
    const i=Number(row.id.slice(-3));
    assert.equal(window.nativeRow(row).sourceJoined,i<59 && !starts.has(i) && !flush.has(i),row.id);
    assert.equal(window.paint(row,{displayText:row.text}).classes.includes('continued'),flush.has(i),row.id);
  }
});
test('signed wraps require consecutive original body rows with no intervening barrier',()=>{
  const one={kind:'text',type:'body',scan:23,id:'p00023-l001',sourceRef:[23,0],text:'山野'};
  const two={...one,id:'p00023-l002',sourceRef:[23,1],text:'の花'};
  const withBarrier=(rows)=>{const {book,window}=readRows(rows);return window.nativeRow(book.entries.at(-1)).sourceJoined;};
  assert.equal(withBarrier([one,two]),true);
  assert.equal(withBarrier([one,{kind:'break'},two]),false);
  assert.equal(withBarrier([{...one,type:'caption'},two]),false);
  assert.equal(withBarrier([one,{...two,type:'note'}]),false);
  assert.equal(withBarrier([one,{...two,lineBefore:true}]),false);
  assert.equal(withBarrier([one,{...two,printedContents:{label:'庭',number:'1'}}]),false);
  assert.equal(withBarrier([one,{...two,id:'p00024-l002'}]),false);
  assert.equal(withBarrier([one,{...two,sourceRef:[23,2]}]),false);
});
test('the verified prose ledger reflows only the measured runs in early, middle and late originals',()=>{
  for(const [scan,first,last] of [[42,18,22],[258,16,19],[535,18,19]]) {
    const entries=[];
    for(let n=first-2;n<=last+1;n++) entries.push({
      kind:'text',type:'body',scan,sourceRef:[scan,n-1],text:'庭園を巡る',
      id:'p'+String(scan).padStart(5,'0')+'-l'+String(n).padStart(3,'0')
    });
    const {book,window}=readRows(entries);
    assert.deepEqual(book.entries,entries);
    assert.deepEqual(book.entries.filter(r=>window.nativeRow(r).sourceJoined).map(r=>r.sourceRef[1]+1),
      Array.from({length:last-first+1},(_,i)=>i+first));
  }
});
test('a shared reader page retains the selected original and exact bookmarked grapheme',()=>{
  const hooks = `
function readPoint(){const p=readStored()||initialPosition;return Math.max(0,Number(p?.point)||0)}
function persist(){
   const p=shownPage,v={schema:'standard-reader-position-v2',bookId,
   point:p?.start||0,scan:p?.scan||1,font,updatedAt:Date.now()};
   window.saved=v;
}
function pageAt(point){return point;}
window.reader=Object.freeze({foo:0,
 gotoPage:n=>gotoPage(n)});
  `;
  const go = `
    const pages=api.pageManifest();
    let i = pages.findIndex(page => page.scan === n);
    if (i === -1) i = pages.findIndex(page => includesScan(page, n));
    if (i<0) return;
    remember(pages[i],n);
    api.gotoPage(i);
    reflectAnchor();`;
  const layout = `
  const anchors=new Map(), remember=(p,n)=>anchors.set(p.start,n);
  const plates=[{sourceScans:[20,24]}];
  const api=window.api;
  const includesScan=(p,n)=>p.scan===n||p.sourceSpans?.some(s=>s.scan===n);
  const reflectAnchor=()=>{};
  const decorate=()=>false, install=()=>{}, safeCaptionEnd=()=>1;
  window.jump=n=>{${go}};
  return {decorate, install, caption, safeCaptionEnd};`;
  const source=rowEngine.replace('  return {caption};',layout)+hooks;
  const a={sourceStart:4,sourceEnd:11,scan:22},b={sourceStart:0,sourceEnd:6,scan:23};
  const page={start:20,end:33,kind:'text',scan:22,sourceSpans:[a,b],parts:[{sourceSpans:[a,b]}]};
  const second={start:33,end:50,kind:'text',scan:23,sourceSpans:[b]};
  const seen=[];
  const initialPosition={scan:23,point:30};
  const window={READER_BOOK:{entries:[]},api:{
    pageManifest:()=>[page,second],gotoPage:i=>seen.push(i),persistOriginal:n=>seen.push(n)
  }};
  const menuDocument={...document,createElement(tag) {
    const el=node(tag);
    el.addEventListener=(kind,fn)=>{el[kind]=fn;};
    return el;
  }};
  const ctx={window,Intl,document:menuDocument,shownPage:page,initialPosition,bookId:'garden',font:20};
  Object.defineProperty(ctx,'BookLayout',{get:()=>window.BookLayout});
  vm.createContext(ctx);
  vm.runInContext(apply(source,edition),ctx);
  vm.runInContext('persist()',ctx);
  assert.deepEqual([window.saved.scan,window.saved.point],[23,30]);
  assert.equal(vm.runInContext('pageAt(shownPage.start)',ctx),30);
  assert.equal(vm.runInContext('pageAt(7)',ctx),7);
  vm.runInContext('persist(22)',ctx);
  assert.deepEqual([window.saved.scan,window.saved.point],[22,20]);
  vm.runInContext('persist(23)',ctx);
  assert.deepEqual([window.saved.scan,window.saved.point],[23,27]);
  const shifted={kind:'text',scan:22,start:100,end:105,figureSourceRanges:[[400,402],[20,23]],
    parts:[{sourceSpans:[{scan:22,sourceStart:0,sourceEnd:2},{scan:23,sourceStart:2,sourceEnd:5}]}]};
  const resume=window.BookLayout.positionForPage(shifted,{point:21,scan:23});
  assert.deepEqual([resume.scan,resume.point],[23,21]);
  const previous=window.BookLayout.positionForPage(shifted,{point:21,scan:23},22);
  assert.deepEqual([previous.scan,previous.point],[22,400]);
  window.jump(23);
  assert.deepEqual(seen,[0,23]);
  const list=node('div'),opened=[];
  window.BookLayout.originalMenu(list,[{kind:'image',scan:20,figure:0},page],n=>opened.push(n));
  assert.deepEqual(list.children.map(el=>el.textContent),['原本 20・画像','原本 22・本文','原本 23・本文','原本 24・画像']);
  list.children[2].click();
  assert.deepEqual(opened,[23]);
});
test('a source-checked heading glyph changes only on the matching signed sheet, with raw comparison intact',()=>{
  const raw = '(庭のパ' + 'あ'.repeat(9) + ')';
  const corrected = raw.slice(0,3) + 'バ' + raw.slice(4);
  function displayed(scan,id,version) {
    const title = {...heading('庭園',0),scan};
    const subtitle = {...heading(raw,1),scan,id};
    const body = {kind:'text',type:'body',scan,text:'池'};
    const figure = {kind:'image',id:'plate',scan,src:'crop',sourceScans:[scan],caption:''};
    const legacy = version === 'legacy';
    if (!legacy) figure.sourceLayoutRows=[body];
    const book = {entries:[title,subtitle,...(legacy ? [body] : []),figure]};
    if (!legacy) book.sourceLayoutVersion=1;
    vm.runInNewContext(apply(legacy ? engine : v17,legacy ? edition : 'v17'),{window:{READER_BOOK:book},Intl,document});
    assert.equal(figure.captionRows[1].text,raw);
    return figure.caption.slice(title.text.length,title.text.length+raw.length);
  }
  assert.equal(displayed(20,'p00020-l002','legacy'),corrected);
  assert.equal(displayed(19,'p00020-l002','legacy'),raw);
  assert.equal(displayed(20,'p00020-l003','legacy'),raw);
  assert.equal(displayed(20,'p00020-l002','v17'),raw);
});
test('only applies to the authenticated legacy edition or exact v17 engine, once',()=>{
  assert.equal(apply(engine,'other'),engine);
  assert.equal(apply('<p>other reader</p>',edition),'<p>other reader</p>');
  const later = v17.replace("figure.units.length = span;","figure.units = [];");
  assert.equal(apply(later,'later'),later);
  for (const [source,hash] of [[engine,edition],[v17,'signed']]) {
    const corrected=apply(source,hash);
    assert.equal(apply(corrected,hash),corrected);
  }
});

test('printed lines of a two-column article reflow as eight paragraphs in the signed reader',()=>{
  // Preserve the original physical lines for the source viewer and old bookmarks.
  const entries=Array.from({length:36},(_,i)=>({kind:'text',type:'body',scan:27,
    id:'p00027-l'+String(i+12).padStart(3,'0'),order:i+11,sourceRef:[27,i+11],text:'庭の草花。'}));
  const {book,window}=readRows(entries);
  const starts=book.entries.filter(row=>!window.nativeRow(row).sourceJoined).map(row=>row.id);
  assert.deepEqual(starts.map(id=>Number(id.slice(-3))),[12,16,22,27,31,34,38,44]);
  assert.deepEqual(book.entries,entries);
});

test('a side figure preserves a checked printed continuation and all preexisting source coordinates',()=>{
  const text=(scan,id,n,value,type='body',level)=>({kind:'text',scan,id,type,sourceRef:[scan,n],text:value,
    ...(level?{level,sourceHeadingId:id}:{})});
  const rows=[
    text(23,'p00023-l056',53,'庭の春と'),
    {kind:'image',id:'side',scan:23,caption:'見取り図',src:'crop'},
    text(23,'p00023-l058',54,'夏の花。'),
    {kind:'break'},
    text(25,'country',0,'アジア','heading',2),
    {kind:'break'},
    text(25,'title',1,'春の花々について','heading',1),
    text(25,'body',2,'緑の葉。'),
  ];
  const window={READER_BOOK:{entries:structuredClone(rows)}};
  const source=rowEngine+`
window.testMap=bookmakerDeferredPositions;
function unused(entry){return {deferUntilContinuation:entry.deferUntilContinuation===true};}
function unusedReturn(){releaseDeferred();flush();return out;}`;
  vm.runInNewContext(apply(source,edition),{window,document,Intl});
  const fixed=window.READER_BOOK.entries;
  assert.equal(fixed[1].deferUntilContinuation,true);
  assert.equal(window.nativeRow(fixed[2]).sourceJoined,true);
  assert.equal(fixed[3].kind,'break');
  assert.equal(fixed[5].id,'title');
  assert.equal(fixed[5].continuesHeading,true);
  assert.deepEqual(fixed.filter(row=>row.text).map(r=>r.text),rows.filter(r=>r.text).map(r=>r.text));
  const groups=[{kind:'text',block:0},{kind:'image',figure:0,deferUntilContinuation:true},{kind:'text',block:1}];
  const pages=[{kind:'text',start:10,end:18},{kind:'image',start:18,end:21}];
  const blocks=[{units:[1,2,3,4]},{sourceJoined:true,units:[5,6,7,8]}];
  const figures=[{id:'side',units:[9,10,11]}];
  const mapped=window.testMap(pages,groups,blocks,figures,new Set(['side']));
  assert.deepEqual(JSON.parse(JSON.stringify(mapped.map(p=>p.figureSourceRanges))),[[[10,14],[17,21]],[[14,17]]]);
  const spans=mapped.flatMap(p=>p.figureSourceRanges.flatMap(([a,b])=>Array.from({length:b-a},(_,i)=>a+i)));
  assert.deepEqual(spans.sort((a,b)=>a-b),Array.from({length:11},(_,i)=>10+i));
  // A new scan, a paragraph end, nonconsecutive references or an explicit chapter are boundaries.
  for (const change of [items=>items[0].text+='。',items=>items[2].sourceRef=[23,59],items=>items[1].scan=22]) {
    const entries=structuredClone(rows);change(entries);
    const local={READER_BOOK:{entries}};vm.runInNewContext(apply(source,edition),{window:local,document,Intl});
    assert.notEqual(entries[1].deferUntilContinuation,true);
  }
  const separate=structuredClone(rows);separate[4].text='第一章';
  const local={READER_BOOK:{entries:separate}};vm.runInNewContext(apply(source,edition),{window:local,document,Intl});
  assert.equal(local.READER_BOOK.entries.filter(r=>r.kind==='break').length,2);
});

test('an authenticated table travels with its original crop while saved image and prose points remain addressable',()=>{
  const {bindSourceTables,locateTablePages}=require('../reader/library/bookmaker-figures.js');
  const row=(id,text,type='body')=>({kind:'text',scan:3,id,type,text});
  const title=row('head','庭','heading'),one=row('leaf','青葉'),two=row('bloom','春の花'),prose=row('body','風が吹く。');
  two.ruby=[{start:2,end:3,reading:'はな'}];
  const crop={kind:'image',scan:3,id:'garden',caption:'',src:'garden.png'};
  const group={figureId:crop.id,rowIds:[one.id,two.id]};
  const entries=[title,one,two,prose,crop],book={entries:entries.slice()};
  const tables=bindSourceTables(book,[group]), moved=book.entries[1];
  assert.deepEqual(book.entries.map(r=>r.id),['head','garden','body']);
  assert.deepEqual(moved.sourceTableRows.map(({sourceCaptionSpan,...row})=>row),[one,two]);
  assert.deepEqual(moved.sourceTableRows.map(r=>r.sourceCaptionSpan),[[0,2,2],[2,5,6]]);
  assert.equal(moved.caption,'青葉春の花\n');
  assert.deepEqual(moved.captionRuby,[{start:4,end:5,reading:'はな'}]);
  const blocks=[title,prose].map(r=>({units:Array.from(r.text)}));
  const flow=[{kind:'text',block:0},{kind:'image',figure:0},{kind:'text',block:1}];
  const figures=[{id:crop.id,units:Array.from(moved.caption)}];
  const pages=[{start:0,end:1},{start:1,end:4},{start:4,end:7},{start:7,end:12}];
  locateTablePages(pages,flow,blocks,figures,tables);
  assert.deepEqual(pages[2].figureSourceRanges,[[4,6],[11,12]]);
  assert.deepEqual(pages[3].figureSourceRanges,[[6,11]]);
  assert.equal(locateTablePages(null,flow,blocks,figures,tables,11),6);
  assert.equal(locateTablePages(null,flow,blocks,figures,tables,6),7);
  assert.equal(locateTablePages(null,flow,blocks,figures,tables,1),1);
  const duplicate={entries:[...entries,one]};
  assert.equal(bindSourceTables(duplicate,[group]).size,0);
  assert.deepEqual(duplicate.entries,[...entries,one]);
});

test('native table opt-in translates an old bookmark before selecting a lazy group',()=>{
  const group='const group = groups.find(g => g.end > point) || groups.at(-1);';
  const marker='<meta name="bookmaker-native-tables" content="1">';
  const hooks='const bookmakerNativeTablePages=lookup;const bookmakerNativeTables=new Map();';
  const prepared=apply(marker+hooks+group,'');
  assert.match(prepared,/bookmakerNativeTablePages\(null,flow,blocks,figures,bookmakerNativeTables,point\)/);
  assert.equal(apply(prepared,''),prepared);
  assert.equal(apply(hooks+group,''),hooks+group);
  assert.equal(apply(marker+group,''),marker+group);
});

test('one original image keeps both proven panels and existing captions with all original point owners',()=>{
  const {bindSourceTables,locateTablePages}=require('../reader/library/bookmaker-figures.js');
  const row=(id,text,order,scan=1)=>({id,kind:'text',type:'body',scan,order,text});
  const figure={id:'garden',kind:'image',scan:1,caption:'雨\n雪',captionRows:[
    {text:'雨',order:1,scan:1},{text:'雪',order:5,scan:1}],captionRuby:[{start:2,end:3,reading:'ゆき'}]};
  const intro=row('intro','序。',0),a=row('a','花',2),prose=row('prose','散歩',3),b=row('b','葉',4);
  const foreign={id:'map',kind:'image',scan:2,caption:''};
  const book={entries:[intro,figure,a,foreign,prose,b]};
  const groups=[{scan:1,figureId:'garden',rowIds:['a'],role:'caption'},{scan:1,figureId:'garden',rowIds:['b'],role:'caption'}];
  const maps=bindSourceTables(book,groups);
  assert.deepEqual(book.entries.map(r=>r.id),['intro','garden','map','prose']);
  const display=book.entries[1];
  assert.equal(display.figureKind,'図版');
  assert.equal(display.caption,'雨\n花葉雪');
  assert.equal(figure.caption,'雨\n雪');
  assert.deepEqual(display.sourceTableRows.map(r=>r.sourceCaptionSpan),[[0,1,2],[2,3,3],[3,4,4],[4,5,5]]);
  assert.deepEqual(display.captionRuby,[{start:4,end:5,reading:'ゆき'}]);
  const blocks=[{units:[...intro.text]},{units:[...prose.text]}];
  const figures=[{id:'garden',units:[...display.caption]},{id:'map',units:[]}];
  const flow=[{kind:'text',block:0},{kind:'image',figure:0},{kind:'image',figure:1},{kind:'text',block:1}];
  const oldAt=[0,1,2,3,5,9,4,6,7,8];
  const pages=oldAt.map((_,i)=>({start:i,end:i+1}));
  locateTablePages(pages,flow,blocks,figures,maps);
  oldAt.forEach((old,i)=>{
    assert.deepEqual(pages[i].figureSourceRanges||[[i,i+1]],[[old,old+1]]);
    assert.equal(locateTablePages(null,flow,blocks,figures,maps,old),i);
  });
  const uncertain={entries:[intro,{...figure,caption:'霧'},a,foreign,prose,b]};
  assert.equal(bindSourceTables(uncertain,groups).size,0);
});

test('only authenticated figure titles and running headers keep their ancillary role on the same original',()=>{
  const {bindSourceTables}=require('../reader/library/bookmaker-figures.js');
  const header={kind:'text',type:'heading',level:2,id:'h',sourceHeadingId:'h',scan:7,text:'春',order:0};
  const graphic={kind:'text',type:'heading',level:1,id:'g',sourceHeadingId:'g',scan:7,text:'花壇',order:1};
  const entry={kind:'image',id:'art',scan:7,caption:''};
  const book={entries:[header,graphic,entry]};
  bindSourceTables(book,[{scan:7,figureId:'art',role:'runningHeading',rowIds:['h']},
    {scan:7,figureId:'art',role:'figureHeading',rowIds:['g']}]);
  assert.deepEqual(book.entries[0].sourceTableRows.map(r=>[r.id,r.level,r.sourceCaptionRole]),
    [['h',2,'runningHeading'],['g',1,'figureHeading']]);
  const unrelated={entries:[{...header,sourceHeadingId:'different'},entry]};
  bindSourceTables(unrelated,[{scan:7,figureId:'art',role:'runningHeading',rowIds:['h']}]);
  assert.equal(unrelated.entries.length,2);
});

test('a registered duplicate retains both source coordinates and points at the matching printed caption',()=>{
  const {bindSourceTables}=require('../reader/library/bookmaker-figures.js');
  const caption={scan:5,order:3,type:'body',text:'芝生'};
  const photo={id:'photo',kind:'image',scan:5,caption:caption.text,captionRows:[caption],deferUntilContinuation:true};
  const row={id:'row',kind:'text',scan:5,type:'body',order:5,text:'芝生'};
  const group={scan:5,figureId:'photo',rowIds:['row'],role:'captionDuplicate',captionIndex:0};
  const book={entries:[photo,row]};
  bindSourceTables(book,[group]);
  assert.equal(book.entries.length,1);
  assert.equal(book.entries[0].deferUntilContinuation,true);
  assert.deepEqual(book.entries[0].sourceTableRows.map(r=>[r.sourceCaptionDuplicateOfOrder,r.sourceCaptionSpan]),
    [[undefined,[0,2,2]],[3,[2,4,4]]]);
  for(const changed of [{...group,captionIndex:2},{...group,scan:6}]){
    const other={entries:[photo,row]};bindSourceTables(other,[changed]);assert.equal(other.entries.length,2);
  }
  const similar={entries:[photo,{...row,text:'芝地'}]};bindSourceTables(similar,[group]);
  assert.equal(similar.entries.length,2);
});

test('the saved native edition restores source figure groups and invalidated wrap edges',()=>{
  const digest='a239843f0a42b4bccccf6b83c54e3da37f5219626fb2be0479e047a0a0a858bb';
  const native=`const bookmakerNativeTables=(function bindSourceTables(book, groups) {
    const original=book.entries.slice(), replace=new Map(), consumed=new Set();
    const marker=original.find(r=>r.id==='moved');
    consumed.add(marker);
    book.entries=original.flatMap(r=>replace.has(r)?[replace.get(r)]:consumed.has(r)?[]:[r]);
  })(window.READER_BOOK,window.READER_BOOK.sourceTableGroups);
window.BookLayout = (() => { return {}; })();`;
  const head=n=>({kind:'text',type:'heading',scan:18,id:'p00018-l00'+n,
    sourceHeadingId:'p00018-l00'+n,text:'見出し'+n});
  const body=(id,text)=>({kind:'text',type:'body',id,text});
  const heads=[1,2,3].flatMap(i=>[{kind:'break'},head(i)]);
  const owner={kind:'image',scan:18,id:'p00018-f001',sourceHeadingRows:[],sourceLayoutRows:[body('p00018-l004','説明')]};
  const left=body('p00031-l022','雨'),right=body('p00031-l031','の日');
  const figure={kind:'image',id:'p00031-f001'};
  const moved=body('moved','別図'),survivor={...body('survivor','説明'),printedFlow:'wrap'};
  const photo={kind:'image',id:'p00031-f002'},label=body('p00031-l002','国名');
  const joined=(scan,id,order)=>({...body(id,'試験'),scan,order,sourceRef:[scan,order-1]});
  const wrapPair=(scan,manual)=>{
    const start={...joined(scan,'left'+scan,1),joinPrevious:true};
    const picture={kind:'image',id:'photo'+scan,scan,manual};
    const next={...joined(scan,'right'+scan,2),printedFlow:'wrap'};
    return [start,picture,next];
  };
  const continuous=wrapPair(100,false), authored=wrapPair(101,true),separate=wrapPair(102,false);
  separate[2].sourceRef[1]+=1;
  const rows=[...heads,owner,photo,label,left,figure,right,moved,survivor,...continuous,...authored,...separate];
  function inspect(rows,sha) {
    const book={entries:rows,sourceTableGroups:[]},window={READER_BOOK:book};
    const patched=apply(native,sha);
    assert.equal(apply(patched,sha),patched);
    vm.runInNewContext(patched,{window});
    return book;
  }
  assert.equal(apply(native,'elsewhere'),native);
  const saved=inspect(rows,digest);
  assert.deepEqual(owner.sourceHeadingRows,heads);
  assert.equal(saved.entries.filter(r=>r.type==='heading').length,0);
  assert.equal(saved.sourceTableGroups[0].figureId,photo.id);
  assert.equal(saved.sourceTableGroups[0].rowIds[0],label.id);
  assert.equal(figure.deferUntilContinuation,true);
  assert.equal(right.printedFlow,'wrap');
  assert.equal(saved.entries.find(r=>r.id==='survivor').printedFlow,'paragraph');
  assert.equal(continuous[1].deferUntilContinuation,true);
  assert.equal(authored[1].deferUntilContinuation,undefined);
  assert.equal(separate[1].deferUntilContinuation,undefined);
  assert.equal(survivor.printedFlow,'wrap');
});
