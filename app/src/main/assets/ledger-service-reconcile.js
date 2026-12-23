/* Read-only normalization of existing authorized mail, notifications and ledger
 * evidence. Never synthesize provider IDs, settlement dates or funding. */
(function(root,factory){const common=typeof module==='object'&&module.exports;const api=factory(common?require('./ledger-notifications.js'):root.LedgerNotifications,common?require('./ledger-export-import.js'):root.LedgerExportImport,common?require('./ledger-bank-import.js'):root.LedgerBankImport);if(common)module.exports=api;else root.LedgerServiceReconcile=api})(globalThis,(N,E,Bank)=>{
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
// Six-service evidence queue. This is an audit view, never a financial write.
// A missing candidate means no same-service movement was found, not that a
// charge is proven or a payment certainly missing. Orders/bills/charges
// must never be treated as new spending.
const PAYMENT_SERVICES=Object.freeze(['PayPay','Amazon','Paidy','Uber Eats','メルペイ','Google Play']);
function reviewPayments(s,reconciled=N.reconcile(s)){
 const refs=(s.officialExportReferences||[]).filter(r=>r.date>=E.START),exportRows=E.referenceRows(refs,s),comparisons=new Map(exportRows.map(r=>[r.id,r]));
 const gp=E.googlePlayReview(refs,s).filter(r=>r.date>=E.START),gpIds=new Set(gp.map(r=>r.id));
 const byService=Object.fromEntries(PAYMENT_SERVICES.map(name=>[name,{rows:[],matched:0,duplicates:0,missing:0,review:0,references:0}]));
 const rows=[],known=new Map(),claims=new Map(),covered=new Map(),claimed=new Set(reconciled.matched.values()),conflictedRefs=new Set(),conflictedHashes=new Set();
 const key=(service,event,date,amount)=>JSON.stringify([service,event,date,amount]);
 const claimKey=r=>key(r.service,r.event,r.date,r.amount);
 function addKnown(service,event,date,amt,ref){
  if(!Object.hasOwn(byService,service)||!day(date)||!amount(amt))return;
  const k=key(service,event,date,amt);
  if(!known.has(k))known.set(k,new Set());known.get(k).add(ref);
 }
 const excluded=e=>e.transfer||e.transferId||e.flowExcluded||e.walletMode==='cash-charge'||['現金振替','口座間振替'].includes(e.category);
 for(const [table,list] of [['entry',s.entries||[]],['bank',s.bankEntries||[]]])for(const e of list){
  if(excluded(e))continue;
  const service=e.category==='Paidy'?'Paidy':e.payment;
  // Paidy order spending and monthly bill payment are different evidence.
  if(service==='Paidy'&&(e.category!=='Paidy'||e.items?.length))continue;
  if(e.kind==='expense')addKnown(service,'支払い',e.date,e.amount,table+':'+e.id);
  else if(e.kind==='income'&&/返金/.test(e.category||''))addKnown(service,'返金',e.date,e.amount,table+':'+e.id);
 }
 for(const p of s.paypayTransactions||[])if(['支払い','返金'].includes(p.type))addKnown('PayPay',p.type,p.date,p.out||p.inc,'paypay:'+p.id);
 for(const p of N.walletPostings(s).rows)addKnown(p.service,p.kind==='income'?'返金':'支払い',p.date,p.amount,p.id);
 // Export associations use only the exact provider-scoped hash, not a date
 // or amount similarity. A matched receipt must not become a separate alert.
 const cover=(service,event,h,r)=>{if(h)covered.set(JSON.stringify([service,event,h]),r)};
 for(const r of refs){
  for(const [event,h] of Object.entries(r.receiptHashes||{}))cover(r.service,event,h,r);
  if(r.service==='Uber Eats')cover(r.service,'支払い',r.paymentIdCandidate,r);
 }
 for(const n of s.notificationRecords||[]){
  if(!reconciled.ambiguous.has(n.id))continue;
  const h=n.details?.gmailReceiptHash||n.details?.channelReceiptHash;
  if(!h)continue;
  const ref=covered.get(JSON.stringify([n.service,n.event,h]));
  if(ref)conflictedRefs.add(ref.id);
  if(n.service==='Google Play'&&n.event==='支払い')conflictedHashes.add(h);
 }
 for(const r of gp){
  const conflicted=conflictedRefs.has(r.id)||conflictedHashes.has(r.id);
  if(r.status==='matched'&&!conflicted)continue;
  rows.push({...r,status:conflicted?'conflict':r.status,service:'Google Play',event:'支払い',dateBasis:'取引・注文日',fixed:true});
 }
 for(const r of refs){
  if(r.service==='Google Play'&&gpIds.has(r.id))continue;
  const c=comparisons.get(r.id);
  const conflict=r.sourceConflict||c?.conflicts||conflictedRefs.has(r.id);
  if(r.service==='Uber Eats'&&r.providerStatus==='completed'&&r.amount>0&&!conflict){
   rows.push({id:r.id,service:r.service,event:'支払い',date:r.date,dateBasis:'注文日',amount:r.amount,title:r.merchant+(r.title?' ／ '+r.title:''),source:'公式注文履歴（決済元未確定）'});
  }else rows.push({id:r.id,service:r.service,event:'注文',date:r.date,dateBasis:'注文日',amount:r.amount,title:r.title||r.merchant,source:'公式注文履歴（'+r.providerStatus+'）',status:conflict?'conflict':'order-reference',fixed:true});
 }
 for(const n of s.notificationRecords||[]){
  if(!Object.hasOwn(byService,n.service)||N.displayDate(n)<E.START)continue;const q=byService[n.service];
  const d=n.details||{},h=d.gmailReceiptHash||d.channelReceiptHash;
  if(reconciled.matched.has(n.id)){q.matched++;continue;}
  if(reconciled.duplicates.has(n.id)){q.duplicates++;continue;}
  if(h&&covered.has(JSON.stringify([n.service,n.event,h])))continue;
  if(n.service==='Google Play'&&n.event==='支払い'&&gpIds.has(h))continue;
  const fixedStatus=reconciled.ambiguous.has(n.id)?'conflict':
   n.event==='注文'?'order-reference':n.event==='請求・支払予定'?'bill-reference':
   !['支払い','返金'].includes(n.event)?'nonpayment-reference':
   !day(d.date)||!amount(n.amount)||!['取引日','注文日','返金日'].includes(d.dateBasis)?'details-needed':null;
  rows.push({id:n.id,service:n.service,event:n.event,date:N.displayDate(n),dateBasis:N.dateBasis(n),amount:n.amount,title:d.productName||d.merchant||'内訳要確認',source:n.origin,status:fixedStatus||undefined,fixed:!!fixedStatus});
 }
 // For unmatched payments, compare date/amount only as a review candidate,
 // and account for competing claims. No match across unrelated services.
 for(const r of rows)if(!r.fixed){const k=claimKey(r);claims.set(k,(claims.get(k)||0)+1)}
 const claimedKeys=new Set();for(const [k,ids] of known)for(const id of ids)if(claimed.has(id)){claimedKeys.add(k);break;}
 for(const r of rows){
  if(!r.fixed){
   const k=claimKey(r),same=known.get(k)?.size||0;
   const adjacent=[-1,1].map(i=>key(r.service,r.event,new Date(Date.parse(r.date)+86400000*i).toISOString().slice(0,10),r.amount));
   const near=adjacent.reduce((n,a)=>n+(known.get(a)?.size||0),0),competing=(claims.get(k)||0)+adjacent.reduce((n,a)=>n+(claims.get(a)||0),0);
   const alreadyClaimed=[k,...adjacent].some(a=>claimedKeys.has(a));
   r.status=same+near===0?'missing':same+near>1||competing>1||alreadyClaimed?'ambiguous':same?'candidate':'date-difference';
   r.possible=same;r.nearby=near;
  }
  const q=byService[r.service];if(r.status==='missing')q.missing++;
  else if(['order-reference','bill-reference','nonpayment-reference'].includes(r.status))q.references++;
  else q.review++;
  const {fixed,...display}=r;q.rows.push(display);
 }
 for(const q of Object.values(byService))q.rows.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
 return byService;
}
// Cross-channel inspection of stored evidence, not a second ledger.
// Similarity only proposes review. Never merge, delete or change a posting.
function reviewCrossChannels(s,notice=N.reconcile(s),bankLinks=new Map()){
 const originals=Bank.originalMovements(s.bankEntries||[]),findings=[],counts=new Map(),buckets=new Map(),receiptKeys=new Map(),bankKeys=new Map(),targets=new Map(),transferPairs=new Map();
 const add=(map,k,v)=>{if(!map.has(k))map.set(k,[]);map.get(k).push(v)};
 const count=(k)=>counts.set(k,(counts.get(k)||0)+1);
 const sourceLabels={passbook:'通帳',bankApp:'銀行公式明細・画面',receipt:'領収書',note:'手書きノート',vending:'自販機画像'};
 const row=(ref,r,source)=>({ref,date:r.date,kind:r.kind,amount:r.amount,source,title:r.memo||r.merchant||r.productName||''});
 const issue=(status,items)=>{if(items.length)findings.push({status,date:items[0].date,amount:items[0].amount,items})};
 const inRange=r=>day(r.date)&&r.date>=E.START;
 const validMovement=r=>inRange(r)&&amount(r.amount)&&['income','expense'].includes(r.kind);
 const excluded=r=>r.transfer||r.transferId||r.flowExcluded||r.walletMode==='cash-charge'||['現金振替','口座間振替'].includes(r.category)||/^出金\(.+チャージ\)$/.test(r.memo||'');
 const linkedCash=new Set(bankLinks.values());let matchedNotices=0,duplicateNotices=0;
 const movement=(r,v)=>{if(validMovement(r)&&!excluded(r))add(buckets,JSON.stringify([r.date,r.kind,r.amount]),v)};
 function evidence(r,v){
  const seen=new Set();
  for(const d of r.documentEvidence||[]){
   if(!Object.hasOwn(sourceLabels,d.source))continue;
   const k=JSON.stringify([d.source,d.date,d.kind,d.amount,d.memo,d.balance,d.receiptKey]);if(seen.has(k))continue;seen.add(k);
   if(d.date>=E.START)count(sourceLabels[d.source]);
   if(!inRange(r)&&!inRange(d))continue;
   if(d.date!==r.date||d.kind!==r.kind||d.amount!==r.amount||
      Number.isSafeInteger(d.balance)&&Number.isSafeInteger(r.passbookBalance)&&d.balance!==r.passbookBalance){
    issue('document-conflict',[v,row(v.ref,d,sourceLabels[d.source])]);continue;
   }
   if(typeof d.receiptKey==='string'&&d.receiptKey.trim()&&['receipt','vending'].includes(d.source))add(receiptKeys,d.receiptKey,v);
  }
 }
 for(const e of s.entries||[]){
  const v=row('entry:'+e.id,e,'現金・手入力帳簿');targets.set(v.ref,v);
  if(inRange(e)){count(v.source);if(!linkedCash.has(e.id)&&!excluded(e))movement(e,v);}
  evidence(e,v);
 }
 for(const e of s.bankEntries||[]){targets.set('bank:'+e.id,row('bank:'+e.id,e,'銀行帳簿'));if(e.transferId)add(transferPairs,e.transferId,e);}
 for(const list of transferPairs.values()){
  const [a,b]=list;if(!list.some(inRange))continue;
  if(list.length!==2||a.accountId===b.accountId||a.kind===b.kind||a.amount!==b.amount||list.some(e=>e.category!=='口座間振替'))issue('transfer-conflict',list.map(e=>targets.get('bank:'+e.id)));
 }
 for(const e of originals.rows){
  const v=row('bank:'+e.id,e,'銀行帳簿');
  if(inRange(e)){
   count(v.source);movement(e,v);
   if(Number.isSafeInteger(e.passbookBalance??e.balance)&&validMovement(e))add(bankKeys,JSON.stringify([e.accountId,e.date,e.kind,e.amount,e.passbookBalance??e.balance]),v);
   if(e.purchaseLink&&!bankLinks.has(e.id))issue('stale-link',[v]);
  }
  evidence(e,v);
 }
 for(const e of originals.conflicts)if(inRange(e))issue('split-conflict',[row('bank:'+e.id,e,'銀行帳簿')]);
 for(const p of s.paypayTransactions||[]){
  const r={...p,kind:p.type==='支払い'?'expense':'income',amount:p.out||p.inc},v=row('paypay:'+p.id,r,'PayPay公式CSV');targets.set(v.ref,v);
  if(inRange(p)){count(v.source);if(['支払い','返金'].includes(p.type))movement(r,v);}
 }
 for(const p of N.walletPostings(s).rows)if(inRange(p)){const v=row(p.id,p,p.service+'残高取引');count(v.source);movement(p,v);targets.set(v.ref,v);}
 for(const o of s.orders||[])targets.set('order:'+o.id,row('order:'+o.id,o,'注文・支払予定'));
 for(const o of s.orders||[])if(inRange(o))count('注文・支払予定');
 const linkClaims=new Map();
 for(const p of s.purchaseRecords||[]){
  const v=row('purchase:'+p.id,p,'購入履歴');if(inRange(p))count(v.source);
  for(const link of p.links||[]){
   if(inRange(p)&&!targets.has(link))issue('missing-link',[v]);
   add(linkClaims,link,v);
  }
 }
 for(const list of linkClaims.values())if(list.length>1&&list.some(inRange))issue('shared-link',list);
 for(const n of s.notificationRecords||[])if(N.displayDate(n)>=E.START){
  count(n.origin||'通知・メール');
  if(notice.matched.has(n.id))matchedNotices++;if(notice.duplicates.has(n.id))duplicateNotices++;
  if(notice.ambiguous.has(n.id))issue('reference-conflict',[row(n.id,{date:N.displayDate(n),amount:n.amount,memo:n.service+' '+n.event},n.origin||'通知・メール')]);
 }
 for(const r of s.officialExportReferences||[])if(inRange(r)){count(r.service+'公式取得履歴');if(r.sourceConflict)issue('reference-conflict',[row(r.id,r,r.service+'公式取得履歴')]);}
 // A shared physical receipt key or identical bank balance is a strong
 // conflict candidate, but distinct transactions still need human approval.
 for(const list of receiptKeys.values()){const unique=[...new Map(list.map(r=>[r.ref,r])).values()];if(unique.length>1)issue('receipt-reused',unique);}
 for(const list of bankKeys.values())if(list.length>1)issue('bank-duplicate',list);
 // Same day/amount/direction in different books = candidate only.
 // Multiple distinct provider IDs in one book are not duplicates.
 for(const list of buckets.values())if(new Set(list.map(r=>r.source)).size>1)issue('cross-candidate',list);
 findings.sort((a,b)=>String(b.date).localeCompare(String(a.date))||a.status.localeCompare(b.status));
 return {counts:Object.fromEntries(counts),findings,matchedNotices,duplicateNotices,linkedPurchases:[...bankLinks.keys()].filter(id=>inRange(targets.get('bank:'+id)||{})).length};
}
return Object.freeze({SERVICES,PAYMENT_SERVICES,prepare,reviewPayments,reviewCrossChannels});
});
