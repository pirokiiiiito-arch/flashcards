"use strict";
/* v9 regression; legacy filename retained for the existing workflow.
 * The fixture retains the actual 11–30 DOM, CSS and rendering/navigation functions.
 * Its 99 blocks and illustration associations have only invented text and one
 * simple SVG. No book prose, source photos or artificial clipping masks are used.
 */
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const assert = require('node:assert/strict');
const {chromium, webkit} = require('playwright');
const root = path.resolve(__dirname, '..');
const core = fs.readFileSync(path.join(root, 'reader/wh1/all/wh1-exact-pagination.js'), 'utf8');
const publishedAddon = fs.readFileSync(path.join(root, 'reader/wh1/all/wh1-figure-viewport-v8.js'), 'utf8');
const addon = fs.readFileSync(path.join(root, 'reader/wh1/all/wh1-figure-viewport-v9.js'), 'utf8');
const displayCheck = fs.readFileSync(path.join(root, 'reader/wh1/all/wh1-display-check-v9.js'), 'utf8');
const checkShell = fs.readFileSync(path.join(root, 'reader/wh1/all/figure-check-v9-1.html'), 'utf8')
  .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '');
const libraryShell = fs.readFileSync(path.join(root, 'reader/library/read-wh1-v9.html'), 'utf8')
  .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '');
const baselineContext = {window: {}, console};
vm.createContext(baselineContext);
vm.runInContext(core, baselineContext);
vm.runInContext(publishedAddon, baselineContext);
const baselineDecorate = baselineContext.window.WH1ExactPager.decorate;
const context = {window: {}, console};
vm.createContext(context);
vm.runInContext(core, context);
vm.runInContext(addon, context);
const decorate = context.window.WH1ExactPager.decorate;
const fixture = "<!doctype html>\n<html lang=\"ja\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=yes\">\n<meta name=\"color-scheme\" content=\"light\">\n<title>世界の歴史1｜合成データ構造検証（11〜30枚目）</title>\n<style>\n:root{\n  --size:20px;--lh:1.50;--one-column:30px;\n  --paper:#fffdf7;--ink:#273034;--muted:#718084;--accent:#925341;\n  --background:#ecefeb;--rule:#d8ded9\n}\n*{box-sizing:border-box}\nhtml{-webkit-text-size-adjust:100%;height:100%;width:100%;touch-action:manipulation}\nbody{margin:0;width:100%;min-height:0;height:100svh;height:100dvh;overflow:hidden;display:flex;flex-direction:column;background:var(--paper);color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,'Hiragino Kaku Gothic ProN',system-ui,sans-serif}\nbutton{font:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}\nbutton:focus-visible{outline:2px solid #2f8190;outline-offset:3px}\n.toolbar{flex:0 0 auto;padding:calc(5px + env(safe-area-inset-top)) 11px 5px;background:#f8f9f5;border-bottom:1px solid #d9ded8}\n.toolbar-line{display:flex;max-width:520px;margin:auto;justify-content:space-between;align-items:center;gap:10px}\n.brand{min-width:0;display:flex;flex-direction:column;gap:2px;overflow:hidden}\n.brand strong{font-size:16px;font-weight:700;letter-spacing:.02em;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}\n.brand small{font-size:10px;color:#69777b;letter-spacing:0}\n.head-actions{display:flex;align-items:center;gap:7px}\n.nav-button,.size-button{border:1px solid #d5ded9;background:white;border-radius:10px;min-height:42px;padding:7px 10px;white-space:nowrap}\n.nav-button{font-size:13px}\n.font-control{display:flex;align-items:center;gap:2px;border:1px solid #d5ded9;border-radius:11px;background:#fff;padding:2px}\n.size-button{border:0;min-height:39px;background:transparent;border-radius:8px;padding:5px 10px;font-size:17px;font-weight:600}\n.size-button:disabled{color:#adb6b6;cursor:default}\n#current-size{font-size:12px;min-width:40px;text-align:center;font-variant-numeric:tabular-nums;color:#53676d}\n.reader-main{flex:1;min-height:0;width:100%;display:flex;align-items:stretch;justify-content:center;padding:0;overflow:hidden;overscroll-behavior:contain;touch-action:pan-x pinch-zoom}\n.sheet{position:relative;flex:1 1 auto;width:100%;max-width:520px;height:100%;min-height:0;background:var(--paper);border:0;border-radius:0;padding:10px 12px;box-shadow:none;overflow:hidden}\n.reading-stage{position:relative;width:100%;height:100%;min-height:0}\n.text-flow{writing-mode:vertical-rl;text-orientation:mixed;width:calc(100% - var(--one-column));height:100%;margin-left:auto;overflow:hidden;font-size:var(--size);line-height:var(--lh);font-family:'Hiragino Mincho ProN','Yu Mincho','Noto Serif CJK JP',serif;color:#263039;letter-spacing:0;line-break:strict;word-break:normal;overflow-wrap:anywhere;white-space:normal}\n.text-flow p,.text-flow h2{padding:0;border:0;white-space:normal;overflow-wrap:anywhere;line-height:inherit}\n.text-flow p{font-size:1em;margin:0 0 .72em 0;text-indent:1em;font-weight:400}\n.text-flow p.continued{text-indent:0}\n.text-flow h2{font-size:1.12em;color:var(--accent);font-weight:700;letter-spacing:0;text-indent:0;margin:0 0 .82em 0}\n.text-flow .separator{font-size:.9em;margin:0 0 1em 0;text-indent:0;letter-spacing:.25em}\n.text-flow .signature{font-size:.95em;margin:0 0 1em 0;text-indent:0}\n.text-flow .aside-body{background:#fbf8f0;border-right:2px solid #b9a28b;padding-right:.3em;text-indent:0}\n.text-flow .note-text{font-size:.84em;line-height:1.5;color:#5e6465;text-indent:0;font-weight:400}\n.portrait-sheet{width:100%;height:100%;display:flex;justify-content:center;align-items:center;flex-direction:column;gap:0;min-height:0;margin:0}\n.portrait-sheet img{display:block;max-width:100%;max-height:100%;width:100%;height:100%;object-fit:contain;object-position:center;background:white}\n.page-inset-note{color:var(--muted);font-size:12px;text-align:center}\n.figure-sheet{gap:10px;justify-content:center}\n.figure-sheet img{height:80%;max-height:80%;width:100%;max-width:100%;object-fit:contain}\n.figure-sheet figcaption{font-size:13px;line-height:1.6;color:#46575b;text-align:left;margin:0;max-height:24%;overflow:auto;word-break:normal}\n.toc-flow{height:100%;overflow:auto;overscroll-behavior:contain}\n.toc-header{font-family:'Hiragino Mincho ProN','Yu Mincho',serif;color:var(--accent);font-size:22px;font-weight:700;margin:4px 2px 15px}\n.toc-row{display:flex;gap:12px;border-bottom:1px solid #ebeae1;align-items:baseline;line-height:1.45;padding:8px 3px;font-size:14px}\n.toc-row .toc-name{flex:1;min-width:0}\n.toc-row .toc-number{color:#68757a;font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap}\n.toc-row.level-0{font-weight:700;color:#554f48}\n.toc-row.level-1{font-weight:600;padding-left:11px}\n.toc-row.level-2{padding-left:24px;font-size:13px}\n.loading{display:flex;align-items:center;justify-content:center;height:100%;font-size:14px;color:#64716e}\n.measuring-sheet{position:fixed!important;left:-20000px!important;top:-20000px!important;visibility:hidden!important;pointer-events:none!important;max-height:none!important}\n.reader-footer{flex:0 0 auto;padding:2px 12px calc(4px + env(safe-area-inset-bottom));background:#f8f9f5;border-top:1px solid #e1e5df}\n.progress-line{height:2px;background:#e3e6e1;max-width:520px;margin:0 auto 5px}\n#progress-fill{height:100%;width:0;background:#8c6c5d;transition:width .15s}\n.footer-inner{display:flex;justify-content:space-between;align-items:center;gap:10px;max-width:520px;margin:auto}\n.page-nav{min-width:72px;min-height:40px;border:1px solid #d8dfd8;background:white;border-radius:9px;padding:6px 9px;font-size:14px}\n.page-nav:disabled{opacity:.35;cursor:default}\n.location-indicator{text-align:center;font-size:12px;color:#5b6b6d;min-width:88px;font-variant-numeric:tabular-nums}\n.location-indicator strong{display:block;font-size:13px;color:#2c3538;font-weight:650}\n.location-indicator small{font-size:10px;color:#7d8583}\n.menu-overlay{position:fixed;inset:0;z-index:100;background:#18232470;display:flex;align-items:flex-end;justify-content:center;padding:0 0 env(safe-area-inset-bottom)}\n.menu-overlay[hidden]{display:none}\n.menu{background:#fafbf7;color:#223034;border-radius:18px 18px 0 0;width:min(100%,520px);padding:18px;box-shadow:0 -10px 35px #0f1c1b22}\n.menu-title{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}\n.menu-title strong{font-size:16px}\n.menu-close{background:white;border:1px solid #dde1db;border-radius:8px;min-width:40px;min-height:40px}\n.menu button.menu-item{display:block;text-align:left;background:white;border:1px solid #e4e8e4;border-radius:11px;width:100%;padding:12px 15px;margin:7px 0;font-size:15px}\n.menu-detail{font-size:11px;color:#6c7976;padding:7px 0 0;line-height:1.6}\n@media(min-width:700px){.reader-main{background:#e9eeea;padding:10px 0}.sheet{max-width:560px;border:1px solid #e4e6de;box-shadow:0 2px 15px #45534a12}}\n@media(max-height:620px){.toolbar{padding-top:calc(2px + env(safe-area-inset-top));padding-bottom:2px}.reader-footer{padding-bottom:calc(2px + env(safe-area-inset-bottom))}.sheet{padding:6px 9px}}\n@media(prefers-reduced-motion:reduce){*{transition:none!important}}\n/* 図＋図題＋説明を一体化して本文から明確に区別する */\n.figure-bundle{width:100%;height:100%;display:flex;flex-direction:column;gap:6px;border:1px solid #deded4;border-radius:13px;background:#fffefb;padding:9px 10px;overflow:hidden}\n.figure-bundle-header{display:flex;flex-direction:column;gap:3px;flex:0 0 auto;min-height:0}\n.figure-bundle-kicker{font-size:11px;line-height:1.2;color:#995644;font-weight:700;letter-spacing:.06em}\n.figure-bundle-title{font-weight:700;font-size:clamp(14px,calc(var(--size)*.77),19px);line-height:1.32;color:#273034;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}\n.figure-bundle-tabs{display:flex;flex-wrap:wrap;gap:6px;flex:0 0 auto}\n.figure-bundle-tabs button{border:1px solid #d1d6ce;color:#3a5655;background:#f8faf6;border-radius:7px;font-size:12px;line-height:1.2;padding:5px 8px;min-height:28px}\n.figure-bundle-tabs button[aria-pressed=\"true\"]{color:white;background:#355e60;border-color:#355e60}\n.figure-bundle-art{width:100%;height:41%;flex:0 0 41%;display:flex;align-items:center;justify-content:center;overflow:hidden;min-height:0;background:white;border-radius:6px}\n.figure-bundle-art img{width:100%;height:100%;max-width:100%;max-height:100%;object-fit:contain;object-position:center}\n.figure-bundle-figlabel{font-size:11px;line-height:1.25;text-align:center;color:#607071;flex:0 0 auto;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}\n.figure-bundle-explanation{border-top:1px solid #e1e5de;padding-top:7px;display:flex;flex-direction:column;gap:4px;flex:1 1 auto;min-height:0;overflow:hidden}\n.figure-bundle-caption-label{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;line-height:1.25;color:#83513e;font-weight:700}\n.figure-bundle-caption-content{display:block;white-space:inherit}\n.figure-bundle-caption-text{font-family:'Hiragino Mincho ProN','Yu Mincho','Noto Serif CJK JP',serif;font-size:clamp(15px,calc(var(--size)*.84),25px);line-height:1.48;letter-spacing:0;overflow:hidden;overflow-wrap:anywhere;white-space:pre-wrap;word-break:normal;flex:1 1 auto;min-height:0;color:#263039}\n.figure-bundle-no-desc .figure-bundle-art{flex:1 1 auto;height:auto}\n.figure-bundle-no-desc .figure-bundle-explanation{flex:0 0 auto;min-height:0}\n.figure-bundle-empty{font-size:12px;color:#687273;line-height:1.5}\n.figure-bundle-image-sequence{font-size:11px;color:#7b8885;flex:0 0 auto}\n@media(max-height:620px){.figure-bundle-art{height:36%;flex-basis:36%}.figure-bundle{padding:6px 8px;gap:4px}.figure-bundle-explanation{padding-top:5px;gap:2px}.figure-bundle-tabs button{padding:3px 6px;min-height:25px}}\n\n</style>\n</head>\n<body>\n<header class=\"toolbar\">\n <div class=\"toolbar-line\">\n  <div class=\"brand\"><strong>世界の歴史１</strong><small>11〜30枚目｜上スワイプで次へ</small></div>\n  <div class=\"head-actions\">\n   <button class=\"nav-button\" id=\"open-menu\" aria-label=\"読書位置を選ぶ\">目次</button>\n   <div class=\"font-control\" aria-label=\"本文文字サイズ\">\n     <button class=\"size-button\" id=\"smaller\" aria-label=\"文字を小さく\">A−</button>\n     <output id=\"current-size\" aria-live=\"polite\">20px</output>\n     <button class=\"size-button\" id=\"larger\" aria-label=\"文字を大きく\">A＋</button>\n   </div>\n  </div>\n </div>\n</header>\n<main class=\"reader-main\" id=\"reader-main\">\n <article class=\"sheet\" id=\"sheet\" aria-label=\"読書ページ\"><div class=\"reading-stage\" id=\"reader-page\"><div class=\"loading\">読書画面を準備中…</div></div></article>\n</main>\n<footer class=\"reader-footer\">\n <div class=\"progress-line\" aria-hidden=\"true\"><div id=\"progress-fill\"></div></div>\n <div class=\"footer-inner\">\n  <button class=\"page-nav\" id=\"back\" aria-label=\"前の読書ページ\">前へ</button>\n  <div class=\"location-indicator\"><strong id=\"location\">―</strong><small id=\"position\">縦書き読書</small></div>\n  <button class=\"page-nav\" id=\"forward\" aria-label=\"次の読書ページ\">次へ</button>\n </div>\n</footer>\n<div class=\"menu-overlay\" id=\"menu-overlay\" hidden role=\"presentation\">\n <div class=\"menu\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"menu-heading\">\n  <div class=\"menu-title\"><strong id=\"menu-heading\">読書位置</strong><button class=\"menu-close\" id=\"close-menu\" aria-label=\"閉じる\">×</button></div>\n  <button class=\"menu-item\" data-target=\"cover\">第一部の扉から</button>\n  <button class=\"menu-item\" data-target=\"preface\">本文の最初から</button>\n  \n  <p class=\"menu-detail\">実際のDOM・CSS・描画処理に合成データを入れた表示検証です。</p>\n </div>\n</div>\n<div class=\"sheet measuring-sheet\" id=\"measuring-sheet\" aria-hidden=\"true\"><div class=\"reading-stage\"><div class=\"text-flow\" id=\"measure-flow\"></div></div></div>\n<script>\"use strict\";\nconst blocks=[{\"type\":\"image\",\"scan\":11,\"image\":\"fixture.svg\",\"label\":\"検証画像0\"},{\"type\":\"heading\",\"scan\":12,\"text\":\"検証用の文章1です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":12,\"text\":\"検証用の文章2です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":12,\"text\":\"検証用の文章3です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":12,\"text\":\"検証用の文章4です。文字の並びと表示位置を確認します。\"},{\"type\":\"image\",\"scan\":13,\"image\":\"fixture.svg\",\"label\":\"検証画像5\"},{\"type\":\"heading\",\"scan\":12,\"text\":\"表示を確認する図13\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"body\",\"scan\":12,\"text\":\"左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"note\",\"scan\":13,\"text\":\"検証用の文章8です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":12,\"text\":\"検証用の文章9です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":14,\"text\":\"検証用の文章10です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":14,\"text\":\"検証用の文章11です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":14,\"text\":\"検証用の文章12です。文字の並びと表示位置を確認します。\"},{\"type\":\"heading\",\"scan\":15,\"text\":\"検証用の文章13です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":15,\"text\":\"検証用の文章14です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":15,\"text\":\"検証用の文章15です。文字の並びと表示位置を確認します。\"},{\"type\":\"heading\",\"scan\":16,\"text\":\"検証用の文章16です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":16,\"text\":\"検証用の文章17です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":16,\"text\":\"検証用の文章18です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":16,\"text\":\"検証用の文章19です。文字の並びと表示位置を確認します。\"},{\"type\":\"figure\",\"scan\":16,\"image\":\"fixture.svg\",\"caption\":\"検証図題20\"},{\"type\":\"heading\",\"scan\":16,\"text\":\"表示を確認する図16\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"body\",\"scan\":16,\"text\":\"左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"heading\",\"scan\":17,\"text\":\"検証用の文章23です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":17,\"text\":\"検証用の文章24です。文字の並びと表示位置を確認します。\"},{\"type\":\"figure\",\"scan\":17,\"image\":\"fixture.svg\",\"caption\":\"検証図題25\"},{\"type\":\"heading\",\"scan\":17,\"text\":\"表示を確認する図17\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"body\",\"scan\":17,\"text\":\"左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"body\",\"scan\":17,\"text\":\"検証用の文章28です。文字の並びと表示位置を確認します。\"},{\"type\":\"heading\",\"scan\":18,\"text\":\"検証用の文章29です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":18,\"text\":\"検証用の文章30です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":18,\"text\":\"検証用の文章31です。文字の並びと表示位置を確認します。\"},{\"type\":\"figure\",\"scan\":18,\"image\":\"fixture.svg\",\"caption\":\"検証図題32\"},{\"type\":\"heading\",\"scan\":18,\"text\":\"表示を確認する図18\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"body\",\"scan\":18,\"text\":\"左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"body\",\"scan\":18,\"text\":\"検証用の文章35です。文字の並びと表示位置を確認します。\"},{\"type\":\"heading\",\"scan\":19,\"text\":\"検証用の文章36です。文字の並びと表示位置を確認します。\"},{\"type\":\"figure\",\"scan\":19,\"image\":\"fixture.svg\",\"caption\":\"検証図題37\"},{\"type\":\"heading\",\"scan\":19,\"text\":\"表示を確認する図19\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"body\",\"scan\":19,\"text\":\"左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"figure\",\"scan\":19,\"image\":\"fixture.svg\",\"caption\":\"検証図題40\"},{\"type\":\"heading\",\"scan\":19,\"text\":\"表示を確認する図19\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"body\",\"scan\":19,\"text\":\"左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"body\",\"scan\":19,\"text\":\"検証用の文章43です。文字の並びと表示位置を確認します。\"},{\"type\":\"heading\",\"scan\":20,\"text\":\"検証用の文章44です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":20,\"text\":\"検証用の文章45です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":20,\"text\":\"検証用の文章46です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":20,\"text\":\"検証用の文章47です。文字の並びと表示位置を確認します。\"},{\"type\":\"heading\",\"scan\":21,\"text\":\"検証用の文章48です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":21,\"text\":\"検証用の文章49です。文字の並びと表示位置を確認します。\"},{\"type\":\"figure\",\"scan\":21,\"image\":\"fixture.svg\",\"caption\":\"検証図題50\"},{\"type\":\"heading\",\"scan\":21,\"text\":\"表示を確認する図21\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"body\",\"scan\":21,\"text\":\"左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"heading\",\"scan\":22,\"text\":\"検証用の文章53です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":22,\"text\":\"検証用の文章54です。文字の並びと表示位置を確認します。\"},{\"type\":\"figure\",\"scan\":22,\"image\":\"fixture.svg\",\"caption\":\"検証図題55\"},{\"type\":\"heading\",\"scan\":22,\"text\":\"表示を確認する図22\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"body\",\"scan\":22,\"text\":\"左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"body\",\"scan\":23,\"text\":\"検証用の文章58です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":23,\"text\":\"検証用の文章59です。文字の並びと表示位置を確認します。\"},{\"type\":\"heading\",\"scan\":23,\"text\":\"検証用の文章60です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":23,\"text\":\"検証用の文章61です。文字の並びと表示位置を確認します。\"},{\"type\":\"figure\",\"scan\":23,\"image\":\"fixture.svg\",\"caption\":\"検証図題62\"},{\"type\":\"heading\",\"scan\":23,\"text\":\"表示を確認する図23\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"body\",\"scan\":23,\"text\":\"左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"body\",\"scan\":24,\"text\":\"検証用の文章65です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":24,\"text\":\"検証用の文章66です。文字の並びと表示位置を確認します。\"},{\"type\":\"figure\",\"scan\":24,\"image\":\"fixture.svg\",\"caption\":\"検証図題67\"},{\"type\":\"figure\",\"scan\":24,\"image\":\"fixture.svg\",\"caption\":\"検証図題68\"},{\"type\":\"heading\",\"scan\":24,\"text\":\"表示を確認する図24\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"body\",\"scan\":24,\"text\":\"左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"heading\",\"scan\":25,\"text\":\"検証用の文章71です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":25,\"text\":\"検証用の文章72です。文字の並びと表示位置を確認します。\"},{\"type\":\"figure\",\"scan\":25,\"image\":\"fixture.svg\",\"caption\":\"検証図題73\"},{\"type\":\"body\",\"scan\":25,\"text\":\"左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"heading\",\"scan\":26,\"text\":\"検証用の文章75です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":26,\"text\":\"検証用の文章76です。文字の並びと表示位置を確認します。\"},{\"type\":\"figure\",\"scan\":26,\"image\":\"fixture.svg\",\"caption\":\"検証図題77\"},{\"type\":\"heading\",\"scan\":26,\"text\":\"表示を確認する図26\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"body\",\"scan\":26,\"text\":\"左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"heading\",\"scan\":27,\"text\":\"検証用の文章80です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":27,\"text\":\"検証用の文章81です。文字の並びと表示位置を確認します。\"},{\"type\":\"figure\",\"scan\":27,\"image\":\"fixture.svg\",\"caption\":\"検証図題82\"},{\"type\":\"heading\",\"scan\":27,\"text\":\"表示を確認する図27\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"body\",\"scan\":27,\"text\":\"左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"heading\",\"scan\":28,\"text\":\"検証用の文章85です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":28,\"text\":\"検証用の文章86です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":28,\"text\":\"検証用の文章87です。文字の並びと表示位置を確認します。\"},{\"type\":\"heading\",\"scan\":29,\"text\":\"検証用の文章88です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":29,\"text\":\"検証用の文章89です。文字の並びと表示位置を確認します。\"},{\"type\":\"figure\",\"scan\":29,\"image\":\"fixture.svg\",\"caption\":\"検証図題90\"},{\"type\":\"body\",\"scan\":29,\"text\":\"左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"body\",\"scan\":29,\"text\":\"左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"heading\",\"scan\":30,\"text\":\"検証用の文章93です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":30,\"text\":\"検証用の文章94です。文字の並びと表示位置を確認します。\"},{\"type\":\"body\",\"scan\":30,\"text\":\"検証用の文章95です。文字の並びと表示位置を確認します。\"},{\"type\":\"figure\",\"scan\":30,\"image\":\"fixture.svg\",\"caption\":\"検証図題96\"},{\"type\":\"heading\",\"scan\":30,\"text\":\"表示を確認する図30\",\"region\":\"原本の囲み記事・図説明\"},{\"type\":\"body\",\"scan\":30,\"text\":\"左端から説明を読むための検証文です。丸と四角と線を並べた簡単な図を表示しています。文字の欠けや行頭の隠れがないことを確認します。\",\"region\":\"原本の囲み記事・図説明\"}];\n\n// Original figure and source explanation associations: image/text payloads are unmodified.\nconst ILLUSTRATION_GROUPS=[{\"at\":5,\"figs\":[5],\"heading\":6,\"desc\":[7],\"suppress\":[8],\"scan\":13,\"title\":\"表示を確認する図13\",\"kind\":\"図版\"},{\"at\":20,\"figs\":[20],\"heading\":21,\"desc\":[22],\"scan\":16,\"title\":\"表示を確認する図16\",\"kind\":\"図版\"},{\"at\":25,\"figs\":[25],\"heading\":26,\"desc\":[27],\"scan\":17,\"title\":\"表示を確認する図17\",\"kind\":\"図版\"},{\"at\":32,\"figs\":[32],\"heading\":33,\"desc\":[34],\"scan\":18,\"title\":\"表示を確認する図18\",\"kind\":\"図版\"},{\"at\":37,\"figs\":[37],\"heading\":38,\"desc\":[39],\"scan\":19,\"title\":\"表示を確認する図19\",\"kind\":\"図版\"},{\"at\":40,\"figs\":[40],\"heading\":41,\"desc\":[42],\"scan\":19,\"title\":\"表示を確認する図19\",\"kind\":\"図版\"},{\"at\":50,\"figs\":[50],\"heading\":51,\"desc\":[52],\"scan\":21,\"title\":\"表示を確認する図21\",\"kind\":\"図版\"},{\"at\":55,\"figs\":[55],\"heading\":56,\"desc\":[57],\"scan\":22,\"title\":\"表示を確認する図22\",\"kind\":\"図版\"},{\"at\":62,\"figs\":[62],\"heading\":63,\"desc\":[64],\"scan\":23,\"title\":\"表示を確認する図23\",\"kind\":\"図版\"},{\"at\":67,\"figs\":[67,68],\"heading\":69,\"desc\":[70],\"scan\":24,\"title\":\"表示を確認する図24\",\"kind\":\"図版\",\"tabs\":[\"図1\",\"図2\"]},{\"at\":73,\"figs\":[73],\"desc\":[74],\"scan\":25,\"title\":\"表示を確認する図25\",\"kind\":\"図版\"},{\"at\":77,\"figs\":[77],\"heading\":78,\"desc\":[79],\"scan\":26,\"title\":\"表示を確認する図26\",\"kind\":\"図版\"},{\"at\":82,\"figs\":[82],\"heading\":83,\"desc\":[84],\"scan\":27,\"title\":\"表示を確認する図27\",\"kind\":\"図版\"},{\"at\":90,\"figs\":[90],\"desc\":[91,92],\"scan\":29,\"title\":\"表示を確認する図29\",\"kind\":\"図版\"},{\"at\":96,\"figs\":[96],\"heading\":97,\"desc\":[98],\"scan\":30,\"title\":\"表示を確認する図30\",\"kind\":\"図版\"}];\nconst ILLUSTRATION_BY_START=new Map(ILLUSTRATION_GROUPS.map(g=>[g.at,g]));\nconst ILLUSTRATION_CONSUMED=new Set(ILLUSTRATION_GROUPS.flatMap(g=>g.figs.concat(g.desc,g.suppress||[],g.heading===undefined?[]:[g.heading])));\nconst ILLUSTRATION_SELECTED=Object.create(null);\n\nconst toc=[];\nconst TEST_PICTURE=\"data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22480%22%20height%3D%22160%22%3E%3Crect%20x%3D%222%22%20y%3D%222%22%20width%3D%22476%22%20height%3D%22156%22%20fill%3D%22%23f8fbf8%22%20stroke%3D%22%23263039%22%2F%3E%3Ccircle%20cx%3D%22120%22%20cy%3D%2280%22%20r%3D%2236%22%20fill%3D%22%23608878%22%2F%3E%3Crect%20x%3D%22260%22%20y%3D%2244%22%20width%3D%2290%22%20height%3D%2272%22%20fill%3D%22%23d8a96a%22%2F%3E%3C%2Fsvg%3E\";\nconst images={\"fixture.svg\":TEST_PICTURE};\nconst $=s=>document.querySelector(s);\nlet fontPx=20;\nconst MIN_SIZE=16, MAX_SIZE=30, STEP=2;\nlet pages=[], currentPage=0, layoutKey='', resizeQueued=false;\nfunction node(tag, cls, str){const n=document.createElement(tag);if(cls)n.className=cls;if(str!==undefined)n.textContent=str;return n;}\nfunction cleanFlow(flow){flow.replaceChildren();}\nfunction makePart(p){\n let e;\n if(p.type==='heading'){e=node('h2','',p.text);}\n else if(p.type==='separator'){e=node('p','separator',p.text);}\n else if(p.type==='signature'){e=node('p','signature',p.text);}\n else if(p.type==='note'){e=node('p','note-text',p.text);}\n else{e=node('p',(p.continued?'continued':'')+(p.type==='aside'?' aside-body':''),p.text);}\n return e;\n}\nfunction addPart(measure,arr,part){arr.push(part);measure.append(makePart(part));}\nfunction fitsFlow(){const f=$('#measure-flow');return f.scrollWidth<=f.clientWidth+1.5 && f.scrollHeight<=f.clientHeight+1.5;}\n\n// Preserve a complete numeral and its unit on the same reader page.\n// This includes kanji numerals (四〇), Arabic years (1903〜1972年), and units.\nconst NUMERIC_GROUP=/(?:紀元前|紀元後|西暦|およそ|約|第)?[0-9０-９〇零一二三四五六七八九十百千万億兆壱弐参]+(?:[.,，．〜～~\\-－−–—／/][0-9０-９〇零一二三四五六七八九十百千万億兆壱弐参]+)*(?:平方キロメートル|センチメートル|ミリメートル|キロメートル|キログラム|ミリグラム|メートル|リットル|グラム|万年前|万年間|年前|年間|時間|世紀|ページ|キロ|cm|mm|km|kg|cc|％|%|年|月|日|時|分|秒|歳|才|人|名|個|回|頁|枚|点|頭|体|匹)?/g;\nfunction keepNumericGroup(text,cut){\n if(cut<=0||cut>=text.length)return cut;\n NUMERIC_GROUP.lastIndex=0;\n let m;\n while((m=NUMERIC_GROUP.exec(text))!==null){\n  const start=m.index,end=start+m[0].length;\n  if(start<cut&&cut<end)return start;\n  if(start>=cut)break;\n }\n return cut;\n}\n\n\n// Japanese book pagination: do not start a new reading page with punctuation.\n// Prefer to finish the preceding page immediately AFTER a comma or period.\n// Never divide a numeral together with its unit (the previous guard still applies).\nconst PAGE_INITIAL_FORBIDDEN=/^[、。，．､｡，！？!?：；」』）〕〉》】〗｝〟’”]/;\nconst PAGE_END_ALLOWED=/[、。，．､｡，！？!?：；」』）〕〉》】〗｝〟’”]/;\nfunction keepPunctuationWithPrevious(text,preferred,maxFit){\n if(maxFit>=text.length)return text.length;\n const max=Math.max(1,Math.min(maxFit,text.length-1));\n const goal=Math.max(1,Math.min(preferred,max));\n const valid=k=>k>0&&k<=max&&!PAGE_INITIAL_FORBIDDEN.test(text[k]||'')&&keepNumericGroup(text,k)===k;\n // Within a small neighborhood, a natural clause-ending comma/period is ideal.\n // Looking up to maxFit also catches punctuation swallowed by the 2-3 glyph allowance.\n for(let k=max;k>=Math.max(1,goal-22);k--){\n  if(PAGE_END_ALLOWED.test(text[k-1])&&valid(k))return k;\n }\n // Otherwise, keep close to the measured limit, but never leave an orphan comma\n // at the top of the following page or split a numeral+unit.\n for(let k=goal;k>=1;k--)if(valid(k))return k;\n for(let k=goal+1;k<=max;k++)if(valid(k))return k;\n return 0;\n}\n\nfunction bundleData(g){\n const items=g.figs.map((idx,k)=>({image:(g.overrides?.[String(idx)]||blocks[idx].image),caption:(g.captions?.[String(idx)]||blocks[idx].caption||blocks[idx].label||'原本写真'),tab:g.tabs?.[k]||'図'+(k+1)}));\n const desc=g.desc.map(i=>blocks[i].text).join('\\n');\n return {type:'illustration',group:g.at,label:g.title||blocks[g.heading??g.figs[0]].text||blocks[g.figs[0]].caption,heading:g.title||blocks[g.heading??g.figs[0]].text||blocks[g.figs[0]].caption,kind:g.kind||'図版',figures:items,descriptionFull:desc,scan:g.scan??blocks[g.at].scan??'—'};\n}\nfunction illustrationFits(base,txt){\n const measure=$('#measuring-sheet .reading-stage');\n const oldChildren=Array.from(measure.childNodes);\n measure.replaceChildren(makeIllustration({...base,description:txt},true));\n const d=measure.querySelector('.figure-bundle-caption-text');\n const content=d?.querySelector('.figure-bundle-caption-content');\n const fits=!!d&&!!content&&d.clientHeight>24&&content.getBoundingClientRect().height<=d.clientHeight-10&&d.scrollWidth<=d.clientWidth+1.5;\n measure.replaceChildren(...oldChildren);\n return fits;\n}\nfunction appendIllustrationPages(g,output){\n const base=bundleData(g),all=base.descriptionFull;\n if(!all){output.push({...base,description:'',partOffset:0,key:'ill:'+g.at});return;}\n let offset=0;\n while(offset<all.length){\n  const remaining=all.slice(offset);\n  let n=remaining.length;\n  if(!illustrationFits(base,remaining)){\n   let lo=0,hi=remaining.length;\n   while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(illustrationFits(base,remaining.slice(0,mid)))lo=mid;else hi=mid-1;}\n   n=lo;\n   if(n>1){\n     const desired=n>8?n-2:n;\n     const safe=keepPunctuationWithPrevious(remaining,desired,n);\n     if(safe>0)n=safe;\n   }\n   if(n<1){\n    // At the smallest phone/font conditions, show at least one glyph and report any overflow via QA.\n    n=1;\n   }\n  }\n  output.push({...base,description:remaining.slice(0,n),partOffset:offset,key:'ill:'+g.at+':'+offset,continuation:offset>0});\n  offset+=n;\n }\n}\nfunction addReadingPages(output){\n const f=$('#measure-flow');cleanFlow(f);\n let parts=[];\n function flush(){\n  if(parts.length){\n   const first=parts[0];\n   output.push({type:'text',label:first.kind==='aside'?'囲み記事':\"先史時代　本文\",parts:parts.map(p=>({...p})),key:'text:'+first.block+':'+first.offset});\n   parts=[];cleanFlow(f);\n  }\n }\n for(let idx=0;idx<blocks.length;idx++){\n  const g=ILLUSTRATION_BY_START.get(idx);\n  if(g){flush();appendIllustrationPages(g,output);continue;}\n  if(ILLUSTRATION_CONSUMED.has(idx))continue;\n  const b=blocks[idx];\n  if(b.type==='image'){\n   flush();output.push({type:'image',label:b.label,image:b.image,alt:b.label,key:idx===0?'cover':'scan:'+b.scan});continue;\n  }\n  if(b.type==='figure'){\n   flush();output.push({type:'figure',label:b.caption,image:b.image,caption:b.caption,captionInImage:!!b.captionInImage,key:'figure:'+idx});continue;\n  }\n  const isAside=!!b.region&&(b.region.includes('囲み記事全文')||b.region.includes('原本の囲み記事')||b.region.includes('原本図版の説明・囲み'));\n  let remain=b.text,offset=0;\n  while(remain.length){\n   const part={type:isAside?'aside':b.type,kind:isAside?'aside':'body',block:idx,offset,text:remain,continued:offset>0};\n   const probe=makePart(part);f.append(probe);\n   if(fitsFlow()){parts.push(part);break;}\n   let lo=0,hi=remain.length;\n   while(lo<hi){const mid=Math.ceil((lo+hi)/2);probe.textContent=remain.slice(0,mid);if(fitsFlow())lo=mid;else hi=mid-1;}\n   probe.remove();\n   if((lo<6&&parts.length>0)||(b.type==='heading'&&lo<remain.length&&parts.length>0)){flush();continue;}\n   if(lo<1){if(parts.length){flush();continue;}lo=1;}\n   const allowance=lo>12?Math.min(3,Math.floor(lo*.03)):0;\n   let cut=keepPunctuationWithPrevious(remain,Math.max(1,lo-allowance),lo);\n   if(cut===0&&parts.length){flush();continue;}\n   if(cut<1)cut=1;\n   addPart(f,parts,{...part,text:remain.slice(0,cut)});\n   if(!fitsFlow()){\n    parts.pop();f.lastChild.remove();\n    cut=keepPunctuationWithPrevious(remain,Math.max(1,cut-2),Math.max(1,cut-2));\n    if(cut===0&&parts.length){flush();continue;}\n    if(cut<1)cut=1;\n    addPart(f,parts,{...part,text:remain.slice(0,cut)});\n   }\n   remain=remain.slice(cut);offset+=cut;flush();\n  }\n }\n flush();\n}\nfunction addTocPages(output){\n output.push({type:'image',label:'目次扉',key:'toc-cover',image:'scan_07.jpg',alt:'原本の目次扉'});\n for(const originalPage of [8,9,10]){\n  const entries=toc.filter(x=>x.page===originalPage);\n  let start=0;\n  // Fixed number of entries for stable, uncluttered contents screens.\n  // The TOC view itself can scroll if a row wraps across lines.\n  while(start<entries.length){\n   const slice=entries.slice(start,start+12);\n   output.push({type:'toc',label:'目次',key:'toc:'+originalPage+':'+start,sourcePage:originalPage,entries:slice});\n   start+=12;\n  }\n  const figureName=`toc${String(originalPage).padStart(2,'0')}_fig.png`;\n  if(images[figureName]){\n   output.push({type:'figure',label:'目次中の図版',key:'tocfigure:'+originalPage,image:figureName,caption:'目次に掲載された図版（原本データをそのまま表示）'});\n  }\n }\n}\nfunction buildPages(){\n const preserved=pages[currentPage];\n const curKey=preserved?.key ?? 'cover';\n const curPart=preserved?.type==='text'?preserved.parts[0]:null;\n const curIll=preserved?.type==='illustration'?{group:preserved.group,partOffset:preserved.partOffset}:null;\n const p=[];\n addReadingPages(p);\n pages=p;\n let index=pages.findIndex(x=>x.key===curKey);\n if(index<0 && curIll){index=pages.findIndex(x=>x.type==='illustration'&&x.group===curIll.group&&x.partOffset<=curIll.partOffset&&curIll.partOffset<x.partOffset+x.description.length);if(index<0)index=pages.findIndex(x=>x.type==='illustration'&&x.group===curIll.group);}\n if(index<0 && curPart){\n   // Keep the reader near the same sentence after changing font size.\n   index=pages.findIndex(x=>x.type==='text'&&x.parts.some(y=>y.block===curPart.block&&y.offset<=curPart.offset&&curPart.offset<y.offset+y.text.length));\n   if(index<0){\n     for(let i=0;i<pages.length;i++){\n       let x=pages[i];if(x.type==='text'&&x.parts[0].block>=curPart.block){index=i;break;}\n     }\n   }\n }\n currentPage=Math.max(0,index);\n showPage();\n}\nfunction makeIllustration(p,measuring=false){\n const hasExplanation=!!p.description;\n const root=node('section','figure-bundle'+(!p.descriptionFull?' figure-bundle-no-desc':''));\n root.dataset.figureGroup=String(p.group);root.dataset.scan=String(p.scan);\n const head=node('div','figure-bundle-header');\n head.append(node('div','figure-bundle-kicker',p.kind+' ＋ 説明｜原本'+p.scan+'枚目'));\n head.append(node('div','figure-bundle-title',p.heading));\n root.append(head);\n let active=ILLUSTRATION_SELECTED[p.group]||0;\n if(active>=p.figures.length)active=0;\n let artImg,figName;\n if(p.figures.length>1){\n  const tabs=node('div','figure-bundle-tabs');tabs.setAttribute('aria-label','対応図版の切り替え');\n  p.figures.forEach((item,i)=>{\n   const tab=node('button','',item.tab);tab.type='button';tab.setAttribute('aria-pressed',String(i===active));\n   if(!measuring)tab.addEventListener('click',()=>{\n    ILLUSTRATION_SELECTED[p.group]=i;\n    tabs.querySelectorAll('button').forEach((b,k)=>b.setAttribute('aria-pressed',String(k===i)));\n    artImg.src=images[item.image];artImg.alt=item.caption;figName.textContent=item.caption;\n   });\n   tabs.append(tab);\n  });\n  root.append(tabs);\n }\n const art=node('div','figure-bundle-art');artImg=node('img');\n if(!measuring)artImg.src=images[p.figures[active].image];\n artImg.alt=p.figures[active].caption;art.append(artImg);root.append(art);\n figName=node('div','figure-bundle-figlabel',p.figures[active].caption);root.append(figName);\n const explanation=node('div','figure-bundle-explanation');\n if(p.descriptionFull){\n  const line=node('div','figure-bundle-caption-label');\n  line.append(node('span','',p.kind==='年表'?'年表の文字':p.kind==='地図'?'図題・凡例':p.figures.length>1?'関連図版の共通説明':'この図の説明'));\n  if(p.continuation)line.append(node('span','figure-bundle-image-sequence','説明の続き'));\n  explanation.append(line);\n  const captionBox=node('div','figure-bundle-caption-text');captionBox.append(node('span','figure-bundle-caption-content',p.description));explanation.append(captionBox);\n }else{\n  explanation.append(node('div','figure-bundle-empty','原本にこの図の独立した説明文はありません。'));\n }\n root.append(explanation);\n return root;\n}\nfunction makeFigure(p){\n const figure=node('figure','portrait-sheet figure-sheet');figure.style.margin='0';\n const im=node('img');im.src=images[p.image];im.alt=p.label;\n const caption=node('figcaption','',p.caption);figure.append(im,caption);return figure;\n}\nfunction makeToc(p){\n const list=node('div','toc-flow');\n const h=node('h2','toc-header',p.sourcePage===8?'目次':'目次（続き）');list.append(h);\n for(const item of p.entries){\n  const row=node('div','toc-row level-'+item.level);\n  row.append(node('span','toc-name',item.name),node('span','toc-number',item.num));list.append(row);\n }\n return list;\n}\nfunction showPage(){\n const p=pages[currentPage];if(!p)return;\n const area=$('#reader-page');area.replaceChildren();\n if(p.type==='text'){\n   const flow=node('div','text-flow');for(const part of p.parts)flow.append(makePart(part));area.append(flow);\n }else if(p.type==='image'){\n   const div=node('div','portrait-sheet');const im=node('img');im.src=images[p.image];im.alt=p.alt;div.append(im);area.append(div);\n }else if(p.type==='illustration'){area.append(makeIllustration(p));}\n  else if(p.type==='figure'){area.append(makeFigure(p));}\n else if(p.type==='toc'){area.append(makeToc(p));}\n $('#back').disabled=currentPage<=0;\n $('#forward').disabled=currentPage>=pages.length-1;\n $('#location').textContent=(currentPage+1)+' / '+pages.length;\n $('#position').textContent=p.type==='illustration'?'図版｜'+p.label:p.label;\n $('#progress-fill').style.width=((currentPage+1)/pages.length*100).toFixed(2)+'%';\n try{sessionStorage.setItem('WH1-11to30-page',p.key);}catch(e){}\n}\nfunction shiftPage(delta){currentPage=Math.max(0,Math.min(pages.length-1,currentPage+delta));showPage()}\nfunction changeSize(delta){\n const next=Math.max(MIN_SIZE,Math.min(MAX_SIZE,fontPx+delta));\n if(next===fontPx)return;\n fontPx=next;\n document.documentElement.style.setProperty('--size',fontPx+'px');\n document.documentElement.style.setProperty('--one-column',(fontPx*1.5)+'px');\n $('#current-size').textContent=fontPx+'px';\n $('#smaller').disabled=fontPx<=MIN_SIZE;$('#larger').disabled=fontPx>=MAX_SIZE;\n buildPages();\n}\nfunction sizeCheck(){\n const current=$('#sheet').getBoundingClientRect();\n const measure=$('#measuring-sheet');\n measure.style.width=current.width+'px';measure.style.height=current.height+'px';\n}\nfunction recalc(){sizeCheck();buildPages()}\nfunction openMenu(){const e=$('#menu-overlay');e.hidden=false;$('#close-menu').focus()}\nfunction closeMenu(){const e=$('#menu-overlay');e.hidden=true;$('#open-menu').focus()}\nfunction menuJump(key){const idx=pages.findIndex(p=>p.key===key || (key==='preface'&&p.type==='text'));\n if(idx>=0){currentPage=idx;showPage()}closeMenu()}\nfunction init(){\n $('#smaller').addEventListener('click',()=>changeSize(-STEP));\n $('#larger').addEventListener('click',()=>changeSize(STEP));\n $('#back').addEventListener('click',()=>shiftPage(-1));\n $('#forward').addEventListener('click',()=>shiftPage(1));\n $('#open-menu').addEventListener('click',openMenu);\n $('#close-menu').addEventListener('click',closeMenu);\n $('#menu-overlay').addEventListener('click',e=>{if(e.target===$('#menu-overlay'))closeMenu()});\n document.querySelectorAll('.menu-item').forEach(x=>x.addEventListener('click',()=>menuJump(x.dataset.target)));\n document.addEventListener('keydown',e=>{\n  if(e.key==='Escape'){$('#menu-overlay').hidden=true;return;}\n  if(!$('#menu-overlay').hidden)return;\n  if(['ArrowLeft','ArrowDown','PageDown',' '].includes(e.key)){e.preventDefault();shiftPage(1)}\n  if(['ArrowRight','ArrowUp','PageUp'].includes(e.key)){e.preventDefault();shiftPage(-1)}\n });\n // Swipe up = next, swipe down = previous. Left/right remain as secondary gestures.\n // Do not let Drive's outer scroll area steal a vertical reading swipe.\n let startX=0,startY=0,touchTime=0,tracking=false;\n const stage=$('#reader-main');\n stage.addEventListener('touchstart',e=>{\n  tracking=e.touches.length===1;\n  if(!tracking)return;\n  startX=e.touches[0].clientX;startY=e.touches[0].clientY;touchTime=Date.now();\n },{passive:true});\n stage.addEventListener('touchmove',e=>{\n  if(!tracking||e.touches.length!==1)return;\n  const dx=e.touches[0].clientX-startX,dy=e.touches[0].clientY-startY;\n  if(Math.abs(dy)>14&&Math.abs(dy)>Math.abs(dx)*1.15&&e.cancelable)e.preventDefault();\n },{passive:false});\n stage.addEventListener('touchend',e=>{\n  if(!tracking||!e.changedTouches.length)return;\n  tracking=false;\n  if(Date.now()-touchTime>1600)return;\n  const dx=e.changedTouches[0].clientX-startX,dy=e.changedTouches[0].clientY-startY;\n  if(Math.abs(dy)>45&&Math.abs(dy)>Math.abs(dx)*1.15){\n   if(e.cancelable)e.preventDefault();\n   shiftPage(dy<0?1:-1);\n  }else if(Math.abs(dx)>65&&Math.abs(dx)>Math.abs(dy)*1.35){\n   if(e.cancelable)e.preventDefault();\n   shiftPage(dx<0?1:-1);\n  }\n },{passive:false});\n stage.addEventListener('touchcancel',()=>{tracking=false},{passive:true});\n let lastWheelAt=0;\n stage.addEventListener('wheel',e=>{\n  if(e.ctrlKey||Math.abs(e.deltaY)<16||Math.abs(e.deltaY)<Math.abs(e.deltaX))return;\n  if(e.cancelable)e.preventDefault();\n  const now=Date.now();if(now-lastWheelAt<560)return;\n  lastWheelAt=now;shiftPage(e.deltaY>0?1:-1);\n },{passive:false});\n let lastWidth=document.documentElement.clientWidth,lastHeight=$('#sheet').clientHeight;\n window.addEventListener('resize',()=>{\n   const w=document.documentElement.clientWidth,h=$('#sheet').clientHeight;\n   if(Math.abs(w-lastWidth)>7||Math.abs(h-lastHeight)>24){\n     lastWidth=w;lastHeight=h;\n     if(!resizeQueued){resizeQueued=true;requestAnimationFrame(()=>{resizeQueued=false;recalc()})}\n   }\n });\n const ready=async()=>{\n   try{if(document.fonts&&document.fonts.ready)await document.fonts.ready;}catch(e){}\n   recalc();\n };\n ready();\n}\nwindow.__WH1_START__=init;\n\n// The fixture starts the same renderer after all runtime decorators are installed.\nconst FIRST_SCAN=11;\nconst LAST_SCAN=30;\nwindow.__FIXTURE_DATA_BEFORE__=JSON.stringify(blocks);\ndocument.addEventListener('DOMContentLoaded',()=>{\n init();\n document.fonts.ready.then(()=>{window.__FIXTURE_READY__=true;});\n});\n</script></body></html>\n";

assert.equal(decorate(decorate(fixture)), decorate(fixture), 'decoration is idempotent');

async function ready(page, html) {
  await page.setContent(html);
  await page.waitForFunction(() => window.__FIXTURE_READY__ && pages.length > 0);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function inspect(page) {
  return page.evaluate(() => {
    const stage = document.getElementById('reader-page');
    const card = stage.querySelector('.figure-bundle');
    const sheet = document.getElementById('sheet');
    const p = pages[currentPage];
    const failures = [];
    const masked = [];
    let textRects = 0;
    function contains(rect, bound, x = true, y = true) {
      return (!x || (rect.left >= bound.left - .5 && rect.right <= bound.right + .5)) &&
        (!y || (rect.top >= bound.top - .5 && rect.bottom <= bound.bottom + .5));
    }
    function check(element, rect, label) {
      if (!contains(rect, {left: 0, top: 0, right: innerWidth, bottom: innerHeight})) failures.push(label + ':viewport');
      for (let a = element.parentElement; a; a = a.parentElement) {
        const s = getComputedStyle(a);
        if ((s.clip && s.clip !== 'auto') || (s.clipPath && s.clipPath !== 'none') ||
            ((s.maskImage || s.webkitMaskImage) && (s.maskImage || s.webkitMaskImage) !== 'none')) masked.push(a.id || a.className);
        const paint = /\b(paint|strict|content)\b/.test(s.contain || '');
        const x = paint || /^(hidden|clip|auto|scroll)$/.test(s.overflowX);
        const y = paint || /^(hidden|clip|auto|scroll)$/.test(s.overflowY);
        if (!x && !y) continue;
        const r = a.getBoundingClientRect();
        const bound = {left: r.left + a.clientLeft, top: r.top + a.clientTop,
          right: r.left + a.clientLeft + a.clientWidth, bottom: r.top + a.clientTop + a.clientHeight};
        if (!contains(rect, bound, x, y)) failures.push(label + ':' + (a.id || a.className));
      }
    }
    const cr = card.getBoundingClientRect(), sr = stage.getBoundingClientRect();
    if (!contains(cr, sr)) failures.push('card:stage');
    check(card, cr, 'card');
    for (const selector of ['.figure-bundle-header', '.figure-bundle-figlabel', '.figure-bundle-explanation']) {
      const element = card.querySelector(selector);
      check(element, element.getBoundingClientRect(), selector);
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(walker.currentNode);
        for (const rect of range.getClientRects()) {
          check(walker.currentNode.parentElement, rect, selector + ':text');
          textRects++;
        }
      }
    }
    return {
      failures, masked, textRects,
      image: card.querySelector('img').src,
      title: card.querySelector('.figure-bundle-title').textContent,
      caption: card.querySelector('.figure-bundle-caption-content').textContent,
      full: pages.filter(x => x.type === 'illustration' && x.group === p.group).map(x => x.description).join(''),
      dataUnchanged: JSON.stringify(blocks) === window.__FIXTURE_DATA_BEFORE__,
      size: fontPx, cssSize: getComputedStyle(document.documentElement).getPropertyValue('--size').trim(),
      stage: {left: sr.left, width: sr.width, height: sr.height},
      sheetWidth: sheet.getBoundingClientRect().width,
      measureWidth: document.querySelector('#measuring-sheet .reading-stage').getBoundingClientRect().width,
      measureHeight: document.querySelector('#measuring-sheet .reading-stage').getBoundingClientRect().height,
      status: window.__WH1_VIEWPORT9_STATUS__ || null,
      stageChanged: stage !== window.__testPreviousStage,
      mainUnchanged: document.getElementById('reader-main') === window.__testMain
    };
  });
}

async function nonTargets(page) {
  return page.evaluate(() => {
    const records = [];
    let retained = true;
    const properties = ['width', 'height', 'minWidth', 'maxWidth', 'marginLeft', 'marginRight',
      'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'writingMode', 'direction',
      'overflowX', 'overflowY', 'clip', 'clipPath', 'maskImage', 'webkitMaskImage', 'transform',
      'isolation', 'fontSize', 'lineHeight', 'textIndent'];
    const describe = element => {
      if (!element) return null;
      const rect = element.getBoundingClientRect(), style = getComputedStyle(element);
      return {rect: ['left', 'top', 'width', 'height'].map(key => Math.round(rect[key] * 100) / 100),
        style: properties.map(key => [key, style[key] || ''])};
    };
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      if (p.type === 'illustration' && [18, 22].includes(Number(p.scan))) continue;
      const before = document.getElementById('reader-page');
      currentPage = i; showPage();
      const after = document.getElementById('reader-page');
      retained = retained && before === after;
      records.push({key: p.key, html: after.innerHTML,
        surfaces: ['#reader-main', '#sheet', '#reader-page', '#reader-page .figure-bundle',
          '#reader-page .figure-bundle-caption-text', '#reader-page .text-flow'].map(selector => describe(document.querySelector(selector)))});
    }
    return {records, retained};
  });
}

async function checkParentChildDiagnostics(browser, engine, output, shell = checkShell, entry = 'diagnostic') {
  const page = await browser.newPage({viewport: {width: 390, height: 666}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    // Use the generated outer page, with automatic book loading removed. Only
    // the existing synthetic fixture enters the sandboxed reader iframe.
    await page.setContent(shell);
    await page.evaluate(() => {
      document.getElementById('setup').hidden = true;
      document.getElementById('reader').style.display = 'block';
    });
    const before = await page.locator('#reader').boundingBox();
    await page.addScriptTag({content: core});
    await page.addScriptTag({content: addon});
    await page.addScriptTag({content: displayCheck});
    await page.evaluate(html => {
      document.getElementById('reader').srcdoc = window.WH1ExactPager.decorate(html);
    }, fixture);
    const frame = await (await page.locator('#reader').elementHandle()).contentFrame();
    await frame.waitForFunction(() => window.__FIXTURE_READY__ && pages.length > 0);
    await frame.evaluate(() => {
      currentPage = pages.findIndex(p => p.type === 'illustration' && p.scan === 22);
      if (currentPage < 0) throw Error('Synthetic source 22 missing');
      showPage();
    });
    await page.waitForFunction(() => {
      const state = window.WH1DisplayCheck?.getState();
      return state?.scan === 22 && state.childStatus === 'applied' && state.boundsCheck === 'inside';
    });
    assert.deepEqual(await page.locator('#reader').boundingBox(), before, 'diagnostics preserve iframe geometry');
    assert.equal(await frame.locator('#current-size').textContent(), '20px');
    assert.equal(await page.evaluate(() => window.WH1DisplayCheck.getState().paintVerified), false);
    await page.locator('#wh1-display-check-button').click();
    assert.equal(await page.locator('#wh1-display-check-panel').isVisible(), true);
    assert.match(await page.locator('#wh1-display-check-scan').textContent(), /22/);
    await page.locator('#wh1-display-check-close').click();
    await page.screenshot({path: path.join(output, `${engine}-${entry}-entry-scan22.png`)});

    // A loaded parent v9 with an incompatible child must remain visibly
    // unapplied. This is distinct from an old parent or a bounds failure.
    const incompatible = fixture.replace(/("scan"\s*:\s*)11/, (_, prefix) => prefix + '12');
    assert.notEqual(incompatible, fixture);
    await page.evaluate(html => {
      document.getElementById('reader').srcdoc = window.WH1ExactPager.decorate(html);
    }, incompatible);
    await page.waitForFunction(() => window.WH1DisplayCheck.getState().childStatus === 'not-applied');
    const state = await page.evaluate(() => window.WH1DisplayCheck.getState());
    assert.equal(state.parentRevision, 'figure-viewport-v9-20261110');
    assert.equal(state.childRevision, null);
    assert.equal(state.guard, 'outside-range');
    assert.equal(state.boundsCheck, 'unverified');
    assert.equal(state.paintVerified, false);
    assert.deepEqual(errors, []);
    return {engine, entry, appliedChild: true, rejectedChild: true, iframeGeometryUnchanged: true};
  } finally { await page.close(); }
}

async function checkHistoryBodyColumns(browser, engine) {
  const templateDir = path.join(root, 'templates/reader/v2');
  const html = fs.readFileSync(path.join(templateDir, 'mixed.html'), 'utf8')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace('<link rel="stylesheet" href="./standard.css">', '');
  const baseStyle = fs.readFileSync(path.join(templateDir, 'standard.css'), 'utf8');
  const bodyStyle = fs.readFileSync(path.join(root, 'reader/library/bookmaker-history-body.css'), 'utf8');
  const observations = [];
  function measure({reference, font}) {
    if (reference) {
      if (Number(document.getElementById('current-size').textContent.replace('px', '')) !== font) changeSize(font - 20);
      currentPage = pages.findIndex(page => page.type === 'text');
      showPage();
      // The neutral range fixture ships one menu; match the four actions of a full-book reader.
      const first = document.getElementById('wh1-start-top');
      if (!document.getElementById('history-test-original')) {
        const originals = document.createElement('button');
        originals.id = 'history-test-original';
        originals.className = 'nav-button';
        originals.textContent = '原本';
        first.before(originals);
      }
      document.getElementById('open-menu').textContent = '全巻';
    } else {
      document.documentElement.style.setProperty('--size', font + 'px');
    }
    const flow = document.querySelector(reference ? '#reader-page .text-flow' : '#text-flow');
    flow.hidden = false;
    const paragraph = document.createElement(reference ? 'p' : 'span');
    if (!reference) {
      paragraph.className = 'paragraph book-paragraph';
      // The BookMaker paragraph renderer makes each logical paragraph a block.
      paragraph.style.setProperty('display', 'block', 'important');
    }
    paragraph.append(document.createTextNode('山'.repeat(100)));
    flow.replaceChildren(paragraph);
    const range = document.createRange();
    const counts = new Map();
    for (let i = 0; i < paragraph.firstChild.length; i++) {
      range.setStart(paragraph.firstChild, i);
      range.setEnd(paragraph.firstChild, i + 1);
      const x = Math.round(range.getBoundingClientRect().x);
      counts.set(x, (counts.get(x) || 0) + 1);
    }
    const selectors = reference
      ? ['#history-test-original','#wh1-start-top','#open-menu','.font-control','#back','#forward']
      : ['#original','#first','#all','.font-control','#prev','#next'];
    const controls = selectors.map(selector => {
      const button = document.querySelector(selector), rect = button.getBoundingClientRect();
      const css = getComputedStyle(button);
      return [Math.round(rect.x),Math.round(rect.width),Math.round(rect.height),css.fontSize,css.fontWeight];
    });
    return {width:flow.clientWidth, height:flow.clientHeight, firstX:[...counts.keys()][0],
      firstThree:[...counts.values()].slice(0, 3), controls};
  }
  for (const [width, height] of [[320, 640], [390, 666], [430, 820], [768, 960]]) {
    const parent = await browser.newPage({viewport:{width, height}});
    const candidate = await browser.newPage({viewport:{width, height}});
    try {
      await parent.setContent(libraryShell);
      await parent.evaluate(html => {
        document.getElementById('setup').hidden = true;
        const reader = document.getElementById('reader');
        reader.style.display = 'block';
        reader.srcdoc = html;
      }, decorate(fixture));
      const child = await (await parent.locator('#reader').elementHandle()).contentFrame();
      await child.waitForFunction(() => window.__FIXTURE_READY__ && pages.length);
      await candidate.setContent(html);
      await candidate.addStyleTag({content:baseStyle});
      await candidate.addStyleTag({content:bodyStyle});
      await candidate.locator('#book-title').evaluate(el => { el.textContent = '表示確認'; });
      // Any ruby in a BookMaker export preallocates space, even when this page has none.
      await candidate.locator('#text-flow').evaluate(el => { el.style.paddingRight = '.55em'; });
      for (const font of [20, 30]) {
        const expected = await child.evaluate(measure, {reference:true, font});
        const actual = await candidate.evaluate(measure, {reference:false, font});
        assert.deepEqual(actual, expected, engine + ' history body at ' + width + '×' + height + ' ' + font + 'px');
        assert.equal(expected.firstThree[0] + 1, expected.firstThree[1], 'one-cell paragraph indent');
        observations.push({engine, viewport:{width, height}, font, flow:actual});
      }
    } finally {
      await Promise.all([parent.close(), candidate.close()]);
    }
  }
  return observations;
}

(async () => {
  const results = [];
  const historyBody = [];
  const diagnostics = [];
  const output = path.join(root, 'wh1-v8-test-results');
  fs.mkdirSync(output, {recursive: true});
  for (const [engine, launcher] of [['chromium', chromium], ['webkit', webkit]]) {
    const browser = await launcher.launch({headless: true});
    try {
      for (const [width, height] of [[390, 666], [375, 640]]) {
        const baseline = await browser.newPage({viewport: {width, height}});
        const page = await browser.newPage({viewport: {width, height}});
        const errors = [];
        baseline.on('pageerror', e => errors.push('baseline: ' + e.message));
        page.on('pageerror', e => errors.push('candidate: ' + e.message));
        await ready(baseline, baselineDecorate(fixture));
        await ready(page, decorate(fixture));
        assert.equal(await page.evaluate(() => window.__WH1_FIGURE_AUDIT_1130__), '20261110-r1', 'real v7 audit guard executes on 99-block fixture');
        assert.equal(await page.evaluate(() => JSON.stringify(pages)), await baseline.evaluate(() => JSON.stringify(pages)), 'all pagination data is unchanged');

        // Source 22 must pass first. Source 18 is checked only after that succeeds.
        for (const scan of [22, 18]) {
          const index = await page.evaluate(scan => pages.findIndex(p => p.type === 'illustration' && p.scan === scan), scan);
          assert.ok(index > 0);
          await baseline.evaluate(index => {currentPage = index; showPage();}, index);
          const expected = await inspect(baseline);
          const before = await page.evaluate(index => {
            currentPage = index - 1; showPage();
            const stage = document.getElementById('reader-page');
            const text = stage.querySelector('.text-flow');
            window.__testPreviousStage = stage;
            window.__testMain = document.getElementById('reader-main');
            return {isText: !!text, font: text && getComputedStyle(text).fontSize,
              mode: text && getComputedStyle(text).writingMode,
              offset: text && text.getBoundingClientRect().left - stage.getBoundingClientRect().left};
          }, index);
          assert.equal(before.isText, true, 'figure is entered from actual vertical text');
          assert.equal(before.font, '20px');
          assert.equal(before.mode, 'vertical-rl');
          assert.ok(Math.abs(before.offset - 30) < .5, 'actual one-column inset is reproduced');
          await page.locator('#forward').click();
          await page.waitForFunction(scan => window.__WH1_VIEWPORT9_STATUS__?.scan === scan &&
            window.__WH1_VIEWPORT9_STATUS__.boundsCheck === 'inside', scan);
          const actual = await inspect(page);
          assert.equal(actual.stageChanged, true, 'target figure receives a fresh stage');
          assert.equal(actual.mainUnchanged, true, 'main gesture surface is preserved');
          assert.deepEqual(actual.failures, [], 'all heading/caption text rects and card stay inside clipping ancestors');
          assert.deepEqual(actual.masked, [], 'fixture has no invented mask or clip-path');
          assert.ok(actual.textRects > 5);
          assert.equal(actual.dataUnchanged, true);
          for (const key of ['image', 'title', 'caption', 'full']) assert.equal(actual[key], expected[key], key + ' payload unchanged');
          assert.equal(actual.size, 20); assert.equal(actual.cssSize, '20px');
          assert.equal(actual.sheetWidth, width);
          assert.ok(Math.abs(actual.stage.left - 12) < .5);
          assert.ok(Math.abs(actual.stage.width - (width - 24)) < .5);
          assert.ok(Math.abs(actual.measureWidth - actual.stage.width) < .5, 'count/live stage widths match');
          assert.ok(Math.abs(actual.measureHeight - actual.stage.height) < .5, 'count/live stage heights match');
          assert.equal(actual.status.paintVerified, false, 'geometry is not mislabeled as iPhone paint verification');
          await page.locator('#wh1-display-revision9').waitFor({state: 'visible'});

          // Repeat real next/back controls: a new target entry gets a new node,
          // while leaving the target preserves the node and parent listeners.
          for (let repeat = 0; repeat < 2; repeat++) {
            await page.evaluate(() => {window.__testPreviousStage = document.getElementById('reader-page');});
            await page.locator('#back').click();
            assert.equal(await page.evaluate(() => document.getElementById('reader-page') === window.__testPreviousStage), true);
            assert.equal(await page.locator('.text-flow').first().evaluate(e => getComputedStyle(e).fontSize), '20px');
            await page.locator('#forward').click();
            assert.equal(await page.evaluate(() => document.getElementById('reader-page') !== window.__testPreviousStage), true);
          }
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          assert.deepEqual((await inspect(page)).failures, []);
          await page.screenshot({path: path.join(output, `${engine}-${width}x${height}-scan${scan}-20px.png`)});

          // The actual wheel handler is on reader-main, outside the replaced node.
          // Reset only the fixture's elapsed time between wheel events.
          await page.waitForTimeout(580);
          await page.locator('#reader-main').evaluate(el => el.dispatchEvent(new WheelEvent('wheel', {deltaY: -80, bubbles: true, cancelable: true})));
          assert.equal(await page.evaluate(() => currentPage), index - 1, 'main wheel navigation still works');
          assert.equal(await page.locator('.text-flow').first().evaluate(e => getComputedStyle(e).writingMode), 'vertical-rl');
          results.push({engine, width, height, scan, size: 20, pass: true, textRects: actual.textRects});
        }

        const expectedOthers = await nonTargets(baseline);
        const actualOthers = await nonTargets(page);
        assert.equal(actualOthers.retained, true, 'all other fixture pages keep the original stage identity');
        assert.deepEqual(actualOthers.records, expectedOthers.records, 'all other scans retain published v8 markup, styles and geometry');
        assert.deepEqual(errors, []);
        await baseline.close();
        await page.close();
      }
      diagnostics.push(await checkParentChildDiagnostics(browser, engine, output));
      diagnostics.push(await checkParentChildDiagnostics(browser, engine, output, libraryShell, 'library'));
      historyBody.push(...await checkHistoryBodyColumns(browser, engine));
      await require('./reader-history-text-browser.cjs')(browser, libraryShell, decorate(fixture));
    } finally {
      await browser.close();
    }
  }
  fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify({
    scope: 'v9 synthetic regression using actual source structure; not private-book or physical-iPhone validation',
    conditions: results.length, results, diagnostics
  }, null, 2));
  fs.writeFileSync(path.join(output, 'history-body-columns.json'), JSON.stringify(historyBody, null, 2));
  console.log('WH1_HISTORY_BODY_PASS ' + historyBody.length + ' shelf body comparisons.');
  console.log('WH1_V9_BROWSER_PASS ' + results.length + ' target conditions, Chromium and WebKit; source22 before source18. Synthetic content only.');
  console.log('WH1_DISPLAY_CHECK_PASS ' + diagnostics.length + ' entry/engine combinations; parent/child distinction and unchanged iframe geometry.');
})().catch(error => {console.error(error); process.exit(1);});
