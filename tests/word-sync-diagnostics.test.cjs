'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../word-sync-diagnostics.js'),'utf8');
const NOW=Date.parse('2026-11-30T05:30:00Z');
const format=at=>new Date(at).toLocaleString('ja-JP',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});

function fixture({query='?sync-check',count=119,status={},live=count,deleted=3}={}){
  class Element{
    constructor(tag){this.tagName=tag;this.children=[];this.style={};this.listeners=new Map();this.textContent='';}
    append(...children){this.children.push(...children);}
    appendChild(child){this.append(child);return child;}
    addEventListener(name,callback){this.listeners.set(name,callback);}
    scrollIntoView(){}
  }
  let now=NOW,current=status,reads=0;
  const wrap=new Element('main'),counter=new Element('span'),intervals=[];
  const data=Object.fromEntries(Array.from({length:live},(_,i)=>['card:synthetic-'+i,{word:'PRIVATE_WORD_'+i}]));
  data['migration:synthetic']={word:'PRIVATE_MARKER'};
  const removed=Object.fromEntries(Array.from({length:deleted},(_,i)=>['card:removed-'+i,{}]));
  const cards=Array.from({length:count},(_,i)=>({id:'synthetic-'+i,word:'PRIVATE_WORD_'+i,meaning:'PRIVATE_MEANING_'+i}));
  const document={body:wrap,createElement:tag=>new Element(tag),getElementById:id=>id==='countText'?counter:null,querySelector:selector=>selector==='.wrap'?wrap:null};
  const root={document,location:{search:query},localStorage:{getItem(key){reads++;assert.equal(key,'word_drive_primary_v1');return '1';},setItem(){throw Error('diagnostics must never write');}},
    WordDriveSync:{status:()=>current,view:()=>({data,deleted:removed}),valid:()=>true},
    PersistentDriveAuth:{state:()=>({phase:'connected',access_token:'PRIVATE_TOKEN'})},
    WordAutoSyncBuild:'synthetic-build',WordNetworkRecovery:{diagnostics:()=>({stage:'Driveの復元記録を確認しました'})},
    setInterval(callback,ms){assert.equal(ms,2000);intervals.push(callback);return intervals.length;}};
  class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
  vm.runInNewContext(source,{window:root,document,cards,Date:Clock,URLSearchParams,console,fetch(){throw Error('diagnostics must not make requests');}});
  return {wrap,cards,get reads(){return reads;},get text(){return wrap.children[0]?.children[2]?.textContent||'';},
    setStatus(value){current=value;},advance(ms){now+=ms;},refresh(){for(const callback of intervals)callback();},tap(){counter.listeners.get('click')?.();}};
}

test('diagnostics stay opt-in and five taps expose counts without private contents or writes',()=>{
  const f=fixture({query:'',status:{status:'同期中',pending:21}}),before=JSON.stringify(f.cards);
  assert.equal(f.wrap.children.length,0);assert.equal(f.reads,0);
  for(let i=0;i<4;i++)f.tap();assert.equal(f.wrap.children.length,0);
  f.tap();assert.equal(f.wrap.children.length,1);
  assert.match(f.text,/端末の単語数：119件/);
  assert.match(f.text,/端末内の同期履歴：119件（未送信分を含む）/);
  assert.match(f.text,/送信待ちの変更：21件/);
  assert.doesNotMatch(f.text,/PRIVATE_|取得済みDrive履歴/);
  assert.equal(JSON.stringify(f.cards),before);
});

test('a pending image verification shows its stage and elapsed time without treating cache equality as delivery',()=>{
  const f=fixture({status:{status:'同期中',detail:'',pending:21,
    progress:{stage:'verify-images',startedAt:NOW-125000,stepStartedAt:new Date(NOW-60000).toISOString(),completed:3,total:10},
    lastError:{message:'以前の通信失敗',code:'synthetic',at:NOW-180000},lastSuccessAt:NOW-600000}});
  assert.match(f.text,/現在の工程：Driveの画像を照合しています/);
  assert.match(f.text,/現在の工程の経過：60秒/);assert.match(f.text,/今回の処理の経過：125秒/);
  assert.match(f.text,/処理数：3 \/ 10/);assert.match(f.text,/今回の同期完了：未確認/);
  assert.ok(f.text.includes('最終同期完了を確認した日時：'+format(NOW-600000)));
  f.advance(2000);f.refresh();assert.match(f.text,/現在の工程の経過：62秒/);
});

test('retry keeps the previous failure visible; verified completion clears it and freezes elapsed time',()=>{
  const failedAt=NOW-70000,startedAt=NOW-2000;
  const f=fixture({status:{status:'同期中',pending:21,detail:'',
    progress:{stage:'account',startedAt,stepStartedAt:startedAt,completed:null,total:null},
    lastError:{message:'画像の通信が時間内に完了しませんでした',at:failedAt},lastSuccessAt:null}});
  assert.match(f.text,/同期エラー・詳細：なし/);
  assert.match(f.text,/直前のエラー：画像の通信が時間内に完了しませんでした/);
  assert.ok(f.text.includes('直前のエラー日時：'+format(failedAt)));
  assert.doesNotMatch(f.text,/処理数：|処理対象数：/);
  f.setStatus({status:'同期済み',pending:0,progress:{stage:'complete',startedAt,stepStartedAt:NOW,completed:null,total:null},lastError:null,lastSuccessAt:NOW});
  f.refresh();assert.match(f.text,/今回の同期完了：確認済み/);assert.match(f.text,/直前のエラー：なし/);
  assert.match(f.text,/今回の処理の経過：2秒/);assert.doesNotMatch(f.text,/直前のエラー日時：/);
  f.advance(60000);f.refresh();assert.match(f.text,/今回の処理の経過：2秒/);
});

test('older cores and missing timing evidence report unverified instead of invented completion',()=>{
  const f=fixture({count:105,status:{status:'同期済み',pending:0}});
  for(const line of ['現在の工程：未確認','現在の工程の経過：未確認','今回の処理の経過：未確認','今回の同期完了：未確認','直前のエラー：未確認','最終同期完了を確認した日時：未確認'])assert.ok(f.text.includes(line),line);
  f.setStatus({status:'同期済み',pending:0,progress:{stage:'complete',startedAt:NOW,stepStartedAt:NOW},lastSuccessAt:NOW-1000,lastError:null});
  f.refresh();assert.match(f.text,/今回の同期完了：未確認/,'a previous success does not certify a later attempt');
});

test('waiting on another tab is distinguished from uploading, and invalid counters remain hidden',()=>{
  const f=fixture({status:{status:'同期中',pending:0,progress:{stage:'waiting-lock',startedAt:NOW-3000,stepStartedAt:NOW-3000,completed:NaN,total:Infinity},lastError:null,lastSuccessAt:null}});
  assert.match(f.text,/現在の工程：別のタブの同期終了を待っています/);
  assert.doesNotMatch(f.text,/処理数：|処理対象数：|NaN|Infinity/);
  f.setStatus({status:'同期中',progress:{stage:'PRIVATE_UNRECOGNIZED_STAGE',startedAt:'invalid',stepStartedAt:null,completed:null,total:4}});
  f.refresh();assert.match(f.text,/現在の工程：未確認/);assert.match(f.text,/処理対象数：4/);
  assert.doesNotMatch(f.text,/PRIVATE_UNRECOGNIZED_STAGE/);
});

test('error history uses the existing credential and address redaction and omits private error metadata',()=>{
  const f=fixture({status:{status:'同期中',pending:21,detail:'Bearer current-secret person@example.invalid',
    lastError:{message:'Bearer previous-secret another@example.invalid',at:NOW-1000,code:'PRIVATE_CODE',token:'PRIVATE_TOKEN',word:'PRIVATE_WORD'}}});
  assert.match(f.text,/同期エラー・詳細：Bearer \[非表示\] \[メールアドレス非表示\]/);
  assert.match(f.text,/直前のエラー：Bearer \[非表示\] \[メールアドレス非表示\]/);
  assert.doesNotMatch(f.text,/current-secret|previous-secret|example\.invalid|PRIVATE_/);
});
