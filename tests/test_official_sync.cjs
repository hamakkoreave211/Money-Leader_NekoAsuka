const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const S=require('../app/src/main/assets/ledger-official-sync.js');
const base=path.join(__dirname,'../app/src/main');
const h=x=>x.repeat(64);
const bind={provider:'resona',accountHash:h('a'),ledgerAccountId:'bank-a'};
const cats={income:['給与','年金','その他'],expense:['家賃','通信費','食料品','その他']};
const batch={schema:S.SCHEMA,provider:'resona',accountHash:h('a'),from:'2026-12-19',through:'2026-12-20',opening:10000,closing:11000,complete:true,rows:[
 {transactionHash:h('b'),date:'2026-12-19',kind:'income',amount:4000,balance:14000,memo:'給与',status:'booked',currency:'JPY'},
 {transactionHash:h('c'),date:'2026-12-20',kind:'expense',amount:3000,balance:11000,memo:'家賃',status:'booked',currency:'JPY'}
]};
const blank={version:1,opening:20000,bankAccounts:[{id:'bank-a',name:'架空の口座',opening:10000}],bankEntries:[],entries:[],dataRevision:5};
const clone=x=>structuredClone(x);
const snapshot=clone(blank);
const initial=S.plan(batch,blank,bind,cats);
assert.deepEqual(initial.counts,{existing:0,hold:0,match_candidate:0,add_candidate:2});
assert.equal(initial.decisions[0].category,'給与');assert.equal(initial.decisions[1].category,'家賃');
assert.equal(initial.mutated,false);assert.equal(initial.liveApiConnected,false);
assert.deepEqual(blank,snapshot);assert.equal(blank.dataRevision,5);
assert.ok(Object.isFrozen(S.normalize(batch).rows[0]));
assert.equal(S.plan({...batch,opening:10000,closing:10000,rows:[]},blank,bind,cats).decisions.length,0);
for(const bad of [
 x=>x.complete=false,x=>x.closing++,x=>x.opening++,x=>x.accountHash='raw-account-number',x=>x.rows[0].memo='口座番号 12345678',
 x=>x.rows[0].transactionHash='raw-id',x=>x.rows[1].transactionHash=x.rows[0].transactionHash,x=>x.rows[0].status='pending',
 x=>x.rows[0].currency='USD',x=>x.rows[0].amount=1.2,x=>x.rows[0].amount=0,x=>x.rows[0].accessToken='do-not-accept',
 x=>x.rows[0].date='2026-02-30',x=>x.rows[1].date='2026-12-18',x=>x.rows[1].balance++,x=>x.credentials={}
]){const x=clone(batch);bad(x);assert.throws(()=>S.normalize(x))}
for(const b of [{...bind,provider:'yucho'},{...bind,accountHash:h('e')},{...bind,ledgerAccountId:'other'},{...bind,token:'x'}])assert.throws(()=>S.plan(batch,blank,b,cats));
const first={id:initial.decisions[0].ledgerId,accountId:'bank-a',date:batch.rows[0].date,kind:'income',amount:4000,passbookBalance:14000,category:'給与',memo:'給与'};
const withFirst={...blank,bankEntries:[first]};
assert.equal(S.plan(batch,withFirst,bind,cats).decisions[0].status,'existing');
assert.equal(S.plan(batch,{...blank,bankEntries:[{...first,amount:3999}]},bind,cats).decisions[0].status,'hold');
const manual={...first,id:'existing-manual'};
assert.equal(S.plan(batch,{...blank,bankEntries:[manual]},bind,cats).decisions[0].status,'existing');
assert.equal(S.plan(batch,{...blank,bankEntries:[manual,{...manual,id:'duplicate'}]},bind,cats).decisions[0].status,'hold');
assert.equal(S.plan(batch,{...blank,bankEntries:[{...manual,passbookBalance:undefined}]},bind,cats).decisions[0].status,'match_candidate');
const related={...blank,entries:[{date:'2026-12-20',kind:'expense',amount:3000}]};
assert.equal(S.plan(batch,related,bind,cats).decisions[1].status,'hold');
const unknown=clone(batch);unknown.rows[1].memo='振替';assert.equal(S.plan(unknown,blank,bind,cats).decisions[1].status,'hold');
const ambiguous={...batch,closing:10000,rows:[
 {...batch.rows[0],date:'2026-12-19'},
 {...batch.rows[1],date:'2026-12-19',transactionHash:h('d'),amount:4000,balance:10000},
 {...batch.rows[0],transactionHash:h('e'),date:'2026-12-19'},
 {...batch.rows[1],date:'2026-12-19',transactionHash:h('f'),amount:4000,balance:10000}
]};
assert.equal(S.plan(ambiguous,blank,bind,cats).counts.hold,4);
assert.deepEqual(S.plan(batch,blank,bind,cats),initial);
const file=x=>fs.readFileSync(path.join(base,x),'utf8');
const java='java/jp/neko/moneyocr/';
const service=file(java+'ReceiptNotificationService.java'),coord=file(java+'AutoSyncCoordinator.java'),act=file(java+'LedgerActivity.java'),html=file('assets/index.html'),bridge=file('assets/ledger-files.js');
assert.match(service,/listener!=null&&connected&&allowed\(c\)&&listener\.scanActive\(\)/);
assert.match(service,/if\(!connected\|\|!allowed\(this\)\)return false/);
assert.match(service,/getActiveNotifications\(\)/);
assert.match(service,/time<since/);
assert.match(coord,/connected&&ReceiptNotificationService\.rescanActive\(c\)/);
assert.match(coord,/scanned\?"active_scanned"/);
assert.match(html,/通知を再確認済み/);
assert.match(bridge,/'active_scanned'/);
assert.doesNotMatch(act,/officialBankBatch|officialSyncCommit/);
assert.doesNotMatch(file('assets/ledger-official-sync.js'),/\bfetch\(|XMLHttpRequest|localStorage|\.commit\(/);
console.log('PASS: strict internal bank schema, consent-source binding, balance chain, stable duplicate IDs, ambiguous hold, cross-channel hold, no mutation or live API; consent-gated active notification recovery');
