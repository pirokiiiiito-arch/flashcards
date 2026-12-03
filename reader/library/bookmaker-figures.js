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
  function applyPrintedHeadingGroups(book,suppressed) {
    // These IDs come from the signed edition's running-head regions and consecutive
    // baselines. Text, original positions, outline levels and authored breaks survive.
    function sourceIds(encoded) {
      const ids=new Set();
      for (const section of encoded.split('|')) {
        const [scan,lines]=section.split(':');
        for (const line of lines.split(',')) ids.add('p'+scan.padStart(5,'0')+'-l'+line.padStart(3,'0'));
      }
      return ids;
    }
    const titleRows=sourceIds('1:2,3,4|15:2|16:2|17:2|18:2,3|19:2|21:2,3|39:22|41:12|42:12|50:17|52:19|53:2|56:3|57:11|58:19,20|61:11|66:11|68:3|69:11|70:3|71:11,12,13|72:11,12,13|74:11,12|75:10|77:10|78:19|82:19,20|84:11|85:18|86:11|88:19|92:19|93:11|96:19|97:11|106:3|118:11|119:10|120:19,20|123:11|124:11|127:10|132:11|136:11|137:2|140:12|144:3|149:6|150:13|151:12|152:12|153:13|158:23|159:12|160:12|162:12|164:12|165:10|166:12|168:3|169:3|170:3|172:12|173:12|174:21|176:12|179:12|180:3,4|181:12|182:22|183:13|184:11|185:20|186:12|187:13|188:12|190:12|191:12|192:12|193:12|194:12|196:12|201:12|202:8,9|204:3|206:12|207:13|208:12|211:12|212:21|213:12|215:10|217:11|218:12|219:19|220:21,22|221:12|222:12|223:21|224:12|226:12|228:13|229:13|233:10|234:12|237:12|238:12|240:12|242:10|243:12|244:23|246:11|247:12|248:11|249:12,13|250:12|255:2,3,4|258:14|267:12,13|268:11,12|269:12|270:21|283:2|285:11,12|289:11|292:13|295:12|299:13|300:12|301:11|304:12|313:2,3,4|316:11|317:11|318:11|319:2,3|320:12|321:11|322:10|323:11|324:19|325:18|326:11,12|327:10|328:11|330:10|331:12,13|332:11|333:10|334:11|335:11|336:12|337:2,3|338:12|339:11|340:11|341:10|342:12|343:3|344:3|345:10|346:10|347:11|348:11|349:10|351:2|352:12|353:10|354:11|355:10|356:14|358:3,4|359:10|360:11|361:2,3|362:11|363:10|365:11,12|366:11|367:11|368:11|369:2|372:4|374:12|378:2|381:11|384:10|388:12|389:11|390:12|391:11|398:13|400:3|401:12|409:10|413:2|414:12|415:11|417:11|418:11|419:11|421:2,3|422:11|423:13,14,15|426:2|427:2,3|432:10|433:2|434:10|435:9|436:9|437:10|438:9|439:2|440:11,12|442:10|443:9|444:10,11|445:9|446:10,11|447:9|449:2,3,4,5|452:12|453:11|454:10|455:11|456:11|457:11|458:8|459:10|460:3|462:2,3|463:11|464:9|465:10|466:10,11|467:11|468:12|469:11|470:10|471:2|472:9|473:10|474:11|475:2,3|476:9,10|477:9|478:9|479:11|480:12,13|481:11|482:11|483:12,13|484:10|485:10|486:4|487:12|488:12,13|489:11,12,13,14|490:10|491:2|492:12,13|493:2,3|494:10|495:10|496:18|497:9|499:10|500:7|501:10,11,12|502:12|503:11,12|504:14,15|505:11|506:8,9|510:10|511:10|512:10|514:10|515:9|516:10|517:10|518:9|519:10|520:11,12|521:9|522:2,3|523:10,11|524:9|525:9|526:9|527:10,11|528:9|529:11|530:11,12|531:12,13|532:9,10|533:9|534:10|535:10,11|536:10,11|537:10,11|538:2,3|539:12,13|540:10,11|541:10,11|542:11,12,13|543:9,10|544:9|545:9|546:10');
    const marginRows=sourceIds('25:1|27:1|32:31|33:1|34:24|35:9|36:1|37:3|38:1,31|39:9|40:1|41:2|42:1,30|43:1|44:1,29|45:2|46:30|47:1|48:1|49:1|50:1,35|51:8|52:1,35|53:30|54:1,29|55:1|56:1|57:1|58:1,36|60:1|61:1|62:1,27|63:1|64:1,29|65:1|66:1,29|67:9|68:1|69:9|70:1|71:1|72:1,26|73:2|74:1|75:1|76:20|78:1,35|80:27|81:1|82:1,37|83:9|84:1,29|86:1|88:1,37|89:1|90:29|91:9|92:1,37|93:1|94:30|95:1|96:1|97:1|99:1|100:1,27|101:1|102:1,29|103:1|104:1,30|105:1|107:1|108:26|109:8|110:1,28|111:1|114:2|115:1|117:9|118:1|120:1,34|121:1|123:1|124:1|125:1|126:1|128:1|129:1|130:1|132:1|134:1|135:9|136:1|140:32|142:1|143:38|144:1|145:1|146:1|147:10|148:1,38|150:1|151:1|152:1|153:1|154:1,31|155:1|156:1|157:9|158:1|160:1|161:1|165:40|166:1|167:1|168:1|170:1|172:1|173:10|174:1|175:1|178:1|179:1|180:1|181:1|182:1|184:1|185:10|187:11|188:1,27|189:10|190:1|192:1|193:1|194:1|195:1|196:1|198:1|199:3|200:1,30|201:10|202:1|203:1|204:1|206:1|207:11|209:1|210:1|211:10|212:1|213:10|214:1|215:1|216:1|218:33|219:17|220:1,40|221:10|222:1,34|223:10|224:1,27|225:11|226:1|227:1|228:33|229:1|230:1|231:10|232:1|233:1|234:1|235:1|236:1|237:1|238:1|240:1|242:1|244:1|247:10|248:1,30|249:10|250:1|252:1|253:1|258:3,33|260:27|262:1|263:1|264:1|266:1|267:10|268:1|269:1|270:10|271:10|272:22|274:1,31|276:1|277:1|278:10|279:10|280:1|281:19|282:1,31|283:20|284:1|285:9|286:1|287:10|288:1,32|290:1,30|291:11|292:3|293:20|294:1,27|295:10|296:1|297:10|298:1|299:11|300:1|304:1|305:11|306:1,30|309:9|310:1|311:9|316:9|317:9|318:1,32|320:1,29|322:1|323:9|324:17,39|325:38|326:9|327:67|328:31|329:35|330:11|332:1|333:31|334:1|335:9|336:10|337:37|338:1|339:9|340:1|341:59|342:1,31|343:32|344:1|346:11|347:62|348:1|350:1|351:30|353:59|354:28|355:30|356:5,36|357:32|358:1|360:1|361:40|362:9,34|363:63|364:1,32|365:55|366:1|367:60|368:1|372:2,23|373:60|374:10,30|375:61|376:2,25|377:57|378:3,30|379:50|380:10|381:58|382:11,33|383:52|384:11,32|385:55|386:10,34|387:54|388:10|390:10|392:11|393:46|394:2|395:54|396:1|397:50|398:11|399:61|400:1,24|402:10,30|403:56|404:8|405:59|406:11|407:49|408:11|409:57|410:11,38|411:47|412:1|413:32|414:13|416:10|417:53|418:12|419:66|420:11,35|421:63|422:12,36|423:69|424:11|425:59|426:3|430:8|431:60|432:11,31|433:29|434:11|435:53|436:10,31|437:59|438:10|439:54|440:13|442:11|443:53|444:12|445:52|446:12|447:55|448:4|452:13|453:54|454:11|455:47|456:12|457:52|458:9|459:53|460:4|462:4,27|463:41|464:10|465:52|466:12|467:52|468:13|470:11|471:37|472:10|474:12|475:55|476:11|478:10|480:14,33|482:12|484:11|485:49|486:5|487:58|488:14|489:56|490:11|491:47|492:14|494:11|495:49|496:19|497:53|498:10|499:53|500:8|501:50|502:13|503:55|504:16|505:57|506:10|510:11|511:56,57|512:11|513:42|514:11|516:11|517:55|518:10|519:48|520:13|521:55|522:4|523:53|524:10|526:10|527:54|528:10|530:13|531:54|532:11|533:48|534:11|535:54|536:12|537:54|538:4|539:54|540:12|541:52|542:14|543:52|544:10|545:49|546:11');
    const rows=book.entries;
    const heading=r=>r?.kind==='text' && r.type==='heading' && !r.manual &&
        r.sourceHeadingId===r.id && Array.isArray(r.sourceRef) && r.sourceRef[0]===r.scan;
    const adjacent=(a,b)=>a?.scan===b?.scan && a?.sourceRef && b?.sourceRef &&
        a.sourceRef[1]+1===b.sourceRef[1];
    for (let i=0;i<rows.length;i++) {
      const row=rows[i];
      if (!heading(row)) continue;
      if (marginRows.has(row.id)) row.printedRunningHeading=true;
      const previous=rows[i-2],gap=rows[i-1];
      if (gap?.kind!=='break' || gap.manual || !adjacent(previous,row)) continue;
      if (heading(previous) && ((titleRows.has(row.id) && row.level===previous.level) ||
          (previous.printedRunningHeading || row.printedRunningHeading))) {
        suppressed.add(gap);
        row.continuesHeading=true;
      } else if (row.printedRunningHeading && previous.kind==='text' && !previous.manual &&
                 previous.type==='body' && !(rows[i+1]?.kind==='break' && heading(rows[i+2]))) {
        // Running furniture interrupting an already open text page is ancillary.
        // It keeps its own addressable row and must not force a separate title screen.
        suppressed.add(gap);
      }
    }
  }
    applyPrintedHeadingGroups(book,suppressed);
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

  // Verified physical groups refer only to existing rows and illustrations.
  // The resulting view rearranges spans; the source transcript keeps its order.
  function bindSourceTables(book, groups) {
    const tables=new Map();
    if (!Array.isArray(groups) || !groups.length || !Array.isArray(book.entries)) return tables;
    const segmenter=typeof Intl.Segmenter==='function' ? new Intl.Segmenter('ja',{granularity:'grapheme'}) : null;
    const length=text=>segmenter ? Array.from(segmenter.segment(text)).length : Array.from(text).length;
    const index=new Map(),owners=new Map(),panels=new Map(),edits=new Map();
    for (const [i,row] of book.entries.entries()) if (row.id) index.set(row.id,index.has(row.id)?-1:i);
    for (const group of groups) {
      if (!group || !Array.isArray(group.rowIds) || !group.rowIds.length) continue;
      const owner=group.independent===true && !group.figureId ? 'table:'+group.rowIds[0] : group.figureId;
      if (!owner) continue;
      if (!panels.has(owner)) panels.set(owner,[]);
      panels.get(owner).push(group);
      for (const id of group.rowIds) owners.set(id,owners.has(id)?null:owner);
    }
    const headingRoles=new Set(['runningHeading','figureHeading']);
    const roles=new Set(['table','caption','captionDuplicate','graphicText',...headingRoles]);
    const original=book.entries.slice(), replace=new Map(), consumed=new Set(), windows=[];
    for (const [figureId,parts] of panels) {
      if (parts.length===1 && parts[0].independent===true && !parts[0].figureId) {
        const group=parts[0],indices=group.rowIds.map(id=>index.get(id));
        if (index.has(figureId) || indices.some((at,i)=>!(at>=0) || owners.get(group.rowIds[i])!==figureId ||
            (i && at!==indices[i-1]+1))) continue;
        const rows=indices.map(i=>original[i]);
        if (!rows.every(r=>r.kind==='text' && r.type==='body' && r.scan===group.scan && r.text)) continue;
        const table={id:figureId,kind:'image',scan:group.scan,figureKind:'表',title:'表',alt:'表',
          sourceScans:[group.scan],sourceTableRows:rows,caption:rows.map(r=>r.text).join('')};
        let cp=0;const rubies=[];
        for(const r of rows){
          for(const span of r.printedRuby||r.ruby||[])rubies.push({...span,start:span.start+cp,end:span.end+cp});
          cp+=Array.from(r.text).length;
          consumed.add(r);
        }
        if(rubies.length)table.captionRuby=rubies;
        edits.set(figureId,{pieces:rows.map(r=>({id:r.id,start:0,end:length(r.text)}))});
        replace.set(rows[0],table);
        continue;
      }
      const at=index.get(figureId),figure=original[at];
      const aliases=parts.every(g=>g.role==='captionDuplicate');
      if (!figure || figure.kind!=='image' || figure.sourceTableRows || figure.deferUntilContinuation && !aliases ||
          figure.sourceLayoutRows || figure.sourceHeadingRows?.length) continue;
      const ids=parts.flatMap(g=>g.rowIds);
      if (!ids.every(id=>owners.get(id)===figureId && index.get(id)>=0)) continue;
      const rows=ids.map(id=>original[index.get(id)]);
      const rowRoles=new Map(parts.flatMap(g=>g.rowIds.map(id=>[id,g.role||'table'])));
      if (parts.some(g=>g.scan!=null && g.scan!==figure.scan) ||
          !rows.every(r=>r.kind==='text' && r.scan===figure.scan && r.text &&
            (headingRoles.has(rowRoles.get(r.id)) ? r.type==='heading' && r.sourceHeadingId===r.id : r.type==='body')) ||
          parts.some(g=>g.rowIds.some((id,i)=>i && index.get(id)<=index.get(g.rowIds[i-1])))) continue;
      // Without a physical order instruction, non-adjacent members are allowed
      // only as separate confirmed panels (each panel itself is contiguous).
      if (parts.some(g=>g.rowIds.some((id,i)=>i && original.slice(index.get(g.rowIds[i-1])+1,index.get(id))
          .some(r=>r.kind!=='image' && r.kind!=='break')))) continue;
      if (parts.some(g=>g.role!=null && !roles.has(g.role))) continue;
      const low=Math.min(at,...ids.map(id=>index.get(id))),high=Math.max(at,...ids.map(id=>index.get(id)));
      if (original.slice(low,high+1).some(r=>r.kind!=='break' && (!r.id || index.get(r.id)<0 ||
          Array.isArray(r.blocks) || r.deferUntilContinuation && !(aliases && r===figure)))) continue;
      const source=figure.caption||'', attached=figure.captionRows||[],old=[];
      const duplicateSources=new Map();
      for (const group of parts.filter(g=>g.role==='captionDuplicate')) {
        const target=attached[group.captionIndex];
        if (!target || !Number.isInteger(target.order) || group.rowIds.length!==1) continue;
        const id=group.rowIds[0],row=original[index.get(id)];
        if(row.text===target.text && row.order>target.order) duplicateSources.set(id,target.order);
      }
      if(parts.some(g=>g.role==='captionDuplicate' && !duplicateSources.has(g.rowIds[0]))) continue;
      let prefix=0;
      for (const [n,cap] of attached.entries()) {
        if (!cap.text || cap.scan!==figure.scan) break;
        const sep=n && !cap.joinPrevious?'\n':'';
        if (!source.startsWith(sep+cap.text,prefix)) break;
        const offset=length(source.slice(0,prefix)), start=offset+sep.length;
        // Keep a separator as the end of the preceding physical row.
        if (sep && old.length) old.at(-1).end++;
        prefix+=sep.length+cap.text.length;
        old.push({row:{...cap,kind:'text',sourceCaptionJoin:!!cap.joinPrevious},id:figureId,
          start,end:length(source.slice(0,prefix)),originalTextStart:Array.from(source.slice(0,prefix-cap.text.length)).length});
      }
      if (prefix!==source.length || old.length!==attached.length) continue;
      const ordered=rows.map(r=>({row:r,id:r.id,start:0,end:length(r.text)})).concat(old);
      if (old.length) {
        // Both original caption order and each panel's local reading order must
        // agree with the registered per-scan order, including interleaved rows.
        const ord=ordered.map(e=>e.row.order);
        if (!ord.every(Number.isInteger) || new Set(ord).size!==ord.length ||
            old.some((c,i)=>i && c.row.order<=old[i-1].row.order) ||
            parts.some(g=>g.rowIds.some((id,i)=>i && original[index.get(id)].order<=original[index.get(g.rowIds[i-1])].order))) continue;
        ordered.sort((a,b)=>a.row.order-b.row.order);
      } else ordered.sort((a,b)=>index.get(a.id)-index.get(b.id));
      const display=[], pieces=[], ruby=[];
      let caption='',offset=0,codepoint=0;
      for (const item of ordered) {
        const row=item.row,end=offset+length(row.text),spanSize=item.end-item.start;
        const copy={...row,sourceCaptionSpan:[offset,end,offset+spanSize]};
        const role=rowRoles.get(row.id);
        if(headingRoles.has(role) || role==='graphicText')copy.sourceCaptionRole=role;
        if(duplicateSources.has(row.id))copy.sourceCaptionDuplicateOfOrder=duplicateSources.get(row.id);
        display.push(copy);
        pieces.push({id:item.id,start:item.start,end:item.end});
        let rubies=row.printedRuby||row.ruby||[];
        if (item.id===figureId && figure.captionRuby?.length) {
          const pos=item.originalTextStart,limit=pos+Array.from(row.text).length;
          rubies=figure.captionRuby.filter(r=>pos<=r.start && r.end<=limit).map(r=>({...r,start:r.start-pos,end:r.end-pos}));
        }
        for (const r of rubies) ruby.push({...r,start:r.start+codepoint,end:r.end+codepoint});
        const part=row.text+(spanSize>end-offset?'\n':'');
        caption+=part;codepoint+=Array.from(part).length;offset+=spanSize;
      }
      if (!source) {
        // Originally even a captionless image owned one bookmark coordinate.
        caption+='\n';display.at(-1).sourceCaptionSpan[2]++;pieces.push({id:figureId,start:0,end:1});
      }
      const type=parts.some(g=>!g.role || g.role==='table') &&
        !parts.some(g=>g.role==='caption')?'表':'図版';
      const moved={...figure,figureKind:type,sourceTableRows:display,caption,captionRows:[]};
      if (ruby.length) moved.captionRuby=ruby;
      replace.set(original[low],moved);
      for (const r of rows) consumed.add(r);
      consumed.add(figure);
      edits.set(figureId,{oldLength:Math.max(1,length(source)),pieces});
      windows.push({low,high,anchor:figureId});
    }
    if (replace.size) {
      book.entries=original.flatMap(r=>replace.has(r)?[replace.get(r)]:consumed.has(r)?[]:[r]);
      // A stored cross-scan continuation may put a picture from the previous
      // scan between the rows. Merge only overlapping movement windows.
      let active;
      for (const w of windows.sort((a,b)=>a.low-b.low)) {
        if (active && w.low<=active.high) active.high=Math.max(active.high,w.high);
        else {active=w;tables.set(w.anchor,active);}
      }
      for (const plan of tables.values()) {
        plan.before=original.slice(plan.low,plan.high+1).filter(r=>r.kind!=='break');
        plan.after=plan.before.flatMap(r=>replace.has(r)?[replace.get(r)]:consumed.has(r)?[]:[r]);
        const widths=new Map();
        for (const r of plan.before) if (r.kind==='text') widths.set(r.id,length(r.text));
        plan.widths=widths;
      }
      tables.edits=edits;
    }
    return tables;
  }

  // All old graphemes (including the caption and the image's one-point marker)
  // have an exact new coordinate. Unselected content in the same scan remains
  // in relative reading order. Cache both directions for lazy group selection.
  function locateTablePages(pages,flow,blocks,figures,tables,sourcePoint) {
    if (!tables?.size) return pages===null ? sourcePoint : pages;
    if (!tables.forward) {
      const anchors=new Map(),widths=new Map();let at=0;
      for (const item of flow) {
        if (item.kind==='text') at+=blocks[item.block].units.length;
        if (item.kind!=='image') continue;
        const f=figures[item.figure],size=Math.max(1,f.units.length);
        widths.set(f.id,size);anchors.set(f.id,at);at+=size;
      }
      const spans=[];
      for (const plan of tables.values()) {
        const source=new Map();let prior=0,next=0,anchor;
        for (const r of plan.before) {
          const size=plan.widths.get(r.id)??tables.edits.get(r.id)?.oldLength??widths.get(r.id);
          source.set(r.id,{at:prior,size});prior+=size;
        }
        const local=[];
        for (const r of plan.after) {
          if (r.id===plan.anchor) anchor=anchors.get(r.id)-next;
          const pieces=tables.edits.get(r.id)?.pieces || [{id:r.id,start:0,end:source.get(r.id).size}];
          for (const p of pieces) {
            const old=source.get(p.id).at+p.start,end=next+p.end-p.start;
            if (end>next && old!==next) local.push([next,end,old]);
            next=end;
          }
        }
        if (Number.isFinite(anchor) && prior===next) spans.push(...local.map(s=>s.map(v=>v+anchor)));
      }
      tables.forward=spans.sort((a,b)=>a[0]-b[0]);
      tables.backward=spans.map(([a,b,c])=>[c,c+b-a,a]).sort((a,b)=>a[0]-b[0]);
    }
    function firstAfter(list,point) {
      let l=0,r=list.length;while(l<r){const m=(l+r)>>>1;if(list[m][1]<=point) l=m+1;else r=m;}return l;
    }
    if (pages===null) {
      const span=tables.backward[firstAfter(tables.backward,sourcePoint)];
      return span && span[0]<=sourcePoint ? span[2]+sourcePoint-span[0] : sourcePoint;
    }
    for (const page of pages) {
      const mapped=[];let changed=false;
      for(const [a,b] of page.figureSourceRanges || [[page.start,page.end]]) {
        let p=a;
        for(let i=firstAfter(tables.forward,p);i<tables.forward.length;i++){
          const [low,high,dest]=tables.forward[i];if(low>=b)break;
          if(p<low)mapped.push([p,low]);
          const s=Math.max(low,p),e=Math.min(b,high);
          mapped.push([dest+s-low,dest+e-low]);p=e;changed=true;
        }
        if(p<b)mapped.push([p,b]);
      }
      if(changed)page.figureSourceRanges=mapped;
    }
    return pages;
  }

  // The exported OCR rows stay available verbatim in the original comparison.
  // Only the native paginator receives these source-checked display boundaries.
  function prepareLegacyText(book,prepareBoundaries) {
    const continuations = new WeakSet();
    const unindented = new WeakSet();
    const suppressedBreaks = new Set();
    const separate = new WeakSet();
    // Inclusive pairs of original line IDs. Only these source-checked soft
    // wraps feed the reader's own paragraph, ruby and source-span machinery.
    const wraps = {
      2: [3,3,5,6,13,16,18,19,21,21,23,25,27,28,30,30,32,33,35,36],
      22: [2,2,4,7,9,10,15,15,17,21,23,34,36,44,46,49,51,56],
      23: [2,6,8,13,15,16,18,21,23,26,28,35,37,38,42,45,47,55],
      25: [13,16,18,22,24,31,33,38,40,44,46,47,49,53],
      27: [13,15,17,21,23,26,28,30,32,33,35,37,39,43,45,47],
      29: [12,16,18,20,22,23,25,31,33,35,37,37,39,43],
      31: [5,7,9,15,17,20,22,22,32,33,35,35,37,39,41,42,44,47,49,51],
      32: [13,21,23,26,28,29,33,37,39,43,45,47,49,52],
      33: [13,17,19,24,26,29,31,34,36,38,40,42,44,47],
      34: [3,8,10,12,14,16,18,23,26,28,30,33,35,40,42,44,46,48,50,50],
      35: [20,21,23,25,27,29,31,33,44,48,50,51,53,55,57,61],
      36: [12,16,18,19,21,23,25,30,32,34,36,41,43,49],
      37: [14,18,20,24,26,30,32,34,36,43,45,52],
      38: [13,15,17,19,21,26,28,30,33,34,36,38,40,47,49,52],
      39: [24,26,28,29,31,36,38,39,41,44,46,48,50,53,55,57],
      40: [22,26,28,30,32,36,39,41,43,46,48,51,53,55],
      41: [14,19,21,23,25,35,37,39,41,43,45,46],
      42: [14,16,18,22,24,26,28,29,32,33,35,37,39,43,45,50],
      43: [12,12,14,21,23,25,27,30,32,36,38,45,47,49],
      44: [12,13,15,16,18,19,21,22,24,27,31,34,36,41,43,44,46,49],
      45: [13,15,17,19,21,23,25,26,28,31,33,35,37,42,44,48,50,51],
      46: [11,14,16,19,21,27,29,29,33,38,40,43,45,48,50,52],
      47: [12,16,18,19,21,26,28,29,31,33,35,44,46,50],
      48: [12,13,15,19,21,23,25,30,32,40,42,50],
      49: [12,17,19,20,22,23,25,28,30,35,37,40,42,44],
      50: [19,21,23,27,29,30,32,34,37,38,40,41,43,47,49,50,52,54],
      51: [17,18,20,21,23,23,25,25,27,29,31,35,37,39,41,44,46,49,51,53],
      52: [21,23,25,27,29,30,32,34,45,46,48,49,51,52,54,55,57,60],
      53: [4,5,7,10,12,16,18,26,28,29],
      54: [12,16,18,24,26,28,31,33,35,36,38,43,45,49],
      55: [12,15,17,19,21,25,27,34,36,38,40,50],
      56: [5,9,11,18,20,20,30,31,33,38,40,41,43,48,50,51],
      57: [13,15,17,19,21,28,30,33,35,36,38,39,41,46,48,49],
      58: [22,25,27,29,31,33,35,35,38,39,41,49,51,55],
      59: [11,16,18,20,22,25,27,34,36,37,39,41,43,46],
      60: [12,15,17,21,23,26,28,30,32,35,37,41],
      61: [13,16,18,19,21,22,24,27,29,30,32,34,36,40,42,45],
      62: [11,13,15,16,18,22,24,26,29,29,31,31,33,35,37,38,40,43,45,45],
      63: [12,13,15,18,20,23,25,25,27,31,33,39,41,43,45,48,50,50],
      64: [12,14,16,19,21,22,24,28,32,33,35,38,40,41,43,44,46,49],
      65: [12,14,16,17,19,22,24,27,29,32,34,39,41,48],
      66: [13,16,18,21,23,28,31,33,35,40,42,47,49,49],
      67: [19,21,23,23,25,34,36,40],
      68: [5,8,10,15,17,20,30,32,34,35,37,40,42,42,44,46,48,50],
      69: [13,16,18,22,24,33,35,40,42,44,46,50,52,53],
      70: [5,13,15,18,20,21,31,32,34,39,41,46,48,52],
      71: [15,16,18,22,24,28,39,43,45,46,48,49,51,54,56,56],
      72: [15,19,21,23,25,25,44,44,46,48,50,51,53,57,59,59],
      73: [21,23,25,27,29,30,32,35,37,39,41,44,46,47,49,50,52,53],
      74: [14,16,18,20,22,26,45,47,49,51,53,55,57,62],
      75: [12,18,20,23,25,26,35,40,42,46,48,52],
      76: [4,8,10,17,19,19,30,31,33,35,37,46,48,53],
      77: [12,15,17,17,19,22,24,26,28,32,34,42,44,47],
      78: [21,23,25,30,32,34,37,41,43,49,51,53,55,55],
      79: [10,10,12,14,16,19,21,27,38,39,41,45,47,49,51,53,55,56],
      80: [10,15,17,21,23,24,26,26,29,33,35,36,38,42,44,47],
      81: [12,15,17,20,22,24,26,28,30,31,33,34,36,38,40,40,42,44,46,47,49,52],
      82: [22,24,26,27,29,30,32,34,36,36,39,39,41,44,46,51,53,57],
      83: [12,16,18,20,22,23,25,28,30,31,33,35,37,40],
      84: [13,15,17,19,21,22,24,25,27,27,39,41,43,47,49,53,55,57],
      85: [20,22,24,26,28,30,32,33,35,37,39,39,41,47,49,50],
      86: [13,17,19,20,22,25,27,29,31,36,38,39,41,42,44,47],
      87: [4,8,10,13,15,17,19,20,22,22,24,27,29,30,32,37,39,43],
      88: [21,22,24,27,29,31,33,36,39,42,44,46,48,49,51,53,55,56],
      89: [13,15,17,20,22,26,28,29,31,33,35,36,38,38,40,42,44,47],
      90: [12,15,17,22,24,28,31,31,33,39,41,48,50,52],
      91: [12,15,17,18,20,24,26,28,30,32,34,35,37,37,39,42,44,46],
      92: [21,23,25,26,28,32,34,35,39,40,42,43,45,46,48,52,54,57],
      93: [13,16,18,18,20,24,26,31,33,37,39,48],
      94: [12,14,16,21,23,28,32,33,35,40,42,44,46,51],
      95: [4,6,8,9,11,15,17,22,32,33,35,38,40,43,45,52],
      96: [21,23,25,28,30,35,37,39,41,41,43,49,51,56],
      97: [13,15,17,18,20,21,23,26,28,28,30,34,36,37,39,42,44,46,48,50],
      98: [4,7,9,10,12,16,18,21,32,33,35,36,38,40,42,46,48,52],
      99: [11,12,14,16,18,19,21,21,23,23,25,29,31,34,36,40,42,43,45,47],
      100: [11,12,14,17,20,21,23,23,25,26,29,33,35,36,38,40,42,45],
      101: [12,14,16,20,22,26,28,30,32,35,37,38,40,41,43,48],
      102: [12,14,16,18,20,21,23,25,27,28,31,34,36,39,41,43,45,48],
      103: [12,14,16,22,24,27,29,31,33,34,36,37,39,48],
      104: [12,14,16,19,21,22,24,26,28,29,33,36,38,39,41,45,47,51],
      105: [20,22,24,27,29,30,32,37,39,44,46,49,51,54],
      106: [5,8,10,12,14,19,29,29,31,34,36,42,44,46],
      107: [12,14,16,19,21,24,26,29,31,35,37,38,40,44,46,48],
      108: [11,14,16,17,19,20,22,24,28,29,31,32,34,36,38,40,42,45],
      109: [11,15,17,18,20,24,26,28,30,30,32,38,40,43],
      110: [11,12,14,15,17,19,21,23,25,27,30,32,34,36,38,43,45,48],
      111: [4,8,10,13,15,17,19,21,31,32,34,34,36,40,42,44,46,50],
      112: [3,4,6,8,10,12,14,17,19,21,24,25,28,33,35,38,40,42,44,47],
      113: [10,12,14,18,20,26,28,29,31,33,35,38,40,46,48,50],
      114: [5,9,11,12,14,18,20,23,33,34,36,39,41,44,46,51],
      115: [12,16,18,24,26,30,32,35,37,40],
      116: [11,15,17,19,21,24,26,28,30,36,38,41,43,45],
      117: [12,13,15,18,20,21,23,25,27,28,30,32,34,35,37,41,43,44],
      118: [13,15,17,18,20,22,24,27,46,48,50,55,57,59,61,62],
      119: [12,14,16,16,18,23,25,26,36,37,39,41,43,45,47,53],
      120: [22,24,26,28,30,33,44,48,50,50,52,54,56,59],
      121: [12,14,16,21,23,27,29,29,39,41,43,48,50,57],
      122: [10,11,13,15,17,23,25,27,30,30,32,35,37,37,39,40],
      123: [13,15,17,19,21,24,26,28,30,31,33,34,36,39,41,41,43,48],
      124: [13,14,16,19,21,24,26,28,40,41,43,47,49,50,52,54,56,59],
      125: [11,12,14,15,17,20,22,25,27,30,32,38,40,46,48,49],
      126: [13,14,16,20,22,28,30,33,35,40,42,45,47,50,52,53],
      127: [12,17,19,24,26,32,34,37,39,42,44,49],
      128: [13,16,18,23,25,26,28,31,33,34,36,40,42,45,47,49],
      129: [13,15,17,19,21,24,26,27,29,30,32,35,37,39,41,42,44,51],
      130: [12,15,17,19,21,24,26,27,29,31,33,35,37,41,43,44,46,52],
      131: [11,13,15,16,18,23,25,27,29,33,35,43,45,47],
      132: [13,17,19,20,22,25,27,28,39,39,41,47,49,58],
      133: [10,11,13,15,17,19,21,26,29,29,31,32,34,36,38,39,41,44,46,48],
      134: [12,17,19,22,24,26,28,32,34,39,41,48],
      135: [12,16,18,19,21,26,28,28,30,34,36,39,41,41,43,45],
      136: [13,15,17,19,21,22,24,26,28,29,39,40,42,44,46,49,51,51,53,58],
      138: [2,2,4,6,8,9,11,13,15,16,19,20,22,25,27,27,30,30,32,33,35,35,39,43,45,62],
      139: [3,7,9,13,15,24,26,27,29,31,33,38],
      140: [14,18,20,20,22,23,25,28,30,31,34,37,39,41,43,48,50,52,54,54],
      141: [12,14,16,20,22,26,28,32,34,37,39,45,47,52],
      142: [22,24,26,29,31,34,36,39,43,43,45,46,48,55,57,60,62,63],
      143: [12,14,16,18,20,26,28,29,31,36,40,43,45,47,49,53,55,58,60,65,67,68],
      144: [5,7,9,14,16,19,21,25,27,29,31,32,34,38,40,45],
      145: [12,12,14,16,18,20,22,31,33,36,38,45,47,49],
      146: [13,16,18,23,25,27,29,29,32,32,34,36,38,41,43,44,46,47,49,50],
      147: [13,16,18,20,22,24,26,33,35,36,38,43,45,45,47,49,51,52,54,56],
      148: [22,25,27,30,32,37,40,47,49,52,54,54,56,58],
      149: [8,11,13,15,17,20,22,23,25,28,30,32,34,35,37,38,40,40],
      150: [15,17,19,25,27,29,32,32,34,37,39,42,44,49],
      151: [14,16,18,18,20,23,25,27,29,36,38,44,46,47],
      152: [14,15,17,18,20,24,26,28,31,32,34,37,39,41,43,46,49,49],
      153: [15,16,18,21,23,25,27,28,30,36,38,41,43,48],
      154: [11,13,15,19,21,23,25,27,29,30,33,34,36,39,41,42,44,46,48,52],
      155: [12,15,17,20,22,23,25,28,30,33,35,39,41,45,47,47],
      156: [12,12,14,16,18,20,22,24,26,27,30,34,36,37,39,42,44,46],
      157: [12,12,14,17,19,22,24,28,30,35,37,37,39,40,42,42,44,50,52,52],
      158: [25,26,28,30,32,35,37,38,41,44,46,50,52,58],
      159: [14,16,18,18,20,23,25,27,29,31,33,35,37,44,46,49],
      160: [14,16,18,20,22,22,25,27,29,33,35,36],
      161: [13,19,21,22,24,27,29,32,34,35,37,44,46,46],
      162: [14,19,21,25,27,30,32,33,44,44,46,50,52,54,57,57,59,63,65,65],
      163: [4,5,7,7,9,10,12,16,18,20,22,23,25,26,28,31,33,36,38,40,42,47],
      164: [14,16,18,21,23,25,27,29,31,32,44,45,47,50,52,53,55,55,57,61,63,64],
      165: [12,14,16,20,22,23,25,30,32,34,36,36,38,39,42,44,46,48,50,52],
      166: [14,15,17,20,22,24,26,26,29,30,32,34,36,40,42,44],
      167: [12,13,15,18,20,21,23,27,29,30,32,34,36,36,38,40],
      168: [5,7,9,11,13,15,17,17,19,22,33,36,38,39,41,44,46,49,51,52],
      169: [5,6,8,10,12,14,16,20,22,23,34,36,38,39,41,46,48,50,52,54],
      170: [5,6,8,9,11,14,16,16,19,23,25,28,30,33],
      171: [11,16,18,24,26,28,30,33,35,40,42,51],
      172: [14,17,19,22,24,27,29,29,31,35,37,40,42,43,45,49],
      173: [14,16,18,20,22,27,29,31,33,41,43,46],
      174: [23,25,27,29,31,35,37,39,41,43,45,47,49,51,53,54,56,56],
      175: [12,14,16,17,19,24,26,29,31,32,34,38,40,42,44,46,48,50],
      176: [14,16,18,20,22,26,28,30,32,33,36,36,38,42,44,47,49,51,53,53,55,57],
      177: [12,15,17,20,22,24,26,27,29,32,34,36,38,40,42,44,46,49,51,58],
      178: [4,7,9,11,13,14,16,16,18,19,21,23,35,39,41,42,44,47,49,51,53,55],
      179: [14,17,19,21,23,27,29,31,33,35,37,40,42,51],
      180: [6,9,11,16,18,21,33,34,36,40,42,43,45,46,48,52],
      181: [14,18,20,22,24,30,32,34,36,38,40,46,48,49,51,53],
      182: [24,25,27,29,31,33,35,37,41,45,47,54,56,58],
      183: [15,17,19,21,23,27,29,33,35,39,41,47,49,50],
      184: [13,15,17,19,21,21,23,26,29,29,31,37,39,40,42,45],
      185: [22,25,27,34,36,40,42,48,50,51,53,53,55,57],
      186: [14,17,19,24,26,28,32,39,41,43,45,48],
      187: [15,18,20,25,27,30,32,41,43,44,46,48],
      188: [14,15,17,18,20,22,24,25,38,39,41,43,45,48,50,52],
      189: [22,22,24,27,29,32,34,36,38,41,43,44,46,52],
      190: [14,17,19,24,26,32,43,44,46,49,51,57,59,63],
      191: [14,18,20,21,23,30,32,34,36,37,39,41,43,47],
      192: [14,16,18,21,23,28,30,32,34,36,38,39,41,42,44,45,47,49],
      193: [14,18,20,21,23,25,27,30,32,34,36,37,39,41,43,44,46,48,50,53],
      194: [14,17,19,21,23,26,30,33,35,37,39,46],
      195: [14,20,22,23,25,31,33,37,39,46,48,53,55,57],
      196: [14,17,19,19,21,24,26,28,40,40,42,43,45,48,50,52,54,55,57,57],
      197: [2,3,5,6,8,10,12,17,19,20,22,25,37,38,40,41,43,45,47,48,50,55,57,59],
      198: [20,21,23,29,31,33,35,37,41,43,45,46,48,52,54,58,60,61],
      199: [5,6,8,9,11,15,17,18,20,21,23,25,27,29,31,41],
      200: [12,14,16,18,20,21,23,24,26,28,32,32,34,35,37,38,40,41,43,43,45,45,47,48,50,51],
      201: [14,16,18,22,24,27,29,33,35,38,40,43,45,48,50,52],
      202: [11,16,18,25,27,27,30,34,36,38,40,43,45,48,50,50],
      203: [3,5,7,9,11,17,19,20,22,26,28,29,31,33,35,37],
      204: [5,8,10,14,16,19,22,26,28,32,34,36,38,39],
      205: [12,12,14,17,19,22,24,27,29,32,35,37,39,45,47,50,52,55],
      206: [14,16,18,20,22,24,26,28,31,34,36,40,42,43,45,48],
      207: [15,17,19,21,24,24,26,28,30,33,35,37,39,43,45,48,50,54],
      208: [14,16,18,20,22,23,25,27,31,34,36,39,41,42,44,44],
      209: [3,3,5,6,8,10,12,20,22,25,27,27,29,33,35,35,37,37],
      210: [13,14,16,17,19,20,22,25,27,29,41,45,47,48,50,55],
      211: [14,18,20,28,30,35,37,39,41,48,50,51,53,54],
      212: [23,25,27,29,31,35,37,39,42,47,49,52,54,58,60,63],
      213: [14,16,18,19,21,25,27,30,42,44,46,48,50,52,54,55,57,59,61,62],
      214: [13,15,17,18,20,22,24,29,31,31,34,34,36,38,40,45,47,48,50,52,54,54],
      215: [12,14,16,17,19,20,22,25,27,31,33,39,41,43,45,49],
      216: [13,16,18,20,22,26,28,31,33,33,36,37,39,48,50,53,55,58],
      217: [13,15,17,20,22,27,29,33,35,40,42,44,46,48],
      218: [14,16,18,19,21,25,27,30,32,32,35,36,38,40,42,45,47,52,54,56],
      219: [21,24,26,28,30,32,34,36,38,42,44,53,55,59],
      220: [24,27,29,30,32,35,37,39,42,43,45,46,48,51,53,57,59,61],
      221: [14,16,18,20,22,28,39,42,44,48,50,53,55,56],
      222: [14,15,17,18,20,24,26,29,31,33,45,51,53,55,57,62,64,67],
      223: [23,24,26,28,30,32,34,37,39,40,42,47,49,51,53,55,57,58,60,61,63,65],
      224: [14,15,17,17,19,21,23,26,30,36,38,42,44,44],
      225: [14,15,17,27,29,34,36,38,40,45,47,53],
      226: [14,16,18,20,22,23,25,28,30,31,35,38,40,43,45,46,48,50,52,53,55,56],
      227: [4,5,7,8,10,14,16,21,23,24,26,27,29,30,32,35,37,38,40,40,42,44,46,47,49,49,51,54],
      228: [15,17,19,24,26,29,31,32,35,35,37,40,42,44,46,47,49,55],
      229: [15,17,19,21,23,25,27,28,30,32,34,36,38,41,43,46,48,49,51,54],
      230: [13,15,17,21,23,27,30,31,34,44,46,53],
      231: [13,15,17,19,21,23,25,29,31,32,34,37,39,42,44,45,47,50,52,54],
      232: [13,15,17,22,24,24,26,28,30,33,38,39,41,43],
      233: [12,15,17,20,22,28,30,32,34,35,37,44,46,53,55,57],
      234: [14,16,18,22,24,27,29,36,38,39,41,47,49,52,54,58],
      235: [3,4,6,8,10,17,19,23,25,30,33,34,36,38],
      236: [4,7,9,12,14,14,16,17,29,31,33,34,36,36,38,40,42,43],
      237: [14,17,19,22,24,28,30,31,33,39,41,44,46,47,50,51,53,55],
      238: [14,16,18,22,24,28,30,35,37,43,45,48,50,51],
      239: [4,8,10,11,13,18,20,21,23,29,31,33,35,36,38,40,42,44],
      240: [14,19,21,23,25,26,28,30,34,37,39,41,43,46,48,52],
      241: [13,14,16,19,21,25,27,30,32,35,37,40,42,46,48,49,51,52,54,55],
      242: [12,13,15,17,19,20,22,25,27,31,41,41,43,44,46,48,50,52,54,56,58,59,61,63],
      243: [14,16,18,21,23,26,28,30,33,34,36,44,46,50,52,53],
      244: [25,29,31,34,36,39,41,46,48,50],
      245: [3,6,8,14,16,22,24,28,30,35],
      246: [13,18,20,21,23,26,28,29,32,38,40,42,44,45,47,52],
      247: [14,15,17,18,20,23,25,28,30,34,36,40,42,47],
      248: [13,17,19,23,25,28,32,37,39,45,47,51],
      249: [15,18,20,22,24,27,29,33,44,47,49,53,55,59,61,64],
      250: [14,17,19,21,34,34,36,40,42,43],
      251: [21,24,26,31,33,37,39,42,44,51,53,56],
      252: [13,16,18,19,21,26,28,29,31,33,35,40,42,45,47,50,53,53],
      253: [12,13,15,16,18,20,22,25,27,29,31,33,35,39,41,45,47,51,53,55],
      254: [13,16,18,21,23,27,29,30,32,35,37,39,41,44,46,50,52,53],
      256: [2,3,5,6,8,11,13,16,18,22,24,29,31,36,38,39,41,42],
      257: [2,4,6,10,12,13,15,18,20,20,22,24,26,27,29,29,31,32,34,38,40,43],
      258: [16,19,21,25,27,27,29,31,35,36,38,38,40,41,43,44,46,49,51,53],
      259: [12,14,16,19,21,25,27,29,31,33,35,37,39,41,43,44,46,49],
      260: [12,13,15,17,19,22,24,26,29,32,34,37,39,42,44,45],
      261: [13,15,17,21,23,26,28,33,35,37,39,41,43,46],
      262: [13,16,18,22,24,25,27,29,33,40,42,45,47,52],
      263: [12,15,17,20,22,29,31,35,37,46,48,50],
      264: [12,14,16,16,18,18,20,22,24,28,33,35,37,37,39,41,43,45,47,51],
      265: [11,12,14,16,18,22,24,27,29,29,31,32,34,37,39,41,43,45],
      266: [20,21,23,27,29,30,32,33,35,37,40,43,45,46,48,52,54,55,57,59],
      267: [15,17,19,21,23,26,28,32,34,36,38,46,48,49],
      268: [14,16,18,20,22,25,27,28,31,31,33,37,39,42,44,48],
      269: [14,17,19,23,25,27,29,30,32,37,39,43,45,47,49,50],
      270: [23,25,27,29,31,34,36,38,40,40,43,43,45,48,50,53,55,56],
      271: [13,15,17,20,22,23,25,26,28,28,30,33,35,39,41,45,47,48],
      272: [4,7,9,12,14,16,18,19,32,32,34,36,38,39,42,42,44,46,48,49],
      273: [12,15,17,21,23,24,26,29,31,33,35,37,39,42,44,48],
      274: [13,15,17,18,20,22,24,24,26,27,29,30,33,36,38,39,41,44,46,47,49,51],
      275: [11,12,14,16,18,18,20,22,24,27,29,31,33,34,36,37,39,40,42,44,46,49],
      276: [12,14,16,18,20,23,25,27,31,33,35,38,40,42,44,46,48,49],
      277: [4,5,7,10,12,17,19,19,30,30,32,36,38,40,42,43,45,46],
      278: [13,15,17,20,33,35,37,38,40,41],
      279: [22,24,26,27,29,32,34,36,38,40,42,43,45,46,48,53],
      280: [12,14,16,20,22,23,25,27,30,41,43,45],
      281: [22,24,26,26,28,31,33,35,37,40,42,44,46,49,51,53,55,57],
      282: [13,15,17,19,21,24,26,28,30,30,34,37,39,40,42,46,48,49,51,51],
      283: [4,6,8,11,13,18,31,35,37,40,42,44,46,49],
      284: [12,13,15,16,19,21,23,25,27,28,32,34,36,38,40,45,47,49],
      285: [14,16,18,20,22,25,27,30,32,34,36,39,41,43,45,49,51,54,56,56],
      286: [21,23,25,29,31,33,35,36,38,38,41,43,45,47,49,51,53,56,58,60],
      287: [13,14,16,21,23,25,27,28,30,32,34,35,37,37,39,39,41,45],
      288: [13,14,16,17,19,20,22,23,25,27,29,31,35,37,39,41,43,44,46,48,50,53],
      289: [13,16,18,21,23,24,26,29,31,34,36,37,39,40,42,45,47,50],
      290: [13,14,16,19,21,24,26,26,28,29,33,35,37,44,46,49],
      291: [14,15,17,20,22,26,28,32,34,40,42,52],
      292: [15,17,19,24,26,29,31,32,36,40,42,46,48,50,52,55],
      293: [3,5,7,8,10,13,15,18,31,33,35,37,39,41,43,44,46,49],
      294: [11,13,15,17,19,23,25,26,29,31,33,37,39,43,45,46],
      295: [14,16,18,20,22,23,25,27,29,31,33,41,43,45],
      296: [4,6,8,11,13,14,16,18,20,21,33,34,36,41,43,45,47,52],
      297: [13,14,16,18,20,22,24,27,29,31,33,35,37,41,43,46,48,50],
      298: [13,16,18,19,21,22,24,27,29,30,34,38,40,42,44,45,47,49,51,53],
      299: [15,19,21,24,26,28,30,32,34,35,37,41,43,46,48,52],
      300: [14,15,17,18,20,22,24,25,27,29,32,34,36,37,39,41,43,46,48,50],
      301: [13,15,17,20,22,24,26,30,32,35,37,40,42,44,46,46],
      302: [3,5,7,9,11,15,17,21,34,35,37,40,42,46,48,50,52,53],
      303: [12,14,16,17,19,21,23,23,25,26,28,28,30,34,36,37,39,44,46,48],
      304: [14,16,18,21,23,25,27,30,32,33,36,39,41,42,44,47,49,50,52,55,57,58],
      305: [13,16,18,20,22,27,29,32,34,35,37,39,41,44,46,49,52,53,55,55,57,59],
      306: [12,16,18,20,22,26,28,29,41,46,48,53,55,59],
      307: [12,13,15,16,18,19,21,24,26,28,30,34,36,37,39,41,43,50],
      308: [5,6,8,8,10,12,14,16,18,21,33,35,37,41,43,47,49,50],
      309: [12,14,16,18,20,21,23,23,25,27,29,31,33,34,36,37,39,43,45,48,50,52],
      310: [13,15,17,19,21,23,25,30,33,34,36,36,38,41,43,43,45,48,50,52],
      311: [12,15,17,19,21,23,25,26,28,29,31,36,38,40,42,45,47,48,50,52],
      312: [13,14,16,19,21,22,24,26,28,31,34,34,36,42,44,45,47,49,51,54],
      314: [2,3,5,6,8,12,14,18,20,27,29,31,33,35,37,37,39,42],
      315: [3,6,8,9,11,12,14,15,17,19,21,25,27,28,30,32,34,37,39,42],
      316: [13,16,18,21,23,23,25,26,28,29,32,32,34,36,38,44,46,51],
      317: [13,17,19,23,25,26,28,33,35,36,38,43,45,46],
      318: [13,16,18,18,20,21,23,26,28,30,34,39,41,42,44,48,50,52,54,55],
      319: [5,7,9,9,11,12,14,18,20,21,34,35,37,40,42,42,44,45,47,48,50,52,54,54],
      320: [14,17,19,23,25,28,31,33,35,37,39,42,44,48],
      321: [13,16,18,26,28,29,31,33,35,38,40,43,45,47],
      322: [12,15,17,21,23,27,30,30,33,33,35,38,40,45,47,47],
      323: [13,14,16,18,20,22,24,28,30,32,34,36,38,40,42,44,46,48,50,50],
      324: [21,24,26,33,35,38,41,41,43,46,48,53,55,57,59,61],
      325: [20,21,23,25,27,30,32,32,34,35,37,37,40,42,44,48,50,53,55,59],
      326: [14,19,21,22,24,28,39,42,44,55,57,57],
      327: [12,17,19,20,22,25,27,32,34,38,40,49,51,53,55,57,59,65],
      328: [13,20,22,24,26,29,33,34,36,38,40,42,44,47,49,53],
      329: [11,12,14,15,17,18,20,22,24,24,26,29,31,32,34,34,37,39,41,45,47,47,49,52],
      330: [13,16,18,21,23,30,32,36,38,39,42,48,50,54,56,58,60,69],
      331: [15,17,19,26,28,29,31,34,36,37,39,41],
      332: [13,16,18,19,21,25,27,30,34,34,36,37,39,42,44,45,47,49,51,53,55,55],
      333: [12,14,16,19,21,26,28,30,33,34,36,36,38,43,45,46,48,49],
      334: [13,15,17,19,21,23,25,27,29,33,37,39,41,48,50,58,60,61],
      335: [13,16,18,20,22,27,29,31,33,34,36,40,42,46,48,50],
      336: [14,16,18,22,24,24,26,28,32,32,34,36,39,41,43,45,47,50],
      337: [5,8,10,14,16,21,23,27,39,44,46,51,53,58,60,64],
      338: [14,16,18,19,21,22,24,24,26,26,28,31,34,39,41,42,44,47,49,51,53,54],
      339: [13,15,17,18,20,21,23,26,28,29,31,33,35,39,41,41,43,45,47,49,51,52],
      340: [13,16,18,21,23,28,30,33,35,38,40,44,46,48,50,54],
      341: [12,14,16,17,19,20,22,26,28,28,38,39,41,46,48,49,51,54,56,57],
      342: [14,16,18,20,22,23,25,28,30,30,33,36,38,39,41,44,46,48,50,51],
      343: [5,7,9,12,14,15,17,21,34,34,36,38,40,41,43,45,47,49,51,52,54,54],
      344: [5,7,9,12,14,17,19,20,22,22,33,33,35,38,40,43,45,50,52,53],
      345: [12,16,18,22,24,25,27,29,31,32,35,36,38,41,43,47,49,51],
      346: [13,16,18,20,22,33,35,35,38,43,45,47,49,56,58,60,62,63],
      347: [13,17,19,21,23,26,28,34,36,45,47,50,52,60],
      348: [13,15,17,19,21,21,23,25,27,28,30,31,34,37,39,41,43,43,45,46,48,48,50,55],
      349: [12,13,15,19,21,21,23,24,26,29,31,32,35,40,42,45,47,50,52,53],
      350: [12,14,16,21,23,24,26,30,33,34,36,38,40,41,43,46,48,50,52,53],
      351: [4,6,8,11,13,17,19,21,32,32,34,35,37,41,43,46,48,48,50,52],
      352: [14,15,17,20,22,25,27,29,32,34,36,50],
      353: [12,14,16,20,22,25,27,32,34,39,41,43,45,49,51,57],
      354: [13,21,23,25,27,27,30,30,32,33,35,35,37,38,40,41,43,44,46,52],
      355: [12,14,16,18,20,25,27,29,32,32,34,35,37,39,41,43,45,52],
      356: [16,19,21,23,25,31,33,35,38,42,44,52,54,57,59,60],
      357: [3,4,6,13,15,23,34,37,39,44,46,50,52,56],
      358: [6,9,11,12,14,20,22,24,36,36,38,39,41,43,45,50,52,57],
      359: [13,15,17,19,21,24,26,26,28,31,33,38,40,41,43,45,47,51],
      360: [13,15,17,19,21,29,31,32,35,38,40,43,45,49,51,57],
      361: [5,7,9,14,16,19,21,25,27,29,42,46,48,50,52,56,58,61,64,67,69,71],
      362: [13,19,21,25,27,33,37,41,43,48,50,55,57,59],
      363: [12,14,16,17,19,26,28,32,34,36,38,42,44,49,51,54,56,58,60,62],
      364: [12,14,16,19,21,22,24,28,30,31,35,37,39,40,42,42,44,49,51,53],
      365: [14,16,18,21,23,26,28,30,33,33,35,36,38,41,43,45,47,48,50,54],
      366: [13,16,18,23,25,29,32,36,38,41,43,52],
      367: [13,17,19,19,21,23,25,29,31,35,37,41,43,54,56,58],
      368: [13,16,18,20,22,23,25,28,30,30,33,35,37,39,41,43,45,47,49,53],
      370: [2,3,5,12,14,17,19,20,22,22,26,29,32,33,35,39,41,42,44,45,48,54,56,60,62,66],
      371: [2,13,16,17,19,26,28,29,33,34,36,39,41,45],
      372: [6,8,10,10,12,16,18,21,25,25,27,29,31,33,35,38,40,44],
      373: [12,12,14,18,20,22,24,24,26,30,32,33,35,38,40,44,46,47,49,54,56,59],
      374: [14,17,19,21,23,24,26,28,32,36,38,41,43,44,46,49],
      375: [19,19,21,23,25,28,30,34,36,39,41,42,44,46,48,56,58,59],
      376: [4,7,9,10,12,15,17,21,23,24,27,27,29,32,34,35,37,40,42,48],
      377: [10,12,14,17,19,21,23,25,27,32,34,36,38,39,41,44,46,47,49,50,52,56],
      378: [5,8,10,15,17,23,25,27,29,29,41,44,46,50,52,55,57,62,64,68],
      379: [12,15,17,18,20,22,24,28,30,33,35,40,42,43,45,48],
      380: [18,19,21,23,25,29,31,37,40,42,44,45,47,55,57,58],
      381: [13,15,17,20,22,22,24,29,31,34,36,41,43,45,48,51,53,56],
      382: [13,21,23,24,26,29,31,32,36,37,39,40,42,43,45,47,49,52,54,56],
      383: [11,13,15,17,19,22,24,26,28,30,32,34,36,41,43,44,46,51],
      384: [13,14,16,18,20,24,26,27,29,31,35,38,40,42,44,47,49,50,52,54],
      385: [10,11,13,15,17,20,23,30,32,32,34,39,41,43,45,46,48,54],
      386: [12,12,14,16,18,19,21,22,24,26,29,31,33,33,36,36,38,41,43,44,47,52,54,55,57,59],
      387: [12,14,16,19,21,23,25,26,28,30,32,34,36,41,43,46,48,52],
      388: [14,16,18,20,22,24,26,27,29,30,34,35,37,40,42,43,45,52],
      389: [13,15,17,17,19,23,25,26,28,30,32,33,35,37,39,40,42,43,45,46,48,50],
      390: [14,17,19,21,23,27,29,30,34,37,39,42,44,50,52,53],
      391: [13,14,16,18,20,22,24,27,29,32,34,37,39,44,46,49,51,52],
      392: [13,13,15,16,18,20,22,23,25,26,28,31,34,34,36,40,42,45,47,49,51,52,54,54],
      393: [2,2,4,7,9,13,16,18,20,26,28,31,33,35,37,39,41,45],
      394: [4,6,8,10,12,13,15,21,23,26,30,33,35,40,42,44,46,52],
      395: [10,13,15,17,19,21,23,24,26,30,32,35,37,40,42,44,46,48,50,52],
      396: [4,8,10,15,17,20,23,23,25,25,27,32,34,35,37,40],
      397: [11,14,16,17,19,22,24,26,28,30,32,35,37,42,44,49],
      398: [15,16,18,18,20,22,24,27,29,29,31,31,35,35,37,40,42,44,46,50,52,53,55,56],
      399: [13,15,17,22,24,26,28,31,33,36,38,44,46,49,51,59],
      400: [5,7,9,12,14,17,19,22,35,41,43,44,46,47,49,52,54,56],
      401: [14,15,17,20,22,23,25,27,29,30,32,36,38,39,41,42,44,45,47,49,51,51,53,55],
      402: [12,12,14,14,16,18,20,22,24,25,28,29,32,33,35,37,39,40,42,43,45,47,49,50],
      403: [2,2,4,8,10,11,13,16,18,20,22,24,26,27,29,31,33,34,36,38,40,41,43,45,47,48,50,51,53,54],
      404: [10,13,15,19,21,24,26,29,33,39,41,47,49,50,52,53],
      405: [21,23,25,29,31,31,33,34,36,38,40,42,44,45,47,49,51,53,55,58],
      406: [13,14,16,21,23,27,29,31,34,35,37,37,39,41,43,44,46,48,50,54],
      407: [2,4,6,9,11,12,14,18,20,22,24,28,30,33,35,38,40,44,46,48],
      408: [13,14,16,18,20,21,23,25,27,28,30,31,34,34,36,38,40,43,46,47,49,54],
      409: [12,14,16,18,20,25,27,28,30,32,34,36,38,44,46,48,50,53,55,56],
      410: [13,16,18,22,24,29,31,32,34,37,41,48,50,51,54,54,57,59],
      411: [12,13,15,16,18,19,21,23,25,26,28,31,33,34,36,40,42,46],
      412: [4,6,8,11,13,15,17,19,21,22,34,41,43,43,47,52,54,55],
      413: [4,7,9,12,14,17,19,21,34,38,40,42,44,45,47,49,51,54],
      414: [15,17,19,22,24,25,27,28,30,31,34,39,41,42,44,46,48,53],
      415: [13,14,16,19,21,22,24,25,27,30,32,35,37,39,41,45,47,50,52,54,56,56],
      416: [12,15,17,19,21,22,24,27,29,29,32,32,34,40,42,44,46,49,51,53],
      417: [13,16,18,21,23,27,29,30,32,36,38,39,41,42,44,47,49,52],
      418: [14,17,19,22,24,25,27,27,29,32,35,37,39,41,43,47,49,52,54,56],
      419: [13,16,18,22,24,29,31,32,34,39,41,44,46,57,59,65],
      420: [13,15,17,21,23,26,28,30,32,34,38,43,45,49,51,55,57,60],
      421: [5,11,13,18,20,23,35,36,38,45,47,50,52,54,56,57,59,61],
      422: [14,17,19,23,25,29,31,34,38,42,44,45,47,50,52,56,58,62],
      423: [17,23,25,28,30,37,39,43,45,49,51,54,56,68],
      424: [14,16,18,20,22,25,27,30,34,35,37,37,39,42,44,48,50,53],
      425: [21,24,26,29,31,33,35,39,41,52,54,58],
      426: [5,7,9,11,13,15,17,20,22,26,39,42,44,45,47,48,50,50,52,55,57,63],
      428: [2,3,5,8,10,11,13,16,18,20,22,23,25,25,27,28,30,34,36,36],
      429: [3,4,6,10,12,19,21,22,27,31,33,34,36,41,43,44,46,47],
      430: [10,12,14,16,18,19,21,22,24,26,28,29,32,34,36,36,38,43,45,49,51,52],
      431: [9,11,13,20,22,31,33,39,41,48,50,55,57,59],
      432: [13,16,18,21,23,25,27,29,33,33,35,36,38,52],
      433: [4,7,9,12,14,18,20,21,31,32,34,36,38,47,49,51],
      434: [13,16,18,20,22,24,26,29,32,35,37,39,41,44,46,51],
      435: [11,13,15,20,22,25,27,30,32,36,38,40,42,47,49,52],
      436: [12,14,16,20,22,23,25,29,33,39,41,42,44,49,51,53],
      437: [12,15,17,20,22,27,29,36,38,45,47,52,54,56,58,58],
      438: [12,15,17,18,20,22,24,25,27,30,34,38,40,46,48,49,51,56],
      439: [4,7,9,10,12,16,18,20,22,22,32,34,36,39,41,42,44,48,50,53],
      440: [15,17,19,21,23,24,26,30,32,33,37,38,40,43,45,46,48,55,57,57],
      441: [4,6,8,10,12,14,16,17,19,20,22,26,28,31,33,35,37,39,41,43],
      442: [13,16,18,22,24,26,28,32,35,41,43,44,46,48,50,54,56,57],
      443: [11,14,16,18,20,24,26,28,30,33,35,39,41,42,44,49,51,52],
      444: [14,18,20,22,24,27,29,32,36,43,45,48,50,59],
      445: [11,13,15,20,22,24,26,31,33,33,35,39,41,45,47,51],
      446: [14,18,20,23,25,31,34,34,36,40,42,44,46,47,49,50,52,54],
      447: [11,13,15,18,20,22,24,28,30,34,36,37,39,43,45,48,50,54],
      448: [6,9,11,13,15,17,19,21,23,27,30,35,37,38,40,45,47,50,52,53],
      450: [2,3,5,9,11,13,15,18,20,22,24,24,26,29,31,36],
      451: [2,6,8,11,13,14,16,17,19,21,23,25,27,32,34,35,37,45,47,58,60,60],
      452: [15,19,21,23,25,27,30,32,35,39,41,45,47,49,51,55],
      453: [13,18,20,24,26,30,32,33,35,36,38,41,43,45,47,52],
      454: [13,16,18,24,26,30,34,38,40,41,43,44,46,48,50,54],
      455: [13,18,20,21,23,26,28,33,35,39,41,41,43,46],
      456: [14,23,25,32,35,35,37,40,42,46,48,48,50,53],
      457: [13,16,18,18,20,23,25,27,29,34,36,44,46,51],
      458: [11,13,15,16,18,21,23,26,30,31,33,34,36,41,43,48,50,53],
      459: [12,17,19,26,28,35,37,40,42,43,45,51],
      460: [6,11,13,15,17,20,22,23,25,27,37,39,41,42,44,46,49,58],
      461: [12,14,16,20,22,27,29,32,34,40,42,43,45,47,49,51,53,54],
      462: [6,8,10,15,17,19,21,23,25,26,37,41,43,45,47,49,51,55],
      463: [13,15,17,19,21,24,26,27,29,30,32,40],
      464: [12,14,16,20,22,25,28,29,31,32,34,35,38,38,40,40,42,42,44,44,47,50],
      465: [12,14,16,17,19,20,22,24,26,28,30,31,33,36,38,40,42,44,46,49],
      466: [14,15,17,22,24,28,32,37,39,43,45,50],
      467: [13,16,18,22,24,28,30,33,35,38,40,44,46,47,49,50],
      468: [15,19,21,21,23,27,29,31,33,34,37,39,41,44,46,48,50,51,53,55,57,58],
      469: [13,17,19,21,23,30,32,35,37,42,44,46,48,51,53,53],
      470: [13,16,18,20,22,24,26,29,31,31,34,38,40,43,45,51,53,55],
      471: [4,6,8,14,16,19,21,23,25,26,39,40,42,43,45,47,49,55],
      472: [12,16,18,21,23,25,27,30,33,35,37,42,44,51,53,54],
      473: [12,14,16,18,20,24,26,29,31,35,37,44,46,48],
      474: [14,16,18,18,20,24,26,31,35,36,38,39,41,44,46,50,52,53,55,56],
      475: [5,7,9,10,12,16,18,21,34,35,37,39,41,44,46,48,50,51,53,54],
      476: [13,15,17,19,21,22,24,28,30,31,35,36,38,40,42,44,46,46,48,50],
      477: [11,13,15,18,20,22,24,26,28,31,33,36,38,42,44,45,47,48],
      478: [12,15,17,19,21,25,27,28,31,33,35,38,40,44,46,50],
      479: [13,15,17,17,19,22,24,25,27,30,32,34,36,39,41,47,49,51],
      480: [16,18,20,32,35,37,39,44,46,47,49,53,55,55],
      481: [13,15,17,20,22,26,28,29,31,32,34,34,36,38,40,42,44,47],
      482: [14,16,18,21,23,29,35,36,38,47,49,49,51,53],
      483: [15,17,19,23,25,25,27,28,30,35,37,38,40,41,43,43,45,47,49,52,54,54],
      484: [13,17,19,26,28,30,33,34,36,41,43,46,48,49,51,53],
      485: [12,14,16,19,21,26,28,30,32,34,36,40,42,43,45,48],
      486: [7,9,11,17,19,24,37,40,42,45,47,48,50,57],
      487: [14,16,18,24,26,32,34,35,37,38,40,42,44,46,48,56],
      488: [16,18,20,24,26,29,31,31,34,36,38,41,43,44,46,46,48,49,51,54],
      489: [18,19,21,23,25,29,31,33,35,39,41,43,45,49,51,55],
      490: [13,15,17,20,22,25,27,28,32,33,35,40,42,44,46,49],
      491: [4,8,10,11,13,15,17,19,30,34,36,38,40,46],
      492: [16,19,21,23,25,29,31,31,34,34,36,40,42,49,51,52],
      493: [5,8,10,15,17,20,31,31,33,35,37,44,46,50],
      494: [13,15,17,21,23,28,32,35,37,40,42,43,45,47,49,51],
      495: [12,14,16,16,18,23,25,29,31,32,35,36,38,39,41,44,46,48],
      496: [21,24,26,27,29,32,36,39,41,44,46,51],
      497: [11,14,16,18,20,25,27,31,33,37,39,39,41,46,48,49,51,51],
      498: [12,14,16,20,22,24,26,32,35,38,40,45,47,48,50,54,56,57],
      499: [12,14,16,18,20,22,24,26,28,32,34,38,40,42,44,46,48,51],
      500: [10,15,17,22,24,27,31,32,34,38,40,44,46,48,50,51,53,58],
      501: [14,18,20,23,25,28,30,32,34,35,37,39,41,46,48,49],
      502: [15,18,20,22,24,29,31,32,35,36,38,41,43,46,48,49,51,55],
      503: [14,17,19,23,25,30,32,40,42,43,45,53],
      504: [18,22,24,25,27,33,35,35,38,42,44,47,49,50,52,55,57,59],
      505: [13,17,19,22,24,26,28,30,32,38,40,42,44,48,50,51,53,55],
      506: [12,14,16,20,22,26,29,30,32,33,35,39,41,47],
      507: [5,6],
      508: [2,5,7,9,11,13,15,23,25,26,28,36,38,40],
      509: [2,3,5,11,13,15,17,23,25,26,28,31,33,36,38,40],
      510: [13,16,18,18,20,26,28,30,32,36,38,38,40,43,45,49,51,52],
      511: [12,14,16,18,20,25,27,29,31,33,35,40,42,43,45,46,48,51,53,55],
      512: [13,16,18,21,23,28,30,32,34,35,37,42,44,50,52,55,57,58],
      513: [2,6,8,15,17,22,24,30,32,35,37,40],
      514: [13,16,18,24,26,29,31,34,36,37,39,43,45,48,50,53],
      515: [11,15,17,18,20,22,24,27,29,31,33,37,39,42,44,50],
      516: [13,16,18,19,21,25,27,30,32,34,36,38,40,42,44,47,49,52],
      517: [12,14,16,20,22,27,29,34,36,40,42,48,50,52,54,54],
      518: [12,15,17,21,23,30,32,34,36,39,41,46,49,49],
      519: [12,15,17,20,22,22,24,28,30,31,33,38,40,42,44,47],
      520: [15,19,21,24,26,28,30,31,33,38,40,42,44,47,49,51,53,56],
      521: [11,15,17,19,21,26,28,31,33,34,36,38,40,43,45,47,49,54],
      522: [6,9,11,12,14,19,21,22,33,36,38,42,44,45,47,48,50,52],
      523: [13,17,19,24,26,27,29,32,34,35,37,42,44,46,48,48,50,52],
      524: [12,15,17,24,26,27,29,33,35,36,38,39,41,42,44,46,48,53],
      525: [11,17,19,21,23,27,29,30,32,39,41,46],
      526: [12,15,17,18,20,23,25,28,30,33,35,39,41,44,46,51],
      527: [13,17,19,25,27,29,31,34,36,39,41,45,47,50,52,53],
      528: [12,15,17,17,19,22,24,28,30,30,32,37,39,41,43,45,47,47,49,50,52,53],
      529: [13,16,18,19,21,26,28,31,35,37,39,42,44,50,52,56],
      530: [15,19,21,23,25,27,29,33,35,36,38,40,42,44,46,47,49,52,54,57],
      531: [15,18,20,22,24,27,29,34,36,40,42,45,47,48,50,52],
      532: [13,17,19,24,26,30,32,33,43,45,47,49,51,57,59,61,63,66],
      533: [11,14,16,21,23,27,29,31,33,36,38,40,42,43,45,47],
      534: [13,15,17,19,21,26,28,32,34,36,38,40,42,54],
      535: [13,16,18,19,21,24,26,29,32,33,35,38,40,44,46,47,49,53],
      536: [14,18,20,23,25,27,29,30,32,38,40,45,47,49],
      537: [13,17,19,25,27,30,32,35,37,39,41,42,44,46,48,50,52,53],
      538: [6,10,13,18,20,22,32,33,35,39,41,45,47,51],
      539: [15,18,20,23,25,26,28,33,35,36,38,43,45,48,50,53],
      540: [14,17,19,19,21,21,23,24,26,27,29,31,33,34,36,37,39,40,42,49],
      541: [13,15,17,20,22,23,25,27,29,31,33,36,38,40,42,46,48,50],
      542: [16,19,21,24,26,27,29,31,33,34,36,39,41,41,43,44,46,47,49,53],
      543: [12,14,16,18,20,25,27,30,32,35,37,38,40,41,43,44,46,47,49,50],
      544: [12,14,16,18,20,23,25,26,28,28,30,32,34,35,37,39,41,42,44,48],
      545: [11,13,15,17,19,23,25,30,32,36,38,41,43,48],
      546: [13,16,18,22,24,24,26,28,30,34,36,38,40,44,46,49,51,52]
    };
    const separateRows = {
      14: [14,14,16,17,24,25,29,29,31,37]
    };
    const seamPredecessors = {"p00023-l013":"p00022-l056"};
    // These printed runs resume flush after a barrier or at the start of a scan.
    // They still begin a new native block, so figures keep their original place.
    const flush = {
      22: [14],
      23: [1,40,58],
      138: [38],
      371: [15]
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
      if ((wraps[row.scan] || separateRows[row.scan] || seamPredecessors[row.id]) && row.kind === 'text' && row.type === 'body' &&
          row.sourceRef?.[0] === row.scan && !row.lineBefore && !row.printedContents && !row.printedContentsText) {
        const match = /^p(\d{5})-l(\d{3,})$/.exec(row.id);
        const n = match && Number(match[1]) === row.scan ? Number(match[2]) : 0;
        const previous = book.entries[i-1];
        if (flush[row.scan]?.includes(n)) unindented.add(row);
        if (includesLine(separateRows[row.scan]||[],n)) separate.add(row);
        if (seamPredecessors[row.id] && previous?.id===seamPredecessors[row.id] && previous.type==='body' &&
            previous.scan+1===row.scan && previous.sourceRef?.[0]===previous.scan) continuations.add(row);
        if (includesLine(wraps[row.scan]||[],n) && previous?.kind === 'text' &&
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
      continuations, unindented, deferred, separate,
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
    const ranges=page.figureSourceRanges||[[page.start,page.end]];
    const starts=new Map();
    let range=0,at=ranges[0]?.[0],containing,covered=0;
    for (const part of page.parts) {
      for (const span of part.sourceSpans||[]) {
        let left=span.sourceEnd-span.sourceStart;
        while (left>0 && range<ranges.length) {
          const end=Math.min(ranges[range][1],at+left),count=end-at;
          if (count<0) return fallback;
          if (count && !starts.has(span.scan)) starts.set(span.scan,at);
          if (saved && at<=saved.point && saved.point<end) containing=span.scan;
          left-=count;covered+=count;at=end;
          if (at===ranges[range][1]) at=ranges[++range]?.[0];
        }
        if (left>0) return fallback;
      }
    }
    if (covered!==page.end-page.start || range!==ranges.length || !starts.size) return fallback;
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

  // A book can print a new illustration above the rest of the previous
  // sheet's notes. Split only on reciprocal printed cues. The continuation
  // belongs to this physical sheet and retains its original comparison target.
  function splitContinuedLegends(book) {
    if (!Array.isArray(book.entries)) return;
    const plates=new Map(),ids=new Set();
    const sources=new Map((book.originals||[]).map(r=>[r.scan,r.src]));
    for (const entry of book.entries) {
      ids.add(entry.id);
      if (entry.kind==='image') plates.set(entry.scan,plates.has(entry.scan)?null:entry);
    }
    const additions=new Map();
    function rows(f) {
      if (!f || !f.id || !(f.src || sources.get(f.originalScan)) || f.sourceTableRows || f.deferUntilContinuation) return;
      if (Array.isArray(f.sourceLayoutRows)) {
        if (f.caption || f.captionRows?.length) return;
        return [...(f.sourceHeadingRows||[]),...f.sourceLayoutRows].filter(r=>r.kind==='text');
      }
      const saved=f.captionRows;
      if (saved?.length && f.caption===saved.map(r=>r.text).join('')+'\n') return saved;
    }
    function cue(row,direction) {
      const pattern=direction==='next' ? /^\D{0,2}次(?:の)?(?:ページ|頁)/u : /^\D{0,2}前(?:の)?(?:ページ|頁)/u;
      const text=row?.text?.normalize('NFKC').trim()||'';
      return row?.type==='body' && text.length<=24 && pattern.test(text) && /(?:続く|続き|つづく|つづき)\D{0,2}$/u.test(text);
    }
    for(const [scan,current] of plates) {
      const parent=plates.get(scan-1),before=rows(parent),all=rows(current);
      if (!before || !all || !cue(before.at(-1),'next')) continue;
      if (!all.every(r=>r.id && r.scan===scan) || !before.every(r=>r.scan===scan-1)) continue;
      const markers=all.filter(row=>cue(row,'previous'));
      if (markers.length!==1) continue;
      const part=all.indexOf(markers[0]),top=all.slice(0,part),tail=all.slice(part);
      if (!top.some(r=>r.type==='body') || !tail.slice(1).some(r=>r.type==='body')) continue;
      const sheet=sources.get(scan);
      if (!sheet) continue;
      const id=current.id+'-continuation-'+markers[0].id;
      if (ids.has(id)) continue;
      const owner={...current,id,src:sheet,originalScan:scan,sourceScans:[scan],sourceContinuedFromScan:scan-1,
        title:'前のページからの続き',alt:'原本'+scan+'枚目'};
      if (Array.isArray(current.sourceLayoutRows)) {
        const body=current.sourceLayoutRows,cut=body.indexOf(markers[0]),last=body.slice(0,cut).findLastIndex(r=>r.kind==='text');
        if (last<0 || cut<=last) continue;
        const lastUpper=body[last];
        owner.sourceHeadingRows=[];owner.sourceLayoutRows=body.slice(cut);
        current.sourceLayoutRows=body.slice(0,last);
        // A captionless native plate reserves one last source point. The lower
        // panel keeps it. A nonempty real caption gives the upper exactly its original width.
        current.caption=lastUpper.text;current.captionRows=[lastUpper];
        if (lastUpper.printedRuby || lastUpper.ruby) current.captionRuby=lastUpper.printedRuby||lastUpper.ruby;
      } else {
        const text=top.map(r=>r.text).join(''),split=Array.from(text).length;
        const ruby=current.captionRuby||[];
        if (ruby.some(r=>r.start<split && r.end>split)) continue;
        owner.caption=current.caption.slice(text.length);owner.captionRows=[];
        owner.figureKind='図版';owner.sourceTableRows=tail;
        owner.captionRuby=ruby.filter(r=>r.start>=split).map(r=>({...r,start:r.start-split,end:r.end-split}));
        current.caption=text;current.captionRows=top;current.captionRuby=ruby.filter(r=>r.end<=split);
      }
      if (current.sourceLegendContinuations) {
        const tailIds=new Set(tail.map(r=>r.id));
        owner.sourceLegendContinuations=current.sourceLegendContinuations.filter(r=>tailIds.has(r.rowId) && tailIds.has(r.parentId));
        current.sourceLegendContinuations=current.sourceLegendContinuations.filter(r=>!tailIds.has(r.rowId) && !tailIds.has(r.parentId));
      }
      ids.add(id);additions.set(current,owner);
    }
    if (additions.size) book.entries=book.entries.flatMap(r=>additions.has(r)?[r,additions.get(r)]:[r]);
  }

  // Apply source-confirmed horizontal column / illustration order only where
  // the entire expected run is present. All source coordinates stay addressable.
  function bindPrintedColumns(book,orders) {
    if (!Array.isArray(book.entries) || !Array.isArray(orders) || !orders.length) return;
    const before=book.entries,entries=before.slice(),byId=new Map(),owners=new Map(),moved=new Set();
    for (const e of entries) if (e.id) byId.set(e.id,byId.has(e.id)?null:e);
    for (const e of entries) if (e.kind==='image') {
      for(const cap of e.sourceTableRows||[]) if(cap.id && cap.kind==='text' && cap.scan===e.scan)
        owners.set(cap.id,owners.has(cap.id)?null:e);
    }
    const joins=[],artJoins=[],deferred=new Set(),displaced=new Map();
    for (const region of orders) {
      if (!region || !Number.isSafeInteger(region.scan) || !!region.before===!!region.after) continue;
      const picture=region.figureId, ids=picture?[picture]:region.rowIds;
      if (!Array.isArray(ids) || !ids.length || new Set(ids).size!==ids.length) continue;
      const key=region.before||region.after;
      const owner=picture && region.before && !byId.has(key) ? owners.get(key) : null;
      const rows=ids.map(id=>byId.get(id)),dest=owner||byId.get(key);
      if (!dest || !rows.every(r=>r && !moved.has(r) && !r.manual && r.scan===region.scan)) continue;
      if (picture) {
        if (rows[0].kind!=='image' || !region.before || dest.scan!==region.scan+1 || (!owner && dest.kind!=='text')) continue;
      } else if (dest.scan!==region.scan || dest.kind!=='text' || dest.type!=='body' ||
          rows.some(r=>r.kind!=='text' || r.type!=='body' || !r.text || r.blocks)) continue;
      const start=entries.indexOf(rows[0]),at=entries.indexOf(dest);
      if (start<0 || at<0 || rows.some((r,i)=>entries[start+i]!==r) || (start<=at && at<start+rows.length)) continue;
      const lo=Math.min(start,at),hi=Math.max(start+rows.length-1,at);
      if (entries.slice(lo,hi+1).some(r=>r.manual===true)) continue;
      const gap=entries.slice(lo,hi+1);
      if (gap.some(r=>r.kind!=='break' && (picture ? r.scan!==region.scan && r.scan!==region.scan+1 : r.scan!==region.scan))) continue;
      if (!picture && gap.some(r=>r.kind==='text' && r.type==='heading')) continue;
      const destIndex=at+(region.after?1:0)-(start<at?rows.length:0);
      // A source-verified caption group may already have returned this
      // artwork to its original sheet. Preserve that completed placement.
      if (destIndex!==start && !(picture && start<at)) {
        if (picture && dest.kind==='text' && dest.type==='body' && dest.joinPrevious===true) {
          const prior=before[before.indexOf(dest)-1];
          if (prior?.kind==='text' && prior.type==='body' && prior.scan+1===dest.scan) {
            if(!displaced.has(dest))displaced.set(dest,{prior:prior.id,row:dest.id,figures:[]});
            displaced.get(dest).figures.push(picture);
          }
        }
        entries.splice(start,rows.length);
        entries.splice(destIndex,0,...rows);
      }
      rows.forEach(r=>moved.add(r));
      if (Array.isArray(region.joins)) joins.push(...region.joins);
      if(Array.isArray(region.artJoins))artJoins.push(...region.artJoins);
    }
    if (!moved.size) return;
    const rank=new WeakMap();
    let next=0;
    const blocks=e=>e.kind==='text'?(e.blocks||[e]).filter(b=>b && typeof b.text==='string' && b.text.length):[];
    for (const e of before) {
      if (e.kind==='image') rank.set(e,next++);
      for (const row of blocks(e)) rank.set(row,next++);
    }
    const formerPrevious=new Map(before.map((row,i)=>[row,before[i-1]]));
    // A wrap imported in OCR order belongs to that particular predecessor.
    // When a column changes place, preserve it only for an unchanged neighbor
    // or reinstate it below from the printer's confirmed source pair.
    const ordered=entries.slice();
    for(const [i,row] of ordered.entries()) {
      if(row.kind!=='text' || row.type!=='body' || row.manual || row.blocks ||
          (!row.joinPrevious && row.printedFlow!=='wrap') || ordered[i-1]===formerPrevious.get(row))continue;
      const fresh={...row,joinPrevious:false};
      if(row.printedFlow==='wrap')fresh.printedFlow='paragraph';
      rank.set(fresh,rank.get(row));entries[i]=fresh;byId.set(fresh.id,fresh);
    }
    function joined(row) {
      const fresh={...row,joinPrevious:true};
      if(['line','paragraph','wrap'].includes(row.printedFlow))fresh.printedFlow='wrap';
      return fresh;
    }
    // Recheck the two physical neighbors in their corrected order. Existing
    // annotations remain on every other row, including all non-body blocks.
    for (const pair of joins) {
      if (!Array.isArray(pair) || pair.length!==2) continue;
      const prior=byId.get(pair[0]),row=byId.get(pair[1]),at=entries.indexOf(row);
      if (!prior || !row || at<1 || entries[at-1]!==prior || prior.kind!=='text' || row.kind!=='text' ||
          prior.type!=='body' || row.type!=='body' || row.manual || row.blocks || row.scan<prior.scan || row.scan>prior.scan+1) continue;
      const fresh=joined(row);
      rank.set(fresh,rank.get(row));entries[at]=fresh;byId.set(fresh.id,fresh);
    }
    for(const edge of [...artJoins,...displaced.values()]) {
      if(!edge || !Array.isArray(edge.figures) || !edge.figures.length)continue;
      const prior=byId.get(edge.prior),row=byId.get(edge.row),at=entries.indexOf(row);
      const first=at-edge.figures.length;
      if(first<1 || entries[first-1]!==prior || !prior || !row || prior.kind!=='text' || row.kind!=='text' ||
          row.type!=='body' || prior.type!=='body' || row.manual || prior.manual || prior.scan+1!==row.scan)continue;
      const art=entries.slice(first,at);
      if(!art.every((r,i)=>r.id===edge.figures[i] && r.scan===prior.scan && r.kind==='image' && !r.manual))continue;
      const fresh=joined(row);
      rank.set(fresh,rank.get(row));entries[at]=fresh;byId.set(fresh.id,fresh);
      for(const figure of art) {
        figure.deferUntilContinuation=true;
        deferred.add(figure.id);
      }
    }
    book.entries=entries;
    return {deferred,textRanks:entries.flatMap(e=>blocks(e).map(r=>rank.get(r))),
      imageRanks:entries.filter(e=>e.kind==='image').map(e=>rank.get(e))};
  }

  // Compose the display permutation with earlier figure/table mappings. New
  // pages and old saved positions travel through these maps in reverse order.
  function locateColumnPages(pages,flow,blocks,figures,columns,point,priorLocate,tables) {
    function prior(p,items,k) { return priorLocate?priorLocate(p,items,blocks,figures,tables,k):p===null?k:p; }
    if (!columns) return prior(pages,flow,point);
    if (!columns.map) {
      const current=[];let at=0;
      for (const item of flow) {
        if (item.kind!=='text' && item.kind!=='image') continue;
        const body=item.kind==='text';
        const size=body ? blocks[item.block].units.length : Math.max(1,figures[item.figure].units.length);
        const rank=body ? columns.textRanks[item.block] : columns.imageRanks[item.figure];
        if (!Number.isSafeInteger(rank)) throw Error('原本の段順としおり位置を照合できません。');
        current.push({item,at,size,rank});at+=size;
      }
      const original=current.slice().sort((a,b)=>a.rank-b.rank);
      at=0;
      for (const piece of original) {piece.old=at;at+=piece.size;}
      function runs(order,from,to) {
        const out=[];
        for (const p of order) {
          const a=p[from],b=a+p.size,d=p[to],last=out.at(-1);
          if (a===d || !p.size) continue;
          if (last && last[1]===a && last[2]+a-last[0]===d) last[1]=b;
          else out.push([a,b,d]);
        }
        return out;
      }
      columns.map={oldFlow:original.map(p=>p.item),forward:runs(current,'at','old'),back:runs(original,'old','at')};
    }
    const {oldFlow,forward,back}=columns.map;
    function first(list,offset) {
      let lo=0,hi=list.length;
      while (lo<hi) {const mid=(lo+hi)>>>1;if (list[mid][1]<=offset) lo=mid+1;else hi=mid;}
      return lo;
    }
    if (pages===null) {
      const source=prior(null,oldFlow,point),range=back[first(back,source)];
      return range && range[0]<=source ? range[2]+source-range[0] : source;
    }
    for (const p of pages) {
      const out=[];let changed=false;
      for (const [a,b] of p.figureSourceRanges||[[p.start,p.end]]) {
        let cursor=a;
        for(let i=first(forward,a);i<forward.length;i++) {
          const [from,end,to]=forward[i];if (from>=b) break;
          if (cursor<from) out.push([cursor,from]);
          const lo=Math.max(cursor,from),hi=Math.min(b,end);
          out.push([to+lo-from,to+hi-from]);cursor=hi;changed=true;
        }
        if (cursor<b) out.push([cursor,b]);
      }
      if (changed) p.figureSourceRanges=out;
    }
    return prior(pages,oldFlow,point);
  }

  // The saved edition predates binding these verified printed regions in BookMaker.
  // Leave the registered file untouched. The native figure pager uses these
  // same source rows, including their lengths, for captions and bookmarks.
  function restorePrintedRegions(book) {
    const rows=book.entries;
    const at=rows.findIndex(row=>row.id==='p00018-f001');
    const plate=rows[at],prefix=rows.slice(Math.max(0,at-6),at);
    const titles=['p00018-l001','p00018-l002','p00018-l003'];
    if (plate?.scan===18 && plate.sourceHeadingRows?.length===0 &&
        plate.sourceLayoutRows?.[0]?.id==='p00018-l004' && prefix.length===6 &&
        prefix.every((row,n)=>!row.manual && (n%2===0 ? row.kind==='break' :
          row.kind==='text' && row.type==='heading' && row.id===titles[(n-1)/2] &&
          row.sourceHeadingId===row.id && row.scan===18))) {
      plate.sourceHeadingRows=prefix;
      rows.splice(at-6,6);
    }

    const photo=rows.findIndex(row=>row.id==='p00031-f002');
    const label=rows[photo+1];
    if (photo>=0 && rows[photo].kind==='image' && label?.id==='p00031-l002' &&
        label.type==='body' && !label.manual && !rows[photo].sourceTableRows &&
        !book.sourceTableGroups.some(g=>g.rowIds.includes(label.id))) {
      book.sourceTableGroups.push({scan:31,figureId:rows[photo].id,rowIds:[label.id],role:'graphicText'});
    }

    const printedName=rows.find(row=>row.id==='p00041-l001');
    const upperPicture='p00041-f002';
    const country=book.sourceTableGroups.find(g=>g.scan===41 && g.figureId===upperPicture &&
      g.role==='runningHeading' && g.rowIds.length===1 && g.rowIds[0]==='p00041-l002');
    if (country && printedName?.type==='heading' && !printedName.manual &&
        printedName.sourceHeadingId===printedName.id &&
        !book.sourceTableGroups.some(g=>g.rowIds.includes(printedName.id))) {
      book.sourceTableGroups.push({scan:41,figureId:upperPicture,rowIds:[printedName.id],role:'graphicText'});
    }

    const illustration=rows.findIndex(row=>row.id==='p00031-f001');
    const left=rows[illustration-1],right=rows[illustration+1];
    if (illustration>=0 && rows[illustration].kind==='image' &&
        left?.id==='p00031-l022' && right?.id==='p00031-l031' &&
        left.type==='body' && right.type==='body' && !left.manual && !right.manual &&
        !rows[illustration].manual) {
      rows[illustration].deferUntilContinuation=true;
      right.printedFlow='wrap';
    }
  }

  // A wrap is an edge between two source rows. Once a row has moved to a
  // figure it can no longer continue into the next paragraph of live prose.
  function preserveSurvivingJoins(before,after) {
    function predecessors(rows) {
      const previous=new Map();
      let prior;
      for (const row of rows) {
        if (row.kind==='image' && row.deferUntilContinuation) continue;
        if (row.kind==='text') previous.set(row,prior);
        prior=row;
      }
      return previous;
    }
    const source=predecessors(before),display=predecessors(after);
    return after.map(row=>{
      if (!source.has(row) || source.get(row)===display.get(row)) return row;
      const first=row.blocks ? row.blocks.find(b=>b && typeof b.text==='string' && b.text.length) : row;
      if (first?.type!=='body' || (!first.joinPrevious && first.printedFlow!=='wrap')) return row;
      const block={...first,joinPrevious:false};
      if (block.printedFlow==='wrap') block.printedFlow='paragraph';
      return row.blocks ? {...row,blocks:row.blocks.map(b=>b===first?block:b)} : block;
    });
  }

  function deferInterruptedWraps(book) {
    const rows=book.entries;
    for (let i=0;i<rows.length;i++) {
      const right=rows[i];
      if (right.type!=='body' || right.printedFlow!=='wrap' || right.manual || !right.sourceRef) continue;
      let j=i-1;
      while (j>=0 && rows[j].kind==='image' && !rows[j].manual) j--;
      const left=rows[j];
      if (j===i-1 || left?.type!=='body' || left.manual || !left.joinPrevious ||
          !left.sourceRef || left.scan!==right.scan || left.sourceRef[0]!==right.scan ||
          right.sourceRef[0]!==right.scan || left.sourceRef[1]+1!==right.sourceRef[1] ||
          left.order+1!==right.order) continue;
      // The export moved the initial cross-scan continuation before its figures.
      // The second source row retains its verified wrap to that initial row.
      for (let k=j+1;k<i;k++) rows[k].deferUntilContinuation=true;
    }
  }

  function updateRegisteredWordBreaks(engine) {
    const column='if (!protectedBoundary(units, i, true, ruby)) ends.push(i);';
    const empty='if (!end && emptyPage) {';
    if (!engine.includes('const bookmakerHistoryTextPager=(function createHistoryPager(') ||
        !engine.includes(column) || !engine.includes(empty)) return engine;
    return engine.replace(column,String.raw`const afterSeparator = units[i-1]==='・' && /[\p{Script=Katakana}ー]/u.test(units[i-2]||'') &&
            /\p{Script=Katakana}/u.test(units[i]) && !/^[ァィゥェォッャュョヮヵヶㇰ-ㇿ]/u.test(units[i]);
          if (!protectedBoundary(units, i, !afterSeparator, ruby)) ends.push(i);`).replace(empty,empty+`
        const stops = wordEnds(units, ruby);
        for (let i = stops.length - 1; i >= 0 && stops[i] > off; i--) {
          const count = stops[i] - off;
          if (count <= maximum) return count;
        }`);
  }

  function updateRegisteredGeometry(markup,sha256) {
    if (sha256!=='a239843f0a42b4bccccf6b83c54e3da37f5219626fb2be0479e047a0a0a858bb') return markup;
    const tables='const bookmakerNativeTables=(function bindSourceTables(book, groups) {';
    const bind='book.entries=original.flatMap(r=>replace.has(r)?[replace.get(r)]:consumed.has(r)?[]:[r]);';
    const installed='const preserveSurvivingJoins=';
    const begin=markup.lastIndexOf(tables);
    if (begin<0 || markup.includes(installed) || !markup.includes(bind,begin)) return markup;
    let suffix=markup.slice(begin).replace(bind,bind+'\n      book.entries=preserveSurvivingJoins(original,book.entries);');
    const headingRole="['captionFragmentDuplicate','artworkHeading'].includes(rowRoles.get(r.id)) ?";
    suffix=suffix.replace(headingRole,()=>headingRole.slice(0,-2)+
      " || (rowRoles.get(r.id)==='graphicText' && r.type==='heading') ?");
    const layout='\nwindow.BookLayout = (() => {';
    suffix=suffix.replace(layout,()=>'\n('+deferInterruptedWraps+')(window.READER_BOOK);'+layout);
    suffix=updateRegisteredWordBreaks(suffix);
    return markup.slice(0,begin)+installed+preserveSurvivingJoins+';\n('+
      restorePrintedRegions+')(window.READER_BOOK);\n'+suffix;
  }

  function apply(markup, sha256) {
    markup=updateRegisteredGeometry(markup,sha256);
    const lazy='const group = groups.find(g => g.end > point) || groups.at(-1);';
    const nativeTables=markup.includes('<meta name="bookmaker-native-tables" content="1">') &&
      markup.includes('const bookmakerNativeTablePages=') && markup.includes('const bookmakerNativeTables=');
    const nativeColumns=markup.includes('<meta name="bookmaker-native-columns" content="1">') &&
      markup.includes('const bookmakerNativeColumnPages=') && markup.includes('const bookmakerNativeColumns=');
    if ((nativeTables || nativeColumns) && markup.includes(lazy)) {
      const args='null,flow,blocks,figures,';
      const locate=nativeColumns ? 'bookmakerNativeColumnPages('+args+'bookmakerNativeColumns,point'+
        (nativeTables?',bookmakerNativeTablePages,bookmakerNativeTables':'')+')' :
        'bookmakerNativeTablePages('+args+'bookmakerNativeTables,point)';
      markup=markup.replace(lazy,'const lookup=shownPage ? point : '+locate+';\n' +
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
    init += '(' + splitContinuedLegends + ')(window.READER_BOOK);\n';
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
        // Physical regions in this signed edition. Each set of inclusive row-ID
        // ranges is a distinct panel associated with one image, or a standalone table.
        const regions = [
          [27,1,0,[2,9]],
          [32,1,0,[2,2,4,10]],
          [33,1,0,[3,10]],
          [36,1,0,[3,9]],
          [37,1,0,[5,11]],
          [38,1,0,[3,9]],
          [39,1,0,[13,20]],
          [39,1,1,[10,10]],
          [43,1,0,[6,10]],
          [44,1,0,[2,9]],
          [47,1,0,[2,9]],
          [48,1,0,[2,9]],
          [49,1,0,[2,9]],
          [52,1,0,[10,10]],
          [55,1,0,[2,9]],
          [57,1,0,[2,9]],
          [58,1,0,[2,9]],
          [58,1,0,[10,17]],
          [59,1,0,[1,8]],
          [61,1,0,[2,3]],
          [63,1,0,[2,9]],
          [64,1,0,[2,9]],
          [65,1,0,[2,9]],
          [66,1,0,[2,5,7,7]],
          [68,1,0,[21,28]],
          [70,1,0,[22,29]],
          [71,1,0,[2,4,7,7,9,9]],
          [71,1,0,[29,29]],
          [73,2,0,[5,5,7,7,9,10]],
          [77,1,0,[1,8]],
          [79,1,0,[1,8]],
          [86,1,0,[2,9]],
          [93,1,0,[2,9]],
          [95,1,0,[23,30]],
          [99,1,0,[2,8]],
          [102,1,0,[2,9]],
          [104,1,0,[2,9]],
          [107,1,0,[2,9]],
          [108,1,0,[1,8]],
          [113,1,0,[1,7]],
          [114,1,0,[24,31]],
          [119,1,0,[1,1,8,8]],
          [121,1,0,[2,9]],
          [121,1,0,[30,37]],
          [123,1,0,[2,9]],
          [125,1,0,[2,8]],
          [126,1,0,[2,10]],
          [129,1,0,[2,10]],
          [131,1,0,[1,8]],
          [134,1,0,[2,9]],
          [140,1,0,[2,10]],
          [142,1,0,[2,10]],
          [142,1,0,[11,19]],
          [143,1,0,[1,9]],
          [146,1,0,[2,10]],
          [148,1,0,[2,2]],
          [152,1,0,[2,10]],
          [155,2,0,[2,9]],
          [158,1,0,[2,3]],
          [158,1,0,[12,21]],
          [160,1,0,[4,10]],
          [161,1,0,[2,10]],
          [162,1,0,[10,10]],
          [162,1,0,[41,42]],
          [168,1,0,[23,31]],
          [174,1,0,[2,4]],
          [175,1,0,[2,6,10,10]],
          [177,1,0,[2,10]],
          [181,1,0,[2,10]],
          [182,1,0,[13,15,18,20]],
          [183,1,1,[1,1]],
          [185,1,0,[11,18]],
          [186,1,0,[2,10]],
          [187,1,0,[1,10]],
          [188,1,0,[2,10]],
          [188,1,0,[28,36]],
          [189,1,0,[1,9]],
          [190,1,0,[2,10]],
          [190,1,0,[33,41]],
          [194,1,0,[2,10]],
          [196,1,0,[2,2,4,4,10,10]],
          [196,1,0,[30,38]],
          [197,1,0,[26,34]],
          [198,1,0,[10,13,15,17]],
          [201,1,0,[1,9]],
          [205,1,0,[1,9]],
          [210,1,0,[2,10]],
          [211,1,0,[1,9]],
          [213,1,0,[1,9]],
          [213,1,0,[32,40]],
          [214,1,0,[2,10]],
          [217,1,0,[2,9]],
          [219,1,0,[1,14]],
          [220,1,0,[2,3]],
          [221,1,0,[1,9]],
          [221,1,0,[29,37]],
          [222,1,0,[35,38,41,43]],
          [223,1,0,[1,9]],
          [224,1,0,[2,10]],
          [225,1,0,[1,9]],
          [225,1,1,[10,10]],
          [230,1,0,[2,3,9,10]],
          [237,1,0,[2,2,9,10]],
          [242,1,0,[2,2]],
          [242,1,0,[33,39]],
          [246,1,0,[1,9]],
          [247,1,0,[1,9]],
          [248,1,0,[2,9]],
          [249,1,0,[1,9]],
          [251,1,0,[1,9]],
          [252,1,0,[2,10]],
          [262,1,0,[2,10]],
          [263,1,0,[2,9]],
          [264,1,0,[2,5,7,9]],
          [266,1,0,[2,5]],
          [266,1,0,[10,12,15,17]],
          [267,1,0,[1,1,3,5,8,9]],
          [268,1,0,[2,9]],
          [275,1,0,[1,8]],
          [277,1,0,[20,28]],
          [278,1,0,[22,22,28,30]],
          [279,1,0,[1,9]],
          [281,2,0,[11,18]],
          [283,1,0,[21,29]],
          [284,1,0,[2,2,9,9]],
          [289,1,0,[1,9]],
          [291,1,0,[10,10]],
          [296,1,0,[23,31]],
          [297,1,0,[1,9]],
          [298,1,0,[2,10]],
          [302,1,0,[23,23,27,31]],
          [306,1,0,[39,39]],
          [308,1,0,[23,30]],
          [310,1,0,[2,10]],
          [316,1,0,[1,8]],
          [319,1,0,[23,31]],
          [324,1,0,[9,11,14,16]],
          [325,1,0,[1,8]],
          [325,1,0,[9,16]],
          [326,1,0,[30,33,37,37]],
          [327,1,0,[1,8]],
          [338,1,0,[2,10]],
          [340,1,0,[2,9]],
          [341,1,0,[29,36]],
          [342,1,0,[2,10]],
          [344,1,0,[24,31]],
          [345,1,0,[1,8]],
          [347,1,0,[1,9]],
          [350,1,0,[2,9]],
          [355,1,0,[1,8]],
          [356,1,0,[6,12]],
          [356,1,0,[1,4]],
          [361,1,0,[31,39]],
          [364,2,0,[2,2]],
          [365,1,0,[1,9]],
          [375,1,0,[17,17]],
          [378,1,0,[31,39]],
          [379,1,0,[1,9]],
          [383,1,0,[1,8]],
          [384,1,0,[1,8]],
          [386,1,0,[1,8]],
          [389,1,0,[1,9]],
          [390,1,0,[1,9]],
          [391,1,0,[1,4,6,6,8,9]],
          [395,1,0,[1,8]],
          [397,1,0,[1,9]],
          [398,1,0,[1,10]],
          [399,1,0,[1,10]],
          [401,1,0,[1,3]],
          [404,1,0,[2,6]],
          [408,1,0,[1,1,3,3,9,9]],
          [412,1,0,[24,32]],
          [413,1,0,[22,31]],
          [417,1,0,[1,9]],
          [419,1,0,[1,1,8,9]],
          [422,1,0,[1,9]],
          [423,1,0,[1,11]],
          [424,1,0,[1,10]],
          [431,1,0,[1,3,5,6]],
          [433,1,0,[22,28]],
          [436,1,0,[1,7]],
          [437,1,0,[1,8]],
          [439,1,0,[23,30]],
          [440,1,0,[4,9]],
          [440,1,1,[1,3]],
          [444,1,0,[1,8]],
          [445,1,0,[1,7]],
          [447,1,0,[1,7]],
          [452,1,0,[1,10]],
          [453,1,0,[1,9]],
          [459,1,0,[1,8]],
          [467,1,0,[1,9]],
          [468,1,0,[1,10]],
          [469,1,0,[1,1]],
          [471,1,0,[27,36]],
          [472,2,1,[1,2]],
          [474,1,0,[1,9]],
          [480,1,0,[1,10]],
          [481,1,0,[1,9]],
          [483,1,0,[1,10]],
          [484,1,0,[2,2]],
          [486,1,0,[27,35]],
          [487,1,0,[1,10]],
          [488,2,0,[10,10]],
          [489,1,0,[1,9]],
          [490,2,0,[1,2,4,8]],
          [491,1,0,[20,27]],
          [492,1,0,[1,10]],
          [493,1,0,[21,29]],
          [494,1,0,[1,1,7,8]],
          [504,1,0,[7,9,12,12]],
          [506,1,0,[1,4,6,6]],
          [511,1,0,[1,8]],
          [515,1,0,[1,7]],
          [516,1,0,[1,8]],
          [517,1,0,[1,8]],
          [520,1,0,[1,1]],
          [521,1,0,[1,7]],
          [523,1,0,[1,8]],
          [529,1,0,[1,9]],
          [530,1,0,[1,9]],
          [531,1,0,[1,5]],
          [532,1,0,[1,4]],
          [532,1,0,[35,41]],
          [533,1,0,[1,7]],
          [534,1,0,[1,8]],
          [535,1,0,[1,8]],
          [536,1,0,[1,8]],
          [537,1,0,[1,8]],
          [540,1,0,[1,8]],
          [541,1,0,[1,8]],
          [542,1,0,[1,9]],
          [544,1,0,[1,7]],
          [545,1,0,[1,7]],
          [546,1,0,[1,4]],
          [25,0,0,[3,10]],
          [45,0,0,[3,10]],
          [101,0,0,[2,9]],
          [145,0,0,[2,10]],
          [148,0,0,[11,19]],
          [150,0,0,[2,7]],
          [151,0,0,[2,10]],
          [159,0,0,[2,10]],
          [165,0,0,[1,8]],
          [167,0,0,[2,10]],
          [169,0,0,[24,32]],
          [171,0,0,[1,9]],
          [172,0,0,[2,10]],
          [174,0,0,[11,19]],
          [176,0,0,[2,10]],
          [178,0,0,[24,32]],
          [179,0,0,[2,10]],
          [180,0,0,[23,31]],
          [183,0,0,[2,11]],
          [184,0,0,[2,9]],
          [189,0,0,[11,20]],
          [193,0,0,[2,10]],
          [195,0,0,[2,11]],
          [210,0,0,[31,39]],
          [212,0,0,[11,19]],
          [218,0,0,[2,10]],
          [220,0,0,[11,19]],
          [223,0,0,[11,19]],
          [226,0,0,[2,10]],
          [229,0,0,[2,11]],
          [231,0,0,[1,9]],
          [232,0,0,[2,10]],
          [233,0,0,[2,8]],
          [234,0,0,[2,10]],
          [236,0,0,[18,26]],
          [240,0,0,[2,10]],
          [249,0,0,[34,42]],
          [250,0,0,[24,32]],
          [251,0,0,[11,19]],
          [253,0,0,[2,10]],
          [254,0,0,[2,10]],
          [265,0,0,[1,8]],
          [279,0,0,[11,19]],
          [286,0,0,[11,19]],
          [292,0,0,[4,11]],
          [293,0,0,[21,29]],
          [295,0,0,[1,9]],
          [317,0,0,[1,8]],
          [320,0,0,[2,10]],
          [322,0,0,[2,8]],
          [329,0,0,[1,8]],
          [330,0,0,[1,8]],
          [332,0,0,[2,9]],
          [333,0,0,[1,8]],
          [335,0,0,[1,8]],
          [337,0,0,[28,36]],
          [348,0,0,[2,9]],
          [351,0,0,[22,29]],
          [353,0,0,[1,8]],
          [358,0,0,[26,34]],
          [360,0,0,[2,9]],
          [363,0,0,[1,8]],
          [366,0,0,[2,9]],
          [368,0,0,[2,9]],
          [373,0,0,[2,10]],
          [377,0,0,[1,8]],
          [381,0,0,[1,9]],
          [410,0,0,[1,9]],
          [418,0,0,[1,9]],
          [420,0,0,[1,9]],
          [421,0,0,[24,33]],
          [426,0,0,[29,37]],
          [432,0,0,[1,8]],
          [434,0,0,[1,8]],
          [435,0,0,[1,7]],
          [438,0,0,[1,7]],
          [442,0,0,[2,8]],
          [443,0,0,[1,7]],
          [446,0,0,[1,8]],
          [454,0,0,[1,8]],
          [457,0,0,[1,9]],
          [458,0,0,[1,6]],
          [460,0,0,[29,35]],
          [464,0,0,[1,7]],
          [473,0,0,[1,8]],
          [495,0,0,[1,8]],
          [499,0,0,[1,8]],
          [512,0,0,[1,8]],
          [522,0,0,[23,30]],
          [526,0,0,[1,7]],
          [538,0,0,[23,30]],
          [543,0,0,[1,7]],
          [23,1,5,[60,60],0],
          [371,1,5,[31,31],0],
          [25,2,3,[2,2]],
          [27,1,2,[1,1]],
          [27,1,3,[10,10]],
          [35,1,2,[9,9]],
          [37,1,3,[4,4]],
          [38,1,2,[1,1]],
          [39,1,2,[9,9]],
          [39,1,3,[11,11]],
          [39,1,3,[12,12]],
          [41,2,2,[2,2]],
          [44,1,2,[1,1]],
          [45,2,3,[1,1]],
          [47,1,2,[1,1]],
          [48,1,2,[1,1]],
          [49,1,2,[1,1]],
          [50,1,2,[1,1]],
          [52,1,2,[1,1]],
          [53,2,2,[30,30]],
          [54,2,2,[1,1]],
          [55,1,2,[1,1]],
          [57,1,2,[1,1]],
          [58,1,2,[1,1]],
          [60,2,2,[1,1]],
          [61,1,2,[1,1]],
          [62,1,2,[1,1]],
          [63,1,2,[1,1]],
          [64,1,2,[1,1]],
          [65,1,2,[1,1]],
          [66,1,2,[1,1]],
          [71,1,2,[1,1]],
          [72,1,2,[1,1]],
          [73,2,2,[2,2]],
          [74,2,2,[1,1]],
          [75,1,2,[1,1]],
          [76,2,2,[20,20]],
          [78,2,2,[1,1]],
          [81,2,2,[1,1]],
          [82,2,2,[1,1]],
          [84,1,2,[1,1]],
          [84,2,2,[29,29]],
          [86,1,2,[1,1]],
          [88,1,2,[1,1]],
          [89,1,2,[1,1]],
          [92,1,2,[1,1]],
          [93,1,2,[1,1]],
          [96,1,2,[1,1]],
          [97,1,2,[1,1]],
          [99,1,2,[1,1]],
          [100,1,2,[1,1]],
          [102,1,2,[1,1]],
          [103,2,2,[1,1]],
          [104,1,2,[1,1]],
          [105,1,2,[1,1]],
          [107,1,2,[1,1]],
          [110,1,2,[1,1]],
          [115,2,2,[1,1]],
          [118,1,2,[1,1]],
          [120,1,2,[1,1]],
          [121,1,2,[1,1]],
          [123,1,2,[1,1]],
          [124,1,2,[1,1]],
          [125,1,2,[1,1]],
          [126,1,2,[1,1]],
          [128,1,2,[1,1]],
          [129,1,2,[1,1]],
          [130,1,2,[1,1]],
          [132,1,2,[1,1]],
          [134,1,2,[1,1]],
          [136,1,2,[1,1]],
          [142,1,2,[1,1]],
          [146,1,2,[1,1]],
          [148,1,2,[1,1]],
          [152,1,2,[1,1]],
          [153,1,2,[1,1]],
          [154,1,2,[1,1]],
          [155,2,2,[1,1]],
          [156,1,2,[1,1]],
          [158,1,2,[1,1]],
          [160,1,2,[1,1]],
          [161,1,2,[1,1]],
          [166,1,2,[1,1]],
          [174,1,2,[1,1]],
          [175,1,2,[1,1]],
          [181,1,2,[1,1]],
          [182,1,2,[1,1]],
          [185,1,2,[10,10]],
          [188,1,2,[1,1]],
          [188,1,2,[27,27]],
          [190,1,2,[1,1]],
          [192,1,2,[1,1]],
          [194,1,2,[1,1]],
          [196,1,2,[1,1]],
          [198,1,2,[1,1]],
          [200,2,2,[1,1]],
          [202,1,2,[1,1]],
          [206,1,2,[1,1]],
          [210,1,2,[1,1]],
          [212,1,2,[1,1]],
          [214,1,2,[1,1]],
          [215,1,2,[1,1]],
          [216,1,2,[1,1]],
          [220,1,2,[1,1]],
          [222,1,2,[1,1]],
          [222,1,2,[34,34]],
          [224,1,2,[1,1]],
          [230,1,2,[1,1]],
          [237,1,2,[1,1]],
          [238,1,2,[1,1]],
          [242,1,2,[1,1]],
          [244,2,2,[1,1]],
          [248,1,2,[1,1]],
          [250,1,2,[1,1]],
          [252,1,2,[1,1]],
          [258,2,3,[2,2]],
          [258,2,2,[3,3]],
          [262,1,2,[1,1]],
          [263,1,2,[1,1]],
          [264,1,2,[1,1]],
          [266,1,2,[1,1]],
          [268,1,2,[1,1]],
          [269,1,2,[1,1]],
          [272,2,2,[22,22]],
          [274,1,2,[1,1]],
          [276,1,2,[1,1]],
          [280,3,2,[1,1]],
          [282,1,2,[1,1]],
          [283,1,2,[20,20]],
          [284,1,2,[1,1]],
          [286,1,2,[1,1]],
          [288,1,2,[1,1]],
          [290,1,2,[1,1]],
          [294,1,2,[1,1]],
          [298,1,2,[1,1]],
          [300,1,2,[1,1]],
          [304,1,2,[1,1]],
          [306,1,2,[1,1]],
          [306,1,2,[30,30]],
          [310,1,2,[1,1]],
          [327,1,2,[67,67]],
          [334,1,2,[1,1]],
          [338,1,2,[1,1]],
          [340,1,2,[1,1]],
          [341,2,2,[59,59]],
          [342,1,2,[1,1]],
          [343,2,3,[1,1]],
          [347,1,2,[62,62]],
          [350,1,2,[1,1]],
          [356,1,2,[5,5]],
          [364,2,2,[1,1]],
          [372,2,3,[1,1]],
          [375,2,2,[61,61]],
          [378,1,2,[30,30]],
          [379,1,2,[50,50]],
          [381,1,2,[58,58]],
          [395,1,2,[54,54]],
          [399,1,2,[61,61]],
          [400,2,2,[24,24]],
          [403,1,2,[56,56]],
          [421,1,2,[63,63]],
          [441,1,3,[1,1]],
          [456,1,3,[10,10]],
          [456,1,3,[11,11]],
          [462,1,2,[27,27]],
          [467,1,2,[52,52]],
          [499,1,2,[53,53]],
          [511,1,2,[57,57]],
          [513,1,2,[42,42]],
          [531,2,2,[54,54]],
          [541,1,2,[52,52]],
          [543,1,2,[52,52]],
          [25,2,2,[1,1]],
          [37,1,2,[3,3]],
          [37,1,4,[1,2]]
        ];
        const groups=regions.map(([scan,image,role,ranges,caption])=>{
          const prefix='p'+String(scan).padStart(5,'0')+'-',rowIds=[];
          for(let i=0;i<ranges.length;i+=2) for(let n=ranges[i];n<=ranges[i+1];n++){
            rowIds.push(prefix+'l'+String(n).padStart(3,'0'));
          }
          return {scan,figureId:image ? prefix+'f'+String(image).padStart(3,'0') : null,
            independent:!image,role:['table','caption','runningHeading','figureHeading','graphicText','captionDuplicate'][role],
            ...(role===5 ? {captionIndex:caption} : {}),rowIds};
        });
        const columnOrders = [
          {"scan":23,"rowIds":["p00023-l001","p00023-l002","p00023-l003","p00023-l004","p00023-l005","p00023-l006","p00023-l007","p00023-l008","p00023-l009","p00023-l010","p00023-l011","p00023-l012"],"after":"p00023-l058","joins":[["p00023-l058","p00023-l001"],["p00022-l056","p00023-l013"]]},
          {"scan":451,"rowIds":["p00451-l001","p00451-l002","p00451-l003","p00451-l004","p00451-l005","p00451-l006","p00451-l007","p00451-l008","p00451-l009","p00451-l010","p00451-l011","p00451-l012","p00451-l013","p00451-l014","p00451-l015","p00451-l016","p00451-l017"],"after":"p00451-l060","joins":[["p00451-l060","p00451-l001"]],"artJoins":[{"prior":"p00450-l036","row":"p00451-l018","figures":["p00450-f001","p00450-f002"]}]},
          {"scan":86,"figureId":"p00086-f001","before":"p00087-l002"},
          {"scan":113,"figureId":"p00113-f001","before":"p00114-l001"},
          {"scan":140,"figureId":"p00140-f001","before":"p00141-l001"},
          {"scan":168,"figureId":"p00168-f001","before":"p00169-l001"},
          {"scan":188,"figureId":"p00188-f001","before":"p00189-l001"},
          {"scan":238,"figureId":"p00238-f002","before":"p00239-l002"},
          {"scan":256,"figureId":"p00256-f001","before":"p00257-l001","joins":[["p00257-l001","p00257-l002"]]},
          {"scan":271,"figureId":"p00271-f001","before":"p00272-l002"},
          {"scan":353,"figureId":"p00353-f001","before":"p00354-l009"},
          {"scan":370,"figureId":"p00370-f002","before":"p00371-l001","joins":[["p00371-l001","p00371-l002"]]},
          {"scan":390,"figureId":"p00390-f001","before":"p00391-l001"},
          {"scan":392,"figureId":"p00392-f002","before":"p00393-l001","joins":[["p00393-l001","p00393-l002"]]},
          {"scan":402,"figureId":"p00402-f002","before":"p00403-l001","joins":[["p00403-l001","p00403-l002"]]},
          {"scan":424,"figureId":"p00424-f001","before":"p00425-l019"},
          {"scan":428,"figureId":"p00428-f002","before":"p00429-l001"},
          {"scan":428,"figureId":"p00428-f001","before":"p00429-l001"},
          {"scan":471,"figureId":"p00471-f001","before":"p00472-l001"}
        ];
        init += 'const bookmakerTables=('+bindSourceTables+')(window.READER_BOOK,'+JSON.stringify(groups)+');\n' +
          'const bookmakerTablePositions=('+locateTablePages+');\n' +
          'const bookmakerColumns=('+bindPrintedColumns+')(window.READER_BOOK,'+JSON.stringify(columnOrders)+');\n' +
          'for(const id of bookmakerColumns?.deferred||[])bookmakerLegacyText.deferred.add(id);\n' +
          'const bookmakerColumnPositions=('+locateColumnPages+');\n';
        reader=reader.replace('for (const cap of row.captionRows || [])',
          'for (const cap of row.sourceTableRows || row.captionRows || [])');
        reader=reader.replace(remap,'releaseDeferred();flush();return bookmakerColumnPositions(bookmakerDeferredPositions(out,' +
          'typeof items==="undefined"?flow:items,blocks,figures,bookmakerLegacyText.deferred),flow,blocks,figures,bookmakerColumns,undefined,bookmakerTablePositions,bookmakerTables);');
        reader=reader.replace(lazy,'const lookup=shownPage ? point : bookmakerColumnPositions(null,flow,blocks,figures,bookmakerColumns,point,bookmakerTablePositions,bookmakerTables);\n' +
          lazy.replace('g.end > point','g.end > lookup'));
      }
      reader = reader.replace(heading, heading + '\n      if(!row.manual && !row.manualHeadingSize && !row.printedRunningHeading)el.dataset.templateHeadingSize="true";\n      if(row.printedRunningHeading){el.dataset.printedRunningHeading="true";el.setAttribute("role","note");el.setAttribute("aria-label","原本の柱");}\n      bookmakerLegacyText.correctHeading(row, p);')
        .replace(paragraph, paragraph + "\n      if (bookmakerLegacyText.unindented.has(row)) el.classList.add('continued');")
        .replaceAll(join, 'sourceJoined:!bookmakerLegacyText.separate.has(b)&&(b.joinPrevious===true||bookmakerLegacyText.continuations.has(b))');
      reader = applySourcePositions(reader);
    }
    return markup.slice(0,start) + init + reader.replace(signature, signature +
      '\n    if (!paintSheetCaption(el, figure, start, text, write, paintNativeCaption))' +
      ' paintNativeCaption(el, figure, start, text, write);\n  }\n  ' +
      signature.replace('function caption(', 'function paintNativeCaption('));
  }

  const api = {apply, locateDeferredPages, bindSourceTables, locateTablePages, splitContinuedLegends, bindPrintedColumns, locateColumnPages};
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BookmakerFigures = api;
})(typeof window === 'object' ? window : null);
