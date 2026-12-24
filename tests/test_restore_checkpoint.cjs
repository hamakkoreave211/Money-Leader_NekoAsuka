'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const page=fs.readFileSync('app/src/main/assets/index.html','utf8');
const start=page.indexOf('const RESTORE_CHECKPOINT_KEY='),end=page.indexOf("$('export').onclick=",start);
assert(start>=0&&end>start);
const source=page.slice(start,end), KEY='state', CP='aurelia_restore_checkpoint_v1:';
const current={version:1,dataRevision:205,entries:[{id:'a',amount:100},{id:'b',amount:200}],bankEntries:[{id:'bank',amount:300}],ledgerCellLogos:[{ref:'entry:a',slot:'account',name:'PayPay'}]};
const backup={version:1,dataRevision:204,entries:[{id:'a',amount:90}],bankEntries:[]};
function boot(raw=JSON.stringify(current),native=null,protectedState=false){
 const storage=new Map(raw===null?[]:[[KEY,raw]]),calls=[],messages=[],prompts=[];
 const ctx=vm.createContext({console,KEY,state:structuredClone(current),recoveryRequired:protectedState,window:{ledgerFiles:native},
  nativeBackupBusy:false,receiptSyncRunning:false,autoDeltaBusy:false,itemEvidenceBusy:false,chatReviewBusy:false,statementBusy:false,statementReviewPending:false,deltaReviewPending:false,
  localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},
  valid:s=>s?.version===1&&Array.isArray(s.entries),dataP:s=>'P'+s.dataRevision,
  confirm:t=>{prompts.push(t);return true},status:t=>messages.push(t),syncReceipts(){},
  restorePreservingLogos:data=>{calls.push(data);ctx.state=data;storage.set(KEY,JSON.stringify(data));return true}
 });
 vm.runInContext(source,ctx);
 ctx.backup=structuredClone(backup);
 return {storage,calls,messages,prompts,ctx,run:code=>vm.runInContext(code,ctx)};
}
(async()=>{
 let a=boot();
 assert.equal(a.run('restoreWithCheckpoint(backup)'),true);
 assert.equal(a.storage.get(CP+'valid'),JSON.stringify(current));assert.equal(a.storage.get(KEY),JSON.stringify(backup));
 assert.match(a.prompts[0],/P205.*P204/);assert.match(a.prompts[0],/現在のみの明細等：2件/);assert.match(a.prompts[0],/内容が異なる同一ID：1件/);
 assert.equal(a.run("readRestoreCheckpoint('valid')"),JSON.stringify(current));
 const snap=a.storage.get(CP+'valid');a.ctx.confirm=()=>false;assert.equal(a.run('restoreWithCheckpoint(backup)'),false);assert.equal(a.storage.get(CP+'valid'),snap);
 a=boot();a.ctx.localStorage.setItem=()=>{throw Error('capacity')};assert.throws(()=>a.run('restoreWithCheckpoint(backup)'),/capacity/);assert.equal(a.calls.length,0);assert.equal(a.storage.get(KEY),JSON.stringify(current));
 a=boot();a.ctx.localStorage.setItem=()=>{};assert.throws(()=>a.run('restoreWithCheckpoint(backup)'),/確認できません/);assert(!a.calls.length);
 a=boot('damaged',null,true);a.storage.set(CP+'valid',JSON.stringify(current));assert(a.run('restoreWithCheckpoint(backup)'));assert.equal(a.storage.get(CP+'raw'),'damaged');assert.equal(a.storage.get(CP+'valid'),JSON.stringify(current));
 a=boot(null);a.storage.set(CP+'valid','existing');assert(a.run('restoreWithCheckpoint(backup)'));assert.equal(a.storage.get(CP+'valid'),'existing');
 let writes=[];
 a=boot(JSON.stringify(current),{available:()=>true,restoreCheckpointSave:async(k,v)=>{writes.push([k,v]);return true},restoreCheckpointRead:async()=>JSON.stringify(current)});
 assert(await a.run('restoreWithCheckpoint(backup)'));assert.deepEqual(writes,[['valid',JSON.stringify(current)]]);assert(!a.storage.has(CP+'valid'));assert.equal(a.calls.length,1);
 a=boot(JSON.stringify(current),{available:()=>true,restoreCheckpointSave:async()=>false});await assert.rejects(a.run('restoreWithCheckpoint(backup)'),/確認できません/);assert(!a.calls.length);
 a=boot(JSON.stringify(current),{available:()=>true,restoreCheckpointSave:async()=>{throw Error('storage')}});await assert.rejects(a.run('restoreWithCheckpoint(backup)'),/storage/);assert(!a.calls.length);
 let resolve;
 a=boot(JSON.stringify(current),{available:()=>true,restoreCheckpointSave:()=>new Promise(r=>resolve=r)});
 const pending=a.run('restoreWithCheckpoint(backup)');a.ctx.state={...current,opening:900};a.storage.set(KEY,JSON.stringify(a.ctx.state));resolve(true);
 await assert.rejects(pending,/帳簿が変更/);assert(!a.calls.length);assert.equal(JSON.parse(a.storage.get(KEY)).opening,900);
 // A checkpoint is the target of a restore; it must survive failure or interruption.
 a=boot();a.storage.set(CP+'valid',JSON.stringify(backup));a.ctx.restorePreservingLogos=()=>false;
 assert.equal(a.run("restoreWithCheckpoint(backup,'valid')"),false);assert.equal(a.storage.get(CP+'valid'),JSON.stringify(backup));assert.equal(a.storage.get(CP+'alternate'),JSON.stringify(current));
 a.ctx.restorePreservingLogos=()=>false;
 assert.equal(a.run("restoreWithCheckpoint(backup,'alternate')"),false);assert.equal(a.storage.get(CP+'alternate'),JSON.stringify(current));
 writes=[];a=boot(JSON.stringify(current),{available:()=>true,restoreCheckpointSave:async(k,v)=>{writes.push([k,v]);return true}});
 a.ctx.restorePreservingLogos=()=>false;assert.equal(await a.run("restoreWithCheckpoint(backup,'valid')"),false);assert.deepEqual(writes,[['alternate',JSON.stringify(current)]]);
 // UI action releases busy state after native failure, never calls the restore.
 a=boot(JSON.stringify(current),{available:()=>true,restoreCheckpointSave:async()=>false});
 await a.run('restoreAction(backup)');assert.equal(a.ctx.nativeBackupBusy,false);assert(!a.calls.length);assert.match(a.messages.at(-1),/確認できません/);
 assert(page.includes("await restoreWithCheckpoint(data)"));assert(page.includes("restoreAction(data,()=>{"));assert(page.includes("await restoreAction(data)"));assert(page.includes("id=\"restoreCheckpoint\""));
 console.log('PASS v154: full restore confirmation, exact pre-restore backup, cancellation, quota and readback failure, valid/raw isolation, fresh install, native failure and stale state guard');
})().catch(e=>{console.error(e);process.exit(1)});
