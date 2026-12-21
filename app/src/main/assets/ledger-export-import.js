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
  const row={id:await digest('google-play-order-v1:'+r.orderId,c),service:'Google Play',date,time:new Date(Date.parse(t)+9*3600000).toISOString().slice(11,19),title,merchant:'Google Play',amount,refund,method,receiptHashes:{'注文':await digest('gmail-reference:Google Play:注文:'+r.orderId,c),'支払い':await digest('gmail-reference:Google Play:支払い:'+r.orderId,c)},providerStatus:r.preorder===true?'予約注文':refund===amount&&refund>0?'全額返金':refund>0?'一部返金':'注文記録',purchaseKey};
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
 const rows=[];for(const [uuid,g] of groups){rows.push({...g.row,id:await digest('uber-eats-order-v1:'+uuid,c),receiptHashes:{'注文':await digest('gmail-reference:Uber Eats:注文:'+uuid,c)},title:[...g.items].sort().join(' ／ ').slice(0,240)});}
 return {service:'Uber Eats',from:START,rows:rows.sort(sortRows),excluded};
}
// Cross-channel equality requires the exact service + event ID namespace
// and compatible explicit facts. No order UUID is a payment or refund ID.
// Date/amount proximity is a review candidate only, including other wallets.
function compare(result,state){
 const target=result.service,ledger=[...(state.entries||[]),...(state.bankEntries||[])],notices=state.notificationRecords||[];
 const api=noticesApi();
 const wallet=api?.validRecords(state.notificationRecords)?api.walletPostings(state).rows:[];
 const other=(state.paypayTransactions||[]).filter(p=>p.type==='支払い'||p.type==='返金').map(p=>({kind:p.type==='支払い'?'expense':'income',date:p.date,amount:p.out||p.inc}));
 const movements=ledger.concat(wallet,other).filter(e=>!e.transfer&&!e.transferId&&e.walletMode!=='cash-charge'&&!['現金振替','口座間振替'].includes(e.category));
 return result.rows.map(r=>{
  const dt=Date.parse(r.date);
  const amountMatches=v=>v===r.amount||(r.refund>0&&r.amount-r.refund>0&&v===r.amount-r.refund);
  const close=d=>typeof d==='string'&&Number.isFinite(Date.parse(d))&&Math.abs(Date.parse(d)-dt)<=86400000;
  const booked=movements.filter(e=>e.kind==='expense'&&amountMatches(e.amount)&&close(e.date));
  const refundCandidates=r.refund>0?movements.filter(e=>e.kind==='income'&&e.amount===r.refund&&e.date>=r.date):[];
  const receipt=notices.filter(e=>e.service===target&&['注文','支払い'].includes(e.event||'支払い')&&amountMatches(e.amount)&&close(e.details?.date||(Number.isFinite(e.receivedAt)&&Math.abs(e.receivedAt)<8640000000000000-9*3600000?new Date(e.receivedAt+9*3600000).toISOString().slice(0,10):'')));
  const exact=notices.filter(e=>e.service===target&&r.receiptHashes?.[e.event]&&r.receiptHashes[e.event]===(e.details?.gmailReceiptHash||e.details?.channelReceiptHash)&&e.disposition==='reference'&&api?.validRecords([e]));
  const conflict=exact.filter(e=>e.amount!==null&&e.amount!==r.amount||e.details?.dateBasis==='注文日'&&e.details.date!==r.date||e.details?.dateBasis==='取引日'&&!close(e.details.date));
  const confirmed=exact.filter(e=>e.amount===r.amount&&e.details?.date&&(
    e.details.dateBasis==='注文日'&&e.details.date===r.date||
    e.event==='支払い'&&e.details.dateBasis==='取引日'&&close(e.details.date)));
  // A receipt establishes an order/receipt association, not the funding account.
  const status=conflict.length?'同一IDの金額・日付に相違（保留）':!(r.providerStatus==='completed'||r.providerStatus==='注文記録')?'返金・取消・予約等を個別確認':booked.length?'既存計上候補あり':confirmed.length?'受信明細のID・金額・日付一致（決済内訳要確認）':exact.length?'受信明細のID一致（日付・金額要確認）':receipt.length?'受信明細との照合候補':'支払実績・決済内訳要確認';
  const {receiptHashes,...display}=r;
  return {...display,booked:booked.length,receipts:receipt.length,exactReceipts:exact.length,confirmedReceipts:conflict.length?0:confirmed.length,conflicts:conflict.length,refundCandidates:refundCandidates.length,review:status};
 });
}
return Object.freeze({START,google,uber,compare});
});
