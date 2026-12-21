/* Read-only normalization of existing authorized mail, notifications and ledger
 * evidence. Never synthesize provider IDs, settlement dates or funding. */
(function(root,factory){const common=typeof module==='object'&&module.exports;const api=factory(common?require('./ledger-notifications.js'):root.LedgerNotifications);if(common)module.exports=api;else root.LedgerServiceReconcile=api})(globalThis,N=>{
'use strict';
const SERVICES=Object.freeze(['Amazon','Paidy','Uber Eats','メルペイ','Google Play']);
const events=Object.freeze({'注文':1,'支払い':2,'返金':3,'チャージ':4,'請求・支払予定':5,'ポイント':8});
const dateBasis=Object.freeze({1:'注文日',2:'取引日',3:'返金日',4:'チャージ日',5:'請求日',8:'付与日'});
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)&&!/^0+$/.test(v);
const day=v=>typeof v==='string'&&/^20\d\d-\d\d-\d\d$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const date=v=>day(v)?Number(v.replaceAll('-','')):0;
const amount=v=>Number.isSafeInteger(v)&&v>0&&v<=999999999?v:0;
const id=v=>typeof v==='string'&&v.length>0&&v.length<=300;
const amazonId=v=>typeof v==='string'&&/^\d{3}-\d{7}-\d{7}$/.test(v);
const channel=r=>r.origin==='Gmail API（取引メール）'||r.origin==='Gmail（領収・注文通知のみ）'||r.origin==='Yahoo!メール（領収・注文通知のみ）'||r.origin==='領収・注文メール（手動）'?4:5;
const receiptDate=r=>new Date(r.receivedAt+9*3600000).toISOString().slice(0,10);
async function sha(text,crypto){
 const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
 return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
// Provider event namespaces are intentionally disjoint when the original
// identifier types differ (wallet transaction vs order vs receipt).
async function prepare(s,service,month,crypto=globalThis.crypto){
 if(!SERVICES.includes(service)||!/^20\d\d-(?:0[1-9]|1[0-2])$/.test(month)||!crypto?.subtle||!N.validRecords(s.notificationRecords))throw Error('サービス・対象月・通知データを確認してください。');
 const selected=(s.notificationRecords||[]).filter(r=>r.service===service&&(day(r.details?.date)?r.details.date:receiptDate(r)).startsWith(month+'-'));
 const incoming=[],known=[],labels=[],sources=new Set();let skipped=0;
 for(const r of selected){
  const e=events[r.event];if(!e){skipped++;continue}
  if(incoming.length>=1024)throw Error('対象月の照合は1,024件までです。');
  const d=r.details||{},ch=channel(r),proof=r.disposition==='wallet'&&hash(d.walletHash)&&['メルペイ','Google Play'].includes(service);
  let ref=null;
  if(service==='Amazon'&&e===1&&amazonId(d.amazonOrderId))ref=await sha('amazon-order-v1:'+d.amazonOrderId,crypto);
  else if(proof)ref=d.walletHash;
  else if(hash(d.gmailReceiptHash)||hash(d.channelReceiptHash))ref=d.gmailReceiptHash||d.channelReceiptHash;
  // Receipt date is only a selection/display fallback, never evidence of transaction date.
  const dt=d.dateBasis===dateBasis[e]?date(d.date):0;
  const row=[r.id,ref,dt,e,amount(r.amount),proof?1:4,proof?2:9,ch];
  if(!hash(row[0]))throw Error('通知IDが不正です。');
  incoming.push(row);labels.push({day:dt?d.date:receiptDate(r)+'（受信日）',event:r.event,amount:r.amount,origin:r.origin});
  sources.add(ch===4?'メール':'通知');
 }
 const knownIds=new Set();
 async function add(table,r,event,ref,dt,v,settled=false){
  if(!id(r.id))throw Error('登録済み明細IDが不正です。');
  if(known.length>=20000)throw Error('登録済み明細が照合上限を超えています。');
  const key=await sha('ledger-service-preview-v1:'+service+':'+table+':'+r.id,crypto);
  if(knownIds.has(key))throw Error('登録済み明細IDが重複しています。');
  knownIds.add(key);known.push([key,ref,date(dt),event,amount(v),settled?1:4,9,6]);
 }
 // Orders are not payments. Only Amazon's explicit canonical order ID can
 // match the Amazon order ledger; a Paidy-linked Amazon ID is NOT a Paidy ID.
 for(const g of s.orders||[]){
  if(service==='Amazon'&&g.sources?.includes('amazon')){
   const ref=amazonId(g.id)?await sha('amazon-order-v1:'+g.id,crypto):null;
   await add('orders',g,1,ref,g.conflict?null:g.date,g.conflict?null:g.amazonAmount??g.amount);
  }else if(service==='Paidy'&&g.sources?.includes('paidy'))await add('orders',g,1,null,g.conflict?null:g.date,g.conflict?null:g.amount);
 }
 for(const table of ['entries','bankEntries'])for(const r of s[table]||[]){
  if(r.transfer||r.transferId||r.walletMode==='cash-charge'||['現金振替','口座間振替'].includes(r.category))continue;
  if(r.payment!==service&&!(service==='Paidy'&&r.category==='Paidy'))continue;
  if(r.kind==='expense')await add(table,r,2,null,r.date,r.amount,true);
  else if(r.kind==='income'&&/返金/.test(r.category||''))await add(table,r,3,null,r.date,r.amount,true);
 }
 // Linked purchase records are projections of the preceding sources. Never
 // import them again as independent records or assume their IDs are provider IDs.
 for(const r of s.purchaseRecords||[]){
  if(r.site!==service||r.links?.length)continue;
  const e={'注文日':1,'支払日':2,'返金日':3}[r.dateBasis];if(e)await add('purchaseRecords',r,e,null,r.date,r.amount);
 }
 return {incoming,known,labels,skipped,sources:[...sources]};
}
return Object.freeze({SERVICES,prepare});
});
