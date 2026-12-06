"""Real IndexedDB lifecycle tests for staged private-book downloads; synthetic bytes only."""
import os
from pathlib import Path
import shutil
import tempfile
import unittest

from playwright.sync_api import sync_playwright


ROOT = Path(os.environ.get('SHELF_STORAGE_ROOT', Path(__file__).resolve().parents[1] / 'reader/library'))
ENGINE = os.environ.get('SHELF_BROWSER', os.environ.get('BROWSER_ENGINE', 'chromium'))
ORIGIN = 'http://reader.test'
HELPERS = r"""
window.guardConnections=[];
const nativeOpen=IDBFactory.prototype.open;
IDBFactory.prototype.open=function(name,...args){
  const request=nativeOpen.call(this,name,...args);
  request.addEventListener('success',()=>{if(name.startsWith('private-bookshelf-v1-writer-'))guardConnections.push(request.result);});
  return request;
};
window.LargeBookCache={remove:async()=>{}};
window.snapshot=async()=>{
  const db=await new Promise((ok,no)=>{const r=indexedDB.open('private-bookshelf-v1');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
  try{
    const data=await new Promise((ok,no)=>{
      const names=[...db.objectStoreNames],tx=db.transaction(names),out={version:db.version};
      for(const name of names){
        const values=tx.objectStore(name).getAll(),keys=tx.objectStore(name).getAllKeys();
        values.onsuccess=()=>{out[name]=values.result;};keys.onsuccess=()=>{out[name+'Keys']=keys.result;};
      }
      tx.oncomplete=()=>ok(out);tx.onabort=()=>no(tx.error);
    });
    data.chunks=await Promise.all((data.chunks||[]).map(blob=>blob.text()));return data;
  }finally{db.close();}
};
window.savedText=async id=>(await LibraryDB.readBlob(id))?.blob.text();
window.saveBook=async(id,text)=>{const w=await LibraryDB.newWriter({id});await w.write(new Blob([text]));return w.commit();};
window.stageBook=async(id,text)=>{window.writer=await LibraryDB.newWriter({id});await writer.write(new Blob([text]));};
window.waitingCommit=()=>new Promise(entered=>{
  window.commitOutcome=writer.commit(null,()=>{entered();return new Promise(resolve=>{window.releaseValidation=resolve;});})
    .then(()=>({ok:true}),error=>({ok:false,message:error.message}));
});
window.seedLegacy=()=>new Promise((ok,no)=>{
  const r=indexedDB.open('private-bookshelf-v1',1);
  r.onupgradeneeded=()=>{
    const books=r.result.createObjectStore('books'),chunks=r.result.createObjectStore('chunks');
    books.put({id:'legacy',generation:'g-old',count:1,size:6,title:'Legacy'},'legacy');
    chunks.put(new Blob(['legacy']),'legacy|g-old|000000');
    chunks.put(new Blob(['orphan']),'legacy|g-abandoned|000000');
    chunks.put(new Blob(['other orphan']),'missing|g-abandoned|000000');
    chunks.put(new Blob(['unrecognized']),'not-a-chunk-key');
  };
  r.onsuccess=()=>{window.legacyConnection=r.result;ok();};r.onerror=()=>no(r.error);
});
"""


class ShelfStorageLifecycle(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = None
        if ENGINE == 'webkit':
            return
        options = {}
        if ENGINE == 'chromium':
            executable = os.environ.get('CHROME_PATH') or os.environ.get('CHROME_BIN') or shutil.which('chromium') or shutil.which('google-chrome')
            if executable:
                options['executable_path'] = executable
            options['args'] = ['--no-sandbox', '--no-zygote', '--disable-dev-shm-usage']
        cls.browser = getattr(cls.playwright, ENGINE).launch(**options)

    @classmethod
    def tearDownClass(cls):
        try:
            if cls.browser is not None:
                cls.browser.close()
        finally:
            cls.playwright.stop()

    def setUp(self):
        if ENGINE == 'webkit':
            # WebKit deliberately rejects IndexedDB Blob writes in ephemeral
            # contexts (WebKit bug 286561). Exercise ordinary saved-book storage
            # with a separate persistent profile for each test instead.
            profile = tempfile.TemporaryDirectory(prefix='shelf-storage-webkit-')
            self.addCleanup(profile.cleanup)
            self.context = self.playwright.webkit.launch_persistent_context(profile.name)
        else:
            self.context = self.browser.new_context()
        self.addCleanup(self.context.close)
        self.context.add_init_script(HELPERS)
        self.context.route(ORIGIN + '/**', self.serve)

    @staticmethod
    def serve(route):
        name = route.request.url.rsplit('/', 1)[-1]
        if name == 'storage.js':
            route.fulfill(path=ROOT / name, content_type='application/javascript')
        elif name == 'shelf-registration.mjs':
            route.fulfill(body='export async function ledger(){};export async function admitBlob(book,blob){return {chunkRoot:await blob.text()}}', content_type='application/javascript')
        else:
            route.fulfill(body='<script src="/storage.js"></script>', content_type='text/html')

    def page(self):
        page = self.context.new_page()
        page.goto(ORIGIN + '/')
        page.wait_for_function("typeof LibraryDB==='object'")
        return page

    def test_terminated_owner_is_reclaimed_and_completed_book_survives(self):
        owner, reader = self.page(), self.page()
        old = reader.evaluate("saveBook('kept','completed')")
        reader.evaluate("saveBook('kept-more','neighbor')")
        owner.evaluate("stageBook('kept','incomplete')")
        owner.close()  # No abort callback; all owning-context IDB connections close.
        reader.evaluate('LibraryDB.listMeta()')
        data = reader.evaluate('snapshot()')
        self.assertEqual(data['stages'], [])
        self.assertCountEqual(data['chunks'], ['completed', 'neighbor'])
        self.assertEqual(reader.evaluate("LibraryDB.getMeta('kept')")['generation'], old['generation'])
        self.assertEqual(reader.evaluate("savedText('kept')"), 'completed')
        reader.evaluate("saveBook('kept','retry')")
        self.assertEqual(reader.evaluate("savedText('kept')"), 'retry')

    def test_terminated_initial_download_is_reclaimed_without_metadata(self):
        owner, reader = self.page(), self.page()
        owner.evaluate("stageBook('initial','incomplete')")
        owner.close()
        reader.evaluate('LibraryDB.collectGarbage()')
        data = reader.evaluate('snapshot()')
        self.assertEqual(data['books'], [])
        self.assertEqual(data['stages'], [])
        self.assertEqual(data['chunks'], [])

    def test_live_guard_survives_collection_and_new_writer_uses_another_guard(self):
        owner, collector, other = self.page(), self.page(), self.page()
        owner.evaluate("stageBook('same','first')")
        first = owner.evaluate('snapshot()')['stages'][0]
        result = collector.evaluate('LibraryDB.collectGarbage()')
        self.assertEqual(result['pending'], 1)
        other.evaluate("stageBook('same','second')")
        stages = collector.evaluate('snapshot()')['stages']
        self.assertEqual(len(stages), 2)
        self.assertEqual(len({stage['guard'] for stage in stages}), 2)
        self.assertIn(first['guard'], {stage['guard'] for stage in stages})
        other.evaluate('writer.abort()')
        owner.evaluate('writer.commit()')
        collector.evaluate('LibraryDB.collectGarbage()')
        self.assertEqual(collector.evaluate("savedText('same')"), 'first')
        self.assertEqual(collector.evaluate('snapshot()')['stages'], [])

    @unittest.skipUnless(ENGINE == 'chromium', 'Frozen-context CDP check is Chromium-specific; live-owner test runs on every engine.')
    def test_frozen_owner_is_not_reclaimed_by_the_collector_timeout(self):
        owner, collector = self.page(), self.page()
        owner.evaluate("stageBook('frozen','retained')")
        session = self.context.new_cdp_session(owner)
        session.send('Page.setWebLifecycleState', {'state': 'frozen'})
        try:
            result = collector.evaluate('LibraryDB.collectGarbage()')
            self.assertEqual(result['pending'], 1)
            self.assertEqual(collector.evaluate('snapshot()')['chunks'], ['retained'])
        finally:
            session.send('Page.setWebLifecycleState', {'state': 'active'})
        owner.evaluate('writer.commit()')
        self.assertEqual(collector.evaluate("savedText('frozen')"), 'retained')

    def test_abort_while_commit_waits_cannot_publish(self):
        owner = self.page()
        owner.evaluate("saveBook('cancel','old')")
        owner.evaluate("stageBook('cancel','cancelled')")
        owner.evaluate('waitingCommit()')
        owner.evaluate('window.aborting=writer.abort();void 0')
        result = owner.evaluate('async()=>{releaseValidation();const outcome=await commitOutcome;await aborting;return outcome;}')
        self.assertFalse(result['ok'])
        self.assertEqual(owner.evaluate("savedText('cancel')"), 'old')
        data = owner.evaluate('snapshot()')
        self.assertEqual(data['chunks'], ['old'])
        self.assertEqual(data['stages'], [])

    def test_abort_after_metadata_put_success_rolls_back_before_transaction_complete(self):
        owner = self.page()
        old = owner.evaluate("saveBook('latecancel','old')")
        owner.evaluate("stageBook('latecancel','cancelled candidate')")
        result = owner.evaluate(r"""async()=>{
          const put=IDBObjectStore.prototype.put;
          let aborting,completed=false,requestedBeforeComplete=false,rejected=false;
          IDBObjectStore.prototype.put=function(value,key){
            const request=put.call(this,value,key);
            if(this.name==='books'&&key==='latecancel'){
              this.transaction.addEventListener('complete',()=>{completed=true;});
              request.addEventListener('success',()=>{requestedBeforeComplete=!completed;aborting=writer.abort();});
            }
            return request;
          };
          try{await writer.commit();}catch{rejected=true;}finally{IDBObjectStore.prototype.put=put;}
          await aborting;return {completed,requestedBeforeComplete,rejected};
        }""")
        self.assertEqual(result, {'completed': False, 'requestedBeforeComplete': True, 'rejected': True})
        self.assertEqual(owner.evaluate("LibraryDB.getMeta('latecancel')")['generation'], old['generation'])
        self.assertEqual(owner.evaluate("savedText('latecancel')"), 'old')
        data = owner.evaluate('snapshot()')
        self.assertEqual(data['chunks'], ['old'])
        self.assertEqual(data['stages'], [])

    def test_abort_after_transaction_complete_keeps_the_completed_edition(self):
        owner = self.page()
        owner.evaluate("saveBook('done','old')")
        owner.evaluate("stageBook('done','completed candidate')")
        result = owner.evaluate(r"""async()=>{
          const put=IDBObjectStore.prototype.put;let aborting,completed=false,meta;
          IDBObjectStore.prototype.put=function(value,key){
            const request=put.call(this,value,key);
            if(this.name==='books'&&key==='done')this.transaction.addEventListener('complete',()=>{completed=true;aborting=writer.abort();});
            return request;
          };
          try{meta=await writer.commit();}finally{IDBObjectStore.prototype.put=put;}
          await aborting;return {completed,generation:meta.generation};
        }""")
        self.assertTrue(result['completed'])
        self.assertEqual(owner.evaluate("LibraryDB.getMeta('done')")['generation'], result['generation'])
        self.assertEqual(owner.evaluate("savedText('done')"), 'completed candidate')
        data = owner.evaluate('snapshot()')
        self.assertEqual(data['chunks'], ['completed candidate'])
        self.assertEqual(data['stages'], [])

    def test_remove_fences_a_waiting_commit_and_a_suspended_writer(self):
        owner, remover = self.page(), self.page()
        owner.evaluate("saveBook('remove','old')")
        owner.evaluate("saveBook('other','other')")
        owner.evaluate("stageBook('remove','candidate')")
        owner.evaluate('waitingCommit()')
        self.assertTrue(remover.evaluate("LibraryDB.removeBook('remove')"))
        self.assertEqual(remover.evaluate('snapshot()')['stages'][0]['state'], 'cancelled')
        result = owner.evaluate('async()=>{releaseValidation();const outcome=await commitOutcome;await writer.abort();return outcome;}')
        self.assertFalse(result['ok'])
        self.assertIsNone(remover.evaluate("LibraryDB.getMeta('remove')"))
        self.assertEqual(remover.evaluate("savedText('other')"), 'other')
        owner.evaluate("stageBook('remove','second')")
        self.assertFalse(remover.evaluate("LibraryDB.removeBook('remove')"))
        late = owner.evaluate("async()=>{try{await writer.write(new Blob(['late']));return true;}catch{return false;}finally{await writer.abort();}}")
        self.assertFalse(late)
        self.assertEqual(remover.evaluate('snapshot()')['chunks'], ['other'])

    def test_concurrent_writer_commit_and_atomic_rollback_keep_current_book(self):
        owner, other = self.page(), self.page()
        old = owner.evaluate("saveBook('race','old')")
        owner.evaluate("stageBook('race','candidate')")
        result = owner.evaluate(r"""async()=>{
          const remove=IDBObjectStore.prototype.delete;let forced=false;
          IDBObjectStore.prototype.delete=function(key){
            const r=remove.call(this,key);
            if(!forced&&this.name==='chunks'&&this.transaction.db.name==='private-bookshelf-v1'){forced=true;this.transaction.abort();}
            return r;
          };
          let rejected=false;
          try{await writer.commit();}catch{rejected=true;}finally{IDBObjectStore.prototype.delete=remove;}
          return {forced,rejected};
        }""")
        self.assertEqual(result, {'forced': True, 'rejected': True})
        self.assertEqual(owner.evaluate("LibraryDB.getMeta('race')")['generation'], old['generation'])
        self.assertEqual(owner.evaluate("savedText('race')"), 'old')
        owner.evaluate('writer.abort()')
        owner.evaluate("stageBook('race','stale')")
        other.evaluate("saveBook('race','new')")
        rejected = owner.evaluate('async()=>{try{await writer.commit();return false;}catch{return true;}finally{await writer.abort();}}')
        self.assertTrue(rejected)
        self.assertEqual(owner.evaluate("savedText('race')"), 'new')
        self.assertEqual(owner.evaluate('snapshot()')['stages'], [])

    def test_guard_close_is_detected_before_any_late_write_or_commit(self):
        owner, collector = self.page(), self.page()
        owner.evaluate("stageBook('closed','bytes')")
        owner.evaluate('guardConnections[0].close()')
        rejected = owner.evaluate("async()=>{const out=[];for(const op of [()=>writer.write(new Blob(['late'])),()=>writer.commit()]){try{await op();out.push(false);}catch{out.push(true);}}await writer.abort();return out;}")
        self.assertEqual(rejected, [True, True])
        collector.evaluate('LibraryDB.collectGarbage()')
        data = collector.evaluate('snapshot()')
        self.assertEqual(data['chunks'], [])
        self.assertEqual(data['stages'], [])

    def test_v1_upgrade_reclaims_orphans_preserves_committed_bytes_and_bookmark(self):
        page = self.page()
        page.evaluate('seedLegacy()')
        page.evaluate("legacyConnection.close();localStorage.setItem('BOOK_POSITION_legacy','retained')")
        page.evaluate('LibraryDB.listMeta()')
        data = page.evaluate('snapshot()')
        self.assertEqual(data['version'], 2)
        self.assertEqual(data['chunksKeys'], ['legacy|g-old|000000', 'not-a-chunk-key'])
        self.assertEqual(page.evaluate("savedText('legacy')"), 'legacy')
        self.assertEqual(page.evaluate("localStorage.getItem('BOOK_POSITION_legacy')"), 'retained')

    def test_upgrade_waits_for_v1_owner_and_closes_the_late_rejected_connection(self):
        legacy, current = self.page(), self.page()
        legacy.evaluate('seedLegacy()')
        rejected = current.evaluate('async()=>{try{await LibraryDB.listMeta();return false;}catch{return true;}}')
        self.assertTrue(rejected)
        legacy.evaluate('legacyConnection.close()')
        current.evaluate('LibraryDB.listMeta()')
        self.assertEqual(current.evaluate('snapshot()')['version'], 2)
        deleted = current.evaluate("()=>new Promise((ok,no)=>{const r=indexedDB.deleteDatabase('private-bookshelf-v1');r.onsuccess=()=>ok(true);r.onerror=()=>no(r.error);r.onblocked=()=>no(Error('late rejected open leaked a connection'));})")
        self.assertTrue(deleted)


if __name__ == '__main__':
    unittest.main()
