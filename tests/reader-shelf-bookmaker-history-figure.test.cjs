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

function harness(capacity=20,bitmap,noHistoryStyle=false) {
  const split=s=>[...new Intl.Segmenter('ja',{granularity:'grapheme'}).segment(s)].map(x=>x.segment);

  const ids=new Map(),styledWords=[],listeners=new WeakMap();
  let clock=10000;
  function element(tag='div') {
    const classes=new Set(),handlers=[];
    const el={tagName:tag.toUpperCase(),children:[],dataset:{},attributes:{},setAttribute(name,value){this.attributes[name]=value;},style:{},hidden:false,parentElement:{scrollLeft:0},
      set textContent(value){
        this.children=[];
        this.textNode={data:value,parentElement:this,
          get length(){return this.data.length;},
          deleteData(index,count){this.data=this.data.slice(0,index)+this.data.slice(index+count);},
          insertData(index,value){this.data=this.data.slice(0,index)+value+this.data.slice(index);}
        };
      },
      get textContent(){return this.textNode?.data ?? this.children.map(child=>child.textContent).join('');},
      closest(){return null;},
      classList:{add:s=>classes.add(s),contains:s=>classes.has(s),toggle:(s,on)=>on?classes.add(s):classes.delete(s)},
      append(...items){for(const item of items){this.children.push(item);item.parentElement=this;}},
      replaceChildren(...items){this.textNode=null;this.children=[];this.append(...items);},
      querySelector(selector){return element(selector==='img'?'img':'div');},
      addEventListener(type,fn,options={}){handlers.push({type,fn,capture:typeof options==='boolean'?options:!!options.capture,passive:!!options.passive});},
      click(){dispatch(this,'click');},
      getBoundingClientRect(){
        if(this.className==='figure-bundle-caption-content') return {left:5,top:5,right:75,bottom:5+split(this.textContent).length*60/capacity};
        if(this.className==='figure-bundle-caption-text') return {left:2,top:2,right:98,bottom:68};
        if(this.className==='figure-bundle wh1-audited-figure') return {left:0,top:0,right:100,bottom:100};
        return {left:2,top:2,right:98,bottom:98};
      },clientWidth:96,scrollWidth:96,clientHeight:66,scrollHeight:66
    };
    listeners.set(el,handlers);
    return el;
  }
  // Deliver capture listeners before descendants and bubble listeners afterwards.
  // Passive listeners cannot cancel a move, matching the browser contract that
  // protects native panning. No scrolling or iPhone behaviour is simulated here.
  function dispatch(target,type,fields={}) {
    const route=[];
    for(let node=target;node;node=node.parentElement)route.push(node);
    let stopped=false,immediate=false,passive=false;
    const event={type,target,currentTarget:null,cancelable:true,defaultPrevented:false,...fields,
      preventDefault(){if(this.cancelable&&!passive)this.defaultPrevented=true;},
      stopPropagation(){stopped=true;},
      stopImmediatePropagation(){stopped=true;immediate=true;}};
    function invoke(node,capture){
      event.currentTarget=node;
      for(const entry of listeners.get(node)||[]){
        if(entry.type!==type||entry.capture!==capture)continue;
        passive=entry.passive;entry.fn(event);passive=false;
        if(immediate)break;
      }
    }
    for(let i=route.length-1;i>0;i--){invoke(route[i],true);if(stopped)return event;}
    invoke(target,true);
    if(!immediate)invoke(target,false);
    if(!stopped)for(let i=1;i<route.length;i++){invoke(route[i],false);if(stopped)break;}
    return event;
  }
  const canvas={getContext:()=>({fillRect(){},drawImage(){},getImageData:()=>({data:bitmap?.rgba})})};
  const document={head:element(),body:element(),baseURI:'https://example.test/',createElement:tag=>tag==='canvas'?canvas:element(tag),
    createTreeWalker(el){
      const collect=node=>node.textNode?[node.textNode]:node.children.flatMap(collect);
      const nodes=collect(el);let at=0;
      return {nextNode:()=>nodes[at++]||null};
    },
    createRange:()=>({selectNodeContents(){},getClientRects:()=>[],setStart(n,i){this.node=n;this.first=i;},
      setEnd(n,i){this.last=i;},surroundContents(span){styledWords.push([span.className,this.node.data.slice(this.first,this.last)]);}}),
    getElementById(id){if(noHistoryStyle && id==='bookmaker-history-body')return null;
      if(!ids.has(id)){const el=element();el.id=id;ids.set(id,el);}return ids.get(id);}};
  const window=Object.assign(element(),{visualViewport:{scale:1},BookLayout:{caption(el,figure,off,text){el.textContent=text;},safeCaptionEnd:(f,off,n)=>n}});
  const context={window,document,Intl,Date:class extends Date {static now(){return clock;}}};
  if(bitmap){
    context.Image=class {
      constructor(){this.naturalWidth=bitmap.width;this.naturalHeight=bitmap.height;}
      async decode(){bitmap.loads++;}
    };
    context.CustomEvent=class {constructor(type,{detail}){this.type=type;this.detail=detail;}};
    context.URL=URL;
    context.location=new URL(document.baseURI);
    window.dispatchEvent=e=>bitmap.updates.push(e.detail);
  }
  vm.runInNewContext(source,context);
  return {document,window,split,styledWords,dispatch,advance:ms=>{clock+=ms;},install:window.BookmakerHistoryFigure.install,installCanonical:window.BookmakerHistoryFigure.installCanonical};
}

function figureGestureHarness() {
  const h=harness(40),{document,split}=h;
  const main=document.getElementById('reader-main'),stage=document.getElementById('figure-stage');
  document.body.append(main);main.append(stage);
  document.getElementById('menu-backdrop').hidden=true;
  document.getElementById('original-backdrop').hidden=true;
  const caption='見本の表紙と出版社',figure={id:'synthetic-cover',scan:1,title:'見本',caption,units:split(caption)};
  const card=h.install({entries:[{kind:'image',id:figure.id,captionRows:[{type:'body',text:caption}]}]},[figure],split,s=>s,()=>{});
  card.show(card.paginate(0,0)[0]);
  const shown=stage.children[0],image=shown.children[1].children[0],description=document.getElementById('figure-caption');
  const turns=[];
  document.getElementById('next').addEventListener('click',()=>turns.push(1));
  document.getElementById('prev').addEventListener('click',()=>turns.push(-1));
  // StandardReader also handles a completed vertical swipe on this same main
  // element. Count any second delivery so capture/bubble mistakes become visible.
  let standardEnds=0;
  main.addEventListener('touchend',()=>{standardEnds++;});
  const point=(x,y,id=1)=>({identifier:id,clientX:x,clientY:y});
  const touch=(target,type,points,changed=points)=>h.dispatch(target,type,{touches:points,changedTouches:changed});
  function swipe(target,from,to){
    const start=point(...from),end=point(...to);
    touch(target,'touchstart',[start]);
    h.advance(60);
    const move=touch(target,'touchmove',[end]);
    h.advance(60);
    const finish=touch(target,'touchend',[],[end]);
    return {move,finish};
  }
  return {...h,main,stage,shown,image,description,turns,point,touch,swipe,standardEnds:()=>standardEnds};
}

for(const surface of ['image','description']) {
  test('figure '+surface+' claims both swipe axes during movement and turns exactly once',()=>{
    const h=figureGestureHarness();
    for(const [name,from,to,direction] of [
      ['up',[180,420],[182,250],1],['down',[180,250],[178,420],-1],
      ['left',[280,320],[100,323],1],['right',[100,320],[280,317],-1]
    ]) {
      const before=h.turns.length,{move,finish}=h.swipe(h[surface],from,to);
      assert.equal(move.defaultPrevented,true,name+' must claim the intended page-turn gesture before touchend');
      assert.equal(finish.defaultPrevented,true,name+' completes the recognized gesture');
      assert.deepEqual(h.turns.slice(before),[direction],name+' turns exactly one page');
      assert.equal(h.standardEnds(),0,'the standard engine must not receive a second completed swipe');
    }
  });
}

test('figure taps and short or diagonal movements do not turn a page',()=>{
  const h=figureGestureHarness();
  for(const [from,to] of [ [[180,320],[180,320]],[[180,320],[180,332]],[[180,320],[192,320]],[[180,320],[250,390]] ]){
    const {move,finish}=h.swipe(h.description,from,to);
    assert.equal(move.defaultPrevented,false);
    assert.equal(finish.defaultPrevented,false);
  }
  assert.deepEqual(h.turns,[]);
});

test('figure pinch, zoom and cancellation never turn, and the next fresh swipe works',()=>{
  const h=figureGestureHarness(),target=h.image;
  const first=h.point(180,420),second=h.point(240,420,2),end=h.point(180,220);
  h.touch(target,'touchstart',[first]);
  assert.equal(h.touch(target,'touchstart',[first,second],[second]).defaultPrevented,false);
  assert.equal(h.touch(target,'touchmove',[end,second]).defaultPrevented,false);
  h.touch(target,'touchend',[end],[second]);
  h.touch(target,'touchend',[],[end]);
  assert.deepEqual(h.turns,[],'the remaining pinch finger cannot become a page-turn swipe');
  h.window.visualViewport.scale=2;documentZoom(true);
  assert.equal(h.swipe(target,[180,420],[180,220]).move.defaultPrevented,false);
  assert.deepEqual(h.turns,[],'native panning at browser zoom stays available');
  h.window.visualViewport.scale=1;documentZoom(false);
  h.touch(target,'touchstart',[first]);h.touch(target,'touchcancel',[],[first]);
  h.touch(target,'touchend',[],[end]);
  assert.deepEqual(h.turns,[],'cancelled gesture does not complete later');
  h.swipe(target,[180,420],[180,220]);
  assert.deepEqual(h.turns,[1],'a fresh one-finger gesture recovers');
  function documentZoom(on){h.document.body.classList.toggle('zoomed',on);}
});

test('figure handler leaves original-only pages and open overlays to their existing controls',()=>{
  const h=figureGestureHarness();
  for(const blocker of ['original-only','menu','original']){
    if(blocker==='original-only')h.shown.classList.add('bookmaker-original-only');
    else h.document.getElementById(blocker+'-backdrop').hidden=false;
    const {move,finish}=h.swipe(h.image,[180,420],[180,220]);
    assert.equal(move.defaultPrevented,false,blocker);
    assert.equal(finish.defaultPrevented,false,blocker);
    assert.deepEqual(h.turns,[],blocker);
    h.shown.classList.toggle('bookmaker-original-only',false);
    h.document.getElementById('menu-backdrop').hidden=true;
    h.document.getElementById('original-backdrop').hidden=true;
  }
});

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
    const {split,install}=harness(14);
    // With 14 grapheme slots (including the two displayed gaps) the generic prose cut backs off to the number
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

for (const route of ['concatenated','attached','readable','numberedLegend']) {
  test('adds one ideographic space only to an immediately adjacent letter in measured and visible numbered captions: '+route,()=>{
    const {document,split,install}=harness(18);
    const texts=['18朝顔','19 春の木','20　青い葉','21 　色の花','22.\t庭の花','２３）\u00a0\u202f白い花',
      '24:説明','25：説明','26:  桃','27.蘭','28,菊','29・柳','30★図','31Aster','32Érable','３３𠮷野','34（椿）'];
    const normalized=['18　朝顔',...texts.slice(1,13),'31　Aster','32　Érable','３３　𠮷野','34（椿）'];
    const separator=route==='attached'||route==='numberedLegend'?'\n':'';
    const caption=texts.join(separator);
    const entry={kind:'image',id:'garden'};
    if (route==='numberedLegend') entry.numberedLegend=true;
    else entry.captionRows=texts.map(text=>({type:'body',text}));
    const f={id:entry.id,scan:5,title:'植物',caption,units:split(caption)};
    if (route==='readable') {
      let start=0;
      f.readablePlate={lines:texts.map(text=>{
        const end=start+split(text).length, line={start,end}; start=end;return line;
      })};
    }
    const normalize=s=>s.replaceAll('.', '。').replaceAll(',', '、');
    const card=install({entries:[entry]},[f],split,normalize,()=>{});
    const pages=card.paginate(0,83);
    assert.ok(pages.length>1);
    assert.equal(pages.map(p=>p.caption).join(''),caption);
    assert.equal(pages.at(-1).end,83+f.units.length);
    const shown=pages.map(p=>{
      card.show(p);
      const text=document.getElementById('figure-caption').textContent;
      assert.ok(split(text).length<=18,'measurement includes the displayed gap');
      return text;
    }).join('');
    assert.equal(shown,normalized.join(separator));
    assert.equal(f.caption,caption);
    assert.deepEqual(f.units,split(caption));
  });
}


for (const route of ['concatenated','attached','readable','numberedLegend']) {
  test('reads complete numbered columns across screens and preserves source anchors: '+route,()=>{
    const {document,split,install}=harness(15);
    const entry={kind:'image',id:'garden'};
    const lines=['01 白梅','05 桜','02　朝顔','06睡蓮','欄外の行','03  菫','07 山茶花','04藤','08 椿'];
    const separator=['attached','numberedLegend'].includes(route)?'\n':'';
    let at=0;
    const sourceLines=lines.map(text=>{
      const start=at,end=at+split(text).length;at=end+separator.length;return {start,end};
    });
    const raw=lines.join(separator);
    const f={id:entry.id,scan:2,title:'庭の花',caption:raw,units:split(raw)};
    if (route==='numberedLegend') entry.numberedLegend=true;
    else entry.captionRows=lines.map(text=>({type:'body',text}));
    if (route==='readable') f.readablePlate={lines:sourceLines};
    const card=install({entries:[entry]},[f],split,x=>x,()=>{});
    const start=211,pages=card.paginate(0,start);
    assert.ok(pages.length>2);
    assert.equal(pages[0].start,start);
    assert.equal(pages.at(-1).end,start+f.units.length);
    const seen=new Array(f.units.length).fill(0), displayed=[];
    for(const [i,page] of pages.entries()){
      if(i) assert.equal(page.start,pages[i-1].end);
      for(const [from,to] of page.figureSourceRanges) for(let p=from;p<to;p++) seen[p-start]++;
      card.show(page);
      const content=document.getElementById('figure-caption');
      // A browser renders the BRs between the same span elements.
      const texts=content.children.filter((_,i)=>i%2===0).map(span=>span.textContent);
      displayed.push(...texts);
      const unknown=texts.includes('欄外の行');
      assert.equal(page.unassigned,unknown);
      if(unknown) assert.deepEqual(texts,['欄外の行']);
      for(const piece of page.figurePieces) {
        const [a,b]=page.figureSourceRanges[page.figurePieces.indexOf(piece)];
        assert.equal(pages.find(p=>p.figureSourceRanges.some(([x,y])=>x<=a && a<y)),page);
        assert.equal(pages.find(p=>p.figureSourceRanges.some(([x,y])=>x<=b-1 && b-1<y)),page);
      }
    }
    assert.ok(seen.every(count=>count===1));
    assert.equal(f.caption,raw);
    assert.deepEqual(displayed,['01 白梅','02　朝顔','03  菫','04　藤','05 桜','06　睡蓮','07 山茶花','08 椿','欄外の行']);
  });
}

test('reorders three complete columns, keeps an explicit continuation and preserves headings and image points',()=>{
  const {split,install}=harness(18);
  const body=['０１　紅葉','04 桜','07欅','02小川','のほとり','05森','08椿','03花壇','06草原','09公園'];
  const title='春の散策', raw=title+body.join('');
  let pos=0;
  const lines=[title,...body].map((text,i)=>{
    const start=pos; pos+=split(text).length;
    return {start,end:pos,heading:i===0,join:text==='のほとり'};
  });
  const f={id:'walk',scan:3,title:'案内図',caption:raw,units:[...split(raw),''],readablePlate:{lines}};
  const entry={kind:'image',id:f.id,sourceHeadingRows:[{kind:'text',type:'heading',text:title}]};
  const card=install({entries:[entry]},[f],split,x=>x,()=>{});
  const pages=card.paginate(0,100);
  const items=Array.from(pages.flatMap(p=>p.figurePieces.map(piece=>piece.text)));
  assert.deepEqual(items,['０１　紅葉','02小川のほとり','03花壇','04 桜','05森','06草原','07欅','08椿','09公園']);
  assert.equal(pages[0].figureSourceRanges[0][0],100);
  assert.equal(pages.at(-1).end,100+f.units.length);
  assert.equal(pages.at(-1).figureSourceRanges.at(-1)[1],100+f.units.length);
});

test('falls back for missing or duplicate numbers, ambiguous headings, prose and confirmed source order',()=>{
  const {split,install}=harness(100);
  const inputs=[
    ['01白','04黒','02赤','05緑','03桃','07青'],
    ['01白','04黒','02赤','05緑','03桃','05青'],
    ['01白','02赤','03桃','04黒','05緑','06青'],
    ['01白','04黒','02赤','05緑','03桃','06青','07'],
    ['01枚の紙','04枚の紙','02枚の紙','05枚の紙','03枚の紙','06枚の紙'],
    ['01白','04黒','02赤','項目','05緑','03桃','06青'],
    ['01白','04黒','02赤','05緑','03桃','06青']
  ];
  for(const [i,texts] of inputs.entries()){
    const caption=texts.join(''),id='set'+i;
    const f={id,scan:2,title:'一覧',caption,units:split(caption)};
    const entry={kind:'image',id,sourceOrderConfirmed:i===inputs.length-1,
      captionRows:texts.map(text=>({type:text==='項目'?'heading':'body',text}))};
    const pages=install({entries:[entry]},[f],split,x=>x,()=>{}).paginate(0,0);
    assert.equal(pages.map(p=>p.caption).join(''),caption);
    assert.ok(pages.every(p=>!p.figureSourceRanges));
  }
});

test('updates an older inline factory and installs bookmark handling on embedded current readers',()=>{
  const engine='/* WH1-based standard reader v2 */\n';
  const head='window.BookLayout = (() => {})();\n';
  const tail='function paginateOneFigure(i,start){return historyFigureCard.paginate(i,start);}' +
    '\nfunction setFigure(p,image){ historyFigureCard.show(p);}' +
    '\nfunction pageAt(point){return 0;}function rebuild(){return 0;}' +
    '\nfunction persist(){const v={point:0,font,updatedAt:Date.now()};}';
  const args='book,figures,split,verticalReaderSymbols.japanesePunctuation,setVerticalText);\n';
  const inline='const historyFigureCard=(function createHistoryFigureCard() {return {};})().install('+args;
  const embedded='const historyFigureCard=window.BookmakerHistoryFigure.install(\n '+args;
  for (const markup of [head+engine+inline+tail,head+source+engine+embedded+tail]) {
    const changed=api.apply(markup);
    const suffix=changed.slice(changed.lastIndexOf(engine));
    assert.match(suffix,/function figureSourcePoint\(/);
    assert.match(suffix,/function rebuildReaderPages\(/);
    assert.equal(api.apply(changed),changed);
  }
});


function wrappedGarden() {
  const left=['01紅梅','02並木','の続き','03紫陽花'],right=['04椿','05竹林','06菖蒲'];
  const rows=[],width=350,height=230,rgba=new Uint8ClampedArray(width*height*4).fill(255);
  for(let y=0;y<left.length;y++) for(const [column,text] of [left[y],right[y]].entries()){
    if(!text)continue;
    const id='garden-'+column+'-'+y;
    rows.push({id,type:'body',scan:5,text});
    const x=20+column*160+(text==='の続き'?18:0),top=110+y*15;
    for(let j=0;j<[...text].length;j++) for(let dy=0;dy<8;dy++) for(let dx=0;dx<6;dx++){
      const at=4*((top+dy)*width+x+j*8+dx);
      rgba[at]=rgba[at+1]=rgba[at+2]=0;
    }
  }
  return {rows,bitmap:{width,height,rgba,loads:0,updates:[]}};
}

for (const route of ['explicit','printed','ambiguous','duplicate','wrong scan','blank pixels']) {
  test('uses matching original row ranges for a wrapped numbered item: '+route,async()=>{
    const {rows,bitmap}=wrappedGarden();
    const {document,split,install}=harness(15,bitmap);
    const entry={kind:'image',id:'garden',captionRows:rows};
    if(route==='explicit' || route==='duplicate' || route==='wrong scan'){
      entry.sourceLegendContinuations=[{rowId:'garden-0-2',parentId:'garden-0-1'}];
      if(route==='duplicate')rows[0].id=rows[2].id;
      if(route==='wrong scan')rows[4].scan=6;
    }
    if(route==='ambiguous')entry.sourceLegendContinuations=[];
    if(route==='blank pixels')bitmap.rgba.fill(255);
    const caption=rows.map(r=>r.text).join('');
    const f={id:entry.id,scan:5,title:'庭園',caption,units:split(caption)};
    const card=install({entries:[entry],originals:[{scan:5,src:'data:image/png;base64,test'}]},[f],split,x=>x,()=>{});
    const start=100,initial=card.paginate(0,start);
    card.show(initial[0]);
    await new Promise(resolve=>setImmediate(resolve));
    const pages=card.paginate(0,start);
    const linked=route==='explicit' || route==='printed';
    assert.equal(bitmap.loads,route==='printed' || route==='blank pixels'?1:0);
    assert.deepEqual(bitmap.updates,route==='printed'?[0]:[]);
    assert.equal(pages.at(-1).end,start+f.units.length);
    const counts=new Array(f.units.length).fill(0);
    for(const p of pages){
      for(const [a,b] of p.figureSourceRanges)for(let at=a;at<b;at++)counts[at-start]++;
    }
    assert.ok(counts.every(n=>n===1));
    assert.equal(pages.some(p=>p.unassigned),!linked);
    if(linked){
      const page=pages.find(p=>p.figurePieces.some(part=>part.text==='の続き'));
      const pieces=page.figurePieces;
      const i=pieces.findIndex(part=>part.text==='の続き');
      assert.equal(pieces[i-1].text,'02並木');
      assert.equal(pieces[i].join,true);
      assert.ok(pieces[i-1].until<pieces[i].from);
      card.show(page);
      assert.match(document.getElementById('figure-caption').textContent,/02　並木の続き/u);
    }
    assert.equal(f.caption,caption);
  });
}


test('scopes a Latin wrap exception to the first word beside a list number',()=>{
  const {install,split,styledWords}=harness(100);
  const caption='01AsteraceaeAsteraceae garden flowers in spring\n02　Aster behind the rose hedge';
  const f={id:'plants',scan:3,title:'図',caption,units:split(caption)};
  const card=install({entries:[{kind:'image',id:f.id,numberedLegend:true}]},[f],split,x=>x,()=>{});
  const pages=card.paginate(0,0);
  styledWords.length=0;card.show(pages[0]);
  assert.deepEqual(styledWords,[['bookmaker-first-word','Aster'],['bookmaker-first-word','AsteraceaeAsteraceae']]);
});

test('restores O-shaped zero only in a uniquely supported numbered figure marker',()=>{
  function render(texts,route='attached') {
    const {split,install,document}=harness(22);
    const separator=route==='readable'?'':'\n',caption=texts.join(separator);
    const f={id:'plant-series',scan:4,title:'花の分布',caption,units:split(caption)};
    const entry={id:f.id,kind:'image'};
    if (route==='numberedLegend') entry.numberedLegend=true;
    else entry.captionRows=texts.map(text=>({type:'caption',text}));
    if (route==='readable') {
      let start=0;
      f.readablePlate={lines:texts.map(text=>{
        const end=start+split(text).length,line={start,end};start=end;return line;
      })};
    }
    const card=install({entries:[entry]},[f],split,x=>x,()=>{});
    const pages=card.paginate(0,51);
    const actual=pages.map(p=>{card.show(p);return document.getElementById('figure-caption').textContent;}).join('');
    assert.equal(pages.map(p=>p.caption).join(''),caption);
    assert.equal(pages.at(-1).end,51+split(caption).length);
    assert.deepEqual(f.units,split(caption));
    return actual;
  }
  const texts=['O1春','02夏','03秋','04冬','05葉','06枝','O7芽','08花','09種','10実','40:記録'];
  for (const route of ['attached','readable','numberedLegend']) {
    const expected=['01　春','02　夏','03　秋','04　冬','05　葉','06　枝','07　芽','08　花','09　種','10　実','40:記録'];
    assert.equal(render(texts,route),expected.join(route==='readable'?'':'\n'));
  }
  assert.ok(render(['Ｏ１：春','０２夏','０３秋','０４冬','０５葉']).startsWith('０１：春'));
  assert.ok(render(['O1: Spring','02夏','03秋','04冬','05葉']).startsWith('01: Spring'));
  for (const list of [
    ['O1春','O2夏','O3秋','O4冬'],
    ['O1春','02夏','03秋'],
    ['O1春','02夏','03秋','04冬','P5葉'],
    ['O1春','02夏','03秋','04冬','01別の観察'],
    ['O1春','03秋','04冬','05葉','06枝'],
    ['O1春','2夏','3秋','4冬','5葉'],
    ['O1-A','02:B','03:C','04:D','05:E'],
  ]) assert.ok(render(list).startsWith(list[0]),list.join(','));
});


test('adapts an opted-in BookMaker novel or poetry figure while retaining its text and source-selection engine',()=>{
  const marker='<meta name="bookmaker-figure-layout" content="1">';
  const layout='window.BookLayout = (() => {})();\n';
  for (const type of ['Novel-only engine fork of WH1 standard reader v2','Poetry variant of the v2 vertical reader']) {
    const poetry=type.startsWith('Poetry');
    const native='/* '+type+' */\n'+
      'function paginateOneFigure(i,start){return [];}\nfunction paginateAll(){return paginateGenres();}\n'+
      'function setFigure(p,image){keepDecodedImage();\n'+
      " $('figure-caption-label').textContent=f.title;\n BookLayout.caption(caption,f,0,'',write);\n" +
      " $('figure-stage').classList.toggle('no-caption',!f.caption);\n}\n"+
      'function pageAt(point){return 0;}function rebuild(){nativeText();}\n'+
      'function persist(){const v={point:p.start,scan:'+(poetry?'selectedSourceScan||':'')+'p.scan,font,updatedAt:Date.now()};}\n'+
      (poetry?'function selectPageSource(scan){selectedSourceScan=scan;}':'function readPoint(){return held.point;}');
    assert.equal(api.apply(layout+native),layout+native);
    const changed=api.apply(marker+layout+native);
    assert.match(changed,/historyFigureCard\.show\(p\);/);
    assert.match(changed,/function figureSourcePoint\(/);
    assert.match(changed,/function paginateAll\(\)\{return paginateGenres\(\);\}/);
    assert.match(changed,/keepDecodedImage\(\);/);
    assert.equal(changed.match(/function readPoint\(/g).length,1);
    if(poetry)assert.match(changed,/function selectPageSource\(scan\)\{selectedSourceScan=scan;\}/);
    assert.equal(api.apply(changed),changed);
  }
});

for(const mode of ['mixed','image']) {
  test('canonical '+mode+' figures share the card, original anchors and verified row formatting without BookLayout',()=>{
    const {document,split,installCanonical}=harness(14);
    const scan=7,raw=['01 花','04：梅','02並木','05桜','の続き','03蓮','06菊'];
    const rows=raw.map((text,i)=>({kind:'text',type:'body',scan,id:'row'+i,text}));
    rows[2].ruby=[{start:2,end:4,reading:'なみき'}];
    const image={kind:'image',id:'garden',scan,sourceHeadingRows:[{kind:'text',type:'heading',scan,text:'園内'}],
      sourceLayoutRows:rows,sourceLegendContinuations:[{rowId:'row4',parentId:'row2'}]};
    const empty={kind:'image',id:'cover',scan:1,caption:''};
    const book=mode==='image'?{kind:mode,figures:[image,empty]}:{kind:mode,entries:[{kind:'text',scan:6,text:'序文'},image,empty]};
    const figs=[image,empty].map(r=>({id:r.id,scan:r.scan,title:r.id,caption:'',units:[]}));
    const rubyPaint=[];
    const write=(el,value,part)=>{el.textContent=value;rubyPaint.push(part.ruby.map(r=>r.reading));};
    const card=installCanonical(book,figs,split,x=>x,write,row=>row.ruby);
    const start=99,pages=card.paginate(0,start);
    assert.equal(pages[0].start,start);
    assert.equal(pages.at(-1).end,start+split('園内'+raw.join('')).length+1);
    const seen=[];
    for(const [i,page] of pages.entries()) {
      card.show(page);
      seen.push(document.getElementById('figure-caption').textContent);
      const point=page.figureSourceRanges.at(-1)[1]-1;
      assert.equal(card.pageForPoint(pages,point),i);
      assert.equal(card.pointForPage(page,point),point);
      assert.equal(card.pointForPage(page,null),page.figureSourceRanges[0][0]);
    }
    assert.equal(seen.join(''),'01 花02　並木の続き03　蓮04：梅05　桜06　菊');
    assert.ok(rubyPaint.some(readings=>readings.includes('なみき')));
    const cover=card.paginate(1,pages.at(-1).end);
    assert.equal(cover.length,1);
    assert.equal(cover[0].end,cover[0].start+1);
    assert.equal(cover[0].caption,'');
    assert.equal(card.pageForPoint(pages,cover[0].start),-1);
    assert.equal(card.pointForPage(cover[0],null),cover[0].start);
  });
}

test('canonical unmarked newline captions retain original spaces and identify numbered labels across screens',()=>{
  const {document,split,installCanonical}=harness(15);
  const caption='01花\n02:梅\n03 桜\n04竹';
  const f={id:'figure-1',scan:1,title:'庭',caption,units:split(caption)};
  const card=installCanonical({kind:'image',figures:[{scan:1,caption}]},[f],split,x=>x,()=>{},()=>[]);
  const pages=card.paginate(0,0);
  const visible=pages.map(p=>{card.show(p);return document.getElementById('figure-caption').textContent;}).join('');
  assert.equal(visible,'01　花\n02:梅\n03 桜\n04　竹');
  assert.equal(f.caption,caption);
});


test('uses separate measured figure and text viewports, restoring the active genre surface before painting',()=>{
  const {document,split,installCanonical}=harness(20,null,true);
  const f={id:'garden',scan:1,title:'庭',caption:'花',units:['花']};
  const card=installCanonical({kind:'image',figures:[f]},[f],split,x=>x,()=>{},()=>[]);
  const text=document.getElementById('text-flow'),stage=document.getElementById('figure-stage');
  const sheet=document.getElementById('sheet'),copy=document.getElementById('measure-sheet');
  const sizes={};
  copy.style.setProperty=(name,value)=>{sizes[name]=value;};
  sheet.getBoundingClientRect=()=>stage.hidden?{width:560,height:480}:{width:520,height:500};
  for(const textPage of [true,false]){
    text.hidden=!textPage;stage.hidden=textPage;
    card.syncMeasure();
    assert.equal(text.hidden,!textPage);
    assert.equal(stage.hidden,textPage);
    assert.equal(copy.classList.contains('bookmaker-separate-measures'),true);
    assert.deepEqual(sizes,{'--bookmaker-text-width':'560px','--bookmaker-text-height':'480px',
      '--bookmaker-figure-width':'520px','--bookmaker-figure-height':'500px'});
  }
});


for(const canonical of [false,true]){
  test('preserves exact horizontal table rows, physical artwork and the original bookmark span: '+(canonical?'canonical':'native'),()=>{
    const {install,installCanonical,split,document}=harness(11);
    const scan=4,raw=['O1桃','02白梅','03:青竹','1.5 cm','葉　の  幅'];
    const rows=raw.map((text,i)=>({kind:'text',type:'body',id:'r'+i,scan,text}));
    rows[1].ruby=[{start:2,end:4,reading:'はくばい'}];
    const caption=raw.join('')+'\n';
    const entries=['bare','art'].map(id=>({kind:'image',id,scan,figureKind:'表',sourceTableRows:rows,caption}));
    // A mismatched ledger cannot create or remove a line of source text.
    entries.push({...entries[1],id:'mismatch',sourceTableRows:rows.slice(1)});
    const figs=entries.map(r=>({id:r.id,scan,title:'季節の記録',caption,units:split(caption),
      source:r.id==='bare'?null:'saved-crop'}));
    const book={kind:'mixed',entries,originals:[{scan,src:'saved-full-scan'}]};
    const readings=[];
    const write=(el,value,part)=>{el.textContent=value;readings.push(...part.ruby.map(r=>r.reading));};
    const normalize=s=>s.replaceAll('.', '。').replaceAll('O','0');
    const card=canonical?installCanonical(book,figs,split,normalize,write,row=>row.ruby):
      install(book,figs,split,normalize,write);
    for(const [i,f] of figs.slice(0,2).entries()){
      const start=37,pages=card.paginate(i,start);
      assert.ok(pages.length>1);
      assert.deepEqual(Array.from(pages.flatMap(p=>p.figurePieces.map(r=>r.text))),raw);
      assert.equal(pages[0].start,start);
      assert.equal(pages.at(-1).end,start+f.units.length);
      const ownership=new Array(f.units.length).fill(0);
      for(const p of pages){
        card.show(p);
        const view=document.getElementById('figure-stage').children[0];
        assert.equal(view.children[1].hidden,!f.source);
        assert.equal(view.children[2].hidden,!f.source);
        assert.equal(document.getElementById('figure-caption').textContent,p.figurePieces.map(r=>r.text).join(''));
        for(const [a,b] of p.figureSourceRanges)for(let k=a;k<b;k++)ownership[k-start]++;
      }
      assert.ok(ownership.every(count=>count===1));
      assert.equal(f.caption,caption);
      assert.equal(card.tableOriginal(f),'saved-full-scan');
    }
    assert.equal(card.tableOriginal(figs[2]),undefined);
    assert.ok(card.paginate(2,0).every(p=>!p.figurePieces));
    if(canonical)assert.ok(readings.includes('はくばい'));
  });
}

for(const canonical of [false,true]){
  test('verified figure rows keep wrapped captions, separators, ruby and original positions: '+(canonical?'canonical':'native'),()=>{
    const {install,installCanonical,split,document}=harness(10);
    const scan=7,raw=['庭　の  花','を見た。','01梅','02:桜','03竹'];
    const caption=raw.join('\n')+'\n',rows=[];
    let offset=0;
    for(const [i,text] of raw.entries()){
      const end=offset+split(text).length;
      rows.push({id:'r'+i,kind:'text',type:'body',scan,text,sourceCaptionSpan:[offset,end,end+1],sourceCaptionJoin:i===1});
      offset=end+1;
    }
    rows[1].ruby=[{start:1,end:2,reading:'み'}];
    const origRuby=Object.freeze([{start:0,end:1,reading:'にわ'}]);
    const entry={kind:'image',id:'garden',scan,figureKind:'図版',caption,captionRuby:origRuby,
      captionRows:[{kind:'text',type:'body',scan,text:raw[0]}],sourceTableRows:rows};
    const f={id:entry.id,scan,title:'静かな庭',alt:'庭園図',source:'original-crop',caption,units:[...split(caption),'']};
    const book={kind:'mixed',entries:[entry],originals:[{scan,src:'original-sheet'}]};
    const readings=[];
    const write=(el,value,part)=>{el.textContent=value;readings.push(...part.ruby.map(r=>r.reading));};
    const card=canonical?installCanonical(book,[f],split,x=>x,write,row=>row.ruby):
      install(book,[f],split,x=>x,write);
    const start=37,pages=card.paginate(0,start),visible=[],ranges=[];
    const pieces=pages.flatMap(p=>p.figurePieces);
    assert.equal(pieces.length,raw.length);
    assert.equal(pieces[1].join,true);
    assert.deepEqual(Array.from(pieces,p=>p.text),raw);
    for(const [i,p] of pages.entries()){
      card.show(p);
      const view=document.getElementById('figure-stage').children[0];
      assert.equal(view.children[0].children[0].textContent,'図版 ＋ 説明｜原本7枚目');
      assert.equal(view.children[0].children[1].textContent,'静かな庭');
      assert.equal(view.children[1].hidden,false);
      assert.equal(view.children[3].children[0].children[0].textContent,'この図の説明');
      visible.push(document.getElementById('figure-caption').textContent);
      for(const [a,b] of p.figureSourceRanges){
        for(let k=a;k<b;k++){
          if(canonical){
            assert.equal(card.pageForPoint(pages,k),i);
            assert.equal(card.pointForPage(p,k),k);
          }
          ranges.push(k);
        }
      }
    }
    assert.equal(visible.join(''),'庭　の  花を見た。01　梅02:桜03　竹');
    assert.equal(card.tableOriginal(f),'original-sheet');
    assert.equal(f.caption,caption);
    assert.equal(pages.at(-1).end,start+f.units.length);
    assert.deepEqual(ranges,Array.from({length:f.units.length},(_,i)=>start+i));
    if(canonical) assert.ok(['にわ','み'].every(r=>readings.includes(r)));
  });

  test('conflicting or incomplete verified figure spans fall back to the saved caption: '+(canonical?'canonical':'native'),()=>{
    const {install,installCanonical,split}=harness(16);
    const scan=7,caption='古い庭の桜',rows=[{kind:'text',scan,text:'古い庭',sourceCaptionSpan:[0,3,4]},
      {kind:'text',scan,text:'桜',sourceCaptionSpan:[4,5,5]}];
    const entries=[rows,rows.slice(0,1)].map((sourceTableRows,i)=>({kind:'image',figureKind:'図版',scan,caption,id:'garden'+i,sourceTableRows}));
    const figs=entries.map(e=>({id:e.id,scan,title:'園内',caption,units:split(caption),source:'existing-crop'}));
    const card=canonical?installCanonical({entries},figs,split,s=>s,()=>{},()=>[]):install({entries},figs,split,s=>s,()=>{});
    for(const [i,f] of figs.entries()){
      const pg=card.paginate(i,0);
      assert.ok(pg.every(p=>!p.figurePieces));
      assert.equal(pg.map(p=>p.displayCaption).join(''),caption);
      assert.equal(card.tableOriginal(f),undefined);
    }
  });
}

test('preserves printed figure heading and context semantics at their original grapheme points',()=>{
  const {installCanonical,split,document}=harness(35),scan=4;
  const roles=['figureHeading','runningHeading','graphicText',undefined,undefined];
  const raw=['01春の庭','02園内','03写真','04梅','05桜'];
  const rows=raw.map((text,i)=>({kind:'text',type:i?'body':'heading',id:'r'+i,scan,text,level:3,sourceCaptionRole:roles[i]}));
  const caption=raw.join(''),entry={kind:'image',id:'garden',scan,figureKind:'図版',caption,sourceTableRows:rows};
  const f={...entry,title:'庭の記録',source:'garden-map',units:split(caption)};
  const card=installCanonical({entries:[entry]},[f],split,s=>s,()=>{},()=>[]),pages=card.paginate(0,11);
  assert.equal(pages.length,1);
  card.show(pages[0]);
  const box=document.getElementById('figure-caption');
  const marked=box.children.filter(el=>el.attributes.role).map(el=>[el.textContent,el.attributes.role,el.attributes['aria-level']]);
  assert.deepEqual(marked,[['01春の庭','heading','3'],['02園内','note',undefined],['03写真','note',undefined]]);
  assert.equal(box.textContent,'01春の庭02園内03写真04　梅05　桜');
  assert.equal(pages[0].end,11+f.units.length);
});
