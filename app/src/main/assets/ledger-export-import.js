/* Local official data export readers. No writes, no account data, no raw IDs.
 * Order totals are reference amounts, NOT proof of funding or settlement. */
(function(root,factory){const c=typeof module==='object'&&module.exports;const api=factory(c?require('./ledger-import.js'):root.LedgerImport,()=>c?require('./ledger-notifications.js'):root.LedgerNotifications);if(c)module.exports=api;else root.LedgerExportImport=api})(globalThis,(I,noticesApi)=>{
'use strict';
const START='2026-10-01', LIMIT=20000;
const fail=m=>{throw Error(m)};
const text=(v,n=160)=>typeof v==='string'?v.replace(/[\x00-\x1f\x7f]/g,' ').replace(/\s+/g,' ').trim().slice(0,n):'';
function yen(v,csv=false){
 const s=String(v??'').normalize('NFKC').trim();
 const m=csv?s.match(/^(\d+)(?:\.0+)?$/):s.match(/^¥(\d+|\d{1,3}(?:,\d{3})+)$/);
 if(!m)return fail('円建て金額ではありません。');
 const n=Number(m[1].replaceAll(',',''));if(!Number.isSafeInteger(n)||n<0||n>999999999)fail('金額不正');return n;
}
function iso(v){if(typeof v!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(v)||!Number.isFinite(Date.parse(v)))fail('日時不正');return new Date(v).toISOString()}
const jst=t=>new Date(Date.parse(t)+9*3600000).toISOString().slice(0,10);
function local(v){if(typeof v!=='string'||!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(v))fail('注文日時不正');const t=Date.parse(v.replace(' ','T')+'+09:00');if(!Number.isFinite(t)||new Date(t+9*3600000).toISOString().slice(0,19).replace('T',' ')!==v)fail('注文日時不正');return v.slice(0,10);}
function json(raw,key){if(typeof raw!=='string'||new TextEncoder().encode(raw).length>5*1024*1024)fail('JSONの容量不正');const a=JSON.parse(raw.replace(/^\uFEFF/,''));if(!Array.isArray(a)||a.length>LIMIT||a.some(x=>!x||Object.keys(x).length!==1||!x[key]||typeof x[key]!=='object'||Array.isArray(x[key])))fail('公式JSONの形式不一致');return a.map(x=>x[key])}
const key=(date,amount,title)=>JSON.stringify([date,amount,title]);
async function digest(s,c){if(!c?.subtle)fail('取引IDの安全な照合が利用できません。');return [...new Uint8Array(await c.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(x=>x.toString(16).padStart(2,'0')).join('')}
function quantity(v){if(typeof v==='string'&&/^\d+$/.test(v))v=Number(v);return Number.isSafeInteger(v)&&v>=1&&v<=100000?v:0}
const orderWrap=['orderHistory','purchaseHistory','subscription','redemptionHistory','playPointsDetails'];
const funding=v=>/Google Play\s*(?:の)?\s*残高/i.test(v)?'Google Play残高':/ファミリーマート|コンビニ|セブンイレブン|ローソン/.test(v)?'コンビニ（支払実績要照合）':/カード|VISA|Mastercard|JCB/i.test(v)?'カード（支払実績要照合）':'決済内訳要確認';
async function google(raws,c=globalThis.crypto){
 if(!Array.isArray(raws)||!raws.length||raws.length>10)fail('公式JSONを1〜10ファイル選択してください。');
 const kinds=new Map(orderWrap.map(k=>[k,[]]));
 for(const raw of raws){if(typeof raw!=='string'||new TextEncoder().encode(raw).length>5*1024*1024)fail('JSONの容量不正');const a=JSON.parse(raw.replace(/^\uFEFF/,''));if(!Array.isArray(a)||!a.length)fail('空のJSONです。');const k=Object.keys(a[0])[0];if(!kinds.has(k))fail('対応外のGoogle Playデータです。');kinds.get(k).push(...json(raw,k));if(kinds.get(k).length>LIMIT)fail('明細件数が上限を超えています。')}
 if(!kinds.get('orderHistory').length)fail('Order History.jsonを選択してください。');
 const groups=new Map(),purchases=new Map();let excluded=0;
 for(const r of kinds.get('purchaseHistory')){
  const t=iso(r.purchaseTime),d=jst(t);if(d<START)continue;
  const title=text(r.doc?.title);if(!title||r.invoicePrice==null)continue;
  let amount;try{amount=yen(r.invoicePrice)}catch{continue}
  const k=key(t,amount,title);purchases.set(k,(purchases.get(k)||0)+1);
 }
 for(const r of kinds.get('orderHistory')){
  const t=iso(r.creationTime),date=jst(t);if(date<START){excluded++;continue}
  if(typeof r.orderId!=='string'||!/^GPA\.\d{4}-\d{4}-\d{4}-\d{5}(?:\.\.\d+)?$/.test(r.orderId))fail('注文番号不正');
  if(!Array.isArray(r.lineItem)||!r.lineItem.length||r.lineItem.length>100||r.lineItem.some(v=>!text(v.doc?.title)||!quantity(v.quantity)))fail('商品明細不正');
  const amount=yen(r.totalPrice),refund=yen(r.refundAmount),title=r.lineItem.map(v=>text(v.doc.title)+(quantity(v.quantity)>1?' ×'+quantity(v.quantity):'')).join(' ／ ').slice(0,240);
  if(refund>amount)fail('返金額が注文額を超えています。');
  const method=funding(text(r.billingInstrument?.displayName)),purchaseKey=key(t,amount,text(r.lineItem[0].doc.title));
  const row={id:await digest('google-play-order-v1:'+r.orderId,c),service:'Google Play',date,time:new Date(Date.parse(t)+9*3600000).toISOString().slice(11,19),title,merchant:'Google Play',amount,refund,method,receiptHashes:{'注文':await digest('gmail-reference:Google Play:注文:'+r.orderId,c),'支払い':await digest('gmail-reference:Google Play:支払い:'+r.orderId,c)},providerStatus:r.preorder===true?'予約注文':refund===amount&&refund>0?'全額返金':refund>0?'一部返金':'注文記録',purchaseKey,walletIdCandidate:await digest('wallet:Google Play:'+r.orderId,c)};
  const old=groups.get(row.id);if(old&&JSON.stringify(old)!==JSON.stringify(row))fail('同一注文番号の明細に相違があります。');groups.set(row.id,row);
 }
 const claim=new Map();for(const r of groups.values())claim.set(r.purchaseKey,(claim.get(r.purchaseKey)||0)+1);
 const rows=[...groups.values()].map(({purchaseKey,...r})=>({...r,purchaseMatched:purchases.get(purchaseKey)===1&&claim.get(purchaseKey)===1}));
 return {service:'Google Play',from:START,rows:rows.sort(sortRows),excluded,matchedPurchases:rows.filter(r=>r.purchaseMatched).length,auxiliary:kinds.get('subscription').length+kinds.get('redemptionHistory').length+kinds.get('playPointsDetails').length};
}
function sortRows(a,b){return (a.date+a.time+a.id).localeCompare(b.date+b.time+b.id)}
async function uber(texts,c=globalThis.crypto){
 if(!Array.isArray(texts)||!texts.length||texts.length>10)fail('明細を1〜10ファイル選択してください。');
 const columns=['Restaurant_Name','Request_Time_Local','Order_Status','Item_Name','Item_quantity','Order_Price','Currency','Order_UUID'];
 const groups=new Map();let excluded=0;
 for(const input of texts){
  const data=I.csv(input),header=data.shift();
  if(!header||new Set(header).size!==header.length||columns.some(k=>!header.includes(k)))fail('Uber Eats公式注文CSVではありません。');
  for(const line of data){
   if(line.length!==header.length)fail('CSVの列数不一致');const r=Object.fromEntries(header.map((k,i)=>[k,line[i]]));const date=local(r.Request_Time_Local);
   if(date<START){excluded++;continue}
   if(r.Currency!=='JPY'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(r.Order_UUID))fail('外貨または注文番号不正');
   const row={service:'Uber Eats',date,time:r.Request_Time_Local.slice(11),merchant:text(r.Restaurant_Name),amount:yen(r.Order_Price,true),refund:null,method:'決済内訳要確認',providerStatus:r.Order_Status};
   if(!row.merchant||!['completed','failed','canceled'].includes(row.providerStatus))fail('未確認の注文状態または店名');
   let g=groups.get(r.Order_UUID);
   if(!g){g={row,items:new Set()};groups.set(r.Order_UUID,g)}
   else if(JSON.stringify(g.row)!==JSON.stringify(row))fail('同じ注文番号の注文額・状態・日時に相違があります。');
   const item=text(r.Item_Name);if(item)g.items.add(item);
   if(groups.size>LIMIT)fail('件数上限');
  }
 }
 const rows=[];for(const [uuid,g] of groups){rows.push({...g.row,id:await digest('uber-eats-order-v1:'+uuid,c),receiptHashes:{'注文':await digest('gmail-reference:Uber Eats:注文:'+uuid,c)},paymentIdCandidate:await digest('gmail-reference:Uber Eats:支払い:'+uuid,c),title:[...g.items].sort().join(' ／ ').slice(0,240)});}
 return {service:'Uber Eats',from:START,rows:rows.sort(sortRows),excluded};
}
// Cross-channel equality requires the exact service + event ID namespace
// and compatible explicit facts. No order UUID is a payment or refund ID.
// Date/amount proximity is a review candidate only, including other wallets.
// Index read-only evidence once per comparison. Counts use the exact original
// ±24-hour condition and strict amount equality, not fuzzy payment identity.
function timedAmountIndex(rows,readDate,accept){
 const byAmount=new Map();
 for(const e of rows){if(!accept(e))continue;const d=readDate(e),t=typeof d==='string'?Date.parse(d):NaN;if(!Number.isFinite(t))continue;let a=byAmount.get(e.amount);if(!a)byAmount.set(e.amount,a=[]);a.push(t)}
 for(const a of byAmount.values())a.sort((x,y)=>x-y);
 const lower=(a,n)=>{let l=0,h=a.length;while(l<h){const m=(l+h)>>>1;if(a[m]<n)l=m+1;else h=m}return l};
 const upper=(a,n)=>{let l=0,h=a.length;while(l<h){const m=(l+h)>>>1;if(a[m]<=n)l=m+1;else h=m}return l};
 return (amounts,t)=>{if(!Number.isFinite(t))return 0;let count=0;for(const amount of amounts){const a=byAmount.get(amount);if(a)count+=upper(a,t+86400000)-lower(a,t-86400000)}return count};
}
function groupEvidence(rows,key,accept){
 const m=new Map();for(const e of rows){if(!accept(e))continue;const k=key(e);let a=m.get(k);if(!a)m.set(k,a=[]);a.push(e)}return m;
}
function compare(result,state){
 if(!result.rows.length)return [];
 const target=result.service,ledger=[...(state.entries||[]),...(state.bankEntries||[])],notices=state.notificationRecords||[];
 const api=noticesApi();
 const walletInfo=api?.validRecords(state.notificationRecords)?api.walletPostings(state):null;
 const wallet=walletInfo?.rows||[];
 const other=(state.paypayTransactions||[]).filter(p=>p.type==='支払い'||p.type==='返金').map(p=>({kind:p.type==='支払い'?'expense':'income',date:p.date,amount:p.out||p.inc}));
 const movements=ledger.concat(wallet,other).filter(e=>!e.transfer&&!e.transferId&&e.walletMode!=='cash-charge'&&!['現金振替','口座間振替'].includes(e.category));
 const bookedIndex=timedAmountIndex(movements,e=>e.date,e=>e.kind==='expense');
 const sameService=e=>e.payment===target||e.service===target;
 const serviceBookedIndex=timedAmountIndex(movements,e=>e.date,e=>e.kind==='expense'&&sameService(e)&&!e.flowExcluded);
 const refundIndex=groupEvidence(movements,e=>e.amount,e=>e.kind==='income');
 const receiptDate=e=>e.details?.date||(Number.isFinite(e.receivedAt)&&Math.abs(e.receivedAt)<8640000000000000-9*3600000?new Date(e.receivedAt+9*3600000).toISOString().slice(0,10):'');
 const receiptIndex=timedAmountIndex(notices,receiptDate,e=>e.service===target&&['注文','支払い'].includes(e.event||'支払い'));
 const receiptHash=e=>e.details?.gmailReceiptHash||e.details?.channelReceiptHash;
 const exactIndex=groupEvidence(notices,receiptHash,e=>e.service===target&&e.disposition==='reference'&&!!receiptHash(e)&&!!api?.validRecords([e]));
 const walletNoticeIndex=target==='Google Play'?groupEvidence(notices,e=>e.details?.walletHash,e=>e.service===target&&e.disposition==='wallet'&&e.event==='支払い'&&!!e.details?.walletHash&&!!api?.validRecords([e])):new Map();
 const walletIndex=new Map();for(const w of wallet)if(w.kind==='expense'&&!walletIndex.has(w.id))walletIndex.set(w.id,w);
 return result.rows.map(r=>{
  const dt=Date.parse(r.date),amounts=[r.amount];
  if(r.refund>0&&r.amount-r.refund>0&&r.amount-r.refund!==r.amount)amounts.push(r.amount-r.refund);
  const close=d=>typeof d==='string'&&Number.isFinite(Date.parse(d))&&Math.abs(Date.parse(d)-dt)<=86400000;
  const booked=bookedIndex(amounts,dt),serviceBooked=serviceBookedIndex(amounts,dt);
  const refundCandidates=r.refund>0?(refundIndex.get(r.refund)||[]).filter(e=>e.date>=r.date).length:0;
  const receipt=receiptIndex(amounts,dt);
  // An explicit transaction ID in a receipt can happen to equal the
  // exported order identifier. Treat that equality as association only;
  // never generate a payment ID or proof by reusing an order identifier.
  const possibleHashes=new Set(Object.values(r.receiptHashes||{}));if(target==='Uber Eats'&&r.paymentIdCandidate)possibleHashes.add(r.paymentIdCandidate);
  const exact=[...possibleHashes].flatMap(h=>exactIndex.get(h)||[]).filter(e=>{
   const h=receiptHash(e);
   return r.receiptHashes?.[e.event]===h||target==='Uber Eats'&&e.event==='支払い'&&r.paymentIdCandidate===h;
  });
  const conflict=exact.filter(e=>e.amount!==null&&e.amount!==r.amount||e.details?.dateBasis==='注文日'&&e.details.date!==r.date||e.details?.dateBasis==='取引日'&&!close(e.details.date));
  const confirmed=exact.filter(e=>e.amount===r.amount&&e.details?.date&&(
    e.details.dateBasis==='注文日'&&e.details.date===r.date||
    e.event==='支払い'&&e.details.dateBasis==='取引日'&&close(e.details.date)));
  // Only use an ALREADY recorded direct wallet payment, whose independent
  // notification supplied this exact textual transaction identifier, actual
  // payment date/amount/method. A candidate hash alone is never evidence.
  const walletKey=target==='Google Play'&&r.walletIdCandidate?'wallet:Google Play:'+r.walletIdCandidate:null;
  const direct=walletKey?walletIndex.get(walletKey):null;
  const walletNotice=walletKey?(walletNoticeIndex.get(r.walletIdCandidate)||[]):[];
  const walletMismatch=walletNotice.some(n=>n.amount!==r.amount||n.details?.date!==r.date||n.details?.method!=='Google Play残高'||r.method!=='Google Play残高');
  const walletHeld=walletNotice.some(n=>walletInfo?.held.has(n.id));
  const cleanOrder=r.providerStatus==='completed'||r.providerStatus==='注文記録';
  const blocked=!!r.sourceConflict||conflict.length>0||walletMismatch||walletHeld;
  const walletMatched=!!(direct&&walletNotice.length&&!blocked&&cleanOrder&&r.refund===0&&direct.amount===r.amount&&direct.date===r.date&&r.method==='Google Play残高');
  const status=r.sourceConflict?'公式明細の同一IDに相違（保留）':conflict.length||walletMismatch?'同一IDの金額・日付・決済内訳に相違（保留）':walletHeld?'同一IDの決済が既存帳簿と重複または相違候補（保留）':!cleanOrder?'返金・取消・予約等を個別確認':walletMatched?'既存の残高決済とID・金額・取引日一致（計上済み・追加なし）':confirmed.length?'受信明細のID・金額・日付一致（決済内訳要確認）':serviceBooked?'同サービスの既存計上候補あり':booked?'同額支出候補（決済元・関連性要確認）':exact.length?'受信明細のID一致（日付・金額要確認）':receipt?'受信明細との照合候補':'支払実績・決済内訳要確認';
  const {receiptHashes,walletIdCandidate,paymentIdCandidate,...display}=r;
  return {...display,booked,serviceBooked,receipts:receipt,exactReceipts:exact.length,confirmedReceipts:blocked?0:confirmed.length,conflicts:conflict.length+(walletMismatch?1:0)+(walletHeld?1:0),walletMatched,refundCandidates,review:status};
 });
}
// Persist only normalized order evidence. Never retain raw file contents,
// account numbers, raw order IDs, credentials, or inferred payment rows.
const REF_LIMIT=2000;
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const dateOK=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v>=START&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const money=v=>Number.isSafeInteger(v)&&v>=0&&v<=999999999;
const stringOK=(v,n)=>typeof v==='string'&&v.length<=n&&!/[\x00-\x1f\x7f]/.test(v);
const refKeys=['id','service','date','time','title','merchant','amount','refund','method','receiptHashes','providerStatus'];
function validReference(r){
 if(!r||typeof r!=='object'||Array.isArray(r)||!refKeys.every(k=>Object.hasOwn(r,k))||
    !Object.keys(r).every(k=>refKeys.includes(k)||['purchaseMatched','sourceConflict','walletIdCandidate','paymentIdCandidate'].includes(k))||
    !hash(r.id)||!dateOK(r.date)||typeof r.time!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(r.time)||
    !stringOK(r.title,240)||!stringOK(r.merchant,160)||!r.merchant||!money(r.amount)||
    !(r.sourceConflict===undefined||r.sourceConflict===true)||!r.receiptHashes||typeof r.receiptHashes!=='object'||Array.isArray(r.receiptHashes)||!hash(r.receiptHashes['注文']))return false;
 const keys=Object.keys(r.receiptHashes);
 if(r.service==='Google Play')return (r.walletIdCandidate===undefined||hash(r.walletIdCandidate))&&r.paymentIdCandidate===undefined&&keys.length===2&&hash(r.receiptHashes['支払い'])&&r.merchant==='Google Play'&&!!r.title&&money(r.refund)&&r.refund<=r.amount&&typeof r.purchaseMatched==='boolean'&&['Google Play残高','コンビニ（支払実績要照合）','カード（支払実績要照合）','決済内訳要確認'].includes(r.method)&&['予約注文','全額返金','一部返金','注文記録'].includes(r.providerStatus);
 return r.service==='Uber Eats'&&r.walletIdCandidate===undefined&&(r.paymentIdCandidate===undefined||hash(r.paymentIdCandidate))&&keys.length===1&&r.refund===null&&r.purchaseMatched===undefined&&r.method==='決済内訳要確認'&&['completed','failed','canceled'].includes(r.providerStatus);
}
function validReferences(rows){
 return rows===undefined||Array.isArray(rows)&&rows.length<=REF_LIMIT&&rows.every(validReference)&&new Set(rows.map(r=>r.id)).size===rows.length;
}
function fingerprint(r){return JSON.stringify(refKeys.map(k=>k==='receiptHashes'?Object.keys(r[k]).sort().map(x=>[x,r[k][x]]):r[k]));}
function mergeReferences(previous,result){
 const old=previous||[];
 if(!validReferences(previous)||!result||result.from!==START||!Array.isArray(result.rows)||!validReferences(result.rows)||!['Google Play','Uber Eats'].includes(result.service)||result.rows.some(r=>r.service!==result.service||r.sourceConflict))fail('照合用データ不正、または保存件数上限（2000件）。');
 const byId=new Map(old.map(r=>[r.id,r]));let added=0,updated=0,conflicts=0;
 for(const r of result.rows){
  const prior=byId.get(r.id);
  if(!prior){byId.set(r.id,r);added++;continue;}
  if(fingerprint(prior)!==fingerprint(r)||['walletIdCandidate','paymentIdCandidate'].some(k=>prior[k]&&r[k]&&prior[k]!==r[k])){conflicts++;if(!prior.sourceConflict){byId.set(r.id,{...prior,sourceConflict:true});updated++;}continue;}
  if(!prior.sourceConflict){
   const addedFields={};if(!prior.purchaseMatched&&r.purchaseMatched===true)addedFields.purchaseMatched=true;
   for(const k of ['walletIdCandidate','paymentIdCandidate'])if(prior[k]===undefined&&r[k]!==undefined)addedFields[k]=r[k];
   if(Object.keys(addedFields).length){byId.set(r.id,{...prior,...addedFields});updated++;}
  }
 }
 const rows=[...byId.values()].sort(sortRows);
 if(!validReferences(rows))fail('参照明細の保存件数上限（2000件）を超えています。');
 return {rows,added,updated,conflicts,changed:added+updated>0};
}
function referenceRows(rows,state,period=''){
 if(!validReferences(rows))fail('保存済み参照明細が不正です。');
 const selected=(rows||[]).filter(r=>!period||r.date.startsWith(period+'-'));
 return ['Google Play','Uber Eats'].flatMap(service=>compare({service,rows:selected.filter(r=>r.service===service)},state)).sort(sortRows);
}
// Detect possible missed Google Play payments independently of unrelated
// same-amount purchases. This queue is read-only: an official order or mail
// is evidence to investigate, not permission to create a financial entry.
function googlePlayReview(rows,state){
 const api=noticesApi(),sourceRows=(rows||[]).filter(r=>r.service==='Google Play');
 const comparisons=compare({service:'Google Play',rows:sourceRows},state);
 const eligible=r=>r.providerStatus==='注文記録'&&r.method==='Google Play残高'&&r.refund===0&&r.amount>0;
 const refs=sourceRows.filter(eligible);
 // Exclude receipts attached to ANY known order (even refunded, cancelled or
 // conflicting orders). Those belong to the individual official-order review.
 const knownHashes=new Set(sourceRows.map(r=>r.receiptHashes['支払い']));
 const statements=new Map(comparisons.map(r=>[r.id,r]));
 const notices=(state.notificationRecords||[]).filter(r=>r.service==='Google Play'&&r.event==='支払い'&&r.disposition==='reference'&&api?.validRecords([r]));
 const groups=new Map();
 for(const n of notices){
  const d=n.details,h=d?.gmailReceiptHash||d?.channelReceiptHash;
  if(!h||knownHashes.has(h))continue;
  if(!groups.has(h))groups.set(h,[]);
  groups.get(h).push(n);
 }
 const candidates=[];
 for(const r of refs){
  const c=statements.get(r.id);
  candidates.push({id:r.id,date:r.date,amount:r.amount,title:r.title,source:'公式購入履歴',confirmedWallet:c.walletMatched,conflict:!!(r.sourceConflict||c.conflicts)});
 }
 for(const [id,records] of groups){
  const complete=records.filter(n=>Number.isSafeInteger(n.amount)&&n.amount>0&&dateOK(n.details?.date)&&['注文日','取引日'].includes(n.details?.dateBasis));
  if(!complete.length)continue;
  const first=complete[0],d=first.details;
  const conflict=records.some(n=>n.amount!==null&&n.amount!==first.amount||n.details?.date&&n.details.date!==d.date);
  const titles=[...new Set(complete.map(n=>n.details?.productName).filter(Boolean))];
  candidates.push({id,date:d.date,amount:first.amount,title:titles.length===1?titles[0]:'商品名要確認',source:'受信明細',confirmedWallet:false,conflict:conflict||titles.length>1});
 }
 // A cash charge, a bank transfer or a purchase of a different service
 // cannot account for a Google Play balance payment. Same-day amounts
 // without an explicit identifier are only possible matches.
 const counts=new Map();
 const direct=api?.validRecords(state.notificationRecords)?api.walletPostings(state).rows:[];
 const movements=[...(state.entries||[]).filter(e=>e.payment==='Google Play'&&e.kind==='expense'&&!e.cashSettlement&&e.walletMode!=='cash-charge'&&!e.transfer&&!e.transferId&&!e.flowExcluded&&!['現金振替','口座間振替'].includes(e.category)),...direct.filter(e=>e.service==='Google Play'&&e.kind==='expense')];
 const groupKey=e=>JSON.stringify([e.date,e.amount]);
 for(const e of movements){const k=groupKey(e);counts.set(k,(counts.get(k)||0)+1)}
 const claims=new Map(),claimed=new Map();
 for(const r of candidates){
  const k=groupKey(r);
  if(r.confirmedWallet)claimed.set(k,(claimed.get(k)||0)+1);
  else if(!r.conflict)claims.set(k,(claims.get(k)||0)+1);
 }
 return candidates.map(r=>{
  const k=groupKey(r),available=k=>Math.max(0,(counts.get(k)||0)-(claimed.get(k)||0)),possible=available(k),competing=claims.get(k)||0;
  const adjacent=[-1,1].map(delta=>groupKey({date:new Date(Date.parse(r.date)+delta*86400000).toISOString().slice(0,10),amount:r.amount}));
  const nearby=adjacent.reduce((sum,key)=>sum+available(key),0);
  const nearbyClaims=adjacent.reduce((sum,key)=>sum+(claims.get(key)||0),0);
  const status=r.conflict?'conflict':r.confirmedWallet?'matched':possible===0?(nearby===0?'missing':nearby===1&&competing===1&&nearbyClaims===0?'date-difference':'ambiguous'):possible===1&&competing===1&&nearbyClaims===0&&nearby===0?'candidate':'ambiguous';
  return {...r,status,possible,nearby,competing};
 }).sort((a,b)=>(a.date+a.id).localeCompare(b.date+b.id));
}
function reviewReferences(rows,state){
 const q={total:0,receiptMatched:0,walletMatched:0,booked:0,conflicts:0};
 for(const r of referenceRows(rows,state)){q.total++;if(r.sourceConflict||r.conflicts)q.conflicts++;else if(r.confirmedReceipts)q.receiptMatched++;if(r.walletMatched)q.walletMatched++;if(r.booked)q.booked++;}
 return q;
}
return Object.freeze({START,google,uber,compare,validReferences,mergeReferences,referenceRows,reviewReferences,googlePlayReview});
});
