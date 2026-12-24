const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const code=fs.readFileSync('app/src/main/assets/ledger-files.js','utf8');
let outgoing,serial=0;
const native={postMessage:s=>outgoing=JSON.parse(s)};
const w={NekoLedgerFiles:native};
vm.runInNewContext(code,{window:w,crypto:{randomUUID:()=> 'probe-'+(++serial)},setTimeout,clearTimeout,Error});
const state={linked:true,enabled:true,scheduled:true,queued:false,revision:3,challenge:'a'.repeat(32),lastAttempt:100,lastSuccess:100,result:'updated',source:'manual',backgroundAttempt:0,backgroundSuccess:0,backgroundRevision:0,backgroundChallenge:'',backgroundResult:'not_checked',backgroundSource:'daily'};
const reply=(id,overrides={})=>native.onmessage({data:JSON.stringify({id,...state,...overrides})});
(async()=>{
 const p=w.ledgerFiles.chatSyncConnect(),id=outgoing.id;
 assert.equal(outgoing.type,'chatSyncConnect');
 // Independent status request must not block the selected document operation.
 const q=w.ledgerFiles.chatSyncStatus(),qid=outgoing.id;
 reply(qid);reply(id);
 assert.equal((await q).revision,3);assert.equal((await p).revision,3);
 for(const bad of [{revision:0,challenge:'a'.repeat(32)},{revision:1,challenge:'x'},{linked:'true'},{result:'unknown'},{scheduled:'yes'},{backgroundRevision:1,backgroundChallenge:''}]){
  const p=w.ledgerFiles.chatSyncCheck();reply(outgoing.id,bad);await assert.rejects(p);
 }
 const test=w.ledgerFiles.chatSyncTest();reply(outgoing.id,{queued:true});assert.equal((await test).queued,true);
 const c=w.ledgerFiles.chatSyncConfigure(false);assert.equal(outgoing.data,false);reply(outgoing.id,{enabled:false,scheduled:false});assert.equal((await c).enabled,false);
 const d=w.ledgerFiles.chatSyncDisconnect();reply(outgoing.id,{linked:false,enabled:false,scheduled:false,revision:0,challenge:'',result:'not_checked',lastAttempt:0,lastSuccess:0});assert.equal((await d).linked,false);
 const rust=w.ledgerFiles.reconciliationSelfTest();assert.equal(outgoing.type,'reconcileSelfTest');assert.equal(Object.hasOwn(outgoing,'data'),false);
 native.onmessage({data:JSON.stringify({id:outgoing.id,verified:true,checks:30})});assert.equal((await rust).checks,30);
 const wrong=w.ledgerFiles.reconciliationSelfTest();
 native.onmessage({data:JSON.stringify({id:outgoing.id,verified:true,checks:29})});await assert.rejects(wrong);
 const preview=w.ledgerFiles.paypayRustPreview({confirmed:true,incoming:[['a'.repeat(64),20261220,2,500,2]],known:[]});
 assert.equal(outgoing.type,'paypayRustPreview');
 native.onmessage({data:JSON.stringify({id:outgoing.id,decisions:[[4,-1]]})});assert.equal((await preview)[0][0],4);
 for(const decisions of [[],[[7,-1]],[[5,7]],[[2,0]]]){
  const bad=w.ledgerFiles.paypayRustPreview({confirmed:true,incoming:[[]],known:[]});
  native.onmessage({data:JSON.stringify({id:outgoing.id,decisions})});await assert.rejects(bad);
 }
 const svc=w.ledgerFiles.serviceRustPreview({service:'Amazon',confirmed:true,incoming:[['a'.repeat(64),null,20261220,1,500,4,9,4]],known:[]});
 assert.equal(outgoing.type,'serviceRustPreview');native.onmessage({data:JSON.stringify({id:outgoing.id,decisions:[[3,-1]]})});assert.equal((await svc)[0][0],3);
 const svcBad=w.ledgerFiles.serviceRustPreview({service:'Amazon',confirmed:true,incoming:[[]],known:[]});native.onmessage({data:JSON.stringify({id:outgoing.id,decisions:[[4,-1]]})});await assert.rejects(svcBad);
 const autoLink={linked:true,streamId:'b'.repeat(32)};
 const ac=w.ledgerFiles.autoDeltaConnect();assert.equal(outgoing.type,'autoDeltaConnect');assert.equal(outgoing.data,true);
 native.onmessage({data:JSON.stringify({id:outgoing.id,...autoLink})});assert.equal((await ac).streamId,autoLink.streamId);
 const ar=w.ledgerFiles.autoDeltaRead();assert.equal(outgoing.type,'autoDeltaRead');native.onmessage({data:JSON.stringify({id:outgoing.id,...autoLink,raw:'{}'})});assert.equal((await ar).raw,'{}');
 const ae=w.ledgerFiles.autoDeltaRead();native.onmessage({data:JSON.stringify({id:outgoing.id,...autoLink,streamId:'bad',raw:'{}'})});await assert.rejects(ae);
 const ad=w.ledgerFiles.autoDeltaDisconnect();native.onmessage({data:JSON.stringify({id:outgoing.id,linked:false,streamId:''})});assert.equal((await ad).linked,false);
 const background={backgroundScheduled:true,backgroundAttempt:1000,backgroundRead:1001,backgroundRevision:2,backgroundResult:'new_candidate'};
 const foreground=w.ledgerFiles.autoDeltaRead(),foregroundId=outgoing.id;
 const backgroundRequest=w.ledgerFiles.autoDeltaStatus(),statusId=outgoing.id;
 assert.notEqual(foregroundId,statusId);
 native.onmessage({data:JSON.stringify({id:statusId,...autoLink,...background})});assert.equal((await backgroundRequest).backgroundRevision,2);
 native.onmessage({data:JSON.stringify({id:foregroundId,...autoLink,...background,raw:'{}'})});assert.equal((await foreground).raw,'{}');
 const badBackground=w.ledgerFiles.autoDeltaStatus();native.onmessage({data:JSON.stringify({id:outgoing.id,...autoLink,...background,backgroundRevision:-2})});await assert.rejects(badBackground);
 const autoJava=fs.readFileSync('app/src/main/java/jp/neko/moneyocr/AutoDeltaLink.java','utf8');assert.match(autoJava,/takePersistableUriPermission/);assert.doesNotMatch(autoJava,/openOutputStream|FLAG_GRANT_WRITE_URI_PERMISSION/);
 const java=fs.readFileSync('app/src/main/java/jp/neko/moneyocr/ChatSyncLink.java','utf8');
 assert.match(java,/takePersistableUriPermission\(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION\)/);
 assert.match(java,/optJSONArray\("rows"\).length\(\)!=0/);
 assert.match(java,/token!=generation/);
 assert.match(java,/active.getAsBoolean\(\)/);
 assert.doesNotMatch(java,/openOutputStream|FLAG_GRANT_WRITE_URI_PERMISSION/);
 // SAF grants are shared by URI; reject role reuse even if external content
 // was replaced with a different valid schema. Never release another role's grant.
 const backupJava=fs.readFileSync('app/src/main/java/jp/neko/moneyocr/AutoBackupLink.java','utf8');
 for(const [source,other] of [[java,'AutoDeltaLink'],[autoJava,'ChatSyncLink']]){
  assert(source.includes('!uri.equals('+other+'.selected(c))')&&source.includes('!uri.equals(AutoBackupLink.selected(c))'));
  assert.match(source,/private static void release\(Context c,Uri uri\)\{\s*if\(!separate\(c,uri\)\)return;/);
  assert.match(source,/if\(!separate\(c,uri\)\)throw new IllegalArgumentException/);
 }
 assert.match(backupJava,/boolean linked=hasRW\(c,uri\)&&!uri.equals\(ChatSyncLink.selected\(c\)\)&&!uri.equals\(AutoDeltaLink.selected\(c\)\)/);
 console.log('PASS: three SAF role identity and release guards (source wiring, not Android device behavior)');
 const html=fs.readFileSync('app/src/main/assets/index.html','utf8');
 for(const id of ['chatSyncConnect','chatSyncDaily','chatSyncBackground','chatSyncTest','reconcileCoreTest','reconcileCoreStatus'])assert.match(html,new RegExp('id="'+id+'"'));
 const jobs=fs.readFileSync('app/src/main/java/jp/neko/moneyocr/ChatSyncScheduler.java','utf8');
 assert.match(jobs,/setPeriodic\(ChatSyncPolicy.DAY_MILLIS\).setPersisted\(true\)/);
 assert.match(jobs,/setRequiredNetworkType\(JobInfo.NETWORK_TYPE_ANY\)/);
 const manifest=fs.readFileSync('app/src/main/AndroidManifest.xml','utf8');
 assert.match(manifest,/name="\.ChatSyncJobService" android:exported="true"\s+android:permission="android.permission.BIND_JOB_SERVICE"/);
 const deltaJobs=fs.readFileSync('app/src/main/java/jp/neko/moneyocr/AutoDeltaScheduler.java','utf8'),deltaService=fs.readFileSync('app/src/main/java/jp/neko/moneyocr/AutoDeltaProbeJobService.java','utf8');
 assert.match(deltaJobs,/setPeriodic\(AutoDeltaProbePolicy.INTERVAL_MILLIS\).setPersisted\(true\)/);
 assert.match(deltaJobs,/setBackoffCriteria/);assert.match(deltaJobs,/AutoDeltaLink.linked\(c\)/);assert.match(deltaJobs,/if\(!linked.getAsBoolean\(\)\)\{s.cancel\(jobId\)/);
 assert.match(deltaService,/AutoDeltaLink.probe\(this,active\)/);assert.match(deltaService,/retry=probe\(run.active::get\)/);assert.match(deltaService,/run.active.set\(false\)/);
 assert.match(autoJava,/token==generation/);assert.match(autoJava,/!active.getAsBoolean\(\)\|\|!current/);
 assert.doesNotMatch(deltaService,/WebView|openOutputStream|commit\(plan|startActivity/);
 assert.match(manifest,/name="\.AutoDeltaProbeJobService" android:exported="true"\s+android:permission="android.permission.BIND_JOB_SERVICE"/);
 const activity=fs.readFileSync('app/src/main/java/jp/neko/moneyocr/LedgerActivity.java','utf8');
 const gmail=fs.readFileSync('app/src/main/java/jp/neko/moneyocr/GmailConnector.java','utf8');
 assert.match(activity,/Aurelia Ledger【全データバックアップ】\.json/);
 assert.match(html,/Aurelia Ledger【全データバックアップ】\.json/);
 assert.notEqual(activity.match(/CHAT_SYNC_DOCUMENT = (\d+)/)[1],gmail.match(/REQUEST=(\d+)/)[1]);
 console.log('PASS: read-only probe, independent status bridge, daily scheduling, cancellation guard, no financial writes, Gmail picker request separation');
})().catch(e=>{console.error(e);process.exit(1)});
