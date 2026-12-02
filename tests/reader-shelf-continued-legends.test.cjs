'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {splitContinuedLegends}=require(path.join(process.env.READER_AUDIT_ROOT||path.join(__dirname,'..'),'reader/library/bookmaker-figures.js'));

function fixture(structured) {
  function plate(scan,texts) {
    const rows=texts.map((text,i)=>({kind:'text',id:'s'+scan+'r'+i,scan,type:i?'body':'heading',text}));
    const raw={kind:'image',id:'garden'+scan,scan,src:'/local-crop-'+scan,title:'春の庭',sourceScans:[scan]};
    if (structured) return {...raw,caption:'',sourceHeadingRows:[rows[0]],sourceLayoutRows:rows.slice(1)};
    return {...raw,caption:rows.map(r=>r.text).join('')+'\n',captionRows:rows,captionRuby:[]};
  }
  return {originals:[{scan:8,src:'/original-8'},{scan:9,src:'/original-9'}],entries:[plate(8,['温室','01桜','02梅','03桃','04竹','【次ページの下段に続く】']),
    plate(9,['園内','01菊','02花菖蒲','03蓮','（前ページから続く）','05林','06松','07藤'])]};
}
function raw(f) {
  if (!Array.isArray(f.sourceLayoutRows)) return f.caption;
  const rows=[...f.sourceHeadingRows,...f.sourceLayoutRows].filter(r=>r.kind==='text');
  return rows.map(r=>r.text).join('')+(f.caption||'\n');
}
for(const structured of [false,true]){
  test((structured?'reusable source layout':'saved shelf')+' keeps the continued legend on the next source with its physical original and saved points',()=>{
    const b=fixture(structured),before=b.entries.map(raw),first=b.entries[1];
    const originalRows=structured?first.sourceLayoutRows:first.captionRows;
    originalRows.at(-2).ruby=[{start:2,end:3,reading:'まつ'}];
    if (!structured) {
      const at=Array.from(first.caption).indexOf('松');
      first.captionRuby=[{start:at,end:at+1,reading:'まつ'}];
    }
    splitContinuedLegends(b);
    assert.equal(b.entries.length,3);
    const [prior,upper,lower]=b.entries;
    assert.deepEqual(b.entries.map(f=>f.src),['/local-crop-8','/local-crop-9','/original-9']);
    assert.deepEqual(b.entries.map(f=>f.scan),[8,9,9]);
    assert.equal(lower.sourceContinuedFromScan,prior.scan);
    assert.equal(lower.originalScan,lower.scan);
    assert.equal(raw(prior),before[0]);
    assert.equal(raw(upper)+raw(lower),before[1]);
    assert.ok(raw(lower).startsWith('（前ページから続く）05林'));
    if (structured) assert.equal(lower.sourceLayoutRows.at(-2).ruby[0].reading,'まつ');
    else {
      assert.equal(lower.captionRuby[0].reading,'まつ');
      assert.equal(Array.from(lower.caption)[lower.captionRuby[0].start],'松');
    }
    splitContinuedLegends(b);
    assert.equal(b.entries.length,3);
  });
}
test('retains a single original panel when reciprocal printed cues are missing or ambiguous',()=>{
  for(const replace of [['前ページ','次ページ'],['05林','（前ページから続く）']]){
    const b=fixture(false);
    for(const r of b.entries[1].captionRows)r.text=r.text.replace(...replace);
    b.entries[1].caption=b.entries[1].captionRows.map(r=>r.text).join('')+'\n';
    const before=JSON.stringify(b);
    splitContinuedLegends(b);
    assert.equal(JSON.stringify(b),before);
  }
});
