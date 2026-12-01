'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const {once} = require('node:events');
const {spawn, execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');

const root = path.resolve(__dirname, '..');
const bookId = 'book-browser-fixture';
const original = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAADAAQDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABgf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCLAGVxf//Z';
const crop = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR42mNkYPjPwMAAAAQKAQF3emGmAAAAAElFTkSuQmCC';
const model = {
  originals: [{scan:1, src:'data:image/jpeg;base64,' + original}],
  entries: [{kind:'text', text:'図版のテスト'}, {kind:'image', src:'data:image/png;base64,' + crop}]
};
const markup = `<!doctype html><meta charset="utf-8"><title>Synthetic book</title>
<!--${'content '.repeat(1000)}-->
<script type="application/json" id="bookdata">${JSON.stringify(model)}</script>
<p id="text"></p><img id="figure"><button id="show-original">原本</button><img id="scan">
<script>
const data=JSON.parse(document.getElementById('bookdata').textContent);
document.getElementById('text').textContent=data.entries[0].text;
document.getElementById('figure').src=data.entries[1].src;
document.getElementById('show-original').onclick=()=>document.getElementById('scan').src=data.originals[0].src;
</script>`;

function archive(expectedHash) {
  const manifest = {schema:1, bookId, title:'ブラウザ検査', range:[1,1], template_profile:'novel',
    originalImageHandling:'blob-v1', format:'standalone-reader-html-v1', entry:'reader.html', sha256:expectedHash};
  const script = [
    'import io,json,sys,zipfile',
    'files=json.load(sys.stdin); output=io.BytesIO()',
    'with zipfile.ZipFile(output,"w",compression=zipfile.ZIP_DEFLATED) as z:',
    ' for path, contents in files.items(): z.writestr(path,contents.encode("utf8"))',
    'sys.stdout.buffer.write(output.getvalue())'
  ].join('\n');
  return execFileSync('python3',['-c', script], {input:JSON.stringify({'reader.html':markup, 'manifest.json':JSON.stringify(manifest)})});
}

// This function runs in a same-origin page outside the reader's service worker scope.
async function browserChecks(id) {
  const frame = document.querySelector('iframe');
  function check(ok, message) { if (!ok) throw Error(message); }
  async function until(f, description) {
    const end = Date.now() + 10000;
    while (Date.now() < end) {
      const value = f();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    throw Error('Timed out: ' + description + ' — ' + (frame.contentDocument.querySelector('#hint')?.textContent || ''));
  }
  async function openDB(name, setup) {
    return new Promise((resolve,reject) => {
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => setup?.(req.result);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function seed(url) {
    // Stand in for the result of the Drive admission tests. Use the real saved-book
    // record and chunks, so pageshow, findBlob and loadBook run without test hooks.
    const blob = await (await fetch(url)).blob();
    const db = await openDB('private-bookshelf-v1', conn => {
      conn.createObjectStore('books'); conn.createObjectStore('chunks');
    });
    try {
      const tx = db.transaction(['books','chunks'],'readwrite');
      tx.objectStore('books').put({id, generation:'saved', registrationRoot:'a'.repeat(64), count:1, size:blob.size}, id);
      tx.objectStore('chunks').put(blob, id+'|saved|000000');
      await new Promise((resolve,reject) => { tx.oncomplete = resolve; tx.onabort = () => reject(tx.error); });
    } finally { db.close(); }
  }
  async function readyEdition() {
    const db = await openDB('private-bookshelf-large-reader-v1');
    try {
      const req = db.transaction('books').objectStore('books').get(id);
      return await new Promise((resolve,reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    } finally { db.close(); }
  }
  async function navigate() {
    frame.src = 'about:blank';
    await until(() => frame.contentWindow.location.href === 'about:blank' && !frame.contentDocument.querySelector('script'), 'blank navigation');
    frame.src = '/reader/library/read.html?id=' + id;
  }
  async function viewImages(route) {
    await until(() => frame.contentDocument.querySelector('#text')?.textContent === '図版のテスト', 'saved book text');
    const doc = frame.contentDocument;
    doc.getElementById('show-original').click();
    const figure = doc.getElementById('figure'), scan = doc.getElementById('scan');
    await Promise.all([figure.decode(), scan.decode()]);
    check(figure.src.startsWith(route) && scan.src.startsWith(route), 'image source route: ' + figure.src);
    check(figure.naturalWidth === 2 && figure.naturalHeight === 1, 'cropped figure dimensions');
    check(scan.naturalWidth === 4 && scan.naturalHeight === 3, 'full scan dimensions');
    const pixel = doc.createElement('canvas').getContext('2d');
    pixel.drawImage(figure,0,0);
    const blue = pixel.getImageData(0,0,1,1).data;
    pixel.drawImage(scan,0,0);
    const red = pixel.getImageData(0,0,1,1).data;
    check(blue[2] === 255 && blue[0] === 0 && red[0] >= 250 && red[2] < 5, 'full scan and crop pixels');
  }

  await seed('/good.zip');
  await navigate();
  // HTTP localhost does not auto-register the HTTPS-only shelf worker on this first visit.
  await viewImages('blob:');
  const before = await readyEdition();
  check(before.ready.count === 2, 'both images must be stored before the reader is shown');

  const registration = await navigator.serviceWorker.register('/reader/library/sw.js', {scope:'/reader/library/'});
  await until(() => registration.active?.state === 'activated', 'current shelf worker activation');
  await fetch('/offline', {method:'POST'});
  await navigate();
  await viewImages(location.origin + '/reader/library/__local_reader_images__/');
  const after = await readyEdition();
  check(before.ready.generation === after.ready.generation, 'saved book was extracted again on offline reopen');

  await seed('/bad.zip');
  await navigate();
  await until(() => frame.contentDocument.querySelector('#hint')?.textContent.includes('本文ファイルが一致しません'), 'bad edition SHA rejection');
  check(!frame.contentDocument.querySelector('#text') && !frame.contentDocument.querySelector('#setup').hidden,
    'failed edition must leave the importer visible');
  const failed = await readyEdition();
  check(!failed.stage && failed.ready.generation === before.ready.generation, 'failed preparation replaced the saved edition');
  await seed('/good.zip');
  await navigate();
  await viewImages(location.origin + '/reader/library/__local_reader_images__/');
}

test('Chromium opens a registered large standalone book with local scans and crops, reopens offline, and rejects a bad edition', async () => {
  const browser = process.env.CHROME_BIN || process.env.CHROME_PATH ||
    ['/usr/bin/google-chrome','/usr/bin/chromium'].find(fs.existsSync);
  assert.ok(browser, 'Chrome or Chromium is required');
  const files = {'/good.zip':archive(createHash('sha256').update(markup).digest('hex')), '/bad.zip':archive('0'.repeat(64))};
  const aliases = {'read-wh1-v9.html':'library/read.html', 'wh1-pager-v9.js':'wh1/all/wh1-exact-pagination.js',
    'wh1-figure-viewport-v9.js':'wh1/all/wh1-figure-viewport-v9.js','wh1-display-check-v9.js':'wh1/all/wh1-display-check-v9.js'};
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'large-shelf-browser-'));
  let complete, offline = false, networkImages = 0;
  const result = new Promise(resolve => { complete = resolve; });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url,'http://localhost');
    if (url.pathname === '/') {
      res.setHeader('Content-Type','text/html; charset=utf-8');
      res.end(`<iframe></iframe><script>(${browserChecks})(${JSON.stringify(bookId)}).then(()=> 'OK',e=>e.stack)
        .then(body=>fetch('/result',{method:'POST',body}));</script>`);
    } else if (url.pathname === '/result') {
      let body = '';
      for await (const chunk of req) body += chunk;
      res.writeHead(204).end(); complete(body);
    } else if (url.pathname === '/offline') {
      offline = true; res.writeHead(204).end();
    } else if (files[url.pathname]) {
      res.setHeader('Content-Type','application/zip'); res.end(files[url.pathname]);
    } else if (url.pathname.includes('__local_reader_images__')) {
      networkImages++; res.writeHead(404).end();
    } else if (offline) {
      res.writeHead(503).end();
    } else {
      const generated = aliases[path.posix.basename(url.pathname)];
      const file = generated ? path.join(root,'reader',generated) : path.join(root,url.pathname);
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
      const type = {'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json'};
      res.setHeader('Content-Type',type[path.extname(file)] || 'application/octet-stream');
      // Exercise the exact large branch on a kilobyte-scale synthetic document.
      if (file.endsWith('/library/read.html')) {
        const source = fs.readFileSync(file,'utf8');
        res.end(source.replace('const ZIP_MEMBER_LIMIT=210000000;', 'const ZIP_MEMBER_LIMIT=2048;'));
      } else res.end(fs.readFileSync(file));
    }
  });
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  const child = spawn(browser, ['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking',
    '--user-data-dir='+profile, 'http://127.0.0.1:'+server.address().port], {stdio:['ignore','ignore','pipe']});
  let diagnostics = '';
  child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-900); });
  const ended = once(child,'close');
  const timeout = setTimeout(() => complete('Chromium timeout: ' + diagnostics), 40000);
  try {
    assert.equal(await Promise.race([result,ended.then(() => 'Chromium closed: ' + diagnostics)]),'OK');
    assert.equal(networkImages,0,'no private image URL may reach the HTTP server');
  } finally {
    clearTimeout(timeout); child.kill(); await ended.catch(() => {});
    server.closeAllConnections(); server.close(); fs.rmSync(profile,{recursive:true,force:true,maxRetries:4,retryDelay:60});
  }
});
