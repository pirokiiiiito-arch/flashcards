'use strict';
(() => {
  const ROOT_ID = '1WPpY1os7llCyFaDa9C7Bf7vDQb0ee31j';
  const SCOPES = 'https://www.googleapis.com/auth/drive.readonly';
  const CLIENT_KEY = 'PRIVATE_BOOKSHELF_GOOGLE_CLIENT_ID';
  // Use the public OAuth client already configured for the three flashcard apps.
  // The bookshelf asks for drive.readonly separately; appdata permission alone is insufficient.
  const SHARED_CLIENT_ID = String(window.FLASHCARDS_DRIVE_CONFIG?.clientId || '').trim();
  const PREVIEW = {id:'wh1',title:'世界の歴史1',subtitle:'全274枚・縦書き読書版',scans:274,
    status:'OCR全字校正継続中',totalBytes:400389725,parts:[]};
  // Integrated UK Interiors reading edition: 82 continuous scans, OCR verification ongoing.
  // This preview stores no book bytes; images and text are downloaded privately from Drive.
  const UK_PREVIEW = {id:'uk-interiors',title:'図説 英国のインテリア史',subtitle:'全82枚・通し番号で一冊読書',scans:82,
    status:'画面全体ピンチ拡大v3／OCR独立校正継続中',totalBytes:126760402,parts:[]};
  const NINE_STORIES = {id:'nine-stories',title:'ナイン・ストーリーズ',sortTitle:'ないんすとーりーず',
    subtitle:'全286枚・統合確認版',scans:286,status:'本文校正中',parts:[]};
  const $ = id => document.getElementById(id);
  let books=[PREVIEW,UK_PREVIEW,NINE_STORIES], savedIds=new Set(), selected=null, accessToken=null, expiry=0, pendingDownload=null;
  let connectForBook=null;
  // Each book has its own device-local removal record. Concurrent tabs cannot
  // overwrite another book's choice. Book bytes and reading positions stay intact.
  const REMOVED_BOOK_PREFIX='PRIVATE_BOOKSHELF_REMOVED_V1:';
  let shelfRemovals=new Map(),shelfStorageReady=true,editingShelf=false;
  const selectedBookIds=new Set();
  let pendingRemovalIds=[];
  const updateParam=new URLSearchParams(location.search).get('update');
  const requestedUpdate=updateParam&&/^[a-zA-Z0-9_-]{1,90}$/.test(updateParam)?updateParam:null;
  let tokenClient=null, connected=false, isRefreshing=false;
  const num = new Intl.NumberFormat('ja-JP');
  // Sort visible book titles by Japanese reading, independent of Drive/catalog insertion order.
  // Catalog entries can provide sortTitle for future books with ambiguous kanji readings.
  const titleCollator = new Intl.Collator('ja', {numeric:true, sensitivity:'variant'});
  const knownReadings = new Map([
    ['図説 英国のインテリア史', 'ずせつ えいこくのいんてりあし'],
    ['図でみる 洋家具の歴史と様式', 'ずでみる ようかぐのれきしとようしき']
  ]);
  function shelfSortTitle(book) {
    const reading = typeof book.sortTitle === 'string' ? book.sortTitle.trim() : '';
    if(reading) return reading.normalize('NFKC');
    const title = String(book.title || '').normalize('NFKC').replace(/\s+/g, ' ').trim();
    if(/^世界の歴史(?=\s*\d)/.test(title)) return title.replace(/^世界の歴史/, 'せかいのれきし');
    return knownReadings.get(title) || title;
  }
  function compareBookTitles(a, b) {
    return titleCollator.compare(shelfSortTitle(a), shelfSortTitle(b))
      || titleCollator.compare(a.title, b.title)
      || titleCollator.compare(a.id, b.id);
  }
  function readShelfRemovals(){
    const records=new Map();
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);
      if(!key?.startsWith(REMOVED_BOOK_PREFIX))continue;
      const id=key.slice(REMOVED_BOOK_PREFIX.length);
      if(!/^[a-zA-Z0-9_-]{1,90}$/.test(id))continue;
      const raw=localStorage.getItem(key);if(raw===null)continue;
      let value;try{value=JSON.parse(raw);}catch(_){value=null;}
      // Keep a damaged removal record hidden until the user explicitly restores it.
      const known=books.find(book=>book.id===id);
      records.set(id,{id,title:typeof value?.title==='string'&&value.title.trim()?value.title.slice(0,140):known?.title||id,
        sortTitle:typeof value?.sortTitle==='string'?value.sortTitle.slice(0,140):'',
        subtitle:typeof value?.subtitle==='string'?value.subtitle.slice(0,170):'',
        scans:Number(value?.scans)||null,totalBytes:Number(value?.totalBytes)||0,parts:[]});
    }
    return records;
  }
  function refreshShelfRemovals(){
    try{shelfRemovals=readShelfRemovals();shelfStorageReady=true;return true;}
    catch(_){shelfStorageReady=false;return false;}
  }
  function setEditingShelf(value){
    if(pendingDownload){say('本の保存が終わってから編集してください。');return;}
    if(value&&!refreshShelfRemovals()){say('本棚の編集情報を読み込めません。端末の保存設定を確認してください。');return;}
    editingShelf=value;selectedBookIds.clear();renderShelf();
  }
  function updateEditControls(){
    $('editButton').textContent=editingShelf?'完了':'編集';
    $('editButton').setAttribute('aria-pressed',String(editingShelf));
    $('editToolbar').hidden=!editingShelf;
    $('selectionCount').textContent=`${num.format(selectedBookIds.size)}冊を選択中`;
    $('removeSelectedBooks').disabled=!selectedBookIds.size||!shelfStorageReady||!!pendingDownload;
    $('removedBooksButton').hidden=!shelfRemovals.size;
    $('removedBooksButton').textContent=`削除した本（${num.format(shelfRemovals.size)}冊）`;
  }
  function toggleBookSelection(book){
    if(!editingShelf||shelfRemovals.has(book.id))return;
    if(selectedBookIds.has(book.id))selectedBookIds.delete(book.id);else selectedBookIds.add(book.id);
    renderShelf();
  }
  function askRemoveSelectedBooks(){
    if(!editingShelf||pendingDownload)return;
    pendingRemovalIds=books.filter(book=>selectedBookIds.has(book.id)&&!shelfRemovals.has(book.id)).map(book=>book.id);
    if(!pendingRemovalIds.length)return;
    const list=$('deleteBooksList');list.replaceChildren();
    for(const id of pendingRemovalIds){const item=document.createElement('li');item.textContent=books.find(book=>book.id===id).title;list.append(item);}
    $('deleteBooksTitle').textContent=`${num.format(pendingRemovalIds.length)}冊を本棚から削除しますか？`;
    $('deleteBooksDialog').showModal();
  }
  function removeSelectedBooks(){
    if(!editingShelf||pendingDownload||!$('deleteBooksDialog').open)return;
    if(!refreshShelfRemovals()){say('削除情報を保存できません。端末の保存設定を確認してください。');return;}
    let removed=0,failed=0;
    for(const id of pendingRemovalIds){
      if(shelfRemovals.has(id)){selectedBookIds.delete(id);continue;}
      const book=books.find(row=>row.id===id);if(!book)continue;
      const record={id:book.id,title:book.title,sortTitle:book.sortTitle||'',subtitle:book.subtitle||'',
        scans:book.scans||null,totalBytes:book.totalBytes||0,removedAt:Date.now()};
      try{
        localStorage.setItem(REMOVED_BOOK_PREFIX+id,JSON.stringify(record));
        shelfRemovals.set(id,{...record,parts:[]});selectedBookIds.delete(id);removed++;
        if(selected?.id===id){selected=null;closeSheet('book');}
      }catch(_){failed++;}
    }
    pendingRemovalIds=[];$('deleteBooksDialog').close();renderShelf();
    if(failed)say(removed?`${removed}冊を削除しました。${failed}冊は保存できず、本棚に残っています。`:'削除情報を保存できませんでした。本棚の内容は変更していません。');
    else if(removed)say(`${num.format(removed)}冊を本棚から削除しました。「削除した本」から戻せます。`);
    $('editButton').focus({preventScroll:true});
  }
  function renderRemovedBooks(){
    const list=$('removedBooksList');list.replaceChildren();
    const removed=Array.from(shelfRemovals.values()).sort(compareBookTitles);
    for(const book of removed){
      const item=document.createElement('li'),title=document.createElement('span'),button=document.createElement('button');
      title.textContent=book.title;button.type='button';button.className='restore-book-button';button.textContent='本棚に戻す';
      button.setAttribute('aria-label',`${book.title}を本棚に戻す`);button.onclick=()=>restoreShelfBook(book);
      item.append(title,button);list.append(item);
    }
    $('noRemovedBooks').hidden=removed.length!==0;
  }
  function restoreShelfBook(book){
    try{localStorage.removeItem(REMOVED_BOOK_PREFIX+book.id);}
    catch(_){say('本棚に戻せませんでした。端末の保存設定を確認してください。');return;}
    shelfRemovals.delete(book.id);
    if(!books.some(row=>row.id===book.id))books.push({...book,parts:[]});
    renderShelf();renderRemovedBooks();
    say(`「${book.title}」を本棚に戻しました。`);$('removedBooksClose').focus({preventScroll:true});
  }
  const say = (message) => {const t=$('toast');t.textContent=message;t.hidden=false;clearTimeout(say.timer);say.timer=setTimeout(()=>t.hidden=true,4500);};
  const setCloud = (title,detail,live=false) => {$('cloudTitle').textContent=title;$('cloudMessage').textContent=detail;connected=live;$('connectButton').textContent=live?'接続済み':'接続する';};
  const nice = value => Number.isFinite(Number(value)) ? `${Math.round(Number(value)/1024/1024)} MB` : '容量不明';
  const clientIdPattern=/^[0-9]+-[a-z0-9-]+\.apps\.googleusercontent\.com$/i;
  function openSheet(prefix) {$(prefix+'Backdrop').hidden=false;$(prefix+'Panel').hidden=false;document.body.style.overflow='hidden';}
  function closeSheet(prefix) {$(prefix+'Backdrop').hidden=true;$(prefix+'Panel').hidden=true;document.body.style.overflow='';}
  function openSettings() { $('clientId').value=localStorage.getItem(CLIENT_KEY)||SHARED_CLIENT_ID||''; openSheet('settings'); }
  function closeSettings() {connectForBook=null;closeSheet('settings');}
  function normalizeTitle(filename) {
    let base=filename.replace(/\.zip$/i,'').replace(/\.part\d+$/i,'');
    base=base.replace(/[_ ]?(?:全\d+枚)?[_ ]?(?:統合書籍データ|一冊統合(?:完成)?版)$/,'');
    return base.replace(/_/g,' ').trim()||filename;
  }
  function safeBook(b) {
    if(!b||typeof b.id!=='string'||!/^[a-zA-Z0-9_-]{1,90}$/.test(b.id))return null;
    if(typeof b.title!=='string'||!b.title.trim()||!Array.isArray(b.parts))return null;
    const parts=b.parts.filter(p=>p&&/^[A-Za-z0-9_-]{12,128}$/.test(p.id||'')&&Number(p.size)>0)
      .map(p=>({id:p.id,name:String(p.name||''),size:Number(p.size)}));
    if(parts.length!==b.parts.length)return null;
    return {id:b.id,editionUpdate:b.editionUpdate===true,title:b.title.slice(0,140),sortTitle:typeof b.sortTitle==='string'?b.sortTitle.slice(0,140):'',subtitle:String(b.subtitle||'').slice(0,170),
      status:String(b.status||''),scans:Number(b.scans)||null,totalBytes:Number(b.totalBytes)||parts.reduce((s,p)=>s+p.size,0),parts,coverFileId:/^[A-Za-z0-9_-]{12,128}$/.test(b.coverFileId||'')?b.coverFileId:null,format:'unified-zip-v1',
      ...(b.draftV1 ? {draftV1:b.draftV1} : {})};
  }
  async function refreshSaved() {
    const meta=await LibraryDB.listMeta().catch(()=>[]);
    savedIds=new Set(meta.filter(m=>m.id!=='uk-interiors'||Number(m.size)===126760402).map(m=>m.id));
    if(!savedIds.has('wh1') && await LibraryDB.hasBook('wh1')) savedIds.add('wh1');
    const temp=meta.filter(m=>!books.some(b=>b.id===m.id)).map(m=>({id:m.id,title:m.title||m.id,sortTitle:m.sortTitle||'',
      subtitle:m.subtitle||'端末に保存済み',scans:m.scans,totalBytes:m.size,parts:[],
      status:m.draftBook?.status||'端末保存済み',registrationChannel:m.draftBook?'auto-ocr':undefined}));
    for(const b of temp)books.push(b);
    books.sort(compareBookTitles);
    renderShelf();
  }
  function card(book,index) {
    const button=document.createElement('button');button.type='button';button.className='book-card';
    button.dataset.bookId=book.id;
    button.setAttribute('aria-label',`${book.title}を${editingShelf?(selectedBookIds.has(book.id)?'選択解除':'選択'):'開く'}`);
    if(editingShelf){button.setAttribute('aria-pressed',String(selectedBookIds.has(book.id)));button.classList.add('book-card-editing');}
    if(editingShelf&&selectedBookIds.has(book.id))button.classList.add('book-card-selected');
    const wrap=document.createElement('span');wrap.className='cover-wrap';
    const cover=document.createElement('span');cover.className='cover';
    // All bookshelf covers are text-only, including downloaded and offline books.
    const txt=document.createElement('span');txt.className='cover-title';txt.textContent=book.title;cover.append(txt);
    const titleLength=Array.from(book.title).length;
    if(titleLength>48)cover.classList.add('cover-title-very-long');
    else if(titleLength>26)cover.classList.add('cover-title-long');
    if(book.scans){const n=document.createElement('small');n.textContent=`全${num.format(book.scans)}枚`;cover.append(n);}
    wrap.append(cover);
    if(editingShelf){const mark=document.createElement('span');mark.className='book-select-mark';mark.setAttribute('aria-hidden','true');mark.textContent=selectedBookIds.has(book.id)?'✓':'';wrap.append(mark);}
    if(savedIds.has(book.id)){const s=document.createElement('span');s.className='cover-state';s.textContent='端末に保存済み';wrap.append(s);}
    const info=document.createElement('span');const title=document.createElement('span');title.className='book-name';title.textContent=book.title;
    const sub=document.createElement('span');sub.className='book-sub';sub.textContent=book.registrationChannel==='auto-ocr'?book.status:book.subtitle||((book.totalBytes)?nice(book.totalBytes):'統合読書版');info.append(title,sub);
    button.append(wrap,info);button.onclick=()=>editingShelf?toggleBookSelection(book):showBook(book);
    return button;
  }
  function renderShelf(){const q=$('searchInput').value.trim().toLowerCase();const target=$('shelf');
    const focusedId=document.activeElement?.classList?.contains('book-card')?document.activeElement.dataset.bookId:null;
    target.replaceChildren();
    const visible=books.filter(b=>!shelfRemovals.has(b.id));
    for(const id of selectedBookIds)if(!visible.some(book=>book.id===id))selectedBookIds.delete(id);
    const matching=visible.filter(b=>b.title.toLowerCase().includes(q)).sort(compareBookTitles);
    matching.forEach((b,i)=>target.append(card(b,i)));
    $('bookCount').textContent=String(visible.length);$('emptyState').hidden=matching.length!==0;
    $('emptyState').textContent=q?'該当する書籍はありません。':shelfRemovals.size?'本棚に本がありません。「編集」の「削除した本」から戻せます。':'本棚に本がありません。Google Driveに接続すると本を表示できます。';
    updateEditControls();
    if(focusedId)Array.from(target.children).find(node=>node.dataset.bookId===focusedId)?.focus({preventScroll:true});
  }
  async function hasNewEdition(book){
    if(!book||!savedIds.has(book.id))return false;
    const meta=await LibraryDB.getMeta(book.id);
    if(!meta)return false;
    if(book.registrationRoot&&book.parts.length&&tokenValid()){
      if(meta.registrationRoot&&meta.registrationRoot!==book.registrationRoot)return true;
      if(Boolean(meta.draftBook)!==(book.registrationChannel==='auto-ocr'))return true;
      if(!meta.registrationRoot&&(book.registrationChannel!=='existing'||meta.subtitle!==book.subtitle||meta.size!==book.totalBytes))return true;
    }
    return await LibraryDB.savedEditionState?.(meta)==='changed';
  }
  async function currentSavedBook(book){
    const meta=await LibraryDB.getMeta(book.id);
    if(meta?.draftBook && book.registrationChannel==='auto-ocr' && tokenValid() && book.parts.length){
      return book.registrationRoot===meta.registrationRoot;
    }
    return await LibraryDB.savedEditionState?.(meta,true)==='current';
  }
  async function showBook(book){if(shelfRemovals.has(book.id))return;selected=book; $('detailTitle').textContent=book.title;
    const proof=book.sourceProof;
    const total=proof?.batches.reduce((sum,[start,end])=>sum+end-start+1,0);
    const regions=proof?.scopeBatches.reduce((sum,batch)=>sum+batch.matchedRegions,0);
    const progress=proof ? `原本照合完了 ${total-proof.pendingScans}／${total}枚（${proof.batches.filter(row=>row[2]===0).length}／${proof.batches.length}分冊）${regions?'・照合済みの箇所 '+num.format(regions)+'件':''}` : '';
    $('detailSub').textContent=[book.subtitle||'',book.totalBytes?nice(book.totalBytes):'',book.status||'',progress].filter(Boolean).join(' ／ ');
    const local=savedIds.has(book.id),signedIn=tokenValid();
    const unavailable=!local&&signedIn&&!book.parts.length;
    $('detailStatus').textContent=local?'この端末に保存されています。通信なしで開けます。':signedIn?'Google Driveから初回だけ書籍データを保存します。':'Google Driveに接続すると、この端末に保存して読めます。';
    $('primaryBookAction').textContent=local?'続きを読む':signedIn?'Google Driveから保存して読む':'Google Driveを接続する';
    $('readSavedBook').hidden=!local;
    $('primaryBookAction').disabled=unavailable||local;
    $('removeBook').hidden=!local;
    $('downloadProgress').hidden=true;openSheet('book');
    const update=await hasNewEdition(book);
    if(selected!==book||$('bookPanel').hidden)return;
    const repairLink=local&&requestedUpdate===book.id;
    let revisionKnown=false;
    if(repairLink&&!update)revisionKnown=await currentSavedBook(book);
    if(selected!==book||$('bookPanel').hidden)return;
    $('readSavedBook').hidden=!local||(!update&&!(repairLink&&!revisionKnown));
    if(update){
      $('detailStatus').textContent='この端末には旧版が保存されています。修正版でも前回の読書位置を引き継ぎます。';
      $('primaryBookAction').textContent=signedIn?'修正版を保存して読む':'Google Driveに接続して修正版を取得';
    }else if(repairLink){
      if(revisionKnown){
        $('detailStatus').textContent='この端末には現在の登録版が保存されています。';
      }else{
        $('detailStatus').textContent='保存版の更新状況を確認できません。Google Driveに接続して本棚を確認できます。';
        $('primaryBookAction').textContent=signedIn?'本棚を更新して確認':'Google Driveに接続して確認';
      }
    }
    if(unavailable)$('detailStatus').textContent='Google Driveに書籍データが見つかりません。本棚に戻って「更新」を押してください。';
    $('removeBook').hidden=!local || book.id==='wh1' && !(await LibraryDB.getMeta('wh1'));
    $('primaryBookAction').disabled=unavailable;
  }
  async function primaryAction(){if(!selected)return;
    const book=selected,update=await hasNewEdition(book);
    if(book!==selected||pendingDownload)return;
    if(update){
      if(!tokenValid()){connectForBook=book.id;closeSheet('book');openSettings();return;}
      const meta=await LibraryDB.getMeta(book.id);
      if(book.parts.length&&book.registrationRoot&&(book.registrationRoot!==meta?.registrationRoot||Boolean(meta?.draftBook)!==(book.registrationChannel==='auto-ocr'))){await download(book);return;}
      if(await refreshCloud()&&selected?.id===book.id){
        const refreshed=books.find(row=>row.id===book.id);
        if(refreshed?.parts.length&&refreshed.registrationRoot!==meta?.registrationRoot)await showBook(refreshed);
        else say('Driveの修正版を取得できませんでした。接続先を確認してもう一度更新してください。');
      }
      return;
    }
    if(savedIds.has(book.id)&&requestedUpdate===book.id&&
       !(await currentSavedBook(book))){
      if(!tokenValid()){connectForBook=book.id;closeSheet('book');openSettings();}
      else if(await refreshCloud()&&selected?.id===book.id)await showBook(books.find(row=>row.id===book.id)||book);
      return;
    }
    if(savedIds.has(selected.id)){location.href=readerHref(selected);return;}
    if(!tokenValid()){connectForBook=book.id;closeSheet('book');openSettings();return;}
    if(book.parts.length)await download(book);
  }
  function readerHref(book){if(book.id==='uk-interiors')return `../british-interiors/full/?id=${encodeURIComponent(book.id)}&v=uk-wh1-text-geometry-v1-20261115`;return window.WH1ReaderRouting?.href(book)||`./read.html?id=${encodeURIComponent(book.id)}`;}
  async function deleteLocal(){if(!selected)return;
    if(!confirm(`${selected.title}の端末保存データを削除しますか？Google Driveの原本は消えません。`))return;
    try{await LibraryDB.removeBook(selected.id);savedIds.delete(selected.id);closeSheet('book');renderShelf();say('端末保存データを削除しました');}
    catch(e){say('削除できません: '+e.message);}
  }
  const tokenValid=()=>!!accessToken&&Date.now()<expiry;
  async function loadGoogleScript(){if(window.google?.accounts?.oauth2)return;
    await new Promise((resolve,reject)=>{
      const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.async=true;s.defer=true;
      s.onload=()=>window.google?.accounts?.oauth2?resolve():reject(new Error('Google認証が読み込まれません'));
      s.onerror=()=>reject(new Error('Google認証に接続できません。通信状態を確認してください'));
      document.head.append(s);
    });
  }
  async function googleSignIn(){const id=($('clientId').value||localStorage.getItem(CLIENT_KEY)||SHARED_CLIENT_ID||'').trim();
    if(!clientIdPattern.test(id)){openSettings();say('Googleのウェブ用OAuthクライアントIDを設定してください');return;}
    localStorage.setItem(CLIENT_KEY,id);
    if(!window.google?.accounts?.oauth2){
      setCloud('Google認証を準備中','読み込み完了後にもう一度接続してください');
      try{await loadGoogleScript();say('Google認証の準備ができました。もう一度「接続」を押してください。');}
      catch(e){say('Google認証の準備に失敗：'+(e.message||e));}
      return;
    }
    try{setCloud('Googleに接続中','許可画面が表示される場合があります');
      // Must request an OAuth popup in the original user activation, not after an awaited script load.
      const result=await new Promise((resolve,reject)=>{
        tokenClient=google.accounts.oauth2.initTokenClient({client_id:id,scope:SCOPES,
          callback:r=>r?.access_token?resolve(r):reject(new Error(r?.error_description||r?.error||'認証がキャンセルされました')),
          error_callback:e=>reject(new Error(e?.message||e?.type||'認証画面を開けません'))});
        tokenClient.requestAccessToken({prompt:accessToken?'':'consent'});
      });
      accessToken=result.access_token;expiry=Date.now()+Math.max(30,Number(result.expires_in||3600)-60)*1000;
      const bookId=connectForBook;
      closeSettings();setCloud('Google Driveに接続済み','書籍データは非公開のままです',true);
      if(await refreshCloud()&&bookId&&(!selected||selected.id===bookId)&&$('bookPanel').hidden&&$('settingsPanel').hidden){
        const refreshed=books.find(book=>book.id===bookId);
        if(refreshed)await showBook(refreshed);
        else say('接続したGoogle Driveの本棚にこの本が見つかりません。');
      }
    }catch(e){setCloud('Google Driveと未接続',e.message||'接続できません');say('Google連携: '+(e.message||String(e)));}
  }
  async function driveRequest(url,signal=null){if(!tokenValid())throw new Error('Google Driveに再接続してください');
    const r=await fetch(url,{headers:{Authorization:`Bearer ${accessToken}`},signal,cache:'no-store'});
    if(r.status===401){accessToken=null;throw new Error('Googleの認証期限が切れました。再接続してください');}
    if(!r.ok){let detail='';try{const j=await r.json();detail=j.error?.message||'';}catch(_){}
      throw new Error(`Google Drive API エラー ${r.status}${detail?'：'+detail:''}`);}
    return r;
  }
  function escapeQ(s){return s.replace(/\\/g,'\\\\').replace(/'/g,"\\'");}
  async function listFolder(){let token='',all=[];
    do{const p=new URLSearchParams({q:`'${escapeQ(ROOT_ID)}' in parents and trashed=false`,pageSize:'1000',fields:'nextPageToken,files(id,name,mimeType,size,modifiedTime)',orderBy:'name',supportsAllDrives:'true',includeItemsFromAllDrives:'true'});
      if(token)p.set('pageToken',token);
      const res=await driveRequest('https://www.googleapis.com/drive/v3/files?'+p);
      const j=await res.json();all=all.concat(j.files||[]);token=j.nextPageToken||'';
    }while(token&&all.length<25000);
    return all;
  }
  function discoveredBooks(files) {
    const singles=[],groups=new Map();
    for(const f of files){
      if(/\.zip$/i.test(f.name||'')){
        const metadata=f.name==='ナイン・ストーリーズ_一冊統合版.zip'?NINE_STORIES:
          {id:`g_${f.id}`,title:normalizeTitle(f.name),subtitle:'Google Driveの統合ZIP'};
        const b=safeBook({...metadata,totalBytes:Number(f.size),parts:[{id:f.id,name:f.name,size:Number(f.size)}]});
        if(b)singles.push(b);
      }else{
        const m=String(f.name||'').match(/^(.*)\.part(\d{2,3})$/i);
        if(m){const key=m[1],g=groups.get(key)||[];g.push({index:Number(m[2]),id:f.id,name:f.name,size:Number(f.size)});groups.set(key,g);}
      }
    }
    for(const [base,group] of groups){group.sort((a,b)=>a.index-b.index);
      if(group.length<2||group.some((p,i)=>p.index!==i+1)||group.some(p=>!Number.isFinite(p.size)||p.size<=0))continue;
      const uk=base.includes('英国のインテリア史')&&base.includes('一冊統合読書版')&&group.length===4;
      const b=uk?safeBook({id:'uk-interiors',title:'図説 英国のインテリア史',subtitle:'全82枚・通し番号で一冊読書',
        status:'画面全体ピンチ拡大v3／OCR独立校正継続中',scans:82,parts:group,
        totalBytes:group.reduce((sum,p)=>sum+p.size,0)}):
        safeBook({id:`g_${group[0].id}`,title:normalizeTitle(base),subtitle:`Google Drive／${group.length}分割`,parts:group,
        totalBytes:group.reduce((sum,p)=>sum+p.size,0)});if(b)singles.push(b);
    }
    // Prefer the newest of the v1/v2/v3 UK bundles; retain prior copies in Drive as a safety backup.
    singles.sort((a,b)=>a.id==='uk-interiors'&&b.id==='uk-interiors' ? String(b.parts?.[0]?.name||'').localeCompare(String(a.parts?.[0]?.name||'')) : 0);
    return singles;
  }
  async function refreshCloud(){if(isRefreshing)return;
    if(!tokenValid()){openSettings();say('Google Driveへの接続が必要です');return;}
    isRefreshing=true;$('refreshButton').disabled=true;setCloud('本棚を同期中','Google Drive内の書籍を確認しています',true);
    try{
      const files=await listFolder();const indexFile=files.find(f=>f.name==='bookshelf.json');
      let catalog=[];
      if(indexFile){const res=await driveRequest(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(indexFile.id)}?alt=media`);
        const json=await res.json();if(json?.schema===1&&Array.isArray(json.books))catalog=json.books.map(safeBook).filter(Boolean);
      }
      const found=discoveredBooks(files);
      const rejectedIds=new Set([...catalog,...found].map(b=>b.id));
      const previous=books.filter(b=>b.registrationRoot && b.registrationChannel!=='auto-ocr' && rejectedIds.has(b.id));
      const admitted=await LibraryDB.catalogFilter([...catalog,...found,...previous]);
      const seen=new Set();books=[];
      for(const b of admitted){if(seen.has(b.id))continue;seen.add(b.id);books.push(b);}
      if(!books.some(x=>x.id==='wh1'))books.unshift(PREVIEW);
      if(!books.some(x=>x.id===UK_PREVIEW.id))books.push(UK_PREVIEW);
      if(!books.some(x=>x.id===NINE_STORIES.id))books.push(NINE_STORIES);
      // The shelf renderer applies the same title order for cloud, offline and search results.
      await refreshSaved();
      if(selected&&!pendingDownload&&!$('bookPanel').hidden){
        const refreshed=books.find(row=>row.id===selected.id);
        if(refreshed)await showBook(refreshed);
      }
      setCloud('Google Driveに接続済み',`${$('bookCount').textContent}冊の書籍を同期しました`,true);
      return true;
    }catch(e){setCloud('同期できませんでした',e.message||'再接続をお試しください');say('同期エラー: '+(e.message||String(e)));}
    finally{isRefreshing=false;$('refreshButton').disabled=false;}
  }
  async function assertZip(blob){
    if(blob.size<22)throw new Error('統合ZIPのサイズが小さすぎます');
    const first=new DataView(await blob.slice(0,4).arrayBuffer());
    if(first.getUint32(0,true)!==0x04034b50)throw new Error('ZIP先頭のデータが正しくありません');
    const tail=new DataView(await blob.slice(Math.max(0,blob.size-70000)).arrayBuffer());
    let valid=false;for(let i=tail.byteLength-22;i>=0;i--){if(tail.getUint32(i,true)===0x06054b50){valid=true;break;}}
    if(!valid)throw new Error('ZIPの終端が見つかりません。分割ファイルを確認してください');
  }
  async function download(book){const ctrl=new AbortController();pendingDownload=ctrl;
    $('primaryBookAction').disabled=true;$('downloadProgress').hidden=false;$('cancelDownload').disabled=false;
    let writer;try{writer=await LibraryDB.newWriter(book);}catch(e){pendingDownload=null;$('primaryBookAction').disabled=false;say('端末保存を開始できません：'+(e.message||e));return;}
    const total=book.parts.reduce((s,p)=>s+p.size,0);let done=0;
    const update=(i,partDone=0)=>{const current=done+partDone;const ratio=Math.max(0,Math.min(100,Math.round(current/total*100)));
      $('progressBar').style.width=ratio+'%';$('progressLabel').textContent=`Google Driveから保存中：${i}/${book.parts.length}　${nice(current)} / ${nice(total)}（${ratio}%）`;
    };

    try{
      for(let i=0;i<book.parts.length;i++){
        if(ctrl.signal.aborted)throw new DOMException('中止しました','AbortError');
        const p=book.parts[i];update(i+1,0);
        const res=await driveRequest(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(p.id)}?alt=media`,ctrl.signal);
        let partDone=0,buf=new Uint8Array(LibraryDB.CHUNK),used=0;
        async function absorb(bytes){let offset=0;
          while(offset<bytes.byteLength){const n=Math.min(LibraryDB.CHUNK-used,bytes.byteLength-offset);
            buf.set(bytes.subarray(offset,offset+n),used);used+=n;offset+=n;partDone+=n;
            if(used===LibraryDB.CHUNK){await writer.write(new Blob([buf]));buf=new Uint8Array(LibraryDB.CHUNK);used=0;}
            if(partDone%1048576<bytes.byteLength)update(i+1,partDone);
          }
        }
        if(res.body?.getReader){const reader=res.body.getReader();
          while(true){const {value,done:end}=await reader.read();if(end)break;if(ctrl.signal.aborted)throw new DOMException('中止しました','AbortError');await absorb(value);}
        }else await absorb(new Uint8Array(await res.arrayBuffer()));
        if(used)await writer.write(new Blob([buf.subarray(0,used)]));
        if(partDone!==p.size)throw new Error(`分割ファイル ${i+1} のデータ量が一致しません（${partDone} / ${p.size}）`);
        done+=partDone;update(i+1,0);
      }
      if(book.totalBytes&&book.totalBytes!==done)throw new Error('統合書籍の合計サイズが一致しません');
      await writer.commit(done,async blob=>{
        await assertZip(blob);
        if(ctrl.signal.aborted)throw new DOMException('中止しました','AbortError');
      });
      savedIds.add(book.id);renderShelf();$('detailStatus').textContent='端末に保存しました。次回から自動で開けます。';
      $('progressLabel').textContent='保存完了。読書画面を開きます。';
      location.href=readerHref(book);
    }catch(e){await writer.abort();$('primaryBookAction').disabled=false;
      if(e.name==='AbortError'){$('detailStatus').textContent='ダウンロードを中止しました。';say('ダウンロードを中止しました');}
      else{$('detailStatus').textContent='保存できませんでした：'+(e.message||e);say('保存エラー：'+(e.message||e));}
      $('downloadProgress').hidden=true;
    }finally{pendingDownload=null;}
  }
  function registerSW(){if('serviceWorker' in navigator&&location.protocol==='https:')
    navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'})
      .then(reg=>reg.update().catch(()=>{})).catch(()=>{});
  }
  $('settingsButton').onclick=openSettings;$('connectButton').onclick=()=>tokenValid()?refreshCloud():openSettings();
  $('settingsClose').onclick=closeSettings;$('settingsBackdrop').onclick=closeSettings;
  $('saveClientId').onclick=googleSignIn;
  $('refreshButton').onclick=()=>tokenValid()?refreshCloud():openSettings();
  $('editButton').onclick=()=>setEditingShelf(!editingShelf);
  $('removeSelectedBooks').onclick=askRemoveSelectedBooks;
  $('confirmRemoveBooks').onclick=removeSelectedBooks;
  $('cancelRemoveBooks').onclick=$('deleteBooksClose').onclick=()=>$('deleteBooksDialog').close();
  $('deleteBooksDialog').addEventListener('close',()=>{pendingRemovalIds=[];});
  $('removedBooksButton').onclick=()=>{
    if(!refreshShelfRemovals()){say('削除した本の情報を読み込めませんでした。');return;}
    renderRemovedBooks();$('removedBooksDialog').showModal();
  };
  $('removedBooksClose').onclick=()=>$('removedBooksDialog').close();
  $('searchInput').addEventListener('input',renderShelf);
  $('bookClose').onclick=()=>{if(pendingDownload){say('保存を中止してから閉じてください');return;}closeSheet('book');};
  $('bookBackdrop').onclick=()=>{if(!pendingDownload)closeSheet('book');};
  $('primaryBookAction').onclick=primaryAction;
  $('readSavedBook').onclick=()=>{if(selected&&!pendingDownload&&savedIds.has(selected.id))location.href=readerHref(selected);};
  $('cancelDownload').onclick=()=>pendingDownload?.abort();
  $('removeBook').onclick=deleteLocal;
  window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!pendingDownload&&!$('deleteBooksDialog').open&&!$('removedBooksDialog').open){closeSettings();closeSheet('book');if(editingShelf)setEditingShelf(false);}});
  window.addEventListener('storage',e=>{
    if(e.key!==null&&!e.key?.startsWith(REMOVED_BOOK_PREFIX))return;
    if(!refreshShelfRemovals()){say('別の画面で変更した本棚を読み込めませんでした。');return;}
    if($('deleteBooksDialog').open){$('deleteBooksDialog').close();say('別の画面で本棚が変更されました。削除する本を確認してください。');}
    if(selected&&shelfRemovals.has(selected.id)&&!pendingDownload){selected=null;closeSheet('book');}
    renderShelf();if($('removedBooksDialog').open)renderRemovedBooks();
  });
  window.addEventListener('pageshow',()=>{refreshShelfRemovals();renderShelf();});
  async function openRequestedUpdate(){
    await refreshSaved();
    if(!requestedUpdate)return;
    if(shelfRemovals.has(requestedUpdate)){say('この本は本棚から削除されています。「編集」の「削除した本」から戻せます。');return;}
    const book=books.find(row=>row.id===requestedUpdate);
    if(book){await showBook(book);return;}
    connectForBook=requestedUpdate;openSettings();
  }
  refreshShelfRemovals();renderShelf();openRequestedUpdate().catch(()=>{});registerSW();
  if(localStorage.getItem(CLIENT_KEY)||SHARED_CLIENT_ID)setCloud('フラッシュカードのGoogle設定を利用','「接続する」で書籍フォルダの読み取り権限を許可してください');
  if(!navigator.onLine)setCloud('オフライン','端末に保存済みの本は読めます');
})();

