"""Compare the large-reader display against the same book in the synchronous standard pager."""
import json
import os
import re
import shutil
import subprocess
import unittest
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
TEMPLATE = ROOT / 'templates/reader/v2'
BOOK_ID = 'large-layout-fixture'
KEY = 'standard-reader-v2:' + BOOK_ID


def synthetic_book():
    entries = []
    for scan in range(1, 123):
        entries.extend([
            {'kind': 'break'},
            {'kind': 'text', 'type': 'heading', 'scan': scan, 'text': f'第{scan}節'},
            {'kind': 'text', 'type': 'body', 'scan': scan, 'text': '小さな本です。' * (2 + scan % 9)},
        ])
        if scan % 12 == 0:
            entries.extend([
                {'kind': 'image', 'scan': scan, 'caption': '割り込み図', 'deferUntilContinuation': True},
                {'kind': 'text', 'type': 'body', 'scan': scan, 'text': '前段落の続きです。', 'joinPrevious': True},
            ])
        if scan % 3 == 0:
            entries.append({'kind': 'image', 'scan': scan, 'caption': '図の説明。' * (1 + scan % 13)})
    book = {'id': BOOK_ID, 'title': '組版テスト', 'kind': 'mixed', 'totalScans': 122, 'entries': entries}
    js = (TEMPLATE / 'standard.js').read_text()
    html = (TEMPLATE / 'mixed.html').read_text().replace(
        '<link rel="stylesheet" href="./standard.css">',
        '<style>' + (TEMPLATE / 'standard.css').read_text() + '</style>')
    html = re.sub(r'<script>window.READER_BOOK=.*?</script>',
                  lambda _: '<script type="application/json" id="bookdata">' + json.dumps(book, ensure_ascii=False)
                  + '</script><script>window.READER_BOOK=JSON.parse(document.getElementById("bookdata").textContent);</script>',
                  html, flags=re.S)
    return html.replace('<script src="./standard.js"></script>', '<script>\n' + js + '\n</script>')


class LargeBookPagination(unittest.TestCase):
    def test_same_pages_and_saved_position(self):
        src = synthetic_book()
        script = "require('./reader/library/large-standalone.js');process.stdout.write(LargeStandalone.prepareLayout(require('fs').readFileSync(0,'utf8')))"
        fitted = subprocess.run(['node', '-e', script], input=src, capture_output=True, text=True, cwd=ROOT, check=True).stdout
        self.assertNotEqual(src, fitted, 'the synthetic standard engine must use the large-book path')
        self.assertEqual(fitted, subprocess.run(['node', '-e', script], input=fitted, capture_output=True,
                                                text=True, cwd=ROOT, check=True).stdout)
        unknown = src.replace('const out=[];let at=0,pending=[]', 'let out=[];let at=0,pending=[]')
        self.assertEqual(unknown, subprocess.run(['node', '-e', script], input=unknown, capture_output=True,
                                                 text=True, cwd=ROOT, check=True).stdout)
        with sync_playwright() as pw:
            exe = (os.getenv('CHROME_PATH') or os.getenv('CHROME_BIN') or shutil.which('google-chrome')
                   or shutil.which('chromium') or pw.chromium.executable_path)
            browser = pw.chromium.launch(executable_path=exe, args=['--no-sandbox', '--disable-dev-shm-usage'])
            try:
                page = browser.new_page(viewport={'width': 390, 'height': 844})
                page.add_init_script('''window.savedWrites=[];
                    const put=Storage.prototype.setItem;
                    Storage.prototype.setItem=function(k,v){
                      if (k==="standard-reader-v2:large-layout-fixture" && window.StandardReader) {
                        const state=StandardReader.inspect();
                        savedWrites.push({point:JSON.parse(v).point, incomplete:state.layoutComplete===false});
                      }
                      return put.call(this,k,v);
                    };''')
                def serve(route):
                    markup = src if route.request.url.endswith('/baseline') else fitted
                    route.fulfill(body=markup, content_type='text/html; charset=utf-8')
                page.route('http://localhost/**', serve)
                for width in (390, 320):
                    page.set_viewport_size({'width': width, 'height': 844})
                    page.goto('http://localhost/baseline')
                    page.wait_for_function("window.StandardReader?.inspect().textIntegrity && StandardReader.inspect().pages>1")
                    expected = page.evaluate('StandardReader.pageManifest()')
                    target = len(expected) - 8
                    point = expected[target]['start']
                    # The same stored anchor applies to the original and progressive pager.
                    page.evaluate('i=>StandardReader.gotoPage(i)', target)
                    page.wait_for_function('([k,p])=>JSON.parse(localStorage.getItem(k)).point===p', arg=[KEY, point])
                    page.goto('http://localhost/progressive')
                    page.wait_for_function('n=>window.StandardReader?.inspect().pages===n && StandardReader.inspect().textIntegrity', arg=len(expected))
                    self.assertEqual(expected, page.evaluate('StandardReader.pageManifest()'))
                    self.assertEqual(target, page.evaluate('StandardReader.inspect().index'))
                    first_writes = page.evaluate('savedWrites')
                    self.assertTrue(first_writes and first_writes[0]['incomplete'],
                                    'restore the bookmarked page before the full count is known')
                    self.assertTrue(all(w['point'] == point for w in first_writes),
                                    'partial layout must never persist a different source point')
                    self.assertEqual(point, page.evaluate('k=>JSON.parse(localStorage.getItem(k)).point', KEY))
                    page.locator('#first').click()
                    page.wait_for_function('StandardReader.inspect().index===0')
                    page.locator('#next').click()
                    page.wait_for_function('StandardReader.inspect().index===1')
            finally:
                browser.close()
