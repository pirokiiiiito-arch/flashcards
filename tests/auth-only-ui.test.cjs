'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto'),vm=require('node:vm');
const UI=require('../auth-only-ui.js'),src=p=>fs.readFileSync(p,'utf8');
const assetVersion='20261129-auto-sync7';
function uiFixture(){
 class Element{
  constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.attributes={};this.hidden=false;}
  appendChild(child){child.parentNode=this;this.children.push(child);return child;}
  setAttribute(name,value){this.attributes[name]=value;}
 }
 const body=new Element('body'),toolbar=body.appendChild(new Element('div'));
 const document={body,readyState:'loading',addEventListener(){},getElementById(){return null;},querySelector(selector){return selector==='.topbar'?toolbar:null;},createElement:tag=>new Element(tag)};
 const root={document,addEventListener(){}};
 new vm.Script(src('auth-only-ui.js')).runInNewContext({window:root,document});
 return {UI:root.AuthOnlySync,body,toolbar};
}
test('valid authentication never displays routine sync status or asks for authentication',()=>{
 const api={valid:()=>true};for(const status of ['同期中','同期済み','通信エラー','写真未転送','端末保存失敗']){api.status=()=>({status});assert.equal(UI.required(api,true),false);assert.equal(UI.required(api,false),false);}
});
test('an offline hint cannot hide the only reconnect route for an unauthenticated session',()=>{
 const api={valid:()=>false};assert.equal(UI.required(api,true),true);assert.equal(UI.required(api,false),true);
 assert.equal(UI.required(null),true);assert.equal(UI.required({valid(){throw Error('not ready');}}),true);
});
test('UI reuses user-click authentication and never reads credentials, sends network requests or deletes data',()=>{
 const s=src('auth-only-ui.js');assert.ok(s.includes('dialog.append(title,description,connect,dismiss)'));assert.ok(s.includes('entry.api.open()'));
 assert.ok(!/\b(fetch|requestAccessToken|initTokenClient|localStorage|indexedDB)\s*[.(]/.test(s));
 assert.ok(!/access_token|refresh_token|Authorization:/.test(s));assert.ok(s.includes('DOMContentLoaded'));assert.ok(s.includes('root.PlantDriveSync'));assert.ok(s.includes('root.ColorDriveSync'));new vm.Script(s);
});
test('word reconnect stays in the toolbar and retains the real authentication action',()=>{
 const {UI,toolbar}=uiFixture();let connected=false,opened=0;
 const api={valid:()=>connected,open(){opened++;}};
 const entry=UI.attach(api,{app:'words'});
 assert.equal(entry.prompt.parentNode,toolbar);assert.match(entry.prompt.className,/\bauth-only-inline\b/);
 assert.equal(entry.button.textContent,'同期を再接続');assert.equal(entry.prompt.hidden,false);
 entry.button.onclick();assert.equal(opened,1);
 connected=true;UI.refresh(api);assert.equal(entry.prompt.hidden,true);
 connected=false;UI.refresh(api);assert.equal(entry.prompt.hidden,false);
 assert.equal(UI.attach(api,{app:'words'}),entry);assert.equal(toolbar.children.length,1,'refreshes do not duplicate the reconnect action');
});
test('plant and color authentication placement is unchanged',()=>{
 for(const app of ['plants','colors']){
  const {UI,body}=uiFixture(),entry=UI.attach({valid:()=>false,open(){}},{app});
  assert.equal(entry.prompt.parentNode,body);assert.doesNotMatch(entry.prompt.className,/\bauth-only-inline\b/);
  assert.equal(entry.button.textContent,'Google認証が必要です — 接続する');
 }
});
test('existing URLs include static reconnect fallback before the card code starts',()=>{
 const report=JSON.parse(src('auth-only-ui-build.json'));assert.equal(report.new_entry_urls,false);assert.equal(report.asset_version,assetVersion);
 for(const file of report.entry_points){
  const s=src(file),cssAt=s.indexOf('auth-only-ui.css?v='+assetVersion),jsAt=s.indexOf('auth-only-ui.js?v='+assetVersion),bodyAt=s.indexOf('<body>');assert.ok(s.includes('data-auth-only-sync="1"'),file);assert.ok(cssAt>=0&&cssAt<bodyAt,file);assert.ok(jsAt>=0&&jsAt<bodyAt,file);assert.ok(s.includes('id="authStartupFallback"'),file);assert.ok(s.includes('window.AuthOnlySync.openCurrent()'),file);
  const fallback=s.match(/<div id="authStartupFallback"[^>]*>[\s\S]*?<\/div>/)?.[0];assert.ok(fallback,file);
  if(['index.html','word-sync-v2.html'].includes(file)){
   assert.ok(s.includes('<div class="topbar">\n'+fallback),file+' fallback belongs to toolbar');
   assert.match(fallback,/class="auth-only-prompt auth-only-inline"/);assert.match(fallback,/position:static/);assert.doesNotMatch(fallback,/position:fixed/);
   assert.ok(fallback.includes('同期を再接続'));
  }else assert.match(fallback,/position:fixed/,'other applications keep their current fallback');
 }
});
test('routine UI takes no space and word reconnect cannot overlay the editor',()=>{
 const s=src('auth-only-ui.css');assert.ok(s.includes('#wordQuietStatus'));assert.ok(s.includes('.study-quiet-row'));assert.ok(s.includes('[data-sync-build-note]{display:none!important}'));assert.ok(s.includes('.auth-only-prompt[hidden]{display:none!important}'));
 const inline=s.match(/\.auth-only-prompt\.auth-only-inline\{([^}]+)\}/)?.[1];assert.ok(inline);assert.match(inline,/position:static/);assert.match(inline,/inset:auto/);assert.match(inline,/z-index:auto/);
 assert.ok(s.includes('.auth-only-prompt{position:fixed;'),'other applications retain existing placement');
});
test('public offline shells include fresh auth scripts without clearing private caches',()=>{
 for(const p of ['service-worker.js','plants/service-worker.js','colors/service-worker.js','plants/drive-view-worker.js','colors/drive-view-worker.js']){const s=src(p);assert.ok(s.includes('auth-only-ui.js?v='+assetVersion),p);assert.ok(s.includes('auth-only-ui.css?v='+assetVersion),p);new vm.Script(s);}
 for(const p of ['colors/data/review47-loader.js','colors/data/review47-local-loader-v2.js'])assert.ok(src(p).includes('study-quiet-sync.js?v=authentry2'));
});
test('auth, sync, photo data, private cache, order and research are byte-identical',()=>{
 const report=JSON.parse(src('auth-only-ui-build.json'));assert.equal(report.authentication_flow_changed,false);
 for(const [p,expected] of Object.entries(report.protected_sha256))assert.equal(crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),expected,p);
});
