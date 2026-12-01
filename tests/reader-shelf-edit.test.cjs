'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

// Synthetic records only. The real application is executed unchanged; DOM,
// browser storage, OAuth and Drive reads are isolated in memory for each test.
const root=process.env.READER_AUDIT_ROOT||path.resolve(__dirname,'..');
const app=fs.readFileSync(path.join(root,'reader/library/app.js'),'utf8');
const index=fs.readFileSync(path.join(root,'reader/library/index.html'),'utf8');
const REMOVED='PRIVATE_BOOKSHELF_REMOVED_V1:';
const CLIENT='PRIVATE_BOOKSHELF_GOOGLE_CLIENT_ID';
const defaults=['uk-interiors','wh1','nine-stories'];
const settle=async()=>{await new Promise(setImmediate);await new Promise(setImmediate);};
const copy=value=>JSON.parse(JSON.stringify(value));
const sorted=value=>Array.from(value).sort();

class StorageHub {
  constructor(initial={}){this.data=new Map(Object.entries(initial));this.clients=[];this.writes=[];}
  attach(notify){
    const hub=this,client={notify,failRead:false,failSet:new Set(),failRemove:new Set()};
    const checkRead=()=>{if(client.failRead)throw new Error('Synthetic storage unavailable');};
    const emit=key=>{for(const other of hub.clients)if(other!==client)queueMicrotask(()=>other.notify({key}));};
    client.storage={
      get length(){checkRead();return hub.data.size;},
      key(i){checkRead();return Array.from(hub.data.keys())[i]??null;},
      getItem(key){checkRead();return hub.data.get(String(key))??null;},
      setItem(key,value){
        key=String(key);value=String(value);
        if(client.failSet.has(key))throw new Error('Synthetic quota exceeded');
        const previous=hub.data.get(key);hub.data.set(key,value);hub.writes.push(['set',key,value]);
        if(previous!==value)emit(key);
      },
      removeItem(key){
        key=String(key);if(client.failRemove.has(key))throw new Error('Synthetic removal denied');
        const existed=hub.data.delete(key);hub.writes.push(['remove',key]);if(existed)emit(key);
      }
    };
    hub.clients.push(client);return client;
  }
}

function makeDOM(){
  const nodes=new Map(),document={activeElement:null};
  class Element {
    constructor(tag,id=''){
      this.tagName=tag.toUpperCase();this.id=id;this.children=[];this.attributes=new Map();
      this.dataset={};this.style={};this.hidden=false;this.disabled=false;this.open=false;
      this.value='';this.className='';this._text='';this.handlers=new Map();
      this.classList={
        contains:name=>this.className.split(/\s+/).includes(name),
        add:(...names)=>{this.className=Array.from(new Set([...this.className.split(/\s+/).filter(Boolean),...names])).join(' ');}
      };
    }
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
    set textContent(text){this._text=String(text);this.children=[];}
    append(...children){this.children.push(...children);}
    replaceChildren(...children){this.children=children;this._text='';}
    setAttribute(name,value){this.attributes.set(name,String(value));}
    getAttribute(name){return this.attributes.get(name)??null;}
    addEventListener(name,handler){const handlers=this.handlers.get(name)||[];handlers.push(handler);this.handlers.set(name,handlers);}
    dispatch(name,event={}){for(const handler of this.handlers.get(name)||[])handler({target:this,...event});}
    click(){if(this.disabled)return;this.focus();return this.onclick?.({target:this});}
    focus(){document.activeElement=this;}
    showModal(){assert.equal(this.open,false,'a dialog cannot be opened twice');this.open=true;}
    close(){if(!this.open)return;this.open=false;this.dispatch('close');}
  }
  for(const match of index.matchAll(/<([a-z][\w-]*)(\s[^<>]*?)?>/gi)){
    const attrs=match[2]||'',id=attrs.match(/\bid="([^"]+)"/)?.[1];if(!id)continue;
    const element=new Element(match[1],id);
    element.hidden=/\bhidden\b/.test(attrs);element.disabled=/\bdisabled\b/.test(attrs);
    element.className=attrs.match(/\bclass="([^"]+)"/)?.[1]||'';
    nodes.set(id,element);
  }
  document.getElementById=id=>{assert.ok(nodes.has(id),'real index must include '+id);return nodes.get(id);};
  document.createElement=tag=>new Element(tag);
  document.body=new Element('body');document.head=new Element('head');
  return {document,$:document.getElementById};
}

function savedBook(id='fixture-saved',title='合成の保存本'){
  return {id,title,sortTitle:'ごうせい',subtitle:'合成保存版',scans:8,size:48,generation:'synthetic-g1',registrationRoot:'synthetic-root'};
}
function cloudBook(id='fixture-cloud',title='合成のクラウド本'){
  return {id,title,sortTitle:'ごうせいくらうど',subtitle:'合成クラウド版',scans:6,totalBytes:48,
    parts:[{id:'synthetic_archive_'+id,name:'synthetic-'+id+'.zip',size:48}]};
}

function launch(options={}){
  const hub=options.hub||new StorageHub(),dom=makeDOM(),handlers=new Map(),requests=[],dbCalls=[],mutations=[];
  const meta=copy(options.meta||[]),catalog=copy(options.catalog||[]);
  const onWindow=(name,handler)=>{const list=handlers.get(name)||[];list.push(handler);handlers.set(name,list);};
  const dispatch=(name,event={})=>{for(const handler of handlers.get(name)||[])handler(event);};
  const storage=hub.attach(event=>dispatch('storage',event));
  const getMeta=id=>meta.find(book=>book.id===id)||null;
  const LibraryDB={
    listMeta:async()=>{dbCalls.push(['listMeta']);return copy(meta);},
    hasBook:async id=>{dbCalls.push(['hasBook',id]);return !!getMeta(id)||(id==='wh1'&&options.legacyWh1===true);},
    getMeta:async id=>{dbCalls.push(['getMeta',id]);return copy(getMeta(id));},
    savedEditionState:async()=> 'current',
    catalogFilter:async entries=>{
      dbCalls.push(['catalogFilter',entries.map(book=>book.id)]);
      // Fixture admission is bounded to the explicitly supplied synthetic catalog.
      const approved=new Set(catalog.map(book=>book.id));
      return entries.filter(book=>approved.has(book.id)).map(book=>({...book,registrationRoot:'synthetic-root',registrationChannel:'existing'}));
    },
    removeBook:async id=>{mutations.push(['removeBook',id]);throw new Error('Book deletion is forbidden in shelf-edit tests');},
    saveBlob:async()=>{mutations.push(['saveBlob']);throw new Error('Book writing is forbidden in shelf-edit tests');},
    newWriter:async book=>{
      mutations.push(['newWriter',book.id]);
      if(options.writerPending)return new Promise(()=>{});
      throw new Error('Book writing is forbidden in shelf-edit tests');
    }
  };
  const google={accounts:{oauth2:{initTokenClient:config=>({requestAccessToken(){config.callback({access_token:'synthetic-token',expires_in:3600});}})}}};
  const window={addEventListener:onWindow,google,FLASHCARDS_DRIVE_CONFIG:{clientId:'123456789-synthetic.apps.googleusercontent.com'}};
  const location={search:options.search||'',href:'https://synthetic.invalid/library/'+(options.search||''),protocol:'https:'};
  const context=vm.createContext({window,google,document:dom.document,localStorage:storage.storage,LibraryDB,
    navigator:{onLine:options.online!==false},location,URLSearchParams,Intl,AbortController,DOMException,Blob,
    setTimeout:()=>1,clearTimeout:()=>{},confirm:()=>{throw new Error('Shelf removal must use the named-book dialog');},
    fetch:async(url,init={})=>{
      requests.push({url:String(url),method:init.method||'GET'});
      assert.equal(init.method||'GET','GET','book editing must never write to Drive');
      if(String(url).startsWith('https://www.googleapis.com/drive/v3/files?'))
        return {ok:true,status:200,json:async()=>({files:[{id:'synthetic_catalog_12345',name:'bookshelf.json'}]})};
      if(String(url)==='https://www.googleapis.com/drive/v3/files/synthetic_catalog_12345?alt=media')
        return {ok:true,status:200,json:async()=>({schema:1,books:copy(catalog)})};
      throw new Error('Unexpected synthetic network request: '+url);
    }
  });
  vm.runInContext(app,context,{filename:'reader/library/app.js'});
  const $=dom.$;
  const visibleIds=()=>$('shelf').children.map(card=>card.dataset.bookId);
  const card=id=>{const node=$('shelf').children.find(card=>card.dataset.bookId===id);assert.ok(node,'visible book '+id);return node;};
  const edit=()=>{if($('editButton').getAttribute('aria-pressed')!=='true')$('editButton').click();};
  const select=(...ids)=>{edit();for(const id of ids)card(id).click();};
  const remove=(...ids)=>{select(...ids);$('removeSelectedBooks').click();assert.equal($('deleteBooksDialog').open,true);$('confirmRemoveBooks').click();};
  const restore=id=>{
    edit();$('removedBooksButton').click();
    const title=JSON.parse(hub.data.get(REMOVED+id)||'null')?.title;
    const row=$('removedBooksList').children.find(row=>row.children[0].textContent===title);
    assert.ok(row,'removed-book title is listed');row.children[1].click();
  };
  const connect=async()=>{$('connectButton').click();await $('saveClientId').click();await settle();};
  return {hub,storage,$,document:dom.document,location,requests,dbCalls,mutations,meta,catalog,
    dispatch,visibleIds,card,edit,select,remove,restore,connect,ready:settle()};
}

test('editing selects multiple named books without opening them; cancel and deselect leave all data intact',async()=>{
  const h=launch({meta:[savedBook()]});await h.ready;
  const before=new Map(h.hub.data);
  h.select('wh1','fixture-saved');
  assert.equal(h.$('bookPanel').hidden,true);
  assert.equal(h.$('selectionCount').textContent,'2冊を選択中');
  assert.equal(h.card('wh1').getAttribute('aria-pressed'),'true');
  h.$('removeSelectedBooks').click();
  assert.deepEqual(sorted(h.$('deleteBooksList').children.map(row=>row.textContent)),sorted(['世界の歴史1','合成の保存本']));
  assert.equal(h.$('deleteBooksTitle').textContent,'2冊を本棚から削除しますか？');
  h.$('cancelRemoveBooks').click();
  assert.equal(h.$('deleteBooksDialog').open,false);assert.deepEqual(h.hub.data,before);
  assert.equal(h.$('selectionCount').textContent,'2冊を選択中');
  h.card('wh1').click();assert.equal(h.$('selectionCount').textContent,'1冊を選択中');
  h.$('editButton').click();assert.equal(h.$('editToolbar').hidden,true);
  h.edit();assert.equal(h.$('selectionCount').textContent,'0冊を選択中');
  assert.equal(h.$('removeSelectedBooks').disabled,true);assert.deepEqual(h.mutations,[]);
});

test('confirmed shelf removal writes only removal records and preserves saved bytes, bookmarks and settings',async()=>{
  const position=JSON.stringify({segment:3,scan:72,size:20});
  const hub=new StorageHub({'BOOK_POSITION_wh1':position,'BOOK_POSITION_fixture-saved':position,
    WH1_UNIFIED_POSITION:position,[CLIENT]:'123456789-synthetic.apps.googleusercontent.com',other_setting:'unchanged'});
  const h=launch({hub,meta:[savedBook()],legacyWh1:true});await h.ready;
  const originalMeta=copy(h.meta),originalStorage=new Map(hub.data);
  h.remove('wh1','fixture-saved');
  assert.deepEqual(sorted(h.visibleIds()),sorted(['uk-interiors','nine-stories']));
  assert.equal(h.$('bookCount').textContent,'2');assert.equal(h.$('selectionCount').textContent,'0冊を選択中');
  assert.deepEqual(h.meta,originalMeta);assert.deepEqual(h.mutations,[]);assert.deepEqual(h.requests,[]);
  for(const[key,value]of originalStorage)assert.equal(hub.data.get(key),value,key+' is untouched');
  assert.deepEqual(hub.writes.map(row=>row[1]),[REMOVED+'fixture-saved',REMOVED+'wh1']);
  const writes=hub.writes.length;h.$('confirmRemoveBooks').click();assert.equal(hub.writes.length,writes,'repeat confirmation is inert');
});

test('removal survives reload and saved-book discovery without a visible first-frame resurrection',async()=>{
  const hub=new StorageHub(),meta=[savedBook()];
  const first=launch({hub,meta,legacyWh1:true});await first.ready;
  first.remove('wh1','fixture-saved');
  const second=launch({hub,meta,legacyWh1:true,online:false});
  assert.ok(!second.visibleIds().includes('wh1'),'initial render applies persisted removal');
  await second.ready;
  assert.ok(!second.visibleIds().includes('fixture-saved'),'async local metadata cannot restore a removed book');
  assert.deepEqual(sorted(second.visibleIds()),sorted(['uk-interiors','nine-stories']));
  assert.deepEqual(second.mutations,[]);
});

test('Drive catalog refresh and default-book reinsertion do not resurrect removed books',async()=>{
  const h=launch({catalog:[cloudBook()],meta:[savedBook()]});await h.ready;await h.connect();
  assert.ok(h.visibleIds().includes('fixture-cloud'));
  h.remove('fixture-cloud','wh1','fixture-saved');
  h.catalog[0].subtitle='合成の更新版';
  await h.$('refreshButton').click();await settle();
  assert.deepEqual(sorted(h.visibleIds()),sorted(['uk-interiors','nine-stories']));
  assert.equal(h.$('cloudMessage').textContent,'2冊の書籍を同期しました');
  assert.ok(h.dbCalls.some(row=>row[0]==='catalogFilter'),'existing signed-catalog admission route is still used');
  assert.ok(h.requests.every(row=>row.method==='GET'));assert.deepEqual(h.mutations,[]);
});

test('all three default books can be removed, the empty state remains editable, and a book can be restored',async()=>{
  const h=launch();await h.ready;h.remove(...defaults);
  assert.deepEqual(h.visibleIds(),[]);assert.equal(h.$('bookCount').textContent,'0');
  assert.equal(h.$('emptyState').hidden,false);assert.match(h.$('emptyState').textContent,/削除した本/);
  h.$('editButton').click();assert.equal(h.$('editToolbar').hidden,true);
  h.restore('wh1');
  assert.deepEqual(h.visibleIds(),['wh1']);assert.equal(h.$('bookCount').textContent,'1');
  assert.equal(h.hub.data.has(REMOVED+'wh1'),false);assert.equal(h.$('emptyState').hidden,true);
  assert.equal(h.$('removedBooksButton').textContent,'削除した本（2冊）');assert.deepEqual(h.mutations,[]);
});

test('removed cloud-book metadata permits explicit restoration after reopening without a Drive connection',async()=>{
  const hub=new StorageHub(),first=launch({hub,catalog:[cloudBook()]});await first.ready;await first.connect();
  first.remove('fixture-cloud');
  const second=launch({hub,online:false});await second.ready;
  assert.ok(!second.visibleIds().includes('fixture-cloud'));second.restore('fixture-cloud');
  assert.ok(second.visibleIds().includes('fixture-cloud'));
  assert.equal(second.$('noRemovedBooks').hidden,false);assert.equal(second.$('removedBooksButton').hidden,true);
  assert.deepEqual(second.requests,[]);assert.deepEqual(second.mutations,[]);
});

test('storage write failure leaves the selected book visible and does not report a successful removal',async()=>{
  const h=launch();await h.ready;h.storage.failSet.add(REMOVED+'wh1');
  const before=sorted(h.visibleIds());h.remove('wh1');
  assert.deepEqual(sorted(h.visibleIds()),before);assert.equal(h.hub.data.has(REMOVED+'wh1'),false);
  assert.equal(h.$('selectionCount').textContent,'1冊を選択中');
  assert.match(h.$('toast').textContent,/保存できませんでした/);assert.deepEqual(h.mutations,[]);
});

test('partial multi-book storage failure keeps only the failed item selected and reports exact counts',async()=>{
  const h=launch();await h.ready;h.storage.failSet.add(REMOVED+'wh1');h.remove('wh1','nine-stories');
  assert.ok(h.visibleIds().includes('wh1'));assert.ok(!h.visibleIds().includes('nine-stories'));
  assert.equal(h.$('selectionCount').textContent,'1冊を選択中');assert.equal(h.card('wh1').getAttribute('aria-pressed'),'true');
  assert.match(h.$('toast').textContent,/1冊を削除しました。1冊は保存できず/);
  assert.deepEqual(h.mutations,[]);
});

test('storage read failure blocks editing or confirmation without losing existing removal records',async()=>{
  const h=launch();await h.ready;
  h.storage.failRead=true;h.$('editButton').click();
  assert.equal(h.$('editToolbar').hidden,true);assert.match(h.$('toast').textContent,/読み込めません/);
  h.storage.failRead=false;h.select('wh1');h.$('removeSelectedBooks').click();h.storage.failRead=true;
  h.$('confirmRemoveBooks').click();
  assert.equal(h.$('deleteBooksDialog').open,true);assert.ok(h.visibleIds().includes('wh1'));
  assert.equal(h.hub.data.size,0);assert.match(h.$('toast').textContent,/保存できません/);assert.deepEqual(h.mutations,[]);
});

test('a failed restoration leaves the book removed; a later successful restoration retains its bookmark',async()=>{
  const hub=new StorageHub({'BOOK_POSITION_wh1':'synthetic-bookmark'}),h=launch({hub});await h.ready;h.remove('wh1');
  h.storage.failRemove.add(REMOVED+'wh1');h.restore('wh1');
  assert.ok(!h.visibleIds().includes('wh1'));assert.ok(hub.data.has(REMOVED+'wh1'));
  assert.match(h.$('toast').textContent,/戻せませんでした/);
  h.storage.failRemove.clear();h.$('removedBooksList').children[0].children[1].click();
  assert.ok(h.visibleIds().includes('wh1'));assert.equal(hub.data.get('BOOK_POSITION_wh1'),'synthetic-bookmark');
  assert.deepEqual(h.mutations,[]);
});

test('separate tabs retain per-book removals, invalidate stale confirmation, and observe restoration',async()=>{
  const hub=new StorageHub(),a=launch({hub}),b=launch({hub});await Promise.all([a.ready,b.ready]);
  b.select('wh1');b.$('removeSelectedBooks').click();
  a.remove('wh1');await settle();
  assert.equal(b.$('deleteBooksDialog').open,false);assert.equal(b.$('selectionCount').textContent,'0冊を選択中');
  assert.ok(!b.visibleIds().includes('wh1'));assert.match(b.$('toast').textContent,/別の画面/);
  b.remove('nine-stories');await settle();
  assert.ok(hub.data.has(REMOVED+'wh1'));assert.ok(hub.data.has(REMOVED+'nine-stories'));
  assert.deepEqual(a.visibleIds(),['uk-interiors']);assert.deepEqual(b.visibleIds(),['uk-interiors']);
  a.restore('wh1');await settle();
  assert.deepEqual(sorted(a.visibleIds()),sorted(['uk-interiors','wh1']));
  assert.deepEqual(sorted(b.visibleIds()),sorted(['uk-interiors','wh1']));
  assert.deepEqual(a.mutations,[]);assert.deepEqual(b.mutations,[]);
});

test('returning from a suspended page rereads shelf removals without rewriting book data',async()=>{
  const h=launch();await h.ready;
  h.hub.data.set(REMOVED+'wh1',JSON.stringify({id:'wh1',title:'世界の歴史1'}));
  h.dispatch('pageshow');assert.ok(!h.visibleIds().includes('wh1'));
  h.hub.data.delete(REMOVED+'wh1');h.dispatch('pageshow');assert.ok(h.visibleIds().includes('wh1'));
  assert.deepEqual(h.mutations,[]);assert.deepEqual(h.hub.writes,[]);
});

test('an update link cannot reopen a removed book or initiate Google connection',async()=>{
  const hub=new StorageHub({[REMOVED+'wh1']:JSON.stringify({id:'wh1',title:'世界の歴史1'})});
  const h=launch({hub,search:'?update=wh1',legacyWh1:true});await h.ready;
  assert.equal(h.$('bookPanel').hidden,true);assert.equal(h.$('settingsPanel').hidden,true);
  assert.ok(!h.visibleIds().includes('wh1'));assert.match(h.$('toast').textContent,/本棚から削除されています/);
  assert.deepEqual(h.requests,[]);assert.deepEqual(h.mutations,[]);
  const ordinary=launch({search:'?update=wh1'});await ordinary.ready;
  assert.equal(ordinary.$('bookPanel').hidden,false,'the existing visible-book update link still opens');
});

test('search preserves multi-book selection and confirms every selected title, including filtered-out books',async()=>{
  const h=launch();await h.ready;h.select('wh1');
  h.$('searchInput').value='ナイン';h.$('searchInput').dispatch('input');
  assert.deepEqual(h.visibleIds(),['nine-stories']);assert.equal(h.$('bookCount').textContent,'3');
  h.card('nine-stories').click();assert.equal(h.$('selectionCount').textContent,'2冊を選択中');
  h.$('removeSelectedBooks').click();assert.equal(h.$('deleteBooksList').children.length,2);
  h.$('confirmRemoveBooks').click();assert.deepEqual(h.visibleIds(),[]);assert.equal(h.$('bookCount').textContent,'1');
  assert.equal(h.$('emptyState').textContent,'該当する書籍はありません。');
  h.$('searchInput').value='';h.$('searchInput').dispatch('input');assert.deepEqual(h.visibleIds(),['uk-interiors']);
  assert.deepEqual(h.mutations,[]);
});

test('malformed removal records stay removed until explicit restoration; unrelated keys never hide books',async()=>{
  const hub=new StorageHub({[REMOVED+'wh1']:'not-json',[REMOVED+'../unsafe']:'{}',unrelated:'wh1'});
  const h=launch({hub});await h.ready;
  assert.ok(!h.visibleIds().includes('wh1'));assert.equal(h.$('removedBooksButton').textContent,'削除した本（1冊）');
  h.edit();h.$('removedBooksButton').click();
  const row=h.$('removedBooksList').children[0];assert.equal(row.children[0].textContent,'世界の歴史1');
  row.children[1].click();assert.ok(h.visibleIds().includes('wh1'));
  assert.equal(hub.data.get('unrelated'),'wh1');assert.equal(hub.data.get(REMOVED+'../unsafe'),'{}');
});

test('an active book save blocks entry into shelf editing',async()=>{
  const h=launch({catalog:[cloudBook()],writerPending:true});await h.ready;await h.connect();
  await h.card('fixture-cloud').click();
  void h.$('primaryBookAction').click();await settle();
  assert.deepEqual(h.mutations,[['newWriter','fixture-cloud']]);
  h.$('editButton').click();assert.equal(h.$('editToolbar').hidden,true);
  assert.match(h.$('toast').textContent,/保存が終わってから編集/);
  assert.equal(Array.from(h.hub.data.keys()).some(key=>key.startsWith(REMOVED)),false);
});
