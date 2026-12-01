'use strict';

// Geometry of the BookMaker contents DOM in the same Chromium used by the reader CI job.
const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawn} = require('node:child_process');
const http = require('node:http');
const {once} = require('node:events');
const root = path.resolve(__dirname, '..');
const asset = filename => fs.readFileSync(path.join(root, filename), 'utf8');

// These legacy declarations caused the paragraph to override the flex row
// and left the folio horizontal. Keep them in the fixture to exercise the cascade.
const embeddedRules = `
.text-flow .paragraph.book-paragraph{display:block!important}
.text-flow .printed-contents{display:flex!important;align-items:center;inline-size:100%;block-size:1.75em;white-space:nowrap!important}
.printed-number{flex:none;writing-mode:horizontal-tb;font-size:.82em}
.printed-label{white-space:nowrap;max-inline-size:calc(100% - 2.5em)}
.printed-leader{flex:1;margin-inline:.35em}`;
const entries = [
  ['風の庭', '七'],
  ['夏の終わりに小さな船が港を出て遠い島を訪ねるまで', '一二三'],
  ['朝の鐘', '二〇一']
];

function checkColumns() {
  function check(ok, message) { if (!ok) throw Error(message); }
  function glyphs(el) {
    const text = el.firstChild;
    return Array.from(el.textContent, (_,i) => {
      const range = document.createRange();
      range.setStart(text, i); range.setEnd(text, i + 1);
      return range.getBoundingClientRect();
    });
  }
  const flow = document.querySelector('#text-flow');
  const rows = [...flow.querySelectorAll('[role=link]')];
  const center = r => (r.left + r.right) / 2;
  const close = (a,b) => Math.abs(a-b) <= 2;
  for (const height of [360, 172]) {
    flow.style.height = height + 'px';
    const sheet = flow.getBoundingClientRect();
    let bottom, previous;
    for (const row of rows) {
      const [label, leader, num] = row.children;
      const r = row.getBoundingClientRect(), a = label.getBoundingClientRect();
      const b = leader.getBoundingClientRect(), c = num.getBoundingClientRect();
      check(getComputedStyle(row).display === 'flex', 'paragraph overrides the flex row');
      check(getComputedStyle(num).writingMode === 'vertical-rl', 'page number is horizontal');
      check(getComputedStyle(num).textOrientation === 'upright', 'page digits are rotated');
      check(b.height > 0 && b.top >= a.bottom-1 && c.top >= b.bottom-1, 'label, leader and folio overlap');
      check(close(center(a),center(c)), 'folio is off the axis of its title');
      check(bottom === undefined || close(c.bottom, bottom), 'number ends at a different height');
      check(!previous || r.right <= previous.left+1, 'neighboring rows overlap');
      const chars = glyphs(num);
      for (let i = 0; i < chars.length; i++) {
        check(close(center(chars[0]),center(chars[i])), 'digits spill into another column');
        check(i === 0 || chars[i].top >= chars[i-1].bottom-1, 'folio glyphs overlap');
      }
      for (const glyph of [...glyphs(label), ...chars]) {
        check(glyph.left >= sheet.left-1 && glyph.right <= sheet.right+1 &&
          glyph.top >= sheet.top-1 && glyph.bottom <= sheet.bottom+1, 'glyph clipped by sheet');
        check(glyph.left >= r.left-1 && glyph.right <= r.right+1, 'glyph exceeds its own row');
      }
      // A tap on the label or the folio must reach this destination even on a wrapped title.
      for (const glyph of [glyphs(label)[0], chars.at(-1)]) {
        const target = document.elementFromPoint(center(glyph), (glyph.top + glyph.bottom) / 2);
        check(target?.closest('[role=link]') === row, 'tap falls outside its own row');
        target.click();
        check(location.hash === row.hash, 'tap opens the wrong destination');
      }
      bottom = c.bottom;
      previous = r;
    }
    if (height === 172) {
      const xs = glyphs(rows[1].firstElementChild).map(center);
      check(Math.max(...xs)-Math.min(...xs) > 10, 'narrow fixture never wrapped its long title');
    }
  }
}

const html = `<!doctype html><meta charset="utf-8"><style>
${asset('templates/reader/v2/standard.css')}
${asset('templates/reader/v2/novel.css')}
${embeddedRules}
${asset('reader/library/bookmaker-contents.css')}
#text-flow{width:350px; margin:0; font-size:20px}
</style><body class="novel-reading"><div class="text-flow" id="text-flow">
${entries.map(([label,num],i) => `<a class="paragraph novel-paragraph novel-narration book-paragraph contents-row printed-contents" role="link" href="#entry-${i}"><span class="printed-label">${label}</span><span class="printed-leader" aria-hidden="true"></span><span class="printed-number">${num}</span></a>`).join('')}
</div><script>
let result = 'OK';
try { (${checkColumns})(); } catch(error) { result = error.message; }
fetch('/result', {method:'POST', body:result});
</script>`;
async function run() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bookmaker-contents-'));
  const browser = process.env.CHROME_BIN || process.env.CHROME_PATH ||
    ['/usr/bin/google-chrome','/usr/bin/chromium'].find(fs.existsSync);
  assert.ok(browser, 'Chrome or Chromium is required');
  let finish;
  const outcome = new Promise(resolve => { finish = resolve; });
  const server = http.createServer(async(req,res) => {
    if (req.url === '/result' && req.method === 'POST') {
      let body = '';
      for await (const chunk of req) body += chunk;
      res.writeHead(204).end(); finish(body);
    } else {
      res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'}).end(html);
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const child = spawn(browser, ['--headless=new','--no-sandbox','--disable-dev-shm-usage',
    '--disable-background-networking','--user-data-dir='+profile, 'http://127.0.0.1:'+server.address().port],
    {stdio:['ignore','ignore','pipe']});
  let diagnostics = '';
  child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-1200); });
  const ended = once(child, 'close');
  const timeout = setTimeout(() => finish('Chromium timed out: ' + diagnostics), 30000);
  try {
    const result = await Promise.race([outcome, ended.then(() => 'Chromium closed early: ' + diagnostics)]);
    assert.equal(result, 'OK', result);
  } finally {
    clearTimeout(timeout);
    child.kill();
    await ended.catch(() => {});
    server.closeAllConnections();
    server.close();
    fs.rmSync(profile, {recursive:true, force:true});
  }
}
test('Chromium lays out and hit-tests the contents at two sheet heights', run);
