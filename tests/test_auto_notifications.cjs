const assert=require('node:assert/strict'),crypto=require('node:crypto');
const N=require('../app/src/main/assets/ledger-notifications.js'),P=require('../app/src/main/assets/ledger-paypay.js'),I=require('../app/src/main/assets/ledger-import.js');
const state={version:1,opening:1000,entries:[],bankEntries:[],dataRevision:200};
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const receivedAt=Date.parse('2026-12-20T15:11:00+09:00');
const r={id:hash('notification1'),service:'PayPay',origin:'PayPay',event:'支払い',amount:500,receivedAt,proof:{id:hash('paypay:SYNTHETIC12345'),date:'2026-12-20',time:'15:10:11',merchant:'テスト店',method:'PayPay残高'}};
const reference={id:hash('notification2'),service:'Amazon',origin:'Gmail（領収・注文通知のみ）',event:'注文',amount:2000,receivedAt};
(async()=>{
const a=N.plan(state,[r,reference]);
assert.equal(a.posted,1);assert.equal(a.held,1);assert.equal(a.added,2);assert.equal(a.next.dataRevision,200);
assert.equal(a.next.entries.length,0);assert.equal(a.next.opening,1000);assert.equal(P.postings(a.next,'2026-12').rows[0].amount,500);
assert(N.validRecords(a.next.notificationRecords));
assert.equal(N.visibleRecords(a.next,'2026-12','PayPay').length,0);
assert.equal(N.visibleRecords(a.next,'2026-12','Amazon').length,1);
assert.equal(N.plan(a.next,[r,reference]).added,0);
assert.deepEqual(N.plan(a.next,[r,reference]).ids,[r.id,reference.id]);
const repeat=N.plan(a.next,[{...r,id:hash('another delivery')}]);assert.equal(repeat.posted,0);assert.equal(repeat.next.paypayTransactions.length,1);
const conflict=N.plan(a.next,[{...r,id:hash('mismatch'),amount:800}]);assert.equal(conflict.posted,0);assert.equal(conflict.next.notificationRecords.at(-1).disposition,'conflict');
const duplicate=N.plan({...state,entries:[{date:r.proof.date,amount:500,kind:'expense'}]},[r]);assert.equal(duplicate.posted,0);assert.equal(duplicate.held,1);
for(const v of [{...r,origin:'Gmail（領収・注文通知のみ）'},{...r,event:'注文'},{...r,proof:undefined},{...r,proof:{...r.proof,date:'2026-11-10'}},{...r,proof:{...r.proof,method:'クレジット'}},{...r,proof:{...r.proof,time:'18:00:00'}},{...r,amount:null}]){
 const x=N.plan(state,[v]);assert.equal(x.posted,0);assert.equal(x.held,1);assert(!x.next.paypayTransactions);
}
assert.throws(()=>N.plan(state,[{...r,id:'bad'}]),/不正/);
assert(!N.validRecords([{...a.next.notificationRecords[0],body:'not allowed'}]));
assert(!N.validRecords([a.next.notificationRecords[0],a.next.notificationRecords[0]]));
const csv='取引日,出金金額（円）,入金金額（円）,取引内容,取引先,取引方法,取引番号\n2026/12/20 15:10:11,500,-,支払い,テスト店,PayPay残高,SYNTHETIC12345';
const official=await I.parse(csv,crypto.webcrypto,a.next.paypayTransactions);assert(P.same(official[0],a.next.paypayTransactions[0]));
assert.equal(P.plan(a.next,official).changes,0);
assert.equal(N.plan({...state,paypayTransactions:official},[r]).posted,0);
assert.equal(N.receiptDate(Date.parse('2026-12-19T15:00:00Z')),'2026-12-20');
console.log('PASS: automatic posting only on complete PayPay proof, CSV same ID, replay, conflicts, reference only, backup validation, JST dates and unchanged P');
})().catch(e=>{console.error(e);process.exitCode=1});
