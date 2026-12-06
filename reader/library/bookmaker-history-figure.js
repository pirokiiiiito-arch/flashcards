// WH1 illustration cards for the BookMaker history engine. The card, its audit
// geometry and its Japanese page-cut rules follow the published WH1 11–30 reader.
(function (root, create) {
  'use strict';
  function applyFigureSourcePositions(source) {
    const lookup = 'function pageAt(point){';
    const rebuild = 'function rebuild(){';
    const valueEnd = ',font,updatedAt:Date.now()};';
    if (source.includes('function figureSourcePoint(') ||
        ![lookup, rebuild, valueEnd].every(hook => source.split(hook).length === 2)) return source;
    // Keep published offsets in the original row sequence. Only figure pages
    // with reordered rows expose these intervals. Display-only gaps consume none.
    const readPoint = source.startsWith('/* Poetry variant of the v2 vertical reader') &&
      !source.includes('function readPoint(') ? 'function readPoint(){return Math.max(0,Number((readStored()||initialPosition)?.point)||0)}\n' : '';
    const helpers = readPoint + `let figureReflowPoint=null;
function figureOwnsPoint(page,point){
 return Number.isFinite(point) && page.figureSourceRanges?.some(([a,b])=>a<=point && point<b);
}
function figureSourcePoint(page,held){
 return figureOwnsPoint(page,held)?held:page.figureSourceRanges[0][0];
}
`;
    const save = ',...(p.figureSourceRanges?.length ? {point:figureSourcePoint(p,readPoint())} : {})' + valueEnd;
    const find = lookup + `
 if(figureReflowPoint!==null)point=figureReflowPoint;
 const figurePage=pages.findIndex(page=>figureOwnsPoint(page,point));
 if(figurePage>=0)return figurePage;`;
    // Preserve the four-line pagination hook used when opening a large export.
    // Both normal and lazy pagination resolve their rebuilt pages via pageAt.
    const reflow = rebuild + `
 if(shownPage && !shownPage.figureSourceRanges?.length)return rebuildReaderPages();
 // A resize can trigger a second layout before the first image finishes loading.
 figureReflowPoint=shownPage ? figureSourcePoint(shownPage,readPoint()) : readPoint();
 try{return rebuildReaderPages()}finally{figureReflowPoint=null}
}
function rebuildReaderPages(){`;
    return source.replace(lookup, () => helpers + find)
      .replace(valueEnd, () => save).replace(rebuild, () => reflow);
  }

  function applyPrintedWrapUpdates(source) {
    // The large-book engine may be added after a standalone reader was saved.
    const large='    return {get complete() { return complete; }, rebuild, ensureScan, step, first, menu, refreshCounter,';
    if (source.includes(large) && !source.includes('function refreshFigureGroup(')) {
      source=source.replace(large,`    function refreshFigureGroup(i) {
      const group=groups.find(g=>g.items.some(item=>item.kind==='image' && item.figure===i));
      if (!group?.pages) return false;
      group.pages=null;
      measure(group);
      if (complete) pages=groups.flatMap(g=>g.pages);
      else if (current===group) pages=group.pages;
      else return false;
      return true;
    }
`+large.replace('refreshCounter,','refreshCounter, refreshFigureGroup,'));
    }
    const hook='function pageAt(point){';
    if (!source.includes('function figureSourcePoint(') || source.includes('function refreshPrintedWraps(')) return source;
    return source.replace(hook,`function refreshPrintedWraps(i){
 const large=typeof largePages==='undefined'?null:largePages;
 const selected=shownPage,waiting=pendingPaint?.page;
 const original=p=>p?.figureSourceRanges?figureSourcePoint(p,readPoint()):p?.start;
 const selectedPoint=original(selected),waitingPoint=original(waiting);
 if(large){
  if(!large.refreshFigureGroup?.(i))return;
 }else{
  const first=pages.findIndex(p=>p.kind==='image'&&p.figure===i);
  if(first<0)return;
  let after=first+1;
  while(after<pages.length&&pages[after].kind==='image'&&pages[after].figure===i)after++;
  const stage=$('measure-figure'),hideFigure=stage.hidden,hideText=measureText.hidden;
  try{
   measureText.hidden=true;stage.hidden=false;
   pages.splice(first,after-first,...paginateOneFigure(i,pages[first].start));
  }finally{stage.hidden=hideFigure;measureText.hidden=hideText;}
 }
 const find=(page,point)=>{const n=pages.indexOf(page);return n>=0?n:pageAt(point)};
 if(selected)index=find(selected,selectedPoint);
 if(waiting)render(find(waiting,waitingPoint));
 else if(selected)render(index);
 menuRefresh();
}
window.addEventListener('bookmaker-printed-wraps',event=>refreshPrintedWraps(event.detail));
`+hook);
  }

  function apply(markup) {
    const history='/* WH1-based standard reader v2';
    const kinds=[history,'/* Novel-only engine fork of WH1 standard reader v2','/* Poetry variant of the v2 vertical reader'];
    const engine=Math.max(...kinds.map(header=>markup.lastIndexOf(header)));
    if (engine<0 || !markup.includes('window.BookLayout = (() => {')) return markup;
    if (!markup.startsWith(history,engine) && !markup.includes('<meta name="bookmaker-figure-layout" content="1">')) return markup;
    const source = markup.slice(engine);
    const start = source.indexOf('function paginateOneFigure(i,start){');
    const end = source.indexOf('function paginateAll(',start);
    const show = source.indexOf(" $('figure-caption-label').textContent=",end);
    const last = " $('figure-stage').classList.toggle('no-caption',!f.caption);";
    const finish = source.indexOf(last,show);
    const installArgs='book,figures,split,verticalReaderSymbols.japanesePunctuation,setVerticalText);';
    const paginate='function paginateOneFigure(i,start){return historyFigureCard.paginate(i,start);}';
    const factory=create.toString();
    const runtime='const historyFigureCard=('+factory+')().install('+installArgs+'\n'+paginate+'\n';
    // Earlier editions stored this installer inside the book. Replace only its exact call
    // in the saved history engine; all book data, page hooks and navigation remain native.
    const embedded='const historyFigureCard=window.BookmakerHistoryFigure.install(\n '+installArgs+'\n'+paginate+'\n';
    const sourceWithHooks=body=>{
      const original="if(p.kind==='image')return figures[p.figure]?.ownedURL||figures[p.figure]?.source||";
      if (!body.includes('historyFigureCard.tableOriginal('))
        body=body.replace(original,original+'historyFigureCard.tableOriginal(figures[p.figure])||');
      const size="measureSheet.style.width=r.width+'px';measureSheet.style.height=r.height+'px';";
      if (!body.includes('historyFigureCard.syncMeasure();'))
        body=body.replace(size,size+'\n historyFigureCard.syncMeasure();');
      return markup.slice(0,engine)+applyPrintedWrapUpdates(applyFigureSourcePositions(body));
    };
    if (source.includes(embedded) && source.includes(' historyFigureCard.show(p);')) {
      const factoryStart=markup.lastIndexOf('function createHistoryFigureCard() {',engine);
      if (factoryStart<0) return markup;
      return sourceWithHooks(markup.startsWith(factory,factoryStart) ? source : source.replace(embedded,()=>runtime));
    }
    // An HTML reader can also have a previously adapted inline factory.
    const inline='const historyFigureCard=(function createHistoryFigureCard() {';
    const boundary='})().install('+installArgs+'\n'+paginate+'\n';
    const from=source.indexOf(inline),to=source.indexOf(boundary,from);
    if (from>=0 && to>from && source.includes(' historyFigureCard.show(p);')) {
      return sourceWithHooks(source.slice(0,from)+runtime+source.slice(to+boundary.length));
    }
    if (source.includes('const historyFigureCard=') || start < 0 || end < start || show < end ||
        finish < show || !source.slice(show,finish).includes('BookLayout.caption(')) return markup;
    return sourceWithHooks(source.slice(0,start) + runtime +
      source.slice(end,show) + ' historyFigureCard.show(p);' + source.slice(finish+last.length));
  }
  const api = {...create(),apply};
  if (typeof module === 'object' && module.exports) module.exports=api;
  if (root) root.BookmakerHistoryFigure=api;
})(typeof window === 'object' ? window : null,function createHistoryFigureCard() {
  'use strict';
  const css = `
.figure-bundle{width:100%;height:100%;display:flex;flex-direction:column;gap:6px;border:1px solid #deded4;border-radius:13px;background:#fffefb;padding:9px 10px;overflow:hidden}
.figure-bundle-header{display:flex;flex-direction:column;gap:3px;flex:0 0 auto;min-height:0}
.figure-bundle-kicker{font-size:11px;line-height:1.2;color:#995644;font-weight:700;letter-spacing:.06em}
.figure-bundle-title{font-weight:700;font-size:clamp(14px,calc(var(--size)*.77),19px);line-height:1.32;color:#273034;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.figure-bundle-tabs{display:flex;flex-wrap:wrap;gap:6px;flex:0 0 auto}
.figure-bundle-tabs button{border:1px solid #d1d6ce;color:#3a5655;background:#f8faf6;border-radius:7px;font-size:12px;line-height:1.2;padding:5px 8px;min-height:28px}
.figure-bundle-tabs button[aria-pressed="true"]{color:white;background:#355e60;border-color:#355e60}
.figure-bundle-art{width:100%;height:41%;flex:0 0 41%;display:flex;align-items:center;justify-content:center;overflow:hidden;min-height:0;background:white;border-radius:6px}
.figure-bundle-art img{width:100%;height:100%;max-width:100%;max-height:100%;object-fit:contain;object-position:center}
.figure-bundle-figlabel{font-size:11px;line-height:1.25;text-align:center;color:#607071;flex:0 0 auto;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.figure-bundle-explanation{border-top:1px solid #e1e5de;padding-top:7px;display:flex;flex-direction:column;gap:4px;flex:1 1 auto;min-height:0;overflow:hidden}
.figure-bundle-caption-label{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;line-height:1.25;color:#83513e;font-weight:700}
.figure-bundle-caption-content{display:block;white-space:inherit}
.figure-bundle-caption-text{font-family:'Hiragino Mincho ProN','Yu Mincho','Noto Serif CJK JP',serif;font-size:clamp(15px,calc(var(--size)*.84),25px);line-height:1.48;letter-spacing:0;overflow:hidden;overflow-wrap:anywhere;white-space:pre-wrap;word-break:normal;flex:1 1 auto;min-height:0;color:#263039}
.figure-bundle-no-desc .figure-bundle-art{flex:1 1 auto;height:auto}
.figure-bundle-no-desc .figure-bundle-explanation{flex:0 0 auto;min-height:0}
.figure-bundle-empty{font-size:12px;color:#687273;line-height:1.5}
.figure-bundle-image-sequence{font-size:11px;color:#7b8885;flex:0 0 auto}
@media(max-height:664px){.figure-bundle-art{height:36%;flex-basis:36%}.figure-bundle{padding:6px 8px;gap:4px}.figure-bundle-explanation{padding-top:5px;gap:2px}.figure-bundle-tabs button{padding:3px 6px;min-height:25px}}
.figure-bundle.wh1-audited-figure{box-sizing:border-box!important;display:flex!important;flex-direction:column!important;align-items:stretch!important;writing-mode:horizontal-tb!important;direction:ltr!important;text-indent:0!important;width:100%!important;max-width:100%!important;min-width:0!important;height:100%!important;min-height:0!important;margin:0!important;padding:10px 16px!important;gap:6px!important;transform:none!important;overflow:hidden!important}
.wh1-audited-figure>*{box-sizing:border-box!important;min-width:0!important;max-width:100%!important;direction:ltr!important;writing-mode:horizontal-tb!important;margin-left:0!important;margin-right:0!important;transform:none!important}
.wh1-audited-figure .figure-bundle-header{width:100%!important;padding:0!important;flex:0 0 auto!important}
.wh1-audited-figure .figure-bundle-title{display:block!important;-webkit-line-clamp:unset!important;white-space:normal!important;overflow:visible!important;overflow-wrap:anywhere!important;text-indent:0!important}
.wh1-audited-figure .figure-bundle-art{width:100%!important;height:36%!important;flex:0 0 36%!important;min-height:0!important;padding:0!important}
.wh1-audited-figure .figure-bundle-art img{display:block!important;width:100%!important;height:100%!important;max-width:100%!important;max-height:100%!important;object-fit:contain!important;object-position:center!important}
.wh1-audited-figure .figure-bundle-figlabel{flex:0 0 auto!important;white-space:normal!important;text-overflow:clip!important;overflow:visible!important;overflow-wrap:anywhere!important;line-height:1.3!important}
.wh1-audited-figure .figure-bundle-explanation{box-sizing:border-box!important;width:100%!important;flex:1 1 0%!important;min-height:0!important;margin:0!important;padding:6px 0 0!important;overflow:hidden!important;gap:4px!important}
.wh1-audited-figure .figure-bundle-caption-label{min-height:14px!important;flex:0 0 auto!important;width:100%!important;gap:5px!important}
.wh1-audited-figure .figure-bundle-image-sequence{white-space:nowrap!important}
.wh1-audited-figure .figure-bundle-caption-text{display:block!important;box-sizing:border-box!important;width:100%!important;max-width:100%!important;min-width:0!important;flex:1 1 0%!important;min-height:0!important;padding:5px 5px 8px!important;margin:0!important;overflow:hidden!important;writing-mode:horizontal-tb!important;direction:ltr!important;white-space:pre-wrap!important;overflow-wrap:anywhere!important;word-break:normal!important;line-break:strict!important;text-indent:0!important}
.wh1-audited-figure .figure-bundle-caption-content{display:block!important;box-sizing:border-box!important;width:100%!important;max-width:100%!important;min-width:0!important;margin:0!important;padding:0!important;text-indent:0!important;transform:none!important;white-space:inherit!important;writing-mode:horizontal-tb!important;direction:ltr!important}
.wh1-audited-figure.wh1-compact .figure-bundle-art{height:24%!important;flex-basis:24%!important}
@media(max-height:604px){.figure-bundle.wh1-audited-figure{padding:6px 12px!important;gap:4px!important}.wh1-audited-figure .figure-bundle-art{height:30%!important;flex-basis:30%!important}.wh1-audited-figure.wh1-compact .figure-bundle-art{height:20%!important;flex-basis:20%!important}}
.figure-bundle[data-wh1-viewport="8"]{
 box-sizing:border-box!important;min-width:0!important;width:100%!important;max-width:100%!important;
 margin-left:0!important;margin-right:0!important;text-indent:0!important;
 clip:auto!important;clip-path:none!important;-webkit-clip-path:none!important;
 mask-image:none!important;-webkit-mask-image:none!important;
 writing-mode:horizontal-tb!important;direction:ltr!important;transform:translateZ(0)!important;
}
/* Caption updates must not repaint the artwork on the same card. */
#figure-stage .figure-bundle-art{
 contain:paint;isolation:isolate;transform:translateZ(0)!important;
}
#figure-stage .figure-bundle-art img[hidden]{display:none!important}
.figure-bundle[data-wh1-viewport="8"] .figure-bundle-header,
.figure-bundle[data-wh1-viewport="8"] .figure-bundle-explanation,
.figure-bundle[data-wh1-viewport="8"] .figure-bundle-caption-text,
.figure-bundle[data-wh1-viewport="8"] .figure-bundle-caption-content{
 min-width:0!important;max-width:100%!important;text-indent:0!important;
 clip:auto!important;clip-path:none!important;-webkit-clip-path:none!important;
 mask-image:none!important;-webkit-mask-image:none!important;
 writing-mode:horizontal-tb!important;direction:ltr!important;
}
.figure-stage:has(> .figure-bundle){display:block;writing-mode:horizontal-tb;isolation:isolate}
.figure-stage[hidden],.figure-bundle [hidden]{display:none!important}
/* A normal figure card owns both one-finger axes. Nested overflow containers
   need the same policy; pinch zoom and panning while zoomed stay native. */
#reader-main:has(#figure-stage:not([hidden]) > .figure-bundle:not(.bookmaker-original-only)){touch-action:pinch-zoom}
#reader-main:has(#figure-stage:not([hidden]) > .figure-bundle:not(.bookmaker-original-only)) *{touch-action:inherit}
body.zoomed #reader-main:has(#figure-stage:not([hidden]) > .figure-bundle:not(.bookmaker-original-only)){touch-action:pan-x pan-y pinch-zoom}
.sheet:has(.figure-stage:not([hidden]) > .figure-bundle){padding:10px 12px;max-width:520px}
@media(max-height:664px){.sheet:has(.figure-stage:not([hidden]) > .figure-bundle){padding:6px 9px}}
@media(min-width:700px){.sheet:has(.figure-stage:not([hidden]) > .figure-bundle){max-width:560px;border:1px solid #e4e6de}}
.figure-bundle.bookmaker-numbered-legend .figure-bundle-caption-content,
.figure-bundle.bookmaker-numbered-legend .figure-bundle-caption-content span{white-space:pre-wrap!important}
.figure-bundle-caption-content .bookmaker-first-word{word-break:break-all}
.figure-bundle.bookmaker-original-only{border:0;padding:0!important;gap:0!important}
.figure-bundle.bookmaker-original-only>:not(.figure-bundle-art){display:none!important}
.figure-bundle.bookmaker-original-only>.figure-bundle-art{height:100%!important;flex-basis:100%!important}

`;

  // These control dimensions reserve WH1's figure viewport on every template.
  // The selector releases the native novel and verse chrome on every text page.
  const figureBody='body:has(#figure-stage:not([hidden]) > .figure-bundle)';
  const figureChrome=`
${figureBody}{height:100svh}
${figureBody} .shelf-strip{padding-inline:12px;gap:10px;min-height:calc(44px + env(safe-area-inset-top));padding-top:calc(3px + env(safe-area-inset-top));padding-bottom:3px}
${figureBody} .shelf-link{padding:6px 12px;font:600 14px/1.2 -apple-system,BlinkMacSystemFont,system-ui,sans-serif}
${figureBody} .toolbar{padding:5px 11px}
${figureBody} .book-title{font-size:15px;font-weight:700;line-height:normal;letter-spacing:.02em;margin:0 0 4px}
${figureBody} .controls{display:flex;align-items:center;justify-content:space-between;gap:4px}
${figureBody} .control-left{display:contents}
${figureBody} .tool-btn{min-height:36px;padding:5px 6px;font-size:12px;font-weight:400}
${figureBody} .font-control{margin:0;padding:0;gap:0}
${figureBody} .font-control button{min-height:34px;padding:3px 6px;font-size:16px;font-weight:600}
${figureBody} #current-size{min-width:34px;font-size:11px}
${figureBody} .reader-footer{padding:2px 12px calc(4px + env(safe-area-inset-bottom))}
${figureBody} .progress-line{max-width:520px}
${figureBody} .footer-inner{max-width:520px;display:flex;align-items:center;justify-content:space-between;gap:10px}
${figureBody} .page-nav{flex:none;min-width:72px;min-height:40px;padding:6px 9px;font-size:14px;font-weight:400}
${figureBody} .page-location{min-width:min(88px,100%);font-size:12px}
${figureBody} #page-major{font-size:13px;font-weight:650}
${figureBody} #page-minor{font-size:10px}
@media(max-width:350px){
 ${figureBody} .tool-btn{padding:5px 4px;font-size:11px}
 ${figureBody} .font-control button{padding:3px 5px}
 ${figureBody} #current-size{min-width:30px}
}
@media(min-width:521px){
 ${figureBody} .toolbar{display:flex;align-items:center;justify-content:space-between;gap:10px;padding-inline:max(11px,calc((100% - 520px) / 2))}
 ${figureBody} .book-title{min-width:0;margin:0;font-size:16px}
 ${figureBody} .controls{flex-shrink:0;min-height:45px;gap:7px}
 ${figureBody} .tool-btn{min-height:42px;padding:7px 10px;font-size:13px}
 ${figureBody} #first{min-height:40px;padding:6px 8px;font-size:12px}
 ${figureBody} .font-control{padding:2px;gap:2px}
 ${figureBody} .font-control button{min-height:39px;padding:5px 10px;font-size:17px}
 ${figureBody} #current-size{min-width:40px;font-size:12px}
}
@media(min-width:700px){${figureBody} .reader-main{padding:10px 0}}
@media(max-height:664px){
 ${figureBody} .toolbar{padding-top:2px;padding-bottom:2px}
 ${figureBody} .reader-footer{padding-bottom:calc(2px + env(safe-area-inset-bottom))}
}
#measure-sheet.bookmaker-separate-measures:has(#measure-figure:not([hidden])){width:var(--bookmaker-figure-width)!important;height:var(--bookmaker-figure-height)!important}
#measure-sheet.bookmaker-separate-measures:has(#measure-text:not([hidden])){width:var(--bookmaker-text-width)!important;height:var(--bookmaker-text-height)!important}
`;

  // Recover unnumbered wraps only where source pixels and the entire printed grid agree.
  // mask has one byte per pixel (1 for dark ink); rows carry opaque IDs, numbers and widths.
  function matchPrintedLegend(mask, width, height, rows) {
    if (mask.length!==width*height || rows.length<6 || rows.length>180 ||
        !rows.some(row=>row.number===null) || rows.some(row=>!row.id || !(row.units>0))) return null;
    const numbered=rows.filter(row=>row.number!==null).map(row=>row.number).sort((a,b)=>a-b);
    if (!numbered.every((n,i)=>Number.isSafeInteger(n) && (!i || n===numbered[i-1]+1)) ||
        new Set(rows.map(row=>row.id)).size!==rows.length) return null;
    const middle=values=>values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)];
    // Intervals are half-open; close tiny holes inside an unusually light character.
    function runs(values,active,maxHole=0) {
      const out=[];
      let start=-1,last=-1;
      for (let i=0;i<=values.length;i++) {
        if (i<values.length && active(values[i])) {
          if (start<0) start=i;
          last=i;
        } else if (start>=0 && (i===values.length || i-last>maxHole)) {
          out.push([start,last+1]);
          start=-1;
        }
      }
      return out;
    }
    const left=Math.floor(width*.025),right=Math.ceil(width*.975);
    const across=new Uint32Array(height);
    for (let y=0;y<height;y++) for (let x=left;x<right;x++) across[y]+=mask[y*width+x];
    const bands=runs(across,n=>n>=width*.012,1).filter(([a,b])=>b-a>=3);
    const fits=[];
    function tryGrid(lines) {
      const rowHeight=middle(lines.map(([a,b])=>b-a)), ink=new Uint32Array(width);
      for (const [a,b] of lines) for (let y=a;y<b;y++) for (let x=left;x<right;x++) ink[x]+=mask[y*width+x];
      const bounds=runs(ink,n=>n>0,Math.floor(rowHeight*.85)).filter(([a,b])=>b-a>=3*rowHeight);
      if (bounds.length<2 || bounds.length>5 || bounds.length*lines.length<rows.length) return;
      const columns=[];
      for (const [a,b] of bounds) {
        const slots=[];
        let ended=false;
        for (const [top,bottom] of lines) {
          let l=b,r=a,count=0;
          for (let y=top;y<bottom;y++) for (let x=a;x<b;x++) if (mask[y*width+x]) {
            l=Math.min(l,x);r=Math.max(r,x+1);count++;
          }
          if (count<rowHeight || r-l<rowHeight*.6) { ended=true;continue; }
          if (ended) return;
          slots.push({x:l,width:r-l});
        }
        if (slots.length<3) return;
        const anchor=middle(slots.map(cell=>cell.x));
        for (const cell of slots) {
          const indent=cell.x-anchor;
          if (Math.abs(indent)<=rowHeight*.42) cell.mark=true;
          else if (indent>=rowHeight*.75 && indent<=rowHeight*4) cell.mark=false;
          else return;
        }
        if (!slots[0].mark || slots.filter(cell=>cell.mark).length<3) return;
        columns.push(slots);
      }
      if (columns.flat().length!==rows.length || columns.flat().filter(c=>c.mark).length!==numbered.length) return;
      // Exporters may read adjacent columns together by baseline, then start a new block.
      for (const sequence of [columns,columns.slice().reverse()]) {
        let n=numbered[0]-1;
        const assigned=sequence.map(column=>column.map(cell=>{
          const number=cell.mark?++n:null;
          return {number,parent:n,width:cell.width};
        }));
        for (let split=0;split<2**(columns.length-1);split++) {
          const cells=[];
          let begin=0;
          for (let c=0;c<assigned.length;c++) if (c===assigned.length-1 || (split & 2**c)) {
            for (let y=0;y<lines.length;y++) for (let k=begin;k<=c;k++)
              if (assigned[k][y]) cells.push(assigned[k][y]);
            begin=c+1;
          }
          if (cells.some((cell,i)=>cell.number!==rows[i].number)) continue;
          const scale=middle(cells.map((cell,i)=>cell.width/rows[i].units));
          if (scale<rowHeight*.45 || scale>rowHeight*1.75) continue;
          const within=cells.map((cell,i)=>Math.abs(cell.width/scale-rows[i].units));
          if (within.some((d,i)=>d>Math.max(1.5,rows[i].units*.28)) ||
              within.filter((d,i)=>d<=Math.max(.95,rows[i].units*.17)).length<.85*cells.length) continue;
          const ids=new Map(rows.filter(row=>row.number!==null).map(row=>[row.number,row.id]));
          const links=cells.flatMap((cell,i)=>cell.number===null?[{rowId:rows[i].id,parentId:ids.get(cell.parent)}]:[]);
          fits.push(JSON.stringify(links));
        }
      }
    }
    for (let start=0;start+2<bands.length;start++) {
      const [y,b]=bands[start],h=b-y,pitch=bands[start+1][0]-y;
      if (pitch<h || pitch>h*2.7) continue;
      let end=start+1;
      while (end<bands.length) {
        const [a,b]=bands[end],diff=a-bands[end-1][0];
        if (Math.abs(diff-pitch)>Math.max(2,pitch*.20) || b-a<h*.62 || b-a>h*1.55) break;
        end++;
      }
      if (end-start>=Math.max(3,Math.ceil(rows.length/5)) && end-start<=rows.length-3) tryGrid(bands.slice(start,end));
      if (end-start>=3) start=end-2;
    }
    return fits.length && new Set(fits).size===1?JSON.parse(fits[0]):null;
  }

  function imageEntries(book) {
    return book.kind==='image' ? book.figures||[] : (book.entries||[]).filter(row=>row.kind==='image');
  }

  // Bind only complete, verified source rows. Newlines between them still own
  // their saved points even when a wrapped caption is painted as one paragraph.
  function verifiedFigureRows(f,entry,split) {
    if (!['表','図版'].includes(entry.figureKind) || !Array.isArray(entry.sourceTableRows) || !entry.sourceTableRows.length) return;
    const rows=[];
    let at=0;
    for (const row of entry.sourceTableRows) {
      if (row?.kind!=='text' || row.scan!==f.scan || typeof row.text!=='string' || !row.text.length) return;
      const end=at+split(row.text).length;
      let until=end;
      if (row.sourceCaptionSpan!==undefined) {
        const span=row.sourceCaptionSpan;
        if (!Array.isArray(span) || span.length!==3 || span[0]!==at || span[1]!==end ||
            !Number.isSafeInteger(span[2]) || span[2]<end || span[2]>f.units.length ||
            f.units.slice(end,span[2]).some(ch=>!/^\r?\n$/.test(ch) && ch!=='\r' && ch!=='')) return;
        until=span[2];
      }
      if (end>f.units.length || f.units.slice(at,end).join('')!==row.text) return;
      const heading=row.sourceCaptionRole==='figureHeading';
      const note=['runningHeading','graphicText'].includes(row.sourceCaptionRole);
      const level=heading && Number.isInteger(row.level) && row.level>=1 && row.level<=6 ? row.level : 2;
      rows.push({start:at,end,until,id:row.id,heading,note,level,
        join:!heading && !note && entry.figureKind==='図版' && row.sourceCaptionJoin===true});
      at=until;
    }
    if (at===f.units.length || (at+1===f.units.length && ['', '\n'].includes(f.units[at]))) return rows;
  }

  // Canonical CLI books use the same figure card without BookMaker's annotated
  // body layout. Keep caption/ruby offsets local to the figure, in graphemes.
  function installCanonical(book,figures,split,normalize,write,sourceRubyFor) {
    const source=imageEntries(book),byFigure=new WeakMap();
    for (const [i,f] of figures.entries()) {
      const entry=source[i]||{},lines=[],rubies=[];
      const heading=entry.sourceHeadingRows||[],body=entry.sourceLayoutRows||[],attached=entry.captionRows||[];
      const structured=Array.isArray(entry.sourceLayoutRows);
      const original=f.caption,units=[];
      const physical=verifiedFigureRows(f,entry,split);
      if (physical || !structured && !attached.length) {
        const rubies=entry.captionRuby?.length
          ? [...(sourceRubyFor({text:original,scan:f.scan,ruby:entry.captionRuby})||[])] : [];
        if (physical) for (const [n,span] of physical.entries()) {
          const row=entry.sourceTableRows[n];
          for (const r of sourceRubyFor({...row,ruby:row.printedRuby??row.ruby})||[]) {
            const start=span.start+r.start,end=span.start+r.end;
            if (!rubies.some(q=>q.start===start && q.end===end && q.side===r.side))
              rubies.push({...r,start,end});
          }
        }
        byFigure.set(f,{rubies});
        continue;
      }
      function append(row,join) {
        if (row.kind==='break' || !row.text) return;
        const start=units.length;
        for (const ch of split(row.text)) units.push(ch);
        const local=sourceRubyFor({...row,scan:row.scan??f.scan,ruby:row.printedRuby??row.ruby})||[];
        const ruby=local.map(span=>({...span,start:start+span.start,end:start+span.end}));
        lines.push({start,end:units.length,heading:row.type==='heading',join,ruby});
        rubies.push(...ruby);
      }
      if (structured) {
        for(const row of [...heading,...body]) append(row,!!row.joinPrevious);
      }
      const captionStart=units.length;
      const joinedCaption=original && original===attached.map(row=>row.text||'').join('');
      for (const [n,row] of attached.entries()) {
        if (n && !row.joinPrevious && !joinedCaption) units.push('\n');
        append(row,n>0 && !!row.joinPrevious);
      }
      if (!attached.length && original) append({text:original,ruby:entry.captionRuby},false);
      if (attached.length && entry.captionRuby?.length && original===units.slice(captionStart).join('')) {
        for (const r of sourceRubyFor({text:original,scan:f.scan,ruby:entry.captionRuby})||[]) {
          const start=captionStart+r.start,end=captionStart+r.end;
          if (!rubies.some(q=>q.start===start && q.end===end && q.side===r.side)) rubies.push({...r,start,end});
        }
      }
      // Attached rows with conflicting text cannot overrule an existing caption.
      if (!structured && attached.length && original && original!==units.join('')) {
        units.length=lines.length=rubies.length=0;
        append({text:original,ruby:entry.captionRuby},false);
      }
      if (structured || (attached.length && lines.length)) {
        if (!original) units.push('');
        f.units=units;f.caption=units.join('');
        f.readablePlate={lines,rubies};
      }
      byFigure.set(f,{lines:f.readablePlate?.lines,rubies});
    }
    const layout={
      canonical:true,
      safeCaptionEnd(f,start,count) {
        const {rubies,lines}=byFigure.get(f);
        const crossing=rubies.find(r=>r.start<start+count && start+count<r.end);
        const safe=crossing ? Math.max(0,crossing.start-start) : count;
        const last=lines?.find(row=>start<row.start && row.start<start+safe && start+safe<row.end);
        return last && lines.some(row=>row.end>start && row.start<last.start) ? last.start-start : safe;
      },
      caption(el,f,start,text,writer) {
        const {lines,rubies}=byFigure.get(f);
        const chars=split(text),end=start+chars.length;
        el.replaceChildren();
        function paint(target,lo,hi) {
          const value=chars.slice(lo-start,hi-start).join('');
          const ruby=rubies.filter(r=>r.start>=lo && r.end<=hi)
            .map(r=>({...r,start:r.start-lo,end:r.end-lo}));
          if (ruby.length) writer(target,value,{displayText:value,ruby});
          else target.textContent=value;
        }
        if (!lines) { paint(el,start,end); return; }
        let printed=false;
        for(const line of lines) {
          if(line.start>=end)break;
          const lo=Math.max(line.start,start),hi=Math.min(line.end,end);
          if(lo>=hi)continue;
          if(printed && !line.join)el.append(document.createElement('br'));
          const span=document.createElement(line.heading?'strong':'span');
          paint(span,lo,hi);el.append(span);printed=true;
        }
      }
    };
    return {...install(book,figures,split,normalize,write,layout),
      pointForPage(page,held){
        const spans=page?.figureSourceRanges;
        if(!spans)return page?.start||0;
        return Number.isSafeInteger(held) && spans.some(([a,b])=>a<=held && held<b)?held:spans[0][0];
      },
      pageForPoint(pages,point){
        return Number.isSafeInteger(point) ? pages.findIndex(page=>page.figureSourceRanges?.some(([a,b])=>a<=point && point<b)) : -1;
      }};
  }

  function install(book, figures, split, normalize, write, layout=window.BookLayout) {
    const style=document.createElement('style');
    style.id='bookmaker-history-figure';
    const separateChrome=figures.length>0 && !document.getElementById('bookmaker-history-body');
    style.textContent=separateChrome?css+figureChrome:css;
    document.head.append(style);
    const entries = new Map(imageEntries(book).map((row,i)=>[String(row.id||'figure-'+(i+1)),row]));
    function node(tag, cls) {
      const el=document.createElement(tag);
      el.className=cls;
      return el;
    }
    function build(id, contentId) {
      const stage=document.getElementById(id);
      const image=stage.querySelector('img'), placeholder=stage.querySelector('.figure-placeholder');
      const content=document.getElementById(contentId);
      const card=node('section','figure-bundle wh1-audited-figure');
      card.dataset.wh1Viewport='8';
      const head=node('div','figure-bundle-header'), kicker=node('div','figure-bundle-kicker');
      const title=node('div','figure-bundle-title');
      head.append(kicker,title);
      const art=node('div','figure-bundle-art');
      if (image) art.append(image);
      if (placeholder) art.append(placeholder);
      const label=node('div','figure-bundle-figlabel');
      const explanation=node('div','figure-bundle-explanation');
      const line=stage.querySelector('.figure-caption-label'), capLabel=node('span','');
      line.className='figure-bundle-caption-label';
      const sequence=node('span','figure-bundle-image-sequence');
      line.replaceChildren(capLabel,sequence);
      const box=node('div','figure-bundle-caption-text');
      content.className='figure-bundle-caption-content';
      box.append(content);
      const empty=node('div','figure-bundle-empty');
      empty.textContent='原本にこの図の独立した説明文はありません。';
      explanation.append(line,box,empty);
      card.append(head,art,label,explanation);
      stage.replaceChildren(card);
      return {stage,card,head,art,kicker,title,label,line,capLabel,sequence,box,content,empty,explanation};
    }
    const screen=build('figure-stage','figure-caption'), measure=build('measure-figure','measure-caption');
    function syncMeasure() {
      if (!separateChrome) return;
      const text=document.getElementById('text-flow'),sheet=document.getElementById('sheet');
      const copy=document.getElementById('measure-sheet'),hideText=text.hidden,hideFigure=screen.stage.hidden;
      try {
        // Capture both native layouts before pagination. The original visibility
        // is restored in this synchronous turn, before the browser paints.
        for (const kind of ['text','figure']) {
          text.hidden=kind==='figure';screen.stage.hidden=kind==='text';
          const box=sheet.getBoundingClientRect();
          copy.style.setProperty('--bookmaker-'+kind+'-width',box.width+'px');
          copy.style.setProperty('--bookmaker-'+kind+'-height',box.height+'px');
        }
        copy.classList.add('bookmaker-separate-measures');
      } finally { text.hidden=hideText;screen.stage.hidden=hideFigure; }
    }
    const main=document.getElementById('reader-main');
    const active=()=>!screen.stage.hidden && !screen.card.classList.contains('bookmaker-original-only') &&
      !document.body.classList.contains('zoomed') && !(window.visualViewport?.scale>1.04) &&
      document.getElementById('menu-backdrop').hidden && document.getElementById('original-backdrop').hidden;
    const turn=next=>document.getElementById(next?'next':'prev').click();
    let touch=null, lastWheel=0;
    main.addEventListener('touchstart',event=>{
      const point=event.touches[0];
      touch=active() && event.touches.length===1 ? {x:point.clientX,y:point.clientY,time:Date.now()} : null;
    },{passive:true});
    main.addEventListener('touchmove',event=>{
      if (event.touches.length!==1 || !active()) { touch=null; return; }
      if (!touch) return;
      const point=event.touches[0], dx=Math.abs(point.clientX-touch.x), dy=Math.abs(point.clientY-touch.y);
      const vertical=dy>14 && dy>dx*1.15;
      const horizontal=dx>14 && dx>dy*1.35;
      if ((vertical || horizontal) && event.cancelable) event.preventDefault();
    },{passive:false});
    main.addEventListener('touchcancel',()=>{touch=null;},{passive:true});
    main.addEventListener('touchend',event=>{
      const start=touch;
      touch=null;
      if (!start || !active() || !event.changedTouches.length) return;
      // This card owns this completed sequence. The standard engine also listens
      // on main, so it must not turn the page a second time on the same event.
      event.stopImmediatePropagation();
      if (Date.now()-start.time>1600) return;
      const point=event.changedTouches[0], dx=point.clientX-start.x, dy=point.clientY-start.y;
      const vertical=Math.abs(dy)>45 && Math.abs(dy)>Math.abs(dx)*1.15;
      const horizontal=Math.abs(dx)>65 && Math.abs(dx)>Math.abs(dy)*1.35;
      if (!vertical && !horizontal) return;
      if (event.cancelable) event.preventDefault();
      turn(vertical ? dy<0 : dx<0);
    },{capture:true,passive:false});
    main.addEventListener('wheel',event=>{
      if (!active() || event.ctrlKey || Math.abs(event.deltaY)<16 || Math.abs(event.deltaY)<Math.abs(event.deltaX)) return;
      if (event.cancelable) event.preventDefault();
      const now=Date.now();
      if (now-lastWheel<560) return;
      lastWheel=now;
      turn(event.deltaY>0);
    },{passive:false});
    window.addEventListener('keydown',event=>{
      if (!active() || !['ArrowLeft','ArrowRight',' '].includes(event.key)) return;
      event.preventDefault();
      turn(event.key!=='ArrowRight');
    });
    function captionLines(f,entry) {
      const lines=[];
      function record(start,end,heading,joined,source) {
        if (joined && lines.length) { lines[lines.length-1].end=end; return; }
        const line={start,end,heading};
        if (typeof source?.id==='string' && source.scan===f.scan &&
            source.text===f.units.slice(start,end).join('')) line.id=source.id;
        lines.push(line);
      }
      if (Array.isArray(f.readablePlate?.lines)) {
        const sources=[...(entry.sourceHeadingRows||[]),...(entry.sourceLayoutRows||[]),
          ...(entry.captionRows||[])].filter(row=>row.kind!=='break' && row.text);
        for (const [i,row] of f.readablePlate.lines.entries())
          record(row.start,row.end,row.heading,row.join,sources[i]);
      } else if (Array.isArray(entry.captionRows)) {
        // Legacy plates concatenate saved OCR rows. Native captions can have
        // an actual newline between them. Both use the original grapheme offsets.
        let at=0;
        for (const row of entry.captionRows) {
          if (!row.text) continue;
          if (at && f.units[at]==='\n' && !row.joinPrevious) at++;
          const end=at+split(row.text).length;
          if (end>f.units.length) break;
          record(at,end,row.type==='heading',row.joinPrevious,row);
          at=end;
        }
      } else if (entry.numberedLegend || (layout.canonical && f.caption.includes('\n'))) {
        let at=0;
        for (const text of f.caption.split('\n')) {
          const end=at+split(text).length;
          record(at,end,false,false);
          at=end+1;
        }
      }
      return lines;
    }
    function numberedCaptionRows(f,entry,lines) {
      const numbered=[];
      let otherCode=false;
      for (const row of lines) {
        if (row.heading || row.note) continue;
        const text=f.units.slice(row.start,row.end).join('');
        const prefix=/^[ \t\u00a0\u202f　]*([0-9０-９]+|[OＯ][1-9１-９](?![0-9０-９]))([.)）、．：:,，]?)([ \t\u00a0\u202f　]*)/u.exec(text);
        if (!prefix) {
          if (/^\s*[\p{Script=Latin}]+[-_]?\p{Nd}/u.test(text)) otherCode=true;
          continue;
        }
        const name=text.slice(prefix[0].length);
        if (!name || /^[\s0-9０-９,.，．]/u.test(name)) continue;
        const possibleZero=/^[OＯ]/u.test(prefix[1]);
        if (possibleZero && !prefix[2] && !prefix[3] && !/^\p{L}/u.test(name)) { otherCode=true; continue; }
        if (!entry.numberedLegend && !prefix[2] && (
          prefix[1].length>=4 && name.startsWith('年') ||
          /^(?:年|月|日|世紀|時|分|秒|人|匹|枚|個|本|歳|回|点|cm|mm|km|kg|％|%)(?:$|[はがのをにでへと、。0-9０-９])/u.test(name))) continue;
        const labelStart=row.start+split(prefix[0]).length;
        const addSpace=!prefix[2] && !prefix[3] && /^\p{L}/u.test(name);
        const word=/^\p{Script=Latin}[\p{Script=Latin}\p{M}\p{Nd}_]*/u.exec(name);
        const marker=prefix[1].normalize('NFKC');
        const item={start:row.start,end:row.end,labelStart,addSpace,firstWordLength:word?.[0].length||0,
          number:Number(possibleZero?marker.slice(1):marker),padded:/^0[1-9]$/.test(marker)};
        if (possibleZero) {
          item.zeroAt=row.start+prefix[0].indexOf(prefix[1]);
          item.zero=/[１-９]/u.test(prefix[1])?'０':'0';
        }
        numbered.push(item);
      }
      if (!numbered.some(row=>row.zeroAt!==undefined)) return numbered;
      // A literal letter remains a letter unless multiple printed 0-prefixed
      // markers and two genuine neighbours establish its unique numeral slot.
      const numeric=numbered.filter(row=>row.zeroAt===undefined);
      const single=numbered.filter(row=>row.number>=1 && row.number<=9);
      if (otherCode || numeric.filter(row=>row.padded).length<3 ||
          numeric.some(row=>row.number<10 && !row.padded) ||
          new Set(single.map(row=>row.number)).size!==single.length) return numeric;
      const order=interleavedColumns(numbered)?numbered.slice().sort((a,b)=>a.number-b.number):numbered;
      const confirmed=new Set();
      for (const [i,row] of order.entries()) {
        if (row.zeroAt===undefined) continue;
        const neighbours=i===0 ? [1,2] : i===order.length-1 ? [-2,-1] : [-1,1];
        if (i===0 && row.number!==1) continue;
        if (neighbours.every(d=>order[i+d]?.number===row.number+d && order[i+d].zeroAt===undefined)) confirmed.add(row);
      }
      return numbered.filter(row=>row.zeroAt===undefined || confirmed.has(row));
    }

    // A row-wise OCR export of parallel numbered columns starts with the
    // first entry of each column, then returns to the first column. Require
    // complete, unique, consecutive numbers within *every* inferred column
    // and repeated returns before changing any display order.
    function interleavedColumns(numbered) {
      if (numbered.length<6) return;
      const first=numbered[0].number;
      const columns=numbered.findIndex(row=>row.number===first+1);
      if (columns<2 || columns*3>numbered.length) return;
      const starts=numbered.slice(0,columns).map(row=>row.number);
      if (!starts.every((n,i)=>Number.isSafeInteger(n) && (!i || n>=starts[i-1]+3))) return;
      const next=starts.slice();
      let previous=0,returns=0;
      for (const {number} of numbered) {
        const col=starts.findLastIndex(n=>n<=number);
        if (col<0 || number!==next[col]++) return;
        if (col<previous) returns++;
        previous=col;
      }
      if (returns<2 || next.some((n,i)=>n-starts[i]<3 || (i+1<columns && n!==starts[i+1]))) return;
      return true;
    }

    function verifiedContinuations(rows,links) {
      const ids=new Map();
      for (const row of rows) {
        if (row.id) ids.set(row.id,ids.has(row.id) ? null : row);
      }
      const parents=new Map();
      for (const link of links) {
        const child=ids.get(link?.rowId),parent=ids.get(link?.parentId);
        if (!child || !parent || child.number!==undefined || parent.number===undefined ||
            parents.has(child)) return new Map();
        parents.set(child,parent);
      }
      return parents;
    }
    function orderedLegend(f,entry,lines,numbered,offset,end,links) {
      const interleaved=!entry.sourceOrderConfirmed && interleavedColumns(numbered);
      if (!interleaved && (!numbered.length || !links.length)) return;
      const rows=lines.filter(row=>row.end>offset && row.start<end);
      if (!rows.length || rows[0].start!==offset || rows.at(-1).end!==end) return;
      const byStart=new Map(numbered.map(row=>[row.start,row]));
      const printed=[];
      for (const [i,row] of rows.entries()) {
        const until=rows[i+1]?.start ?? end;
        if (row.heading || row.end<=row.start || row.end>until ||
            f.units.slice(row.end,until).some(ch=>ch!=='\n')) return;
        const item=byStart.get(row.start);
        if (!item && /^[\s　]*[0-9０-９]/u.test(f.units.slice(row.start,row.end).join(''))) return;
        printed.push({...row,...item,until});
      }
      const parents=verifiedContinuations(printed,links);
      if (!interleaved && !parents.size) return;
      const numberedRows=[],unassigned=[];
      for (const row of printed) {
        const parent=parents.get(row);
        if (parent) (parent.continuations??=[]).push(row);
        else if (row.number===undefined) unassigned.push(row);
        else numberedRows.push(row);
      }
      if (numberedRows.length!==numbered.length || (!parents.size && unassigned.length>=numberedRows.length)) return;
      if (interleaved) numberedRows.sort((a,b)=>a.number-b.number);
      return {numberedRows,unassigned};
    }
    // The generic prose cutter reserves two characters. A measured full
    // numbered row can use that space. Carry a partial row onto a fresh
    // page; a row longer than a page can then wrap at the normal safe cut.
    function numberedCut(f,rows,from,max,prose) {
      const limit=from+max, preferred=from+prose;
      let complete=0;
      for (const row of rows) {
        if (row.start>limit) break;
        if (row.end<=from) continue;
        if (limit>=row.end) { complete=row.end; continue; }
        if (row.start>from && f.units.slice(from,row.start).some(ch=>ch.trim()))
          return row.start-from;
        if (from<=row.start && preferred<=row.labelStart && limit>row.labelStart) return max;
      }
      return Math.max(prose,complete-from);
    }
    const info=new WeakMap(),printedLinks=new WeakMap(),checkedOriginals=new WeakSet();
    function metadata(f) {
      if (info.has(f)) return info.get(f);
      const entry=entries.get(f.id)||{};
      const rows=(entry.sourceHeadingRows || entry.captionRows || []).filter(r=>r.kind!=='break');
      const titles=[];
      let offset=0;
      for (const row of rows) {
        if (row.type!=='heading') break;
        const n=split(row.text).length;
        const display=f.units.slice(offset,offset+n).join('');
        if (!display) break;
        titles.push(normalize(display));
        offset+=n;
      }
      const type=entry.figureKind||'図版';
      const header=titles.length ? titles.join(' ') : normalize(f.title);
      const label=normalize(titles.length ? f.title : f.alt||f.title);
      let tableRows=verifiedFigureRows(f,entry,split);
      if (tableRows && entry.sourceTableRows.some(row=>Number.isInteger(row.sourceCaptionDuplicateOfOrder))) {
        const visible=[];
        let previous;
        for (const [index,span] of tableRows.entries()) {
          const row=entry.sourceTableRows[index];
          if (previous && Number.isInteger(row.sourceCaptionDuplicateOfOrder) &&
              row.sourceCaptionDuplicateOfOrder===previous.order && row.text===previous.text &&
              (visible.at(-1).sourceAliases?.at(-1)?.until??visible.at(-1).until)===span.start) {
            (visible.at(-1).sourceAliases??=[]).push(span);
          } else {
            visible.push({...span});
            previous=row;
          }
        }
        tableRows=visible;
      }
      if (tableRows && type==='表') {
        const data={tableRows,type,header,label,offset:0,end:tableRows.at(-1).end,
          coverageEnd:tableRows.at(-1).sourceAliases?.at(-1)?.until??tableRows.at(-1).until,numbered:[],plain:false};
        info.set(f,data);
        return data;
      }
      const last=f.units.length;
      // A grouped captionless image keeps one source point after the last row.
      let end=last;
      if (offset || f.readablePlate || entry.captionRows?.some(r=>r.type==='body')) {
        if (f.units[end-1]==='' || f.units[end-1]==='\n') end--;
      }
      const lines=tableRows || captionLines(f,entry), candidates=numberedCaptionRows(f,entry,lines);
      const printedEnd=f.units[end-1]==='\n' ? end-1 : end;
      const explicitLinks=Array.isArray(entry.sourceLegendContinuations);
      const links=explicitLinks ? entry.sourceLegendContinuations : printedLinks.get(f)||[];
      const order=!tableRows && orderedLegend(f,entry,lines,candidates,offset,printedEnd,links);
      if (order) end=printedEnd;
      const sequence=candidates.some((row,i)=>i>0 && candidates[i-1].number+1===row.number);
      const numbered=entry.numberedLegend || sequence || order ? candidates : [];
      const data={offset,end:Math.max(offset,end),numbered,order,header,label,type,plain:!f.caption&&!titles.length};
      if (tableRows) {
        const byStart=new Map(numbered.map(row=>[row.start,row]));
        data.offset=0;
        data.end=tableRows.at(-1).end;
        data.coverageEnd=tableRows.at(-1).sourceAliases?.at(-1)?.until??tableRows.at(-1).until;
        data.tableRows=[];
        for (const row of tableRows) {
          const item=byStart.get(row.start);
          if (row.join && data.tableRows.length && !item) (data.tableRows.at(-1).continuations??=[]).push(row);
          else data.tableRows.push({...row,...item});
        }
      } else if (!explicitLinks && !entry.sourceOrderConfirmed && numbered.length>=6 && numbered.length<180) {
        const numberedStarts=new Map(numbered.map(row=>[row.start,row.number]));
        const body=lines.filter(row=>row.end>offset && row.start<printedEnd);
        if (body.length>numbered.length && body.length<=180 && body.every(row=>!row.heading && row.id))
          data.printedRows=body.map(row=>({id:row.id,number:numberedStarts.get(row.start)??null,units:row.end-row.start}));
      }
      const joined=numbered.filter(row=>row.addSpace);
      const firstWords=numbered.filter(row=>row.firstWordLength);
      if (joined.length || firstWords.length) {
        // Layouts represent a printed row break as a newline, a <br>, or both.
        // Base-text offsets omit line breaks and never count ruby readings.
        const offsets=[0];
        for (const unit of f.units) offsets.push(offsets.at(-1)+unit.replace(/[\r\n]/g,'').length);
        data.offsets=offsets;
        data.gaps=joined.map(row=>offsets[row.labelStart]);
        data.firstWords=firstWords.map(row=>({start:offsets[row.labelStart],end:offsets[row.labelStart]+row.firstWordLength}));
      }
      info.set(f,data);
      return data;
    }
    function labels(view,f,data,compact,page,total,unassigned=false) {
      view.card.dataset.scan=String(f.scan);
      view.card.dataset.figureGroup=f.id;
      view.card.classList.toggle('wh1-compact',compact);
      view.card.classList.toggle('bookmaker-original-only',data.plain);
      view.card.classList.toggle('bookmaker-numbered-legend',data.numbered.length>0);
      view.card.classList.toggle('figure-bundle-no-desc',data.offset>=data.end);
      const textTable=!!data.tableRows && !(f.ownedURL||f.source);
      view.art.hidden=view.label.hidden=textTable;
      const table=!!data.tableRows && data.type==='表';
      view.kicker.textContent=data.type+(table?'｜原本':' ＋ 説明｜原本')+f.scan+'枚目';
      view.title.textContent=data.header;
      view.label.textContent=data.label;
      view.capLabel.textContent=table?'表の内容':unassigned?'番号未確認の行':data.type==='年表'?'年表の文字':data.type==='地図'?'図題・凡例':'この図の説明';
      view.sequence.textContent=page+' / '+total;
      view.line.hidden=view.box.hidden=data.offset>=data.end;
      view.empty.hidden=data.offset<data.end;
    }
    function contained(outer,inner,pad) {
      return inner.left>=outer.left+pad-.25 && inner.right<=outer.right-pad+.25 &&
        inner.top>=outer.top+pad-.25 && inner.bottom<=outer.bottom-pad+.25;
    }
    function textRuns(el,start,end) {
      let at=start;
      const runs=[];
      const walker=document.createTreeWalker(el,4); // SHOW_TEXT
      for (let node=walker.nextNode();node;node=walker.nextNode()) {
        if (node.parentElement.closest('rt,rp')) continue;
        for (const match of node.data.matchAll(/[^\r\n]+/g)) {
          runs.push({node,index:match.index,start:at,end:at+match[0].length});
          at+=match[0].length;
        }
      }
      return at===end ? runs : [];
    }
    function paintCaption(el,f,from,text) {
      layout.caption(el,f,from,text,write);
      const data=metadata(f);
      if (!data.offsets || !text) return;
      const start=data.offsets[from],end=start+text.replace(/[\r\n]/g,'').length;
      const gaps=data.gaps.filter(gap=>start<gap && gap<end);
      const words=data.firstWords.filter(word=>start<word.start && word.start<end);
      if (!gaps.length && !words.length) return;
      let runs=textRuns(el,start,end);
      // A long initial Latin word may otherwise move to the next line in full,
      // leaving its number alone. All other words keep WH1's normal wrapping.
      for (const word of words.reverse()) {
        for (let i=runs.length-1;i>=0;i--) {
          const run=runs[i],lo=Math.max(run.start,word.start),hi=Math.min(run.end,word.end);
          if (hi<=lo) continue;
          const range=document.createRange();
          range.setStart(run.node,run.index+lo-run.start);
          range.setEnd(run.node,run.index+hi-run.start);
          const span=node('span','bookmaker-first-word');
          range.surroundContents(span);
        }
      }
      if (!gaps.length) return;
      if (words.length) runs=textRuns(el,start,end);
      // Work backwards, keeping the renderer’s original text-node coordinates.
      // Original caption strings, ruby spans and bookmark positions stay intact.
      let i=runs.length-1;
      for (const gap of gaps.reverse()) {
        while (i>=0 && runs[i].start>=gap) i--;
        if (i<0) break;
        const run=runs[i],pos=run.index+gap-run.start;
        const ruby=run.node.parentElement.closest('ruby');
        if (ruby && pos===run.node.length && !ruby.contains(runs[i+1]?.node||null))
          ruby.after('　');
        else run.node.insertData(pos,'　');
      }
    }
    function fits(f,from,text) {
      paintCaption(measure.content,f,from,text);
      return measureFits();
    }
    function measureFits() {
      const box=measure.box, bounds=box.getBoundingClientRect();
      if (box.clientHeight<25 || !contained(bounds,measure.content.getBoundingClientRect(),3) ||
          box.scrollWidth>box.clientWidth+1 || box.scrollHeight>box.clientHeight+1) return false;
      const cardBounds=measure.card.getBoundingClientRect();
      for (const el of measure.card.children) if (!el.hidden && !contained(cardBounds,el.getBoundingClientRect(),1)) return false;
      const range=document.createRange();
      range.selectNodeContents(measure.content);
      for (const rect of range.getClientRects()) if (!contained(bounds,rect,2)) return false;
      return true;
    }
    const NUMERIC_GROUP=/(?:紀元前|紀元後|西暦|およそ|約|第)?[0-9０-９〇零一二三四五六七八九十百千万億兆壱弐参]+(?:[.,，．〜～~\-－−–—／/][0-9０-９〇零一二三四五六七八九十百千万億兆壱弐参]+)*(?:平方キロメートル|センチメートル|ミリメートル|キロメートル|キログラム|ミリグラム|メートル|リットル|グラム|万年前|万年間|年前|年間|時間|世紀|ページ|キロ|cm|mm|km|kg|cc|％|%|年|月|日|時|分|秒|歳|才|人|名|個|回|頁|枚|点|頭|体|匹)?/g;
    function keepNumericGroup(text,cut){
     if(cut<=0||cut>=text.length)return cut;
     NUMERIC_GROUP.lastIndex=0;
     let m;
     while((m=NUMERIC_GROUP.exec(text))!==null){
      const start=m.index,end=start+m[0].length;
      if(start<cut&&cut<end)return start;
      if(start>=cut)break;
     }
     return cut;
    }


    // Japanese book pagination: do not start a new reading page with punctuation.
    // Prefer to finish the preceding page immediately AFTER a comma or period.
    // Never divide a numeral together with its unit (the previous guard still applies).
    const PAGE_INITIAL_FORBIDDEN=/^[、。，．､｡，！？!?：；」』）〕〉》】〗｝〟’”]/;
    const PAGE_END_ALLOWED=/[、。，．､｡，！？!?：；」』）〕〉》】〗｝〟’”]/;
    function keepPunctuationWithPrevious(text,preferred,maxFit){
     if(maxFit>=text.length)return text.length;
     const max=Math.max(1,Math.min(maxFit,text.length-1));
     const goal=Math.max(1,Math.min(preferred,max));
     const valid=k=>k>0&&k<=max&&!PAGE_INITIAL_FORBIDDEN.test(text[k]||'')&&keepNumericGroup(text,k)===k;
     // Within a small neighborhood, a natural clause-ending comma/period is ideal.
     // Looking up to maxFit also catches punctuation swallowed by the 2-3 glyph allowance.
     for(let k=max;k>=Math.max(1,goal-22);k--){
      if(PAGE_END_ALLOWED.test(text[k-1])&&valid(k))return k;
     }
     // Otherwise, keep close to the measured limit, but never leave an orphan comma
     // at the top of the following page or split a numeral+unit.
     for(let k=goal;k>=1;k--)if(valid(k))return k;
     for(let k=goal+1;k<=max;k++)if(valid(k))return k;
     return 0;
    }
    const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('ja',{granularity:'word'}):null;
    function safeCut(text,max){
     if(max>=text.length)return text.length;
     let cut=keepPunctuationWithPrevious(text,Math.max(1,max-2),max);
     if(segmenter){
      const boundaries=new Set([0]);for(const s of segmenter.segment(text))boundaries.add(s.index+s.segment.length);
      while(cut>0&&(!boundaries.has(cut)||PAGE_INITIAL_FORBIDDEN.test(text[cut]||'')||keepNumericGroup(text,cut)!==cut))cut--;
     }
     return cut||keepPunctuationWithPrevious(text,max,max)||max;
    }
    function paintPieces(el,f,pieces) {
      el.replaceChildren();
      for (const [i,piece] of pieces.entries()) {
        if (i && !piece.join) el.append(document.createElement('br'));
        const span=document.createElement('span');
        if (piece.heading) {
          span.setAttribute('role','heading');
          span.setAttribute('aria-level',String(piece.level));
        } else if (piece.note) span.setAttribute('role','note');
        paintCaption(span,f,piece.from,piece.text);
        el.append(span);
      }
    }
    // Only the reading view changes. Each displayed slice still paints from
    // its native source coordinates (including ruby) and has an original
    // bookmark range, even on pages containing discontiguous source rows.
    function paginateRows(i,start,f,data,units) {
      const pages=[];
      let point=start,compact=false;
      function group(rows,unassigned) {
        if (!rows.length) return;
        labels(measure,f,data,compact,1,9,unassigned);
        let pieces=[];
        function fitsPieces(candidate) {
          paintPieces(measure.content,f,[...pieces,...candidate]);
          return measureFits();
        }
        function finish() {
          if (!pieces.length) return;
          const ranges=pieces.flatMap(p=>[[start+p.from,start+p.until],...(p.sourceAliases||[]).map(([a,b])=>[start+a,start+b])]);
          const pageStart=point;
          // Include a promoted heading and the terminal image point exactly once.
          for (const range of ranges) {
            if (range[0]===start+data.offset) range[0]=start;
            if (range[1]===start+(data.coverageEnd??data.end)) range[1]=start+f.units.length;
            point+=range[1]-range[0];
          }
          pages.push({kind:'image',figure:i,scan:f.scan,start:pageStart,end:point,
            captionOffset:pieces[0].from,caption:ranges.map(([a,b])=>f.units.slice(a-start,b-start).join('')).join(''),
            displayCaption:pieces.map((p,i)=>(i && !p.join?'\n':'')+p.text).join(''),subpage:pages.length+1,
            compact,unassigned,figurePieces:pieces,figureSourceRanges:ranges});
          pieces=[];
        }
        for (const row of rows) {
          const parts=[row,...(row.continuations||[])];
          const chars=parts.flatMap(part=>units.slice(part.start,part.end));
          const marker=row.labelStart===undefined ? 0 : row.labelStart-row.start;
          let from=0;
          // Join only explicitly linked fragments. Each fragment is still
          // measured and painted by the native ruby renderer at its source span.
          function slice(to) {
            const result=[];
            let at=0;
            for (const part of parts) {
              const lo=Math.max(part.start,part.start+from-at);
              const hi=Math.min(part.end,part.start+to-at);
              if (lo<hi) {
                const piece={from:lo,to:hi,until:hi===part.end?part.until:hi,
                  text:units.slice(lo,hi).join(''),join:result.length>0};
                if(part.heading && lo===part.start){piece.heading=true;piece.level=part.level;}
                if(part.note)piece.note=true;
                if(part.sourceAliases)piece.sourceAliases=part.sourceAliases.map(a=>[
                  a.start+lo-part.start,hi===part.end?a.until:a.start+hi-part.start]);
                result.push(piece);
              }
              at+=part.end-part.start;
              if (at>=to) break;
            }
            return result;
          }
          while (from<chars.length) {
            const whole=slice(chars.length);
            if (fitsPieces(whole)) { pieces.push(...whole); break; }
            if (pieces.length) { finish(); continue; }
            let lo=from,hi=chars.length;
            while (lo<hi) {
              const mid=Math.ceil((lo+hi)/2);
              if (fitsPieces(slice(mid))) lo=mid;
              else hi=mid-1;
            }
            const limit=safeCut(chars.slice(from).join(''),chars.slice(from,lo).join('').length);
            let cut=0,size=0;
            while (from+cut<lo && size+chars[from+cut].length<=limit) size+=chars[from+cut++].length;
            if (!from && cut<=marker) cut=lo-from;
            const last=slice(from+cut).at(-1);
            if (last) {
              const count=last.to-last.from;
              cut-=count-layout.safeCaptionEnd(f,last.from,count);
            }
            if (!cut || (!from && cut<=marker)) {
              if (compact) throw Error('図版の説明文を表示する領域が不足しています');
              compact=true;
              measure.card.classList.add('wh1-compact');
              continue;
            }
            pieces.push(...slice(from+cut));
            from+=cut;
            finish();
          }
        }
        finish();
      }
      group(data.tableRows||data.order.numberedRows,false);
      if (data.order) group(data.order.unassigned,true);
      for (const p of pages) p.captionCount=pages.length;
      return pages;
    }
    function paginate(i,start) {
      const f=figures[i], data=metadata(f);
      const points=Math.max(1,f.units.length);
      if (data.plain || data.end<=data.offset) {
        return [{kind:'image',figure:i,caption:'',start,end:start+points,subpage:1,captionCount:1,scan:f.scan}];
      }
      const corrected=data.numbered.filter(row=>row.zeroAt!==undefined);
      const units=f.readablePlate || data.tableRows ? (corrected.length ? f.units.slice() : f.units) : split(normalize(f.caption));
      // Numbered markers keep their printed separators, even when ordinary
      // Japanese prose punctuation elsewhere in the caption is normalized.
      if (!f.readablePlate) for (const row of data.numbered) {
        for (let at=row.start;at<row.labelStart;at++) units[at]=f.units[at];
      }
      for (const row of corrected) units[row.zeroAt]=row.zero;
      if (data.order || data.tableRows) return paginateRows(i,start,f,data,units);
      const pages=[];
      let from=data.offset, compact=false;
      labels(measure,f,data,compact,1,9);
      while (from<data.end) {
        const rest=units.slice(from,data.end);
        const text=rest.join('');
        let n=rest.length;
        if (!fits(f,from,text)) {
          if (!compact && !fits(f,from,rest[0])) {
            compact=true;
            measure.card.classList.add('wh1-compact');
          }
          let lo=0,hi=n;
          while (lo<hi) {
            const mid=Math.ceil((lo+hi)/2);
            if (fits(f,from,rest.slice(0,mid).join(''))) lo=mid;
            else hi=mid-1;
          }
          if (!lo) throw Error('図説明の表示領域が不足しています。画面を縦向きに戻してください。');
          const cut=safeCut(text,rest.slice(0,lo).join('').length);
          n=0;
          let offset=0;
          while (n<lo && offset+rest[n].length<=cut) offset+=rest[n++].length;
          n=layout.safeCaptionEnd(f,from,numberedCut(f,data.numbered,from,lo,n||1));
          if (!n) throw Error('図版の説明文を表示する領域が不足しています');
          while (n>1 && !fits(f,from,rest.slice(0,n).join(''))) n=layout.safeCaptionEnd(f,from,n-1);
          // A ruby boundary or the final live fit can shorten the chosen
          // cut. Never leave only a list marker behind as a result.
          const bare=data.numbered.find(row=>row.start>=from && row.start<from+n && from+n<=row.labelStart);
          if (bare) {
            if (f.units.slice(from,bare.start).some(ch=>ch.trim()))
              n=layout.safeCaptionEnd(f,from,bare.start-from);
            else if (!compact) {
              compact=true;
              measure.card.classList.add('wh1-compact');
              continue;
            } else n=0;
          }
          if (!n) throw Error('図版の説明文を表示する領域が不足しています');
        }
        const to=from+n;
        pages.push({kind:'image',figure:i,scan:f.scan,captionOffset:from,
          caption:f.units.slice(from,to).join(''),displayCaption:rest.slice(0,n).join(''),
          start:pages.length ? start+from : start,end:to===data.end?start+points:start+to,
          subpage:pages.length+1,compact});
        from=to;
      }
      for (const p of pages) {
        p.captionCount=pages.length;
        if (data.printedRows) p.figureSourceRanges=[[p.start,p.end]];
      }
      return pages;
    }
    // Older books retain their original scan but not OCR boxes. Inspect only
    // the visible legend, once. A completed match replaces its own page group.
    async function readPrintedWraps(i,f,data) {
      if (!data.printedRows || checkedOriginals.has(f) || typeof Image!=='function') return;
      checkedOriginals.add(f);
      const src=book.originals?.find(row=>row.scan===f.scan)?.src;
      if (!src) return;
      try {
        const url=new URL(src,document.baseURI);
        const savedRaster=/^data:image\/(?:png|jpeg|webp)[;,]/i.test(src) || /^x-reader-image:\d+$/.test(src);
        const local=/^(?:https?:|file:)$/.test(url.protocol) && url.origin===location.origin;
        if (!(savedRaster || local || url.protocol==='blob:')) return;
        const img=new Image();
        img.decoding='async';
        img.src=src;
        await img.decode();
        const width=Math.min(680,img.naturalWidth),height=Math.round(width*img.naturalHeight/img.naturalWidth);
        if (!(width>=300 && height>0 && width*height<=1500000)) return;
        const canvas=document.createElement('canvas');
        canvas.width=width;canvas.height=height;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        if (!ctx) return;
        ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);
        ctx.imageSmoothingQuality='high';
        ctx.drawImage(img,0,0,width,height);
        const rgba=ctx.getImageData(0,0,width,height).data,mask=new Uint8Array(width*height);
        for (let j=0;j<mask.length;j++) {
          const at=4*j;
          mask[j]=299*rgba[at]+587*rgba[at+1]+114*rgba[at+2]<180000;
        }
        const links=matchPrintedLegend(mask,width,height,data.printedRows);
        if (!links?.length) return;
        printedLinks.set(f,links);
        info.delete(f);
        window.dispatchEvent(new CustomEvent('bookmaker-printed-wraps',{detail:i}));
      } catch (_) { /* Unavailable or unreadable originals keep their explicit source rows. */ }
    }
    function show(p) {
      const f=figures[p.figure],data=metadata(f);
      readPrintedWraps(p.figure,f,data);
      labels(screen,f,data,!!p.compact,p.subpage,p.captionCount,p.unassigned);
      if (p.figurePieces) paintPieces(screen.content,f,p.figurePieces);
      else paintCaption(screen.content,f,p.captionOffset||0,p.displayCaption||'');
      for (const el of [screen.content,screen.card,screen.stage,screen.stage.parentElement,
        document.getElementById('sheet'),document.getElementById('reader-main')]) if (el.scrollLeft) el.scrollLeft=0;
    }
    function tableOriginal(f) {
      if (f && metadata(f).tableRows) return book.originals?.find(row=>row.scan===f.scan)?.src;
    }
    return {paginate,show,syncMeasure,tableOriginal};
  }
  return {install,installCanonical};
});
