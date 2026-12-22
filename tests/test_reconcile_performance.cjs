'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{performance}=require('node:perf_hooks');
const E=require('../app/src/main/assets/ledger-export-import.js'),N=require('../app/src/main/assets/ledger-notifications.js');
const hash=i=>i.toString(16).padStart(64,'0'),date=i=>'2026-'+String(10+i%3).padStart(2,'0')+'-'+String(1+i%27).padStart(2,'0');
const money=i=>100+100*(i%31),rows=Array.from({length:1000},(_,i)=>{
 const service=i%2?'Uber Eats':'Google Play',refund=service==='Google Play'?(i%13===0?money(i):i%7===0?100:0):null;
 return {id:hash(i+1),service,date:date(i),time:'12:00:00',title:'試験商品',merchant:service==='Google Play'?service:'試験店',amount:money(i),refund,
  method:service==='Google Play'?'Google Play残高':'決済内訳要確認',receiptHashes:service==='Google Play'?{'注文':hash(2000+i),'支払い':hash(4000+i)}:{'注文':hash(2000+i)},
  providerStatus:service==='Google Play'?(refund===money(i)?'全額返金':refund?'一部返金':'注文記録'):'completed',
  ...(service==='Google Play'?{purchaseMatched:false,walletIdCandidate:hash(6000+i)}:{paymentIdCandidate:hash(4000+i)}),
  ...(i%97===0?{sourceConflict:true}:{})};
});
assert(E.validReferences(rows));
const entries=Array.from({length:9000},(_,i)=>({id:'cash'+i,kind:i%7===0?'income':'expense',date:date(i+1),amount:money(i),memo:'試験',category:i%19===0?'口座間振替':'食料品',...(i%17===0?{transfer:true}:{})}));
const notices=Array.from({length:1800},(_,i)=>{const r=rows[i%rows.length],event=i%3?'支払い':'注文';return {id:hash(10000+i),service:r.service,origin:'Gmail API（取引メール）',event,amount:i%11===0?r.amount+100:r.amount,receivedAt:Date.parse(r.date+'T03:00:00Z'),disposition:'reference',details:{date:i%17===0?date(i+1):r.date,dateBasis:event==='注文'?'注文日':'取引日',gmailReceiptHash:i%5===0?hash(22000+i):event==='注文'?r.receiptHashes['注文']:r.receiptHashes['支払い']||r.paymentIdCandidate}}});
assert(N.validRecords(notices));
const state={entries,notificationRecords:notices,bankEntries:[],paypayTransactions:[]};
const frozen=JSON.stringify(state);
const results=E.referenceRows(rows,state);assert.equal(results.length,1000);assert.equal(JSON.stringify(state),frozen);
assert(results.some(x=>x.conflicts>0));assert(results.some(x=>x.confirmedReceipts>0));assert(results.some(x=>x.booked>0));assert(results.some(x=>x.refundCandidates>0));
assert.deepEqual(E.referenceRows(rows,state),results);
// Independent per-row check of original movement and receipt candidate formulas.
const compareClose=(d,r)=>typeof d==='string'&&Number.isFinite(Date.parse(d))&&Math.abs(Date.parse(d)-Date.parse(r.date))<=86400000;
const byId=new Map(rows.map(r=>[r.id,r]));
for(const x of results){const r=byId.get(x.id),amt=n=>n===r.amount||r.refund>0&&r.amount-r.refund>0&&n===r.amount-r.refund;
 assert.equal(x.booked,entries.filter(e=>!e.transfer&&e.category!=='口座間振替'&&e.kind==='expense'&&amt(e.amount)&&compareClose(e.date,r)).length);
 assert.equal(x.refundCandidates,r.refund>0?entries.filter(e=>!e.transfer&&e.category!=='口座間振替'&&e.kind==='income'&&e.amount===r.refund&&e.date>=r.date).length:0);
 assert.equal(x.receipts,notices.filter(e=>e.service===r.service&&amt(e.amount)&&compareClose(e.details.date,r)).length);
}
if(process.env.BASELINE_ASSETS){
 const prev=require(path.join(path.resolve(process.env.BASELINE_ASSETS),'ledger-export-import.js'));
 assert.deepEqual(prev.referenceRows(rows,state),results,'full comparison result changed');
 const timings=(api)=>{const t=performance.now();api.referenceRows(rows,state);return performance.now()-t};
 const before=[],after=[];for(let i=0;i<3;i++){if(i%2){after.push(timings(E));before.push(timings(prev))}else{before.push(timings(prev));after.push(timings(E))}}
 const mid=a=>a.sort((x,y)=>x-y)[1];
 console.log('Official reference comparison (1000 export rows, 9000 entries, 1800 notices, ms): '+mid(before).toFixed(1)+' -> '+mid(after).toFixed(1)+'; every returned field identical');
}
console.log('PASS: exact official export comparison, conflicts, same-ID confirmation, refund candidates, booked candidates, no mutation or new posting');
