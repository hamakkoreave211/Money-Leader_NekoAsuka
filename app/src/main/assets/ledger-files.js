(function(root){
'use strict';
const native=root.NekoLedgerFiles;const slots={main:null,notification:null,gmail:null,chatStatus:null,deltaStatus:null};
const available=()=>typeof native?.postMessage==='function';
function request(type,data){
 return new Promise((resolve,reject)=>{
  if(!available())return reject(Error('端末のファイル機能を利用できません。'));
  const channel=type==="receiptPoll"||type==="receiptAck"?"notification":type==="gmailStatus"||type==="gmailAck"?"gmail":type==="chatSyncStatus"?"chatStatus":type==="autoDeltaStatus"?"deltaStatus":"main";
  const getSlot=()=>slots[channel];
  const setSlot=slot=>{slots[channel]=slot};
  if(getSlot())return reject(Error('別の処理が実行中です。'));
  const id=crypto.randomUUID(),timer=setTimeout(()=>{if(getSlot()?.id===id){setSlot(null);reject(Error('操作がタイムアウトしました。'))}},channel!=="main"?10000:300000);
  setSlot({id,timer,resolve,reject,type,expectedKind:type==='statement'?data:undefined,expectedRows:['paypayRustPreview','serviceRustPreview'].includes(type)?data?.incoming?.length:undefined});
  try{native.postMessage(JSON.stringify({id,type,...(data===undefined?{}:{data})}))}catch(e){clearTimeout(timer);setSlot(null);reject(e)}
 });
}
function validDeltaBackground(v){
 const keys=['backgroundScheduled','backgroundAttempt','backgroundRead','backgroundRevision','backgroundResult'];
 if(keys.every(k=>!Object.hasOwn(v,k)))return true; // previous native bridge
 return typeof v.backgroundScheduled==='boolean'&&[v.backgroundAttempt,v.backgroundRead].every(x=>Number.isSafeInteger(x)&&x>=0)
  &&Number.isInteger(v.backgroundRevision)&&v.backgroundRevision>=-1&&v.backgroundRevision<=2147483647
  &&['not_checked','checking','invalid','read_error','older_candidate','same_candidate','changed_candidate','connection_seed','new_candidate'].includes(v.backgroundResult)
  &&(v.linked||!v.backgroundScheduled&&v.backgroundAttempt===0&&v.backgroundRead===0&&v.backgroundRevision===-1&&v.backgroundResult==='not_checked');
}
function validStatement(v){
 return !!v&&(['csv','json'].includes(v.kind)&&typeof v.data==='string'&&v.data.length<=Math.ceil(5*1024*1024/3)*4
 ||v.kind==='googlezip'&&Array.isArray(v.jsons)&&v.jsons.length>0&&v.jsons.length<=2&&v.jsons.every(x=>typeof x==='string'&&x.length<=Math.ceil(5*1024*1024/3)*4)
 ||v.kind==='uberzip'&&Array.isArray(v.csvs)&&v.csvs.length>0&&v.csvs.length<=10&&v.csvs.every(x=>typeof x==='string'&&x.length<=Math.ceil(5*1024*1024/3)*4));
}
function validChatStatus(v){
 const n=x=>Number.isSafeInteger(x)&&x>=0;
 const pair=(rev,code)=>n(rev)&&typeof code==='string'&&(rev===0?code==='':/^[a-f0-9]{32}$/.test(code));
 const states=['not_checked','updated','unchanged','stale','conflict','invalid','read_error'];
 return ['linked','enabled','scheduled','queued'].every(k=>typeof v[k]==='boolean')&&
 pair(v.revision,v.challenge)&&pair(v.backgroundRevision,v.backgroundChallenge)&&
 ['lastAttempt','lastSuccess','backgroundAttempt','backgroundSuccess'].every(k=>n(v[k]))&&
 states.includes(v.result)&&states.includes(v.backgroundResult)&&
 ['manual','test','daily'].includes(v.source)&&['test','daily'].includes(v.backgroundSource);
}
if(available())native.onmessage=e=>{
 let v;try{v=JSON.parse(e.data)}catch{return}
 if(!v||typeof v.id!=='string'||!v.id)return;
 const channel=Object.keys(slots).find(k=>slots[k]?.id===v.id);
 if(!channel)return;
 const p=slots[channel];slots[channel]=null;clearTimeout(p.timer);
 if(v.error)p.reject(Error(v.error));
 else if(['backup','restoreCheckpointSave','restoreCheckpointExport','logoBackupExport'].includes(p.type)&&v.saved===true&&v.verified===true)p.resolve(true);
 else if(p.type==='restoreCheckpointRead'&&(v.data===null||typeof v.data==='string'&&v.data.length<=12*1024*1024))p.resolve(v.data);
 else if(p.type==='pdf'&&v.saved===true&&typeof v.preview==='boolean')p.resolve({saved:true,preview:v.preview});
 else if((p.type==='officialGuide'||p.type==='openPdf')&&v.opened===true)p.resolve(true);
 else if(p.type==='printPdf'&&['print','share'].includes(v.mode))p.resolve(v.mode);
 else if(['chatHandoff','categoryHandoff','logoHandoff'].includes(p.type)&&['share_with_clipboard','share','clipboard','copied_only','target_clipboard','target_copied_only'].includes(v.mode))p.resolve(v.mode);
 else if(p.type==='officialSite'&&v.opened===true&&['app','browser'].includes(v.mode))p.resolve(v.mode);
 else if(['connectionStatus','syncConfigure'].includes(p.type)&&[0,15,30,60,1440].includes(v.minutes)&&typeof v.scheduled==='boolean'&&typeof v.allowed==='boolean'&&typeof v.listenerConnected==='boolean'&&Number.isSafeInteger(v.lastHealthCheck)&&v.lastHealthCheck>=0&&['not_checked','connected','active_scanned','rebind_requested','not_connected'].includes(v.lastHealthResult)&&Number.isSafeInteger(v.authorizedApiCount)&&v.authorizedApiCount===0&&Array.isArray(v.sites)&&v.sites.length<=60&&v.sites.every(s=>s&&/^[a-z0-9]{1,32}$/.test(s.id)&&typeof s.name==='string'&&typeof s.kind==='string'&&['web','app','guide','none'].includes(s.mode)&&typeof s.host==='string'&&typeof s.api==='string'&&typeof s.openable==='boolean'))p.resolve(v);
 else if(['autoBackupConnect','autoBackupStatus','autoBackupSync','autoBackupDisconnect','autoBackupRevalidate'].includes(p.type)&&typeof v.linked==='boolean'&&['unlinked','permission','verified','pending','conflict','error'].includes(v.result)&&Number.isSafeInteger(v.lastVerified)&&v.lastVerified>=0)p.resolve(v);
 else if(['itemEvidenceConnect','itemEvidenceStatus','itemEvidenceDisconnect','itemEvidenceRead'].includes(p.type)&&typeof v.linked==='boolean'&&typeof v.streamId==='string'&&(v.linked?/^[a-f0-9]{32}$/.test(v.streamId):v.streamId==='')&&(p.type==='itemEvidenceRead'?v.linked&&typeof v.raw==='string'&&v.raw.length<=512*1024:!Object.hasOwn(v,'raw')))p.resolve(v);
 else if(['autoDeltaConnect','autoDeltaStatus','autoDeltaDisconnect','autoDeltaRead'].includes(p.type)&&typeof v.linked==='boolean'&&typeof v.streamId==='string'&&(v.linked?/^[a-f0-9]{32}$/.test(v.streamId):v.streamId==='')&&validDeltaBackground(v)&&(p.type==='autoDeltaRead'?v.linked&&typeof v.raw==='string'&&v.raw.length<=512*1024:!Object.hasOwn(v,'raw')))p.resolve(v);
 else if(p.type==='syncKick'&&typeof v.gmailStarted==='boolean')p.resolve({gmailStarted:v.gmailStarted});
 else if(p.type==='receiptPoll'&&typeof v.allowed==='boolean'&&typeof v.connected==='boolean'&&typeof v.full==='boolean'&&typeof v.allApps==='boolean'&&Array.isArray(v.rows)&&v.rows.length<=500)p.resolve(v);
 else if(['gmailStatus','gmailConnect','gmailDisconnect'].includes(p.type)&&typeof v.enabled==='boolean'&&typeof v.linked==='boolean'&&typeof v.scheduled==='boolean'&&['off','syncing','ready','more','retry','reauth','cancelled','full','account_mismatch','api_error','storage_error'].includes(v.status)&&Number.isSafeInteger(v.lastSuccess)&&v.lastSuccess>=0&&typeof v.diagnostic==='string'&&v.diagnostic.length<=180&&Number.isSafeInteger(v.lastAttempt)&&v.lastAttempt>=0&&Array.isArray(v.rows)&&v.rows.length<=500)p.resolve(v);
 else if(['chatSyncConnect','chatSyncCheck','chatSyncDisconnect','chatSyncStatus','chatSyncConfigure','chatSyncTest'].includes(p.type)&&validChatStatus(v))p.resolve(v);
 else if(['paypayRustPreview','serviceRustPreview'].includes(p.type)&&Array.isArray(v.decisions)&&v.decisions.length===p.expectedRows&&v.decisions.length<=1024&&v.decisions.every(d=>Array.isArray(d)&&d.length===2&&Number.isInteger(d[0])&&d[0]>=1&&d[0]<=6&&(p.type!=='serviceRustPreview'||d[0]!==4)&&Number.isInteger(d[1])&&(d[0]===5?d[1]>=1&&d[1]<=6:d[1]===-1)))p.resolve(v.decisions);
 else if(p.type==='reconcileSelfTest'&&v.verified===true&&v.checks===30)p.resolve({verified:true,checks:v.checks});
 else if(p.type==='receiptScope'&&typeof v.allApps==='boolean')p.resolve(v.allApps);
 else if(['receiptAck','gmailAck'].includes(p.type)&&v.saved===true)p.resolve(true);
 else if(p.type==='statement'&&v.kind==='batch'&&Array.isArray(v.files)&&v.files.length>0&&v.files.length<=10&&v.files.every(f=>validStatement(f)&&f.kind===p.expectedKind))p.resolve(v.files);
 else if(p.type==='statement'&&validStatement(v)&&v.kind===p.expectedKind)p.resolve([v]);
 else if(p.type==='logo'&&typeof v.data==='string'&&v.data.length<=180000)p.resolve(v.data);
 else if(p.type==='restore'&&typeof v.data==='string'&&v.data.length<=12*1024*1024)p.resolve(v.data);
 else p.reject(Error('ファイル処理結果が不正です。'));
};
root.ledgerFiles={available,logoBackupExport:raw=>request("logoBackupExport",raw),restoreCheckpointSave:(kind,raw)=>request("restoreCheckpointSave",{kind,raw}),restoreCheckpointRead:kind=>request("restoreCheckpointRead",{kind}),restoreCheckpointExport:(kind,raw)=>request("restoreCheckpointExport",{kind,raw}),itemEvidenceConnect:()=>request("itemEvidenceConnect",true),itemEvidenceStatus:()=>request("itemEvidenceStatus"),itemEvidenceRead:()=>request("itemEvidenceRead"),itemEvidenceDisconnect:()=>request("itemEvidenceDisconnect"),autoBackupConnect:data=>request("autoBackupConnect",data),autoBackupStatus:()=>request("autoBackupStatus"),autoBackupSync:data=>request("autoBackupSync",data),autoBackupRevalidate:data=>request("autoBackupRevalidate",data),autoBackupDisconnect:()=>request("autoBackupDisconnect"),autoDeltaConnect:()=>request("autoDeltaConnect",true),autoDeltaStatus:()=>request("autoDeltaStatus"),autoDeltaRead:()=>request("autoDeltaRead"),autoDeltaDisconnect:()=>request("autoDeltaDisconnect"),serviceRustPreview:data=>request("serviceRustPreview",data),paypayRustPreview:data=>request("paypayRustPreview",data),reconciliationSelfTest:()=>request("reconcileSelfTest"),chatHandoff:target=>request("chatHandoff",target),categoryHandoff:target=>request("categoryHandoff",target),logoHandoff:target=>request("logoHandoff",target),chatSyncConnect:()=>request("chatSyncConnect"),chatSyncCheck:()=>request("chatSyncCheck"),chatSyncDisconnect:()=>request("chatSyncDisconnect"),chatSyncStatus:()=>request("chatSyncStatus"),chatSyncConfigure:enabled=>request("chatSyncConfigure",enabled),chatSyncTest:()=>request("chatSyncTest"),backup:data=>request('backup',data),restore:()=>request('restore'),pdf:data=>request('pdf',data),openPdf:()=>request('openPdf'),printPdf:()=>request('printPdf'),logo:()=>request('logo'),statement:kind=>['csv','json','uberzip','googlezip'].includes(kind)?request('statement',kind):Promise.reject(Error('公式取引CSVを選択してください。')),officialGuide:service=>service==='resona'?request('officialGuide',service):Promise.reject(Error('この銀行は明細取込の対象外です。')),officialSite:service=>request('officialSite',service),connectionStatus:()=>request('connectionStatus'),syncConfigure:minutes=>request('syncConfigure',String(minutes)),syncKick:()=>request('syncKick'),gmailStatus:()=>request('gmailStatus'),gmailConnect:()=>request('gmailConnect'),gmailDisconnect:()=>request('gmailDisconnect'),gmailAck:ids=>request('gmailAck',ids),receiptScope:enabled=>request('receiptScope',enabled),receiptPoll:()=>request('receiptPoll'),receiptAck:ids=>request('receiptAck',ids)};
})(window);
