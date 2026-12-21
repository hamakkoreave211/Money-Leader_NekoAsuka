const assert=require('node:assert/strict'),crypto=require('node:crypto');
const N=require('../app/src/main/assets/ledger-notifications.js'),P=require('../app/src/main/assets/ledger-paypay.js'),I=require('../app/src/main/assets/ledger-import.js');
const state={version:1,opening:1000,entries:[],bankEntries:[],dataRevision:200};
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const receivedAt=Date.parse('2026-12-20T15:11:00+09:00');
const r={id:hash('notification1'),service:'PayPay',origin:'PayPay',event:'支払い',amount:500,receivedAt,proof:{id:hash('paypay:SYNTHETIC12345'),date:'2026-12-20',time:'15:10:11',merchant:'テスト店',method:'PayPay残高'}};
const reference={id:hash('notification2'),service:'Amazon',origin:'Gmail（領収・注文通知のみ）',event:'注文',amount:2000,receivedAt};
(async()=>{
const a=N.plan(state,[r,reference]);
const unknown={id:hash('unknown-source'),service:'その他',origin:'その他のアプリ通知',event:'支払い',amount:500,receivedAt,details:{sourcePackage:'test.unknown.app',productName:'private test',merchant:'test',date:'2026-12-20',dateBasis:'取引日'},proof:r.proof};
const checked=N.plan(state,[unknown]);
assert.equal(checked.posted,0);assert.equal(checked.next.notificationRecords[0].disposition,'reference');
assert.deepEqual(checked.next.notificationRecords[0].details,{sourcePackage:'test.unknown.app'});
assert(N.validRecords(checked.next.notificationRecords));assert.equal(N.reconcile(checked.next).pending.size,1);
assert(!N.validRecords([{...checked.next.notificationRecords[0],disposition:'posted'}]));
assert(!N.validRecords([{...checked.next.notificationRecords[0],details:{sourcePackage:'test.unknown.app',productName:'raw'}}]));
assert.equal(N.planInbox(state,[{...unknown,details:{sourcePackage:'https://example.com'}}]).invalid,1);
const bankNotice={...unknown,id:hash('bank-notice'),event:'入金',details:{sourcePackage:'test.bank.app'},proof:undefined};
assert(N.validRecords(N.plan(state,[bankNotice]).next.notificationRecords));
assert.equal(N.reconcile(N.plan(state,[bankNotice]).next).pending.size,1);
// Charge and independently identified refund correlate with CSV, never generate new money movements.
for(const [event,out,inc,method] of [['チャージ',0,1000,'りそな銀行'],['返金',0,500,'PayPay残高']]){
 const id=hash('paypay:synthetic:'+event),official={id,date:'2026-12-20',time:'15:10:11',type:event,out,inc,merchant:'テスト店',method,balanceIn:inc,pointsIn:0,balanceOut:out,pointsOut:0};
 const source={id:hash('device-ref:'+event),service:'PayPay',origin:'PayPay',event,amount:inc,receivedAt,details:{paypayHash:id,sourcePackage:'jp.ne.paypay.android.app'}};
 const base={...state,paypayTransactions:[official]},plan=N.plan(base,[source]);
 assert(N.validRecords(plan.next.notificationRecords));
 assert.equal(plan.posted,0);assert.equal(N.reconcile(plan.next).matched.size,1);
 assert.deepEqual(plan.next.paypayTransactions,base.paypayTransactions);
 assert.equal(N.reconcile(N.plan(base,[{...source,amount:inc+1}]).next).ambiguous.size,1);
 assert.equal(N.reconcile(N.plan(base,[{...source,event:'支払い'}]).next).ambiguous.size,1);
}
const payReference={...r,id:hash('direct-PayPay-ref'),proof:undefined,details:{paypayHash:r.proof.id,sourcePackage:'jp.ne.paypay.android.app'}};
assert.equal(N.plan(state,[payReference]).posted,0);
assert.equal(N.reconcile(N.plan(a.next,[payReference]).next).matched.size,2);
const detail=N.plan(state,[{...reference,details:{date:'2026-11-30',dateBasis:'注文日',productName:'鉄道模型 Nゲージ',merchant:'テスト店'}}]);
assert.equal(detail.next.notificationRecords[0].details.category,'趣味');
assert.equal(N.visibleRecords(detail.next,'2026-11').length,1);
assert.equal(N.visibleRecords(detail.next,'2026-12').length,0);
assert.equal(detail.posted,0);
assert.equal(N.inferCategory(state,'鉄道模型と参考書').category,undefined);
assert.equal(N.inferCategory({entries:[{kind:'expense',category:'趣味',memo:'商品A'}]},'商品A').category,'趣味');
const enriched=N.plan(state,[{...r,details:{productName:'コーラ'}}]);
assert.equal(enriched.next.paypayTransactions[0].productName,'コーラ');
assert.equal(P.postings(enriched.next,'2026-12').rows[0].category,'ジュース');
assert.equal(P.postings(enriched.next,'2026-12').rows[0].amount,500);
assert(N.validRecords(enriched.next.notificationRecords));
assert(!N.validRecords([{...enriched.next.notificationRecords[0],details:{body:'secret'}}]));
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
// V1.0.68: exact direct/mail ID may reconcile with official data in either order.
const mailRef={...r,id:hash('paypay-mail'),origin:'Gmail（領収・注文通知のみ）',proof:undefined,details:{paypayHash:r.proof.id,date:r.proof.date,dateBasis:'取引日',merchant:r.proof.merchant}};
const beforeCSV=N.plan(state,[mailRef]);assert.equal(beforeCSV.posted,0);
assert.equal(N.visibleRecords(beforeCSV.next,'2026-12').length,1);
const afterCSV=P.plan(beforeCSV.next,official).next;
assert.equal(N.reconcile(afterCSV).matched.size,1);
assert.equal(N.visibleRecords(afterCSV,'2026-12').length,0);
assert.equal(P.postings(afterCSV,'2026-12').rows.length,1);
assert.equal(N.reconcile(N.plan({...state,paypayTransactions:official},[mailRef]).next).matched.size,1);
assert.equal(N.reconcile(N.plan({...state,paypayTransactions:official},[{...mailRef,amount:800}]).next).ambiguous.size,1);
// Identical receipt number from two channels: one reference only, both retained.
const duplicated=N.plan(state,[mailRef,{...mailRef,id:hash('direct-ref'),origin:'PayPay'}]).next;
assert.equal(N.reconcile(duplicated).duplicates.size,1);
assert.equal(duplicated.notificationRecords.length,2);
assert.equal(N.visibleRecords(duplicated,'2026-12').length,1);
const mismatch=N.plan(state,[mailRef,{...mailRef,id:hash('mismatch-ref'),amount:501}]).next;
assert.equal(N.reconcile(mismatch).duplicates.size,0);
assert.equal(N.reconcile(mismatch).ambiguous.size,2);
// Distinct real PayPay IDs can legitimately share date and amount.
const distinct={...r,id:hash('distinct'),proof:{...r.proof,id:hash('paypay:distinct'),time:'15:10:12'}};
const two=N.plan(state,[r,distinct]);assert.equal(two.posted,2);
assert.equal(P.postings(two.next,'2026-12').rows.reduce((n,x)=>n+x.amount,0),1000);
// Later official CSV resolves new complete evidence held for possible overlap,
// without a new notification-created debit.
const heldProof=N.plan({...state,entries:[{id:'cash',date:r.proof.date,kind:'expense',payment:'PayPay',amount:r.amount}]},[r]);
assert.equal(heldProof.posted,0);
const officialLater=P.plan(heldProof.next,official).next;
assert.equal(N.reconcile(officialLater).matched.size,1);
assert.equal(P.postings(officialLater,'2026-12').rows.length,0);
// Exact Amazon order ID never converts an order into a payment.
const amazonId='111-1234567-1234567',orderNotice={...reference,details:{amazonOrderId:amazonId,date:'2026-12-20',dateBasis:'注文日'}};
const oldOrder={id:amazonId,date:'2026-12-20',amount:2000,sources:['amazon'],schedule:[]};
const amazon=N.plan({...state,orders:[oldOrder]},[orderNotice]);
assert.equal(N.reconcile(amazon.next).matched.size,1);assert.equal(amazon.posted,0);
assert.equal(N.reconcile(N.plan({...state,orders:[{...oldOrder,amount:3000}]},[orderNotice]).next).ambiguous.size,1);
assert.equal(N.reconcile(N.plan({...state,orders:[{...oldOrder,date:null}]},[orderNotice]).next).matched.size,0);
// No ID: exclusive full tuple. No date/merchant/product guessing,
// no matching an order to a payment and no hiding indistinguishable repeats.
const full={...reference,service:'Uber Eats',event:'支払い',origin:'Uber Eats',details:{date:'2026-12-20',dateBasis:'取引日',merchant:'テスト店',productName:'弁当'}};
const entry={id:'entry1',date:'2026-12-20',kind:'expense',payment:'Uber Eats',store:'テスト店',memo:'弁当',category:'食料品',amount:2000};
const match=N.plan({...state,entries:[entry]},[full]);assert.equal(N.reconcile(match.next).matched.size,1);
for(const e of [{...entry,store:'別店舗'},{...entry,memo:'違う商品'},{...entry,payment:'Amazon'},{...entry,date:'2026-12-19'}]){
 assert.equal(N.reconcile(N.plan({...state,entries:[e]},[full]).next).matched.size,0);
}
assert.equal(N.reconcile(N.plan({...state,entries:[entry,{...entry,id:'entry2'}]},[full]).next).ambiguous.size,1);
assert.equal(N.reconcile(N.plan({...state,entries:[entry]},[full,{...full,id:hash('same tuple')}]).next).ambiguous.size,2);
assert.equal(N.reconcile(N.plan({...state,entries:[entry]},[{...full,event:'注文'}]).next).matched.size,0);
const savedMatch=JSON.stringify(match.next);N.reconcile(match.next);N.visibleRecords(match.next,'2026-12');assert.equal(JSON.stringify(match.next),savedMatch);
assert.equal(match.next.dataRevision,state.dataRevision);
assert(N.validRecords(JSON.parse(savedMatch).notificationRecords));
// Stage 5: explicitly proven direct wallet transactions and after-balance
const google={id:hash('google notice'),service:'Google Play',origin:'Google Play',event:'支払い',amount:400,receivedAt,details:{productName:'電子書籍'},proof:{id:hash('wallet:Google Play:TEST11111'),date:'2026-12-20',time:'15:10:00',merchant:'テスト店',method:'Google Play残高',afterBalance:600}};
const w=N.plan(state,[google]);assert(N.validRecords(w.next.notificationRecords));assert.equal(N.walletPostings(w.next,'2026-12').rows[0].amount,400);
assert.equal(N.walletPostings(w.next,'2026-12').rows[0].category,'書籍');assert.equal(N.visibleRecords(w.next,'2026-12').length,0);assert.equal(w.next.entries.length,0);
assert.equal(N.walletPostings(N.plan(w.next,[{...google,id:hash('duplicate wallet')}]).next).rows.length,1);
assert.equal(N.walletPostings(N.plan(w.next,[{...google,id:hash('wallet dispute'),amount:500}]).next).rows.length,0);
for(const bad of [{...google,origin:'Gmail（領収・注文通知のみ）'},{...google,proof:{...google.proof,method:'クレジット'}},{...google,event:'注文'}])assert.equal(N.walletPostings(N.plan(state,[bad]).next).rows.length,0);
const refd={...google,id:hash('refund-notice'),event:'返金',amount:100,proof:{...google.proof,id:hash('wallet:Google Play:REFUND111'),time:'15:10:10',afterBalance:700}};
const w2=N.plan(w.next,[refd]);assert.equal(N.walletPostings(w2.next).rows[1].kind,'income');assert.equal(N.walletPostings(w2.next).rows[1].amount,100);
assert.equal(N.walletPostings({...w.next,entries:[{id:'old',kind:'expense',date:'2026-12-20',payment:'Google Play',amount:400}]}).rows.length,0);
const withAnchor=N.plan(state,[{...r,proof:{...r.proof,afterBalance:1000}}]).next;
assert.equal(N.paypayBalance(withAnchor,'2026-12-31').amount,1000);
const withRefund=N.plan(withAnchor,[{...r,id:hash('paypay refund notice'),event:'返金',amount:200,proof:{...r.proof,id:hash('paypay:refund123'),time:'15:10:12'}}]).next;
assert.equal(P.postings(withRefund,'2026-12').rows.find(e=>e.kind==='income').amount,200);
assert.equal(N.paypayBalance(withRefund,'2026-12-31').amount,1200);
assert.equal(N.paypayBalance(a.next,'2026-12-31').unknown,true);
assert.equal(N.paypayBalance({...a.next,walletOpening:{PayPay:1000}},'2026-12-31').amount,500);
assert.equal(N.validRecords(w2.next.notificationRecords),true);
console.log('PASS: stage 5 direct wallet proof, refund, receipt anchor, distinct balances, duplicate/overlap suppression and unknown opening');
console.log('PASS: stage 4 exact identifiers, cross-channel duplicates, later official import, same-price distinct IDs, exclusive tuple, ambiguity, read-only projection and legacy balances');
console.log('PASS: automatic posting only on complete PayPay proof, CSV same ID, replay, conflicts, reference only, backup validation, JST dates and unchanged P');
})().catch(e=>{console.error(e);process.exitCode=1});
