'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');
const page=fs.readFileSync('app/src/main/assets/index.html','utf8'),files=fs.readFileSync('app/src/main/assets/ledger-files.js','utf8');
const activity=fs.readFileSync('app/src/main/java/jp/neko/moneyocr/LedgerActivity.java','utf8'),link=fs.readFileSync('app/src/main/java/jp/neko/moneyocr/AutoBackupLink.java','utf8');
assert.match(page,/if\(restore\)localStorage.setItem\("ledger_auto_backup_restore_hold","1"\);localStorage.setItem\(KEY,JSON.stringify\(next\)\)/);
assert.match(page,/queueAutoBackup\(restore\);return true/);
assert.match(page,/<details id="autoBackupSettings">[\s\S]*?<button id="export">JSONバックアップ<\/button><button id="restore">JSON復元<\/button><button id="pasteRestore">貼り付け復元<\/button>/);
assert.match(activity,/case "autoBackupConnect":[\s\S]*?Intent.ACTION_OPEN_DOCUMENT[\s\S]*?FLAG_GRANT_WRITE_URI_PERMISSION/);
assert.match(activity,/case "autoBackupSync": v=AutoBackupLink.sync\(this,json\)/);
assert.match(link,/uri.equals\(ChatSyncLink.selected\(c\)\)\|\|uri.equals\(AutoDeltaLink.selected\(c\)\)/);
assert.match(link,/!same\(json\(bytes\),json\(remote\),0\)/);
assert.match(link,/if\(!AutoBackupPolicy.digest\(read\(c,uri\)\).equals\(remoteHash\)\)/);
assert.match(link,/putString\("pending",nextHash\)[\s\S]*?openOutputStream\(uri,"rwt"\)[\s\S]*?AutoBackupPolicy.digest\(read\(c,uri\)\).equals\(nextHash\)/);
assert(!link.includes('ACTION_CREATE_DOCUMENT'));
assert.match(files,/autoBackupSync:data=>request\("autoBackupSync",data\)/);
const start=page.indexOf('var autoBackupReady=false'),end=page.indexOf('let scopeChanging=false',start);
assert(start>=0&&end>start);
const source=page.slice(start,end);
const storage=new Map(),elements=new Map(),calls=[];
const el=id=>{if(!elements.has(id))elements.set(id,{disabled:false,textContent:''});return elements.get(id)};
const state={version:1,opening:0,entries:[],dataRevision:201};
const api={available:()=>true,autoBackupStatus:async()=>({linked:true,result:'verified',lastVerified:1}),autoBackupSync:async s=>{calls.push(s);return {linked:true,result:'verified',lastVerified:2}},
 autoBackupConnect:async()=>({linked:true,result:'verified',lastVerified:2}),autoBackupDisconnect:async()=>({linked:false,result:'unlinked',lastVerified:0})};
const ctx=vm.createContext({state,KEY:'state',valid:()=>true,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
 window:{ledgerFiles:api,addEventListener(){}},document:{hidden:false,querySelector:()=>null,addEventListener(){}},$:el,confirm:()=>true,
 nativeBackupBusy:false,autoDeltaBusy:false,receiptSyncRunning:false,recoveryRequired:false,statementBusy:false,statementReviewPending:false,deltaReviewPending:false,
 setTimeout:()=>1,clearTimeout(){},setInterval(){}});
(async()=>{
 vm.runInContext(source,ctx);
 storage.set('state',JSON.stringify(state));
 await vm.runInContext('refreshAutoBackup()',ctx);
 await new Promise(r=>setImmediate(r));
 assert.equal(calls.length,1);
 await vm.runInContext('autoBackupTick()',ctx);assert.equal(calls.length,1);
 state.dataRevision++;await vm.runInContext('autoBackupTick()',ctx);assert.equal(calls.length,1,'uncommitted state must not sync');
 storage.set('state',JSON.stringify(state));
 await vm.runInContext('autoBackupTick()',ctx);assert.equal(calls.length,2);
 storage.set('ledger_auto_backup_restore_hold','1');state.dataRevision--;storage.set('state',JSON.stringify(state));
 await vm.runInContext('autoBackupTick(true)',ctx);assert.equal(calls.length,2,'restore hold');
 await el('autoBackupConnect').onclick();assert.equal(storage.has('ledger_auto_backup_restore_hold'),false);
 api.autoBackupSync=async()=>({linked:true,result:'conflict',lastVerified:2});
 await vm.runInContext('autoBackupTick(true)',ctx);assert.equal(el('autoBackupSync').disabled,true);
 assert.match(el('autoBackupStatus').textContent,/要確認/);
 await el('autoBackupDisconnect').onclick();assert.equal(el('autoBackupSync').disabled,true);
 console.log('PASS: consent and exact full backup, local-save gate, no duplicate scheduling, restore hold, conflict UI, journal/readback wiring, manual buttons retained');
})().catch(e=>{console.error(e);process.exitCode=1});
