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
    const helpers = `let figureReflowPoint=null;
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

  function apply(markup) {
    const engine = markup.lastIndexOf('/* WH1-based standard reader v2');
    if (engine < 0 || !markup.includes('window.BookLayout = (() => {')) return markup;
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
    const sourceWithHooks=body=>markup.slice(0,engine)+applyFigureSourcePositions(body);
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
.sheet:has(.figure-stage:not([hidden]) > .figure-bundle){padding:10px 12px;max-width:520px}
@media(max-height:664px){.sheet:has(.figure-stage:not([hidden]) > .figure-bundle){padding:6px 9px}}
@media(min-width:700px){.sheet:has(.figure-stage:not([hidden]) > .figure-bundle){max-width:560px;border:1px solid #e4e6de}}
.figure-bundle.bookmaker-spaced-legend .figure-bundle-caption-content{word-break:break-all!important}
.figure-bundle.bookmaker-original-only{border:0;padding:0!important;gap:0!important}
.figure-bundle.bookmaker-original-only>:not(.figure-bundle-art){display:none!important}
.figure-bundle.bookmaker-original-only>.figure-bundle-art{height:100%!important;flex-basis:100%!important}

`;

  function install(book, figures, split, normalize, write) {
    const style=document.createElement('style');
    style.id='bookmaker-history-figure';
    style.textContent=css;
    document.head.append(style);
    const entries = new Map(book.entries.filter(r=>r.kind==='image').map(r=>[r.id,r]));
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
      return {stage,card,head,kicker,title,label,line,capLabel,sequence,box,content,empty,explanation};
    }
    const screen=build('figure-stage','figure-caption'), measure=build('measure-figure','measure-caption');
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
      if (dy>14 && dy>dx*1.15 && event.cancelable) event.preventDefault();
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
      function record(start,end,heading,joined) {
        if (joined && lines.length) lines[lines.length-1].end=end;
        else lines.push({start,end,heading});
      }
      if (Array.isArray(f.readablePlate?.lines)) {
        for (const row of f.readablePlate.lines) record(row.start,row.end,row.heading,row.join);
      } else if (Array.isArray(entry.captionRows)) {
        // Legacy plates concatenate saved OCR rows. Native captions can have
        // an actual newline between them. Both use the original grapheme offsets.
        let at=0;
        for (const row of entry.captionRows) {
          if (!row.text) continue;
          if (at && f.units[at]==='\n' && !row.joinPrevious) at++;
          const end=at+split(row.text).length;
          if (end>f.units.length) break;
          record(at,end,row.type==='heading',row.joinPrevious);
          at=end;
        }
      } else if (entry.numberedLegend) {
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
      for (const row of lines) {
        if (row.heading) continue;
        const text=f.units.slice(row.start,row.end).join('');
        const prefix=/^[ \t\u00a0\u202f　]*([0-9０-９]+)([.)）、．：:]?)([ \t\u00a0\u202f　]*)/u.exec(text);
        if (!prefix) continue;
        const name=text.slice(prefix[0].length);
        if (!name || /^[\s0-9０-９,.，．]/u.test(name)) continue;
        if (!entry.numberedLegend && !prefix[2] && (
          prefix[1].length>=4 && name.startsWith('年') ||
          /^(?:年|月|日|世紀|時|分|秒|人|匹|枚|個|本|歳|回|点|cm|mm|km|kg|％|%)(?:$|[はがのをにでへと、。0-9０-９])/u.test(name))) continue;
        const labelStart=row.start+split(prefix[0]).length;
        numbered.push({start:row.start,end:row.end,labelStart,gapStart:labelStart-prefix[3].length,
          number:Number(prefix[1].normalize('NFKC')),latin:/^\p{Script=Latin}/u.test(name)});
      }
      return numbered;
    }

    // A row-wise OCR export of parallel numbered columns starts with the
    // first entry of each column, then returns to the first column. Require
    // complete, unique, consecutive numbers within *every* inferred column
    // and repeated returns before changing any display order.
    function orderedLegend(f,lines,numbered,offset,end) {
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
      const rows=lines.filter(row=>row.end>offset && row.start<end);
      if (!rows.length || rows[0].start!==offset || rows.at(-1).end!==end) return;
      const byStart=new Map(numbered.map(row=>[row.start,row]));
      const numberedRows=[],unassigned=[];
      for (const [i,row] of rows.entries()) {
        const until=rows[i+1]?.start ?? end;
        if (row.heading || row.end<=row.start || row.end>until ||
            f.units.slice(row.end,until).some(ch=>ch!=='\n')) return;
        const item=byStart.get(row.start);
        if (!item && /^[\s　]*[0-9０-９]/u.test(f.units.slice(row.start,row.end).join(''))) return;
        if (item) numberedRows.push({...item,until});
        else unassigned.push({...row,until});
      }
      if (numberedRows.length!==numbered.length || unassigned.length>=numberedRows.length) return;
      numberedRows.sort((a,b)=>a.number-b.number);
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
    const info = new WeakMap();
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
      const last=f.units.length;
      // A grouped captionless image keeps one source point after the last row.
      let end=last;
      if (offset || f.readablePlate || entry.captionRows?.some(r=>r.type==='body')) {
        if (f.units[end-1]==='' || f.units[end-1]==='\n') end--;
      }
      const lines=captionLines(f,entry), candidates=numberedCaptionRows(f,entry,lines);
      const printedEnd=f.units[end-1]==='\n' ? end-1 : end;
      const order=entry.sourceOrderConfirmed ? undefined : orderedLegend(f,lines,candidates,offset,printedEnd);
      if (order) end=printedEnd;
      const sequence=candidates.some((row,i)=>i>0 && candidates[i-1].number+1===row.number);
      const numbered=entry.numberedLegend || sequence || order ? candidates : [];
      const data={offset,end:Math.max(offset,end),numbered,order,header,label,type,plain:!f.caption&&!titles.length};
      if (data.numbered.length) {
        // Layouts represent a printed row break as a newline, a <br>, or both.
        // Base-text offsets omit line breaks and never count ruby readings.
        const offsets=[0];
        for (const unit of f.units) offsets.push(offsets.at(-1)+unit.replace(/[\r\n]/g,'').length);
        data.offsets=offsets;
        data.gaps=data.numbered.map(row=>({start:offsets[row.gapStart],end:offsets[row.labelStart]}));
      }
      info.set(f,data);
      return data;
    }
    function labels(view,f,data,compact,page,total,unassigned=false) {
      view.card.dataset.scan=String(f.scan);
      view.card.dataset.figureGroup=f.id;
      view.card.classList.toggle('wh1-compact',compact);
      view.card.classList.toggle('bookmaker-original-only',data.plain);
      view.card.classList.toggle('bookmaker-spaced-legend',data.numbered.some(row=>row.latin));
      view.card.classList.toggle('figure-bundle-no-desc',data.offset>=data.end);
      view.kicker.textContent=data.type+' ＋ 説明｜原本'+f.scan+'枚目';
      view.title.textContent=data.header;
      view.label.textContent=data.label;
      view.capLabel.textContent=unassigned?'番号未確認の行':data.type==='年表'?'年表の文字':data.type==='地図'?'図題・凡例':'この図の説明';
      view.sequence.textContent=page+' / '+total;
      view.line.hidden=view.box.hidden=data.offset>=data.end;
      view.empty.hidden=data.offset<data.end;
    }
    function contained(outer,inner,pad) {
      return inner.left>=outer.left+pad-.25 && inner.right<=outer.right-pad+.25 &&
        inner.top>=outer.top+pad-.25 && inner.bottom<=outer.bottom-pad+.25;
    }
    function paintCaption(el,f,from,text) {
      window.BookLayout.caption(el,f,from,text,write);
      const data=metadata(f);
      if (!data.gaps || !text) return;
      let at=data.offsets[from];
      const end=at+text.replace(/[\r\n]/g,'').length;
      const gaps=data.gaps.filter(g=>at<g.start && g.start<end);
      if (!gaps.length) return;
      const runs=[];
      const walker=document.createTreeWalker(el,4); // SHOW_TEXT
      for (let node=walker.nextNode();node;node=walker.nextNode()) {
        if (node.parentElement.closest('rt,rp')) continue;
        for (const match of node.data.matchAll(/[^\r\n]+/g)) {
          runs.push({node,index:match.index,start:at,end:at+match[0].length});
          at+=match[0].length;
        }
      }
      if (at!==end) return;
      // Work backwards, keeping the renderer’s original text-node coordinates.
      // Original caption strings, ruby spans and bookmark positions stay intact.
      let i=runs.length-1;
      for (const gap of gaps.reverse()) {
        while (i>=0 && runs[i].start>=gap.end) i--;
        for (;i>=0;i--) {
          const run=runs[i];
          const lo=Math.max(gap.start,run.start),hi=Math.min(gap.end,run.end);
          if (hi>lo) run.node.deleteData(run.index+lo-run.start,hi-lo);
          if (gap.start>run.start) {
            const pos=run.index+gap.start-run.start;
            const ruby=run.node.parentElement.closest('ruby');
            if (ruby && pos===run.node.length && !ruby.contains(runs[i+1]?.node||null))
              ruby.after('　');
            else run.node.insertData(pos,'　');
            break;
          }
        }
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
      for (const el of measure.card.children) if (!contained(cardBounds,el.getBoundingClientRect(),1)) return false;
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
        if (i) el.append(document.createElement('br'));
        const span=document.createElement('span');
        paintCaption(span,f,piece.from,piece.text);
        el.append(span);
      }
    }
    // Only the reading view changes. Each displayed slice still paints from
    // its native source coordinates (including ruby) and has an original
    // bookmark range, even on pages containing discontiguous source rows.
    function paginateOrdered(i,start,f,data,units) {
      const pages=[];
      let point=start,compact=false;
      function group(rows,unassigned) {
        if (!rows.length) return;
        labels(measure,f,data,compact,1,9,unassigned);
        let pieces=[];
        function fitsPieces(candidate) {
          paintPieces(measure.content,f,[...pieces,candidate]);
          return measureFits();
        }
        function finish() {
          if (!pieces.length) return;
          const ranges=pieces.map(p=>[start+p.from,start+p.until]);
          const pageStart=point;
          // Include a promoted heading and the terminal image point exactly once.
          for (const range of ranges) {
            if (range[0]===start+data.offset) range[0]=start;
            if (range[1]===start+data.end) range[1]=start+f.units.length;
            point+=range[1]-range[0];
          }
          pages.push({kind:'image',figure:i,scan:f.scan,start:pageStart,end:point,
            captionOffset:pieces[0].from,caption:pieces.map(p=>f.units.slice(p.from,p.until).join('')).join(''),
            displayCaption:pieces.map(p=>p.text).join('\n'),subpage:pages.length+1,
            compact,unassigned,figurePieces:pieces,figureSourceRanges:ranges});
          pieces=[];
        }
        for (const row of rows) {
          let from=row.start;
          function slice(to) {
            return {from,until:to===row.end?row.until:to,text:units.slice(from,to).join('')};
          }
          while (from<row.end) {
            const whole=slice(row.end);
            if (fitsPieces(whole)) { pieces.push(whole); break; }
            if (pieces.length) { finish(); continue; }
            let lo=from,hi=row.end;
            while (lo<hi) {
              const mid=Math.ceil((lo+hi)/2);
              if (fitsPieces(slice(mid))) lo=mid;
              else hi=mid-1;
            }
            const limit=safeCut(whole.text,slice(lo).text.length);
            let cut=0,chars=0;
            while (from+cut<lo && chars+units[from+cut].length<=limit)
              chars+=units[from+cut++].length;
            if (from===row.start && from+cut<=row.labelStart) cut=lo-from;
            cut=window.BookLayout.safeCaptionEnd(f,from,cut);
            if (!cut || (from===row.start && from+cut<=row.labelStart)) {
              if (compact) throw Error('図版の説明文を表示する領域が不足しています');
              compact=true;
              measure.card.classList.add('wh1-compact');
              continue;
            }
            pieces.push(slice(from+cut));
            from+=cut;
            finish();
          }
        }
        finish();
      }
      group(data.order.numberedRows,false);
      group(data.order.unassigned,true);
      for (const p of pages) p.captionCount=pages.length;
      return pages;
    }
    function paginate(i,start) {
      const f=figures[i], data=metadata(f);
      const points=Math.max(1,f.units.length);
      if (data.plain || data.end<=data.offset) {
        return [{kind:'image',figure:i,caption:'',start,end:start+points,subpage:1,captionCount:1,scan:f.scan}];
      }
      const units=f.readablePlate ? f.units : split(normalize(f.caption));
      if (data.order) return paginateOrdered(i,start,f,data,units);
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
          n=window.BookLayout.safeCaptionEnd(f,from,numberedCut(f,data.numbered,from,lo,n||1));
          if (!n) throw Error('図版の説明文を表示する領域が不足しています');
          while (n>1 && !fits(f,from,rest.slice(0,n).join(''))) n=window.BookLayout.safeCaptionEnd(f,from,n-1);
          // A ruby boundary or the final live fit can shorten the chosen
          // cut. Never leave only a list marker behind as a result.
          const bare=data.numbered.find(row=>row.start>=from && row.start<from+n && from+n<=row.labelStart);
          if (bare) {
            if (f.units.slice(from,bare.start).some(ch=>ch.trim()))
              n=window.BookLayout.safeCaptionEnd(f,from,bare.start-from);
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
      for (const p of pages) p.captionCount=pages.length;
      return pages;
    }
    function show(p) {
      const f=figures[p.figure],data=metadata(f);
      labels(screen,f,data,!!p.compact,p.subpage,p.captionCount,p.unassigned);
      if (p.figurePieces) paintPieces(screen.content,f,p.figurePieces);
      else paintCaption(screen.content,f,p.captionOffset||0,p.displayCaption||'');
      for (const el of [screen.content,screen.card,screen.stage,screen.stage.parentElement,
        document.getElementById('sheet'),document.getElementById('reader-main')]) if (el.scrollLeft) el.scrollLeft=0;
    }
    return {paginate,show};
  }
  return {install};
});
