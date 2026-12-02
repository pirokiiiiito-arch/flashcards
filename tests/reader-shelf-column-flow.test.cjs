'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {bindPrintedColumns,locateColumnPages}=require(path.join(process.env.READER_AUDIT_ROOT||path.join(__dirname,'..'),'reader/library/bookmaker-figures.js'));
const text=(id,scan,value)=>({id,scan,kind:'text',type:'body',text:value});
const art=(id,scan,value)=>({id,scan,kind:'image',caption:value});
function layout(entries){
  const flow=[],blocks=[],figures=[];
  const split=s=>[...new Intl.Segmenter('ja',{granularity:'grapheme'}).segment(s)];
  for(const e of entries){
    if(e.kind==='image'){
      flow.push({kind:'image',figure:figures.length});figures.push({id:e.id,units:split(e.caption)});
    }else if(e.kind==='text'){
      flow.push({kind:'text',block:blocks.length});blocks.push({id:e.id,units:split(e.text)});
    }else flow.push({kind:'break'});
  }
  return {flow,blocks,figures};
}
function tokens(entries){
  const split=s=>[...new Intl.Segmenter('ja',{granularity:'grapheme'}).segment(s)];
  return entries.flatMap(e=>Array.from({length:e.kind==='text'?split(e.text).length:e.kind==='image'?Math.max(1,split(e.caption).length):0},(_,i)=>e.id+'#'+i));
}
test('rectifies a horizontal column turn and preceding picture without changing any original bookmark',()=>{
  const book={entries:[text('prev',1,'春の'),text('east1',2,'りました。'),text('east2',2,'朝です。'),text('west1',2,'庭です。'),
    text('west2',2,'桜が咲き'),art('inside',2,'桜の花'),text('west3',2,'はじめま'),{kind:'break'},art('prior',2,''),text('first',3,'新しい'),text('second',3,'春です。')]};
  const saved=tokens(book.entries);
  const orders=[{scan:2,rowIds:['east1','east2'],after:'west3',joins:[['west3','east1'],['prev','west1']]},
    {scan:2,figureId:'prior',before:'first',joins:[['first','second']]}];
  const columns=bindPrintedColumns(book,orders);
  assert.ok(columns);
  const {flow,blocks,figures}=layout(book.entries);
  assert.deepEqual(book.entries.map(r=>r.id),['prev','west1','west2','inside','west3','east1','east2',undefined,'prior','first','second']);
  for(const id of ['east1','west1','second'])assert.equal(book.entries.find(e=>e.id===id).joinPrevious,true);
  const visible=tokens(book.entries),pages=visible.map((_,i)=>({start:i,end:i+1}));
  assert.equal(visible.length,saved.length);
  locateColumnPages(pages,flow,blocks,figures,columns);
  for(const [i,page] of pages.entries()){
    const orig=saved.indexOf(visible[i]);
    assert.deepEqual(page.figureSourceRanges||[[page.start,page.end]],[[orig,orig+1]]);
    assert.equal(locateColumnPages(null,flow,blocks,figures,columns,orig),i);
  }
  assert.equal(locateColumnPages(null,flow,blocks,figures,columns,saved.length),saved.length);
});
test('moves a signed prior-sheet illustration out of a split paragraph before resolving earlier figure positions',()=>{
  const book={entries:[text('a',1,'あ'),text('b',2,'い'),art('f',1,'きのう'),text('c',2,'う')]};
  const originals=tokens(book.entries);
  const cols=bindPrintedColumns(book,[{scan:1,figureId:'f',before:'b',joins:[['b','c']]}]);
  const {flow,blocks,figures}=layout(book.entries),after=tokens(book.entries);
  const prior=(pages,items,bl,figs,tables,point)=>{
    assert.deepEqual(items.map(p=>p.kind==='image'?figs[p.figure].id:bl[p.block].id),['a','b','f','c']);
    return pages===null?point-50:pages.map(p=>({...p,figureSourceRanges:(p.figureSourceRanges||[[p.start,p.end]]).map(([a,b])=>[a+50,b+50])}));
  };
  assert.equal(book.entries.at(-1).joinPrevious,true);
  for(const [i,token] of after.entries()){
    const p=locateColumnPages([{start:i,end:i+1}],flow,blocks,figures,cols,undefined,prior)[0];
    const old=originals.indexOf(token)+50;
    assert.deepEqual(p.figureSourceRanges,[[old,old+1]]);
    assert.equal(locateColumnPages(null,flow,blocks,figures,cols,old,prior),i);
  }
});
test('preserves current reading order on stale source IDs, manual boundaries or an unrelated heading',()=>{
  for(const barrier of [{kind:'break',manual:true},{...text('head',1,'別の章'),type:'heading'},art('wrong-sheet',3,'写真')]){
    const book={entries:[text('right',1,'右の列'),barrier,text('left',1,'左の列')]},baseline=structuredClone(book);
    assert.equal(bindPrintedColumns(book,[{scan:1,rowIds:['right'],after:'left'}]),undefined);
    assert.deepEqual(book,baseline);
    assert.equal(bindPrintedColumns(book,[{scan:1,rowIds:['missing','right'],after:'left'}]),undefined);
  }
});

test('preserves an existing cross-sheet paragraph when its picture returns to the correct sheet',()=>{
 const last=text('last',1,'桜の'),first={...text('first',2,'花が咲いた。'),joinPrevious:true},next=text('next',2,'庭の端に'),plate=art('plate',1,'花の写真');
 const book={entries:[last,first,plate,next]};
 const plan=bindPrintedColumns(book,[{scan:1,figureId:'plate',before:'first'}]);
 assert.deepEqual(book.entries.map(r=>r.id),['last','plate','first','next']);
 assert.equal(book.entries[1].deferUntilContinuation,true);
 assert.equal(book.entries[2].joinPrevious,true);
 assert.deepEqual([...plan.deferred],['plate']);
 const already={entries:[art('plate',1,'花の写真'),last,first,next]};
 const stay=bindPrintedColumns(already,[{scan:1,figureId:'plate',before:'first'}]);
 assert.deepEqual(already.entries.map(r=>r.id),['plate','last','first','next']);
 assert.equal(stay.deferred.size,0);
});

test('only exact source-evidenced cross-sheet artwork can bridge a column turn',()=>{
 const prior=text('prior',1,'朝の光が'),first=text('left',2,'差しこむ。'),right=text('right',2,'続く。');
 const entries=[prior,art('a',1,'庭'),art('b',1,'野原'),right,first];
 const spec={scan:2,rowIds:['right'],after:'left',artJoins:[{prior:'prior',row:'left',figures:['a','b']}]};
 const book={entries:structuredClone(entries)};
 const plan=bindPrintedColumns(book,[spec]);assert.deepEqual([...plan.deferred],['a','b']);
 assert.equal(book.entries.find(r=>r.id==='left').joinPrevious,true);
 const untouched={entries:structuredClone(entries)};
 const mismatch=bindPrintedColumns(untouched,[{...spec,artJoins:[{prior:'prior',row:'left',figures:['b','a']}]}]);
 assert.equal(mismatch.deferred.size,0);
 assert.equal(untouched.entries.find(r=>r.id==='left').joinPrevious,undefined);
});

test('rewrites a native wrap only for the row whose printed neighbor changed',()=>{
 const right={...text('right',2,'続き。'),printedFlow:'paragraph'};
 const left={...text('left',2,'朝の庭。'),joinPrevious:true,printedFlow:'wrap'};
 const end={...text('end',2,'花が咲く。'),joinPrevious:true,printedFlow:'wrap'};
 const book={entries:[right,left,end]},old=structuredClone(book);
 bindPrintedColumns(book,[{scan:2,rowIds:['right'],after:'end',joins:[['end','right']]}]);
 assert.deepEqual(book.entries.map(r=>[r.id,r.printedFlow,r.joinPrevious]),[
  ['left','paragraph',false],['end','wrap',true],['right','wrap',true]]);
 assert.equal(left.printedFlow,old.entries[1].printedFlow);
 assert.equal(book.entries[1],end);
});
