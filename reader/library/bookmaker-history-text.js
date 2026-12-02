// Body typesetting for BookMaker's World History profile. The WH1 11–30
// reference is expressed here in source grapheme coordinates so original
// comparisons, ruby ranges and saved positions can still use BookMaker IDs.
(function (root) {
  'use strict';

  function apply(markup) {
    const engine = markup.lastIndexOf('/* WH1-based standard reader v2');
    const layout = markup.lastIndexOf('\nwindow.BookLayout = (() => {', engine);
    if (engine < 0 || layout < 0) return markup;
    const heading = '      el.dataset.headingLevel = row.level;';
    const size = "\n      if (row.manualHeadingSize === true || row.manual === true) el.dataset.manualHeadingSize = 'true'; else if (row.printedHeadingStyle === 'ordinary' || row.printedFlow === 'heading-size' || row.printedFlow === 'heading') el.dataset.templateHeadingSize = 'true';";
    const partNode = "const el=document.createElement(p.type==='heading'?'h2':'span');";
    const write = 'if(!window.BookLayout.decorate(el,p,setVerticalText))setVerticalText(el,p.text,p);return el;';
    const normalize = 'const display=verticalReaderSymbols.displayText(block.text);';
    const fits = 'function fitsInk(el){';
    const start = 'function paginateBlocks(group,start){';
    const end = '\nfunction captionFits(';
    const marker = 'const bookmakerHistoryTextPager=';
    const before = markup.slice(layout, engine);
    let source = markup.slice(engine);
    const a = source.indexOf(start), b = source.indexOf(end,a);
    const args = 'joinLogicalContinuations,textPart,fitsParts,writePrintedRuby,split';
    const runtime = marker + '(' + createHistoryPager + ')(' + args +
      ',verticalReaderSymbols,typeof protectedPageBoundary==="function"?protectedPageBoundary:null);\n';
    if (source.includes(marker)) {
      const at = source.indexOf(marker + '(function createHistoryPager(');
      const nativePager = 'function paginateBlocks(group,start){return bookmakerHistoryTextPager.paginate(group,start);}';
      if (at < 0 || a <= at || !source.startsWith(nativePager,a) ||
          !source.slice(at,a).endsWith(')(' + args + ');\n')) return markup;
      return markup.slice(0,engine) + source.slice(0,at) + runtime + source.slice(a);
    }
    if (a < 0 || b <= a || !before.includes(heading) ||
        ![partNode,write,normalize,fits].every(h=>source.indexOf(h)>=0 && source.indexOf(h)===source.lastIndexOf(h)) ||
        !source.slice(a,b).includes('group=joinLogicalContinuations(group);')) return markup;
    source = source.slice(0,a) + runtime + 'function paginateBlocks(group,start){return bookmakerHistoryTextPager.paginate(group,start);}' + source.slice(b);
    source = source.replace(partNode, "const el=document.createElement(p.type==='heading'?'h2':'p');")
      .replace(write, 'if(!window.BookLayout.decorate(el,p,setVerticalText))bookmakerHistoryTextPager.write(el,p);return el;')
      .replace(normalize, 'const display=block.text;')
      .replace(fits, fits + '\n if(el===measureText&&!el.querySelector("ruby,.printed-contents"))return el.scrollWidth<=el.clientWidth+1.5&&el.scrollHeight<=el.clientHeight+1.5;');
    return markup.slice(0,layout) + before.replace(heading,heading+size) + source;
  }

  function createHistoryPager(joinBlocks, textPart, fits, writeRuby, split, symbols, protectedBoundary) {
    function write(el, part) {
      const text = part.displayText ?? part.text;
      const before = part.before || '', after = part.after || '';
      const context = before + text + after;
      // Decide on the full run, even when a ruby base or a page cuts through a numeric token.
      function appendRun(target, value, start) {
        let from = 0;
        for (const digit of value.matchAll(/[0-9]/g)) {
          if (!symbols.standaloneDigitAt(context,before.length + start + digit.index)) continue;
          if (from < digit.index) target.append(document.createTextNode(value.slice(from,digit.index)));
          const span = document.createElement('span');
          span.style.textOrientation = 'upright';
          span.style.textCombineUpright = 'all';
          span.style.webkitTextCombine = 'horizontal';
          span.textContent = digit[0];
          target.append(span);
          from = digit.index + 1;
        }
        if (from < value.length) target.append(document.createTextNode(value.slice(from)));
      }
      if (!part.ruby?.length) {
        if (!/[0-9]/.test(text)) { el.textContent = text; return; }
        el.replaceChildren();
        appendRun(el,text,0);
        return;
      }
      const offsets = [0];
      for (const unit of split(text)) offsets.push(offsets[offsets.length - 1] + unit.length);
      writeRuby(el,part.ruby,offsets.length - 1,(target,lo,hi) =>
        appendRun(target,text.slice(offsets[lo],offsets[hi]),offsets[lo]));
    }

    // The punctuation and numeric boundary rules come from the registered
    // WH1 11–30 reader. Its offsets refer to JS string (UTF-16) positions.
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

    function choose(units, off, maximum, ruby, emptyPage) {
      const raw = units.slice(off);
      const text = raw.join('');
      const max = raw.slice(0, maximum).join('').length;
      const allowance = max > 12 ? Math.min(3, Math.floor(max * .03)) : 0;
      const limit = keepPunctuationWithPrevious(text, Math.max(1, max - allowance), max);
      let end = 0, chars = 0;
      while (end < maximum && chars + raw[end].length <= limit) chars += raw[end++].length;
      const crossing = ruby?.find(r => r.start < off + end && off + end < r.end);
      if (crossing) end = crossing.start - off;
      if (!protectedBoundary) return end;
      // Keep the existing punctuation preference, then use the same full-run
      // word/kinsoku test as the reference template, including across page turns.
      while (end > 0 && protectedBoundary(units,off + end,true,ruby)) end--;
      if (!end && emptyPage) {
        // A word longer than a screen still advances by a measured, ruby-safe run.
        end = maximum;
        while (end > 0 && protectedBoundary(units,off + end,false,ruby)) end--;
      }
      return end;
    }

    function paginate(group, start) {
      const pages = [];
      let parts = [], at = start, first = start;
      function flush() {
        if (!parts.length) return;
        pages.push({kind:'text',parts,start:first,end:at,scan:parts[0].scan});
        parts = []; first = at;
      }
      for (const block of joinBlocks(group)) {
        let off = 0;
        while (off < block.units.length) {
          const remain = block.units.length - off;
          const entire = textPart(block, off, remain);
          if (fits(parts, entire)) {
            parts.push(entire); at += remain;
            break;
          }
          let lo = 0, hi = remain;
          while (lo < hi) {
            const mid = Math.ceil((lo + hi) / 2);
            if (fits(parts, textPart(block, off, mid))) lo = mid;
            else hi = mid - 1;
          }
          const length = block.units.slice(off, off + lo).join('').length;
          if (parts.length && (length < 6 || block.type === 'heading')) { flush(); continue; }
          let cut = choose(block.units, off, lo, block.ruby, parts.length === 0);
          if (!cut && parts.length) { flush(); continue; }
          if (!cut) {
            const initialRuby = block.ruby?.find(r=>r.start<=off && off<r.end);
            cut = initialRuby ? initialRuby.end - off : 1;
            if (!fits([], textPart(block, off, cut))) throw Error('文字サイズに対して本文領域が不足しています');
          }
          const printed = textPart(block, off, cut);
          parts.push(printed); at += cut; off += cut; flush();
        }
      }
      flush(); return pages;
    }
    return {paginate,write};
  }
  const api = {apply};
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BookmakerHistoryText = api;
})(typeof window === 'object' ? window : null);
