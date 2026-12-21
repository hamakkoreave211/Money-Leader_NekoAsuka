const assert=require('node:assert/strict'), crypto=require('node:crypto');
const N=require('../app/src/main/assets/ledger-notifications.js');
const id=v=>crypto.createHash('sha256').update(v).digest('hex');
const receivedAt=Date.parse('2026-12-20T12:00:00+09:00');
const r={id:id('r'),service:'りそなグループ',origin:'りそなグループアプリ',event:'入金',amount:500,receivedAt,details:{sourcePackage:'jp.co.resona_gr.ss.SmartApp',date:'2026-12-20',dateBasis:'取引日'}};
const y={id:id('y'),service:'ゆうちょ銀行',origin:'ゆうちょ通帳アプリ',event:'入金',amount:null,receivedAt,details:{sourcePackage:'jp.japanpost.jp_bank.bankbookapp'}};
const base={entries:[],paypayTransactions:[],bankAccounts:[{id:'r1',name:'りそな銀行（自己管理）'},{id:'r2',name:'埼玉りそな銀行'},{id:'y1',name:'ゆうちょ銀行'},{id:'x1',name:'他行'}],bankEntries:[{id:'1',accountId:'r1',kind:'income',date:'2026-12-20',amount:500},{id:'2',accountId:'y1',kind:'income',date:'2026-12-20',amount:500},{id:'3',accountId:'r2',kind:'income',date:'2026-12-19',amount:500},{id:'4',accountId:'r1',kind:'expense',date:'2026-12-20',amount:500},{id:'5',accountId:'x1',kind:'income',date:'2026-12-20',amount:500}]};
const a=N.plan(base,[r,y]);
assert.equal(a.posted,0);assert.equal(a.held,2);assert(N.validRecords(a.next.notificationRecords));
for(const k of ['bankEntries','entries','paypayTransactions'])assert.equal(a.next[k],base[k]);
assert.equal(N.bankReview(a.next).get(r.id).count,1);
assert.match(N.bankReview(a.next).get(y.id).message,/要確認/);
assert.equal(N.reconcile(a.next).matched.size,0);
assert.equal(N.plan(a.next,[r,y]).added,0);
const unknownDate={...r,id:id('unknownDate'),details:{sourcePackage:r.details.sourcePackage}};
const u=N.plan(a.next,[unknownDate]);
assert.equal(N.bankReview(u.next).get(unknownDate.id).count,2);
assert.match(N.bankReview(u.next).get(unknownDate.id).message,/候補2件/);
const future={...r,id:id('future'),details:{...r.details,date:'2026-12-21'}};
assert(!N.plan(base,[future]).next.notificationRecords[0].details.date);
for(const malformed of [{...r,service:y.service},{...r,origin:y.origin},{...r,details:{...r.details,sourcePackage:'fake.bank.app'}},{...r,proof:{id:id('tx')}},{...r,details:{...r.details,body:'secret'}},{...r,event:'要確認'},{...r,event:'支払い'},{...r,transactionHash:id('tx')}]) {
 const p=N.planInbox(base,[malformed]);assert.equal(p.invalid,1);assert.equal(p.ids.length,0);
}
assert(!N.validRecords([{...a.next.notificationRecords[0],disposition:'posted'}]));
assert(!N.validRecords([{...a.next.notificationRecords[0],details:{...r.details,date:'2026-12-21'}}]));
assert.match(N.displayMemo(a.next.notificationRecords[0],String),/計上外/);
assert.equal(N.bankReview({...a.next,bankAccounts:[]}).get(r.id).message,'対象口座未設定');
console.log('Bank notice references, matching and write isolation passed');
