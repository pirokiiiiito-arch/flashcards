/* Opt-in local-only diagnostics; default study UI remains unchanged. */
(function(root){
  'use strict';
  if(!root.document) return;
  let panel, details, showing=false;
  const clean=v=>String(v??'').replace(/Bearer\s+[^\s]+/gi,'Bearer [非表示]').replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g,'[メールアドレス非表示]').slice(0,180);
  const stages=Object.freeze({
    'waiting-lock':'別のタブの同期終了を待っています',
    preparing:'端末の変更を確認しています',account:'接続先を照合しています',
    pull:'Driveの変更履歴を探しています','pull-journal':'Driveの変更履歴を読み込んでいます',
    legacy:'以前の同期データを確認しています',migration:'復元記録を確認しています',
    repair:'未送信の単語を照合しています','upload-images':'変更内容と画像を準備しています',
    'verify-images':'Driveの画像を照合しています','upload-journal':'単語の変更を送信しています',
    'verify-journal':'保存した変更を読み戻しています',apply:'端末に変更を反映しています',
    editing:'編集中の内容を保存するまで反映を待っています',complete:'同期完了を確認しました',idle:'待機中'
  });
  function time(value){
    if(typeof value!=='number'&&typeof value!=='string')return null;
    const n=typeof value==='number'?value:Date.parse(value);
    return Number.isFinite(n)&&n>0&&Number.isFinite(new Date(n).getTime())?n:null;
  }
  const date=value=>value===null?'未確認':new Date(value).toLocaleString('ja-JP',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
  const elapsed=(from,to)=>from===null?'未確認':Math.max(0,Math.floor((to-from)/1000))+'秒';
  function progressLines(st){
    const p=st.progress&&typeof st.progress==='object'?st.progress:{};
    const started=time(p.startedAt),stepStarted=time(p.stepStartedAt),success=time(st.lastSuccessAt);
    const complete=st.status==='同期済み'&&st.pending===0&&p.stage==='complete'&&success!==null&&(started===null||success>=started);
    const end=complete?success:Date.now();
    const lines=[
      '現在の工程：'+(Object.prototype.hasOwnProperty.call(stages,p.stage)?stages[p.stage]:'未確認'),
      '現在の工程の経過：'+elapsed(stepStarted,end),
      '今回の処理の経過：'+elapsed(started,end)
    ];
    const count=value=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;
    if(count(p.completed))lines.push('処理数：'+p.completed+(count(p.total)?' / '+p.total:''));
    else if(count(p.total))lines.push('処理対象数：'+p.total);
    lines.push('今回の同期完了：'+(complete?'確認済み':'未確認'));
    const previous=st.lastError;
    if(previous&&typeof previous==='object'){
      lines.push('直前のエラー：'+(clean(previous.message)||'詳細を確認できません'));
      lines.push('直前のエラー日時：'+date(time(previous.at)));
    }else lines.push('直前のエラー：'+(previous===null?'なし':'未確認'));
    lines.push('最終同期完了を確認した日時：'+date(success));
    return lines;
  }
  function update(){
    if(!showing||!details)return;
    try{
      const list=typeof cards==='undefined'?[]:cards;
      const ids=list.map(x=>String(x.id||'')).filter(Boolean);
      const api=root.WordDriveSync,st=api?.status?.()||{},view=api?.view?.()||{data:{},deleted:{}};
      const live=Object.keys(view.data||{}).filter(k=>k.startsWith('card:')).length;
      const removed=Object.keys(view.deleted||{}).filter(k=>k.startsWith('card:')).length;
      const phase=root.PersistentDriveAuth?.state?.().phase||'不明';
      const legacy=root.WordNetworkRecovery?.diagnostics?.().stage||'未確認';
      const enabled=root.localStorage.getItem('word_drive_primary_v1')==='1';
      details.textContent=[
        '端末の単語数：'+list.length+'件',
        '単語IDの重複：'+(ids.length-new Set(ids).size)+'件 ／ IDなし：'+(list.length-ids.length)+'件',
        'Driveへの切替：'+(enabled?'完了':'未完了'),
        '同期プログラム：'+(api?'読込済み':'未読込'),
        '同期コード：'+(root.WordAutoSyncBuild||'旧版または未読込'),
        'Google認証：'+clean(phase),
        'Drive API認証：'+(api?(api.valid()?'利用可能':'未接続'):'確認できない'),
        '同期処理：'+clean(st.status||'未開始'),
        '送信待ちの変更：'+(typeof st.pending==='number'?st.pending:'不明')+'件',
        '端末内の同期履歴：'+live+'件（未送信分を含む）',
        '取得済み削除履歴：'+removed+'件',
        '旧データ復旧：'+clean(legacy),
        '同期エラー・詳細：'+clean(st.detail||'なし'),
        ...progressLines(st)
      ].join('\n');
    }catch(e){details.textContent='診断表示エラー：'+clean(e?.message||'不明');}
  }
  function show(){
    if(showing){panel?.scrollIntoView?.({block:'nearest'});return;}
    showing=true;
    panel=document.createElement('section');
    panel.style.cssText='background:#fff;border:1px solid #ccd6e2;border-radius:14px;margin:22px 0;padding:16px;line-height:1.6';
    const heading=document.createElement('h2');
    heading.textContent='単語帳の同期診断（読み取り専用）';
    heading.style.cssText='font-size:18px;margin:0 0 8px';
    const note=document.createElement('p');
    note.textContent='単語の内容・認証情報は表示・送信しません。データは変更しません。';
    note.style.cssText='font-size:13px;margin:0 0 10px';
    details=document.createElement('pre');
    details.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.7 system-ui;margin:0';
    panel.append(heading,note,details);
    (document.querySelector('.wrap')||document.body).appendChild(panel);
    update();root.setInterval(update,2000);
    panel.scrollIntoView?.({block:'nearest'});
  }
  const counter=document.getElementById('countText');
  let clicks=0,last=0;
  counter?.addEventListener('click',()=>{
    const now=Date.now();
    clicks=now-last<1800?clicks+1:1;
    last=now;
    if(clicks>=5){clicks=0;show();}
  });
  try{if(new URLSearchParams(root.location.search).has('sync-check'))show();}catch{}
})(typeof window!=='undefined'?window:globalThis);
