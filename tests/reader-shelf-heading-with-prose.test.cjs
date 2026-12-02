'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=process.env.READER_AUDIT_ROOT||path.join(__dirname,'..');
const host=fs.readFileSync(path.join(root,'reader/library/read.html'),'utf8');
const start=host.indexOf('function keepBookmakerHeadingWithProse(');
const upgrade=vm.runInNewContext(host.slice(start,host.indexOf('async function loadBook(',start))+'\nkeepBookmakerHeadingWithProse');
const original="   if(current.length&&fitsParts([],whole)){\n    flush();continue;\n   }";
const revised="   const opensUnderHeading=b.type==='body' && current.length && current.every(p=>p.type==='heading');\n   if(current.length&&!opensUnderHeading&&fitsParts([],whole)){\n    flush();continue;\n   }";

function pageStrings(source,bodyType,verse=false){
  const start=source.indexOf('function paginateBlocks(group,start){');
  const end=source.indexOf('function captionFits(',start);
  const space=8,ctx={
    joinLogicalContinuations:rows=>rows, textPart:(b,off,n)=>({type:b.type,text:b.units.slice(off,off+n).join(''),scan:1}),
    fitsParts:(parts,next)=>parts.reduce((n,p)=>n+p.text.length,next.text.length)<=space,
    g404Select:(_b,_off,fit)=>({count:fit}),g404Record(){},poetry:null
  };
  const paginate=vm.runInNewContext(source.slice(start,end)+'\npaginateBlocks',ctx);
  const blocks=[{type:'heading',units:['春','の','庭']},{type:bodyType,verse,units:[...'庭の花を見つける']}];
  return Array.from(paginate(blocks,0),page=>Array.from(page.parts,p=>p.text).join(''));
}

for(const file of ['novel.js','poetry-reader.js']){
  test(file+' leaves room beneath an ordinary heading for the beginning of its body',()=>{
    const source=fs.readFileSync(path.join(root,'templates/reader/v2',file),'utf8');
    const old=source.replace(revised,original);
    assert.notEqual(source,old);
    assert.deepEqual(pageStrings(old,'body'),['春の庭','庭の花を見つける']);
    assert.deepEqual(pageStrings(source,'body'),['春の庭庭の花を見','つける']);
    const migrated=upgrade(old);
    assert.deepEqual(pageStrings(migrated,'body'),pageStrings(source,'body'));
    assert.equal(upgrade(migrated),migrated);
    assert.deepEqual(pageStrings(migrated,'dialogue'),['春の庭','庭の花を見つける']);
    if(file==='poetry-reader.js') assert.deepEqual(pageStrings(migrated,'body',true),['春の庭','庭の花を見つける']);
  });
}
