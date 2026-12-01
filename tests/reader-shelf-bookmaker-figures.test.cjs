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
test('verified OCR wraps and chapter title lines are display metadata only',()=>{
  const native = engine + `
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
  function read(sha) {
    const book = {entries:structuredClone(entries)};
    const window = {READER_BOOK:book};
    vm.runInNewContext(apply(native,sha),{window,Intl,document});
    return {book,window};
  }
  const {book,window} = read(edition);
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
  const untouched=read('other');
  assert.deepEqual(untouched.book.entries,entries);
  assert.equal(untouched.window.nativeRow(untouched.book.entries.find(x=>x.id===lines[1].id)).sourceJoined,false);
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
