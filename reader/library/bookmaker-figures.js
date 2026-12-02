// Restore readable captions in older authenticated BookMaker exports. Printing
// order is never inferred from OCR item numbers or from the text of a label.
(function (root) {
  'use strict';

  // In this verified export the opening scan became four OCR headings and a
  // crop. Keep the OCR for original comparison, and display the complete scan.
  function restoreLegacyCover(book) {
    if (!book.originals?.some(row => row.scan === 1 && row.src)) return;
    const rows = book.entries;
    const crop = rows[8];
    if (crop?.id !== 'p00001-f001' || crop.kind !== 'image' || crop.scan !== 1 ||
        crop.caption !== '' || crop.captionRows?.length) return;
    const headings = [];
    for (let i = 0; i < 4; i++) {
      const row = rows[i * 2 + 1];
      if (rows[i * 2]?.kind !== 'break' || row?.kind !== 'text' || row.type !== 'heading' ||
          row.scan !== 1 || row.id !== 'p00001-l00' + (i + 1)) return;
      headings.push(row);
    }
    const cover = {kind:'image', id:crop.id, scan:1, originalScan:1, sourceScans:[1],
      title:'表紙', alt:'表紙', caption:'', captionRows:headings};
    rows.splice(0, 9, cover);
    return cover;
  }

  // A heading printed over the first article title occupies the same original
  // page. Older exports unconditionally inserted another break before that title.
  function preparePrintedBoundaries(book, checkedFlush, joined, suppressed) {
    const rows=book.entries, deferred=new Set();
    const adjacent=(a,b)=>Array.isArray(a?.sourceRef) && Array.isArray(b?.sourceRef) &&
      a.scan===b.scan && a.sourceRef[0]===a.scan && b.sourceRef[0]===b.scan &&
      a.sourceRef[1]+1===b.sourceRef[1];
    for (let i=1;i<rows.length;i++) {
      const row=rows[i], prior=rows[i-1];
      if (row.kind==='break' && i+2<rows.length) {
        const title=rows[i+1],body=rows[i+2];
        if (!row.manual && prior.kind==='text' && prior.type==='heading' &&
            title.kind==='text' && title.type==='heading' && body.type==='body' &&
            adjacent(prior,title) && adjacent(title,body) && prior.sourceRef[1]===0 &&
            prior.sourceHeadingId===prior.id && title.sourceHeadingId===title.id &&
            prior.level>title.level && title.level===1 && prior.text.trim().length<=12 &&
            prior.text.trim().length<title.text.trim().length &&
            !/^(?:第[0-9０-９一二三四五六七八九十百]+[章部編巻]|chapter\s|part\s)/iu.test(prior.text.trim())) {
          suppressed.add(row);
          title.continuesHeading=true;
        }
        continue;
      }
      // A checked flush continuation existed on the original print; a drawing
      // was interleaved only in the exported sequence of entries.
      if (row.type!=='body' || prior.kind!=='image' || !checkedFlush.has(row)) continue;
      let j=i-1;
      while (j>=0 && rows[j].kind==='image' && rows[j].scan===row.scan &&
             !rows[j].deferUntilContinuation) j--;
      const before=rows[j];
      if (j===i-1 || before?.type!=='body' || !adjacent(before,row) ||
          /[。！？!?][」』）)]*\s*$/u.test(before.text)) continue;
      joined.add(row);
      for (let k=j+1;k<i;k++) {
        rows[k].deferUntilContinuation=true;
        deferred.add(rows[k].id);
      }
    }
    return deferred;
  }

  // A bookmark predating the repaired reading order still refers to the
  // original numeric coordinate. Translate the spans of moved pages only.
  function locateDeferredPages(pages,items,blocks,figures,deferred) {
    const isNew=item=>item.kind==='image' && deferred.has(figures[item.figure].id);
    if (!pages.length || !deferred.size || !items.some(isNew)) return pages;
    function readingOrder(includeNew) {
      const order=[],waiting=[];
      for (const item of items) {
        if (item.kind==='image' && item.deferUntilContinuation && (includeNew || !isNew(item))) {
          waiting.push(item); continue;
        }
        if (waiting.length && !(item.kind==='text' && blocks[item.block].sourceJoined)) {
          order.push(...waiting);waiting.length=0;
        }
        if (item.kind!=='break') order.push(item);
      }
      return order.concat(waiting);
    }
    const length=item=>item.kind==='text' ? blocks[item.block].units.length :
      Math.max(1,figures[item.figure].units.length);
    let at=pages[0].start;
    const old=new Map();
    for (const item of readingOrder(false)) { old.set(item,at);at+=length(item); }
    const spans=[];at=pages[0].start;
    for (const item of readingOrder(true)) {
      const delta=old.get(item)-at, end=at+length(item),last=spans.at(-1);
      if (last && last.delta===delta) last.end=end;
      else spans.push({start:at,end,delta});
      at=end;
    }
    for (const page of pages) {
      const ranges=page.figureSourceRanges || [[page.start,page.end]];
      let changed=false;
      const mapped=[];
      for (const [a,b] of ranges) for (const span of spans) {
        const lo=Math.max(span.start,a),hi=Math.min(span.end,b);
        if (lo<hi) { mapped.push([lo+span.delta,hi+span.delta]);changed ||= span.delta!==0; }
      }
      if (changed) page.figureSourceRanges=mapped;
    }
    return pages;
  }

  // Registration can verify that physical horizontal rows are inside one existing
  // illustration. Move that same illustration to the rows, without moving headings.
  function bindSourceTables(book, groups) {
    const tables=new Map();
    if (!Array.isArray(groups) || !groups.length || !Array.isArray(book.entries)) return tables;
    const segmenter=typeof Intl.Segmenter==='function' ? new Intl.Segmenter('ja',{granularity:'grapheme'}) : null;
    const length=text=>segmenter ? Array.from(segmenter.segment(text)).length : Array.from(text).length;
    for (const group of groups) {
      const entries=book.entries, ids=group?.rowIds;
      if (!Array.isArray(ids) || !ids.length || new Set(ids).size!==ids.length) continue;
      const wanted=new Set([...ids,group.figureId]), found=new Map();
      for (let i=0;i<entries.length;i++) {
        const id=entries[i].id;
        if (wanted.has(id)) found.set(id, found.has(id) ? -1 : i);
      }
      const first=found.get(ids[0]), last=found.get(group.figureId);
      if (!(first>=0 && last>=first+ids.length) || !ids.every((id,j)=>found.get(id)===first+j)) continue;
      const figure=entries[last],rows=entries.slice(first,first+ids.length);
      const following=entries.slice(first+ids.length,last);
      if (figure.kind!=='image' || figure.caption || figure.captionRows?.length || figure.sourceTableRows ||
          figure.deferUntilContinuation || figure.sourceLayoutRows || figure.sourceHeadingRows?.length ||
          !rows.every(r=>r.kind==='text' && r.type==='body' && r.scan===figure.scan && r.text && !r.joinPrevious) ||
          following.some(r=>r.kind!=='break' && (r.kind!=='text' || r.scan!==figure.scan))) continue;
      const moved={...figure,figureKind:'表',sourceTableRows:rows,caption:rows.map(r=>r.text).join('')+'\n'};
      const ruby=[];
      let offset=0;
      for (const row of rows) {
        for (const span of row.printedRuby || row.ruby || []) {
          ruby.push({...span,start:offset+span.start,end:offset+span.end});
        }
        offset+=Array.from(row.text).length;
      }
      if (ruby.length) moved.captionRuby=ruby;
      entries.splice(first,last-first+1,moved,...following);
      // The terminal newline reserves the former captionless picture's one point.
      tables.set(figure.id,following.reduce((n,r)=>n+(r.kind==='text'?length(r.text):0),0));
    }
    return tables;
  }

  // Before moving the crop the eight (or more generally N) rows were followed
  // by prose, then a single picture point. Captions keep their original points.
  // Only that one picture point and the intervening prose need displacement.
  function locateTablePages(pages,flow,blocks,figures,tables,sourcePoint) {
    if (!tables?.size) return pages===null ? sourcePoint : pages;
    if (!tables.offsets) {
      tables.offsets=[];
      let at=0;
      for (const item of flow) {
        if (item.kind==='text') at+=blocks[item.block].units.length;
        if (item.kind!=='image') continue;
        const figure=figures[item.figure];
        at+=Math.max(1,figure.units.length);
        const following=tables.get(figure.id);
        if (following>0) tables.offsets.push({marker:at-1,old:at-1+following});
      }
    }
    if (pages===null) {
      for (const {marker,old} of tables.offsets) {
        if (sourcePoint===old) return marker;
        if (marker<=sourcePoint && sourcePoint<old) return sourcePoint+1;
      }
      return sourcePoint;
    }
    for (const page of pages) {
      let ranges=page.figureSourceRanges || [[page.start,page.end]];
      for (const {marker,old} of tables.offsets) {
        if (!ranges.some(([a,b])=>a<=old && marker<b)) continue;
        const mapped=[];
        for (const [a,b] of ranges) {
          if (a<marker) mapped.push([a,Math.min(b,marker)]);
          if (a<=marker && marker<b) mapped.push([old,old+1]);
          const lo=Math.max(a,marker+1),hi=Math.min(b,old+1);
          if (lo<hi) mapped.push([lo-1,hi-1]);
          if (b>old+1) mapped.push([Math.max(a,old+1),b]);
        }
        ranges=mapped;
        page.figureSourceRanges=ranges;
      }
    }
    return pages;
  }

  // The exported OCR rows stay available verbatim in the original comparison.
  // Only the native paginator receives these source-checked display boundaries.
  function prepareLegacyText(book,prepareBoundaries) {
    const continuations = new WeakSet();
    const unindented = new WeakSet();
    const suppressedBreaks = new Set();
    // Inclusive pairs of original line IDs. Only these source-checked soft
    // wraps feed the reader's own paragraph, ruby and source-span machinery.
    const wraps = {
      22: [2,2,4,7,9,10,15,15,17,21,23,34,36,44,46,49,51,56],
      23: [2,6,8,13,15,16,18,21,23,26,28,35,37,38,42,45,47,55],
      27: [23,26],
      31: [44,47],
      40: [28,30],
      42: [18,22,39,43],
      43: [23,25],
      50: [29,30],
      52: [32,34],
      55: [17,19],
      59: [11,16],
      63: [15,18],
      64: [16,19,32,33],
      72: [46,48],
      84: [24,25],
      87: [4,8,39,43],
      88: [55,56],
      98: [9,10,48,52],
      102: [16,18],
      104: [47,51],
      105: [20,22],
      106: [10,12],
      109: [11,15],
      111: [15,17],
      114: [11,12],
      117: [20,21],
      122: [25,27,39,40],
      126: [52,53],
      128: [25,26,33,34],
      133: [13,15],
      141: [47,52],
      148: [22,25],
      149: [17,20],
      150: [19,25,34,37],
      152: [14,15],
      155: [47,47],
      159: [18,18],
      165: [12,14],
      166: [14,15],
      167: [36,36],
      169: [5,6],
      174: [23,25,37,39],
      177: [26,27],
      181: [14,18],
      194: [14,17],
      199: [27,29],
      200: [12,14],
      201: [18,22],
      208: [22,23],
      211: [53,54],
      214: [13,15,24,29],
      220: [42,43,45,46],
      221: [18,20],
      222: [14,15,45,51],
      224: [38,42],
      226: [18,20],
      229: [15,17],
      231: [21,23],
      239: [42,44],
      241: [13,14],
      242: [41,41,54,56],
      244: [31,34,41,46],
      247: [17,18],
      252: [18,19],
      258: [16,19],
      259: [39,41],
      263: [17,20],
      271: [13,15,28,28],
      273: [12,15,44,48],
      274: [29,30,33,36],
      275: [14,16,18,18],
      277: [4,5],
      278: [13,15],
      281: [42,44,55,57],
      285: [14,16],
      287: [13,14],
      300: [14,15,17,18,48,50],
      302: [3,5],
      303: [46,48],
      304: [14,16],
      305: [18,20,37,39],
      306: [48,53],
      309: [12,14,45,48],
      310: [17,19],
      333: [12,14],
      337: [46,51],
      340: [18,21],
      341: [16,17],
      343: [54,54],
      344: [52,53],
      350: [52,53],
      355: [16,18],
      356: [33,35],
      357: [3,4],
      359: [40,41,47,51],
      360: [13,15],
      365: [14,16],
      367: [21,23,25,29],
      372: [10,10],
      377: [46,47],
      382: [36,37],
      386: [12,12],
      393: [33,35],
      395: [19,21],
      403: [10,11],
      411: [42,46],
      412: [4,6],
      416: [12,15,42,44],
      417: [18,21],
      428: [25,25],
      433: [4,7],
      434: [18,20],
      435: [11,13],
      439: [9,10],
      443: [16,18],
      445: [22,24,33,33,41,45],
      447: [11,13,15,18],
      448: [23,27],
      511: [16,18,31,33],
      512: [30,32],
      516: [18,19],
      519: [30,31],
      524: [26,27],
      526: [17,18],
      535: [18,19],
      540: [19,19],
      542: [21,24]
    };
    // These printed runs resume flush after a barrier or at the start of a scan.
    // They still begin a new native block, so figures keep their original place.
    const flush = {
      22: [14],
      23: [1,40,58]
    };
    function includesLine(ranges,n) {
      for (let i=0; i<ranges.length && ranges[i]<=n; i+=2) {
        if (n<=ranges[i+1]) return true;
      }
      return false;
    }
    let printedHeading;
    for (let i = 0; i < book.entries.length; i++) {
      const row = book.entries[i];
      if (row.scan === 23 && row.id === 'p00023-l059' && row.sourceHeadingId === row.id &&
          row.type === 'heading' && row.level === 1 && row.sourceRef?.[1] === 55) {
        row.printedHeadingStyle = 'ordinary';
      }
      if (wraps[row.scan] && row.kind === 'text' && row.type === 'body' &&
          row.sourceRef?.[0] === row.scan && !row.lineBefore && !row.printedContents && !row.printedContentsText) {
        const match = /^p(\d{5})-l(\d{3,})$/.exec(row.id);
        const n = match && Number(match[1]) === row.scan ? Number(match[2]) : 0;
        const previous = book.entries[i-1];
        if (flush[row.scan]?.includes(n)) unindented.add(row);
        if (includesLine(wraps[row.scan],n) && previous?.kind === 'text' &&
            previous.type === 'body' && previous.scan === row.scan && previous.sourceRef?.[0] === row.scan &&
            previous.sourceRef?.[1] + 1 === row.sourceRef[1]) continuations.add(row);
      }
      if (row.scan !== 21 || row.type !== 'heading') continue;
      const order = row.order;
      if (order !== 1 && order !== 2) continue;
      const id = n => 'p00021-l00' + (n + 1);
      const prior = book.entries[i-2], gap = book.entries[i-1];
      if (row.id !== id(order) || row.sourceHeadingId !== row.id || gap?.kind !== 'break' ||
          prior?.id !== id(order-1) || prior.type !== 'heading' || prior.scan !== row.scan) continue;
      row.continuesHeading = true;
      suppressedBreaks.add(gap);
      if (order === 2 && row.text.length === 6 && row.text[0] === 'F') printedHeading = row;
    }
    const deferred=prepareBoundaries ? prepareBoundaries(book,unindented,continuations,suppressedBreaks) : new Set();
    if (suppressedBreaks.size) book.entries = book.entries.filter(row => !suppressedBreaks.has(row));
    return {
      continuations, unindented, deferred,
      correctHeading(row, part) {
        if (row === printedHeading && !part.continued && part.displayText?.[0] === 'F') {
          part.displayText = 'P' + part.displayText.slice(1);
        }
      }
    };
  }

  function prepareCaptions(book, legacy) {
    const linesByFigure = new Map();
    const segmenter = typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter('ja', {granularity:'grapheme'}) : null;
    const units = value => segmenter
      ? Array.from(segmenter.segment(value), item => item.segment) : Array.from(value);
    function displayText(row) {
      // One source-checked subtitle glyph in the signed legacy edition.
      if (legacy && row.scan === 20 && row.id === 'p00020-l002' &&
          row.type === 'heading' && row.text.length === 14 && row.text[3] === 'パ') {
        return row.text.slice(0,3) + 'バ' + row.text.slice(4);
      }
      return row.text;
    }

    const sheets = new Map(), removed = new Set();
    for (const row of book.entries) {
      if (row.kind !== 'image') continue;
      if (legacy ? (row.scan >= 15 && row.scan <= 20) :
          (book.sourceLayoutVersion === 1 && Array.isArray(row.sourceLayoutRows))) {
        sheets.set(row.scan, []);
      }
    }
    for (const row of book.entries) sheets.get(row.scan)?.push(row);

    for (const [scan, rows] of sheets) {
      const figure = rows.at(-1);
      if (figure.kind !== 'image' || (!figure.src && figure.originalScan !== scan) ||
          rows.slice(0,-1).some(row => row.kind !== 'text') ||
          figure.sourceScans?.length !== 1 || figure.sourceScans[0] !== scan) continue;

      const headings = rows.slice(0, -1).filter(row => row.type === 'heading');
      let printed, groupedHeadings;
      if (legacy) {
        const labels = rows.slice(headings.length, -1);
        if (figure.caption !== '' || figure.captionRows?.length || !labels.length ||
            headings.some((row,i) => rows[i] !== row) ||
            labels.some(row => row.type !== 'body' || row.joinPrevious)) continue;
        printed = labels;
        groupedHeadings = headings;
      } else {
        if (rows.length !== headings.length + 1 || !Array.isArray(figure.sourceLayoutRows)) continue;
        printed = figure.sourceLayoutRows.filter(row => row.kind === 'text');
        // A local title immediately followed by a same-level parenthesized
        // subtitle belongs to the plate. Leave unqualified chapter heads alone.
        groupedHeadings = headings.length === 2 && headings[0].level === headings[1].level &&
          /^[（(].*[）)]$/u.test(headings[1].text.trim()) ? headings : [];
      }

      const prefix = [...groupedHeadings, ...printed];
      const nativeCaption = figure.caption || '';
      if ((!prefix.length && !nativeCaption) || prefix.some(row => !row.text)) continue;
      const runs = [], ruby = [];
      let count = 0, points = 0;
      for (const row of prefix) {
        runs.push({start:count, heading:row.type === 'heading' ? row.level || 2 : 0});
        for (const span of row.printedRuby || row.ruby || []) {
          ruby.push({...span, start:points + span.start, end:points + span.end});
        }
        count += units(row.text).length;
        points += Array.from(row.text).length;
      }
      if (nativeCaption) runs.push({start:count, native:true});
      for (const span of figure.captionRuby || []) {
        ruby.push({...span, start:points + span.start, end:points + span.end});
      }
      // Keep the old grapheme coordinates. Row breaks are painted from the
      // ledger; a trailing newline occupies the old captionless image's point.
      const joined = prefix.map(displayText).join('') + (nativeCaption || '\n');
      if (units(joined).length !== count + Math.max(1, units(nativeCaption).length)) continue;
      figure.caption = joined;
      figure.captionRows = [...prefix, ...(figure.captionRows || [])];
      figure.captionRuby = ruby;
      figure.title = (figure.title || '図版 ' + scan) + '（読取順未確認）';
      delete figure.sourceLayoutRows;
      linesByFigure.set(figure.id, runs);
      for (const row of groupedHeadings) removed.add(row);
      if (legacy) for (const row of printed) removed.add(row);
    }
    if (removed.size) book.entries = book.entries.filter(row => !removed.has(row));

    // Used by both the hidden measurer and the live pane. The standard
    // caption routine still draws ruby and the reader still owns pagination.
    return function paint(el, figure, start, text, write, nativePaint) {
      const runs = linesByFigure.get(figure.id);
      if (!runs) return false;
      const chars = units(text), end = start + chars.length;
      const fragment = document.createDocumentFragment();
      let written = false;
      for (let i = 0; i < runs.length; i++) {
        const run = runs[i], from = Math.max(start, run.start);
        const to = Math.min(end, runs[i + 1]?.start ?? end);
        if (to <= from) continue;
        const node = document.createElement(run.heading ? 'strong' : 'span');
        if (run.heading) {
          node.setAttribute('role','heading');
          node.setAttribute('aria-level',String(run.heading));
        }
        nativePaint(node, figure, from, chars.slice(from-start,to-start).join(''), write);
        node.style.whiteSpace = run.native ? 'pre-line' : 'normal';
        if (written) fragment.append(document.createElement('br'));
        fragment.append(node);
        written = true;
      }
      el.replaceChildren(fragment);
      return true;
    };
  }

  // A reader page can contain the end of one original and the beginning of
  // another. Index the actual grapheme spans so a bookmark retains both its
  // original and its point when the same text wraps differently.
  function pointInOriginal(page, saved, requested, remembered) {
    const fallback={point:page.start,scan:page.scan};
    if (page.kind!=='text') return fallback;
    const starts=new Map();
    let at=page.start, containing;
    for (const part of page.parts) {
      for (const span of part.sourceSpans || []) {
        const end=at+span.sourceEnd-span.sourceStart;
        if (end>at && !starts.has(span.scan)) starts.set(span.scan,at);
        if (saved && at<=saved.point && saved.point<end) containing=span.scan;
        at=end;
      }
    }
    if (at!==page.end || !starts.size) return fallback;
    const scan=[requested,containing && saved.scan,remembered,page.scan].find(n=>starts.has(n));
    return scan ? {point:containing===scan ? saved.point : starts.get(scan),scan} : fallback;
  }

  function listOriginalPages(list,pages,plates,open) {
    const sections=new Map(), secondary=new Set();
    for (const page of pages) {
      if (!sections.has(page.scan)) sections.set(page.scan,page.kind);
      for (const part of page.parts || []) {
        for (const span of part.sourceSpans || []) if (!sections.has(span.scan)) sections.set(span.scan,'text');
      }
      if (page.kind==='image') {
        for (const n of plates[page.figure]?.sourceScans || []) secondary.add(n);
      }
    }
    for (const n of secondary) if (!sections.has(n)) sections.set(n,'image');
    for (const n of [...sections.keys()].sort((a,b)=>a-b)) {
      const btn=document.createElement('button');
      btn.type='button';btn.className='menu-item';
      btn.textContent='原本 '+n+(sections.get(n)==='image'?'・画像':'・本文');
      btn.addEventListener('click',()=>open(n));
      list.append(btn);
    }
  }

  function applySourcePositions(reader) {
    const lookup='    let i = pages.findIndex(page => page.scan === n);\n' +
      '    if (i === -1) i = pages.findIndex(page => includesScan(page, n));';
    const exported='  return {decorate, install, caption, safeCaptionEnd};';
    const fields="   point:p?.start||0,scan:p?.scan||1,font,updatedAt:Date.now()};";
    const menu="  const seen=new Set();pages.forEach((p,i)=>{\n"+
      "   if(seen.has(p.scan))return;seen.add(p.scan);\n"+
      "   const btn=document.createElement('button');btn.type='button';btn.className='menu-item';\n"+
      "   btn.textContent='原本 '+p.scan+(p.kind==='image'?'・画像':'・本文');\n"+
      "   btn.addEventListener('click',()=>{gotoPage(i);closeDialogs()});list.append(btn);\n  });";
    const hooks=[
      [lookup,'    let i = pages.findIndex(page => page.scan === n || page.sourceSpans?.some(span => span.scan === n));\n' +
        '    if (i === -1) i = pages.findIndex(page => includesScan(page, n));'],
      ['    api.gotoPage(i);\n    reflectAnchor();',
        "    api.gotoPage(i);\n    if (pages[i].kind === 'text') api.persistOriginal(n);\n    reflectAnchor();"],
      [exported, '  const pointInOriginal = ' + pointInOriginal + ';\n' +
        '  function positionForPage(page, saved, requested) {\n' +
        '    const old = anchors.get(page.start);\n' +
        '    const pos = pointInOriginal(page, saved, requested, old);\n' +
        '    if (pos.scan !== (old ?? page.scan)) remember(page, pos.scan);\n' +
        '    return pos;\n  }\n' +
        '  const listOriginalPages = '+listOriginalPages+';\n'+
        exported.replace('safeCaptionEnd','safeCaptionEnd, positionForPage, originalMenu:(l,p,f)=>listOriginalPages(l,p,plates,f)')],
      ['function readPoint(){const p=readStored()||initialPosition;return Math.max(0,Number(p?.point)||0)}',
        'let heldPosition=initialPosition;\nfunction readPoint(){return Math.max(0,Number(heldPosition?.point)||0)}'],
      ['function persist(){','function persist(requested){'],
      [fields, '   ...BookLayout.positionForPage(p,heldPosition,requested),font,updatedAt:Date.now()};\n heldPosition=v;'],
      ['function pageAt(point){',
        'function pageAt(point){\n if(shownPage && point===shownPage.start){\n' +
        '  const held=heldPosition;\n' +
        '  if(held && point<=held.point && held.point<shownPage.end)point=held.point;\n }'],
      [' gotoPage:n=>gotoPage(n)});',' persistOriginal:n=>persist(n),gotoPage:n=>gotoPage(n)});']
    ];
    if (!hooks.every(([from])=>reader.includes(from))) return reader;
    for (const [from,to] of hooks) reader=reader.replace(from,()=>to);
    return reader.replace(menu,'  BookLayout.originalMenu(list,pages,n=>{window.StandardReader.gotoScan(n);closeDialogs()});');
  }

  function apply(markup, sha256) {
    const lazy='const group = groups.find(g => g.end > point) || groups.at(-1);';
    if (markup.includes('<meta name="bookmaker-native-tables" content="1">') &&
        markup.includes('const bookmakerNativeTablePages=') && markup.includes('const bookmakerNativeTables=') &&
        markup.includes(lazy)) {
      markup=markup.replace(lazy,'const lookup=shownPage ? point : bookmakerNativeTablePages(null,flow,blocks,figures,bookmakerNativeTables,point);\n' +
        lazy.replace('g.end > point','g.end > lookup'));
    }
    const legacy = sha256 === 'b9a4bf14bf267ff042fa488c38235eeb0e81dc4d0c8b2f9b0690e257406b35e2';
    const hook = 'window.BookLayout = (() => {', start = markup.lastIndexOf(hook);
    if (start < 0 || markup.lastIndexOf('const paintSheetCaption = ', start) >= 0) return markup;
    const tail = markup.slice(start);
    const signature = 'function caption(el, figure, start, text, write) {';
    if (!tail.includes(signature) || (!legacy && !(tail.includes('BookLayout.useSourceLayout(f,entry);') &&
        tail.includes("figure.caption = '';\n    figure.units.length = span;")))) return markup;
    let init = 'const paintSheetCaption = (' + prepareCaptions + ')(window.READER_BOOK,' + legacy + ');\n';
    let reader = tail;
    const figure = '   figures.push(f);flow.push(';
    if (legacy && reader.includes(figure)) {
      init += 'const bookmakerLegacyCover = (' + restoreLegacyCover + ')(window.READER_BOOK);\n';
      // The original crop accounted for one point. Reserve the OCR graphemes
      // within the same image page so bookmarks on later scans keep their offsets.
      reader = reader.replace(figure,
        '   if (entry === bookmakerLegacyCover) f.units.length = 1 + entry.captionRows.reduce((n,row)=>n+split(row.text).length,0);\n' + figure);
    }
    const heading = '      el.dataset.headingLevel = row.level;';
    const paragraph = "      el.classList.add('book-paragraph');";
    const join = 'sourceJoined:b.joinPrevious===true';
    if (legacy && reader.includes(heading) && reader.includes(paragraph) && reader.includes(join)) {
      const remap='releaseDeferred();flush();return out;';
      const canReflow=reader.includes(remap) && reader.includes('deferUntilContinuation:entry.deferUntilContinuation===true');
      init += 'const bookmakerLegacyText = (' + prepareLegacyText + ')(window.READER_BOOK,' +
        (canReflow ? '('+preparePrintedBoundaries+')' : 'null') + ');\n';
      if (canReflow) {
        init += 'const bookmakerDeferredPositions=('+locateDeferredPages+');\n';
        // Original 27: all eight rows were independently located inside this
        // crop. Both adjacent headings and every row outside the crop stay in flow.
        const group={figureId:'p00027-f001',rowIds:Array.from({length:8},(_,i)=>
          'p00027-l'+String(i+2).padStart(3,'0'))};
        init += 'const bookmakerTables=('+bindSourceTables+')(window.READER_BOOK,'+JSON.stringify([group])+');\n' +
          'const bookmakerTablePositions=('+locateTablePages+');\n';
        reader=reader.replace('for (const cap of row.captionRows || [])',
          'for (const cap of row.sourceTableRows || row.captionRows || [])');
        reader=reader.replace(remap,'releaseDeferred();flush();return bookmakerTablePositions(bookmakerDeferredPositions(out,' +
          'typeof items==="undefined"?flow:items,blocks,figures,bookmakerLegacyText.deferred),flow,blocks,figures,bookmakerTables);');
        reader=reader.replace(lazy,'const lookup=shownPage ? point : bookmakerTablePositions(null,flow,blocks,figures,bookmakerTables,point);\n' +
          lazy.replace('g.end > point','g.end > lookup'));
      }
      reader = reader.replace(heading, heading + '\n      bookmakerLegacyText.correctHeading(row, p);')
        .replace(paragraph, paragraph + "\n      if (bookmakerLegacyText.unindented.has(row)) el.classList.add('continued');")
        .replaceAll(join, join + '||bookmakerLegacyText.continuations.has(b)');
      reader = applySourcePositions(reader);
    }
    return markup.slice(0,start) + init + reader.replace(signature, signature +
      '\n    if (!paintSheetCaption(el, figure, start, text, write, paintNativeCaption))' +
      ' paintNativeCaption(el, figure, start, text, write);\n  }\n  ' +
      signature.replace('function caption(', 'function paintNativeCaption('));
  }

  const api = {apply, locateDeferredPages, bindSourceTables, locateTablePages};
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BookmakerFigures = api;
})(typeof window === 'object' ? window : null);
