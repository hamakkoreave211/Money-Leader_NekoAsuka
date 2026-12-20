/* Private notification ingestion. No raw message persistence, network, or UI actions. */
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./ledger-paypay.js'):root.LedgerPayPay);if(typeof module==='object'&&module.exports)module.exports=api;else root.LedgerNotifications=api})(globalThis,PayPay=>{
'use strict';
const LIMIT=20000,hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v),
 services=new Set(['PayPay','Amazon','Paidy','Uber Eats','メルペイ','楽天ペイ','d払い','Google Play','Yahoo!ショッピング','その他']),
 origins=new Set(['PayPay','Amazon','Paidy','Uber Eats','メルカリ（メルペイ）','楽天ペイ','d払い','Google Play','Gmail（領収・注文通知のみ）','Yahoo!メール（領収・注文通知のみ）','領収・注文メール（手動）']),
 events=new Set(['支払い','注文','返金','チャージ','ポイント','請求・支払予定','要確認']),
 dispositions=new Set(['reference','posted','existing','conflict']),
 money=v=>v===null||Number.isSafeInteger(v)&&v>0&&v<=999999999,
 validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,
 validTime=v=>typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(v);
const validBase=r=>r&&hash(r.id)&&services.has(r.service)&&origins.has(r.origin)&&events.has(r.event)&&money(r.amount)
 &&Number.isSafeInteger(r.receivedAt)&&r.receivedAt>=946684800000&&r.receivedAt<=4102444800000;
function validRecords(rows){return rows===undefined||Array.isArray(rows)&&rows.length<=LIMIT&&rows.every(r=>validBase(r)&&dispositions.has(r.disposition)&&(r.transactionHash===undefined||hash(r.transactionHash))&&Object.keys(r).every(k=>['id','service','origin','event','amount','receivedAt','disposition','transactionHash'].includes(k)))&&new Set(rows.map(r=>r.id)).size===rows.length}
function receiptDate(t){return new Date(t+9*3600000).toISOString().slice(0,10)}
function dateDiff(a,b){return Math.abs(Date.parse(a)-Date.parse(b))}
function proofRow(r){
 const p=r.proof;
 if(r.service!=='PayPay'||r.origin!=='PayPay'||r.event!=='支払い'||!r.amount||!p||!hash(p.id)||!validDate(p.date)||!validTime(p.time)||dateDiff(p.date,receiptDate(r.receivedAt))>86400000||
 typeof p.merchant!=='string'||!p.merchant.trim()||p.merchant.length>160||/[\r\n\t]/.test(p.merchant)||!['PayPay残高','PayPayポイント'].includes(p.method))return null;
 // Explicit JST transaction time; avoid stale or future receipts even if delayed.
 const tx=Date.parse(p.date+'T'+p.time+'+09:00');
 if(tx>r.receivedAt+5*60000||r.receivedAt-tx>86400000)return null;
 const row={id:p.id,date:p.date,time:p.time,type:'支払い',out:r.amount,inc:0,merchant:p.merchant,method:p.method,
  balanceIn:0,pointsIn:0,balanceOut:p.method==='PayPay残高'?r.amount:0,pointsOut:p.method==='PayPayポイント'?r.amount:0};
 return PayPay.valid([row])?row:null;
}
function related(s,r){
 // An existing real payment with the same amount near this date may be another
 // representation of the same transaction. Leave it untouched rather than count twice.
 const near=(date)=>validDate(date)&&dateDiff(date,r.date)<=86400000;
 return (s.entries||[]).some(e=>e.kind==='expense'&&e.amount===r.out&&near(e.date))||
 (s.bankEntries||[]).some(e=>e.kind==='expense'&&e.amount===r.out&&near(e.date))||
 (s.paypayTransactions||[]).some(e=>e.type==='支払い'&&e.out===r.out&&near(e.date));
}
function plan(s,rows){
 if(!validRecords(s.notificationRecords)||!PayPay.valid(s.paypayTransactions)||!Array.isArray(rows)||rows.length>500)throw Error('通知データ形式が不正です。');
 const records=[...(s.notificationRecords||[])],seen=new Set(records.map(r=>r.id)),pp=[...(s.paypayTransactions||[])],ids=[],byId=new Map(pp.map(r=>[r.id,r]));let added=0,posted=0,held=0;
 for(const r of rows){
  if(!validBase(r))throw Error('通知データ形式が不正です。');
  if(seen.has(r.id)){ids.push(r.id);continue;}
  if(records.length>=LIMIT)break;
  let disposition='reference',transactionHash;
  const proof=proofRow(r);
  if(proof){
   transactionHash=proof.id;
   const previous=byId.get(proof.id);
   if(previous)disposition=PayPay.same(previous,proof)?'existing':'conflict';
   else if(pp.length>=LIMIT||related({...s,paypayTransactions:pp},proof)){disposition='conflict';}
   else{pp.push(proof);byId.set(proof.id,proof);posted++;disposition='posted';}
  }
  if(disposition==='reference'||disposition==='conflict')held++;
  records.push({id:r.id,service:r.service,event:r.event,origin:r.origin,amount:r.amount,receivedAt:r.receivedAt,disposition,...(transactionHash?{transactionHash}:{})});seen.add(r.id);ids.push(r.id);added++;
 }
 return {next:added?{...s,notificationRecords:records,...(posted?{paypayTransactions:pp}:{})}:s,ids,added,posted,held,remaining:rows.length-ids.length};
}
function visibleRecords(s,period,service){
 // References have never been included in accounting totals. Exact tracked
 // transaction IDs disappear from the reference list once a completed row exists.
 return (s.notificationRecords||[]).filter(r=>receiptDate(r.receivedAt).startsWith(period)&&(!service||r.service===service)&&
  !(r.transactionHash&&(r.disposition==='posted'||r.disposition==='existing')&&(s.paypayTransactions||[]).some(x=>x.id===r.transactionHash)));
}
return {validRecords,plan,receiptDate,visibleRecords};
});
