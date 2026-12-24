const assert=require('node:assert/strict'), B=require('../app/src/main/assets/ledger-bank-import.js');
const header='お客さま口座情報\n現在高：,10000\nお客さま口座番号：,非公開\n明細件数：2\n取引日,入出金明細ＩＤ,受入金額（円）,払出金額（円）,詳細１,詳細２,現在（貸付）高,\n';
const data='20261201,123456,1000,,テスト,,11000,\n20261202,123457,,500,テスト,,10500,';
const r=B.yucho(header+data);
assert.equal(r.rows.length,2);assert.equal(r.opening,10000);assert.equal(r.closing,10500);assert.equal(r.income,1000);assert.equal(r.expense,500);
assert(!JSON.stringify(r).includes('123456'));assert(!JSON.stringify(r).includes('非公開'));
assert.throws(()=>B.yucho(header+data.replace('10500','10400')),/残高/);
assert.throws(()=>B.yucho(header+data.replace('123457','123456')),/識別/);
assert.throws(()=>B.yucho(header.replace('明細件数：2','明細件数：3')+data),/件数/);
// Synthetic signed and split CSV layouts.
const resonaCSV='日付,取引名,入出金,残高,メモ\n2026.12.01,テスト入金,"+1,000","11,000",\n2026.12.02,テスト出金,-500,"10,500",';
const rc=B.resonaCsv(resonaCSV);
assert.equal(rc.rows.length,2);assert.equal(rc.opening,10000);assert.equal(rc.closing,10500);
assert.equal(B.resonaCsv('取引日,摘要,入金額（円）,出金額（円）,残高（円）\n2026/12/1,テスト,1000,-,11000\n2026/12/2,テスト,-,500,10500').closing,10500);
assert.equal(B.resonaCsv('日付,取引名,入出金,残高\n2026.12.02,出金,-500,10500\n2026.12.01,入金,+1000,11000').opening,10000);
assert.throws(()=>B.resonaCsv(resonaCSV.replace('-500','500')),/符号/);
assert.throws(()=>B.resonaCsv(resonaCSV.replace('10,500','10,400')),/残高/);
assert.throws(()=>B.resonaCsv('日付,摘要,金額\n2026/12/1,テスト,1000'),/見出し/);
assert.throws(()=>B.resonaCsv('取引日,摘要,入金額,出金額,残高\n2026/12/1,テスト,1000,500,11000'),/区分/);
// Exact MyGate export structure, without private source data.
const F=require('./resona_mygate_fixture.cjs'), mygate=B.resonaCsv(F.text);
assert.equal(mygate.rows.length,2);
assert.equal(mygate.first,'2026-12-01');assert.equal(mygate.last,'2026-12-02');
assert.equal(mygate.opening,10000);assert.equal(mygate.closing,10500);
assert.equal(mygate.income,1000);assert.equal(mygate.expense,500);
assert(!JSON.stringify(mygate).includes('0000001'));
assert(!JSON.stringify(mygate).includes('テスト支店'));
assert.equal(B.combine([mygate,mygate]).duplicates,2);
const edit=(i,j,v)=>F.encode(F.rows.map((r,k)=>r.map((x,l)=>i===k&&j===l?v:x)));
assert.throws(()=>B.resonaCsv(edit(2,13,'不明')),/取引名/);
assert.throws(()=>B.resonaCsv(edit(2,17,'-500')),/金額/);
assert.throws(()=>B.resonaCsv(edit(2,11,'0000002')),/複数口座/);
assert.throws(()=>B.resonaCsv(edit(2,18,'10400')),/残高/);
assert.throws(()=>B.resonaCsv(edit(3,18,'10400')),/最終残高/);
assert.throws(()=>B.resonaCsv(F.encode(F.rows.slice(0,-1))),/合計行/);
assert.throws(()=>B.resonaCsv(F.encode([...F.rows,F.rows[2]])),/最終残高/);
assert.throws(()=>B.resonaCsv(edit(2,16,'32')),/取引日/);
assert.equal(B.resonaCsv(F.encode([F.rows[0],F.rows[2],F.rows[1],F.rows[3]])).closing,10500);
console.log('PASS: official MyGate 21-column export, trading dates/directions, footer and account verification, duplicate handling');
assert.equal(B.resona,undefined);
console.log('PASS: Resona CSV signed/split directions, explicit headers, strict balances');
const s={bankEntries:[{accountId:'a',date:'2026-12-01',kind:'income',amount:1000,passbookBalance:11000}],entries:[{date:'2026-12-02',amount:500}],paypayTransactions:[]};
const before=JSON.stringify(s),c=B.compare(rc,s,'a');assert.equal(c[0].status,'登録済み候補');assert.equal(c[1].status,'関連取引候補');assert.equal(JSON.stringify(s),before);
assert.equal(B.compare(rc,s,'')[0].status,'口座未選択');
console.log('PASS: dedicated Yucho CSV, Resona CSV rows, running balances, source metadata minimized, read-only correlation');
const multi=B.combine([r,r]);
assert.equal(multi.rows.length,2);assert.equal(multi.duplicates,2);
const base={...s,bankAccounts:[{id:'a',name:'ゆうちょ銀行',opening:10000}],bankEntries:[{id:'old',accountId:'a',date:'2026-12-01',kind:'income',amount:1000,category:'給与',memo:'給与'}]};
const pick=Object.create(null),cats={income:['給与','その他'],expense:['その他','現金振替']};
const rs=B.candidates(multi,base,'a');
assert.equal(rs[0].canAdd,false);assert.equal(rs[0].match.length,1);assert.equal(rs[1].canAdd,true);
pick[rs[0].key]={action:'match',id:'old'};pick[rs[1].key]={action:'add',category:'現金振替',reviewed:false};
assert.throws(()=>B.prepareRegistration(multi,base,'a',pick,cats,()=> 'new'),/関連取引/);
pick[rs[1].key].reviewed=true;
const plan=B.prepareRegistration(multi,base,'a',pick,cats,()=> 'new');
assert.equal(plan.changes,2);assert.equal(plan.added.length,1);assert.equal(plan.next.bankEntries.length,2);assert.equal(plan.matched[0].category,'給与');assert.equal(plan.matched[0].passbookBalance,11000);assert.equal(plan.added[0].category,'現金振替');
assert.equal(base.bankEntries.length,1);assert.equal(base.bankEntries[0].passbookBalance,undefined);
assert(B.candidates(multi,plan.next,'a').every(x=>!x.canAdd&&!x.match.length));
assert.equal(B.prepareRegistration(multi,plan.next,'a',{},cats,()=> 'another').changes,0);
assert.throws(()=>B.combine([r,{...r,rows:r.rows.map((x,i)=>i?x:{...x,memo:'contradiction'})}]),/摘要/);
console.log('PASS: overlapping statements deduplicate, exact existing rows are never added, missing balance is explicitly matched, related transaction needs confirmation, state remains unchanged until commit');

const autoCats={income:['給与','年金','その他'],expense:['水道光熱費','通信費','家賃','現金振替','趣味','その他','口座間振替','Paidy']};
const autoRows=[
 ['income','給与',1000],['income','年金',2000],['expense','ATM',500],['expense','電気料金',600],['expense','不明商店',700],['expense','テスト',800],['expense','PayPayチャージ',900],['expense','不明商店',701],['expense','通信料金',999],['expense','学習済店',1234],['expense','過去競合店',3456],['income','給与',1001],['expense','ATM手数料',120],['expense','不明商店',700]
].map(([kind,memo,amount],i)=>({key:String(i),date:'2026-12-'+String(i+1).padStart(2,'0'),kind,memo,amount,balance:20000+i}));
const autoBase={bankAccounts:[{id:'a',manager:'自己管理'}],entries:[{date:'2026-12-09',amount:999}],bankEntries:[
 {id:'historic',accountId:'a',kind:'expense',date:'2026-11-10',amount:100,category:'趣味',memo:'学習済店'},
 {id:'conflict1',accountId:'a',kind:'expense',date:'2026-11-11',amount:50,category:'趣味',memo:'過去競合店'},
 {id:'conflict2',accountId:'a',kind:'expense',date:'2026-11-12',amount:60,category:'その他',memo:'過去競合店'},
 {id:'match',accountId:'a',kind:'income',date:autoRows[11].date,amount:1001,category:'給与',memo:'給与'},
 {id:'exact',accountId:'a',kind:'expense',date:autoRows[13].date,amount:700,passbookBalance:autoRows[13].balance,category:'趣味',memo:'登録済店'}
]};
const autoCombined={rows:autoRows},as=B.candidates(autoCombined,autoBase,'a'),autosnap=JSON.stringify(autoBase),suggest=B.suggestions(as,autoBase,'a',autoCats);
assert.equal(suggest['0'].category,'給与');assert.equal(suggest['1'].category,'年金');assert.equal(suggest['2'].category,'現金振替');assert.equal(suggest['3'].category,'水道光熱費');assert.equal(suggest['9'].category,'趣味');assert.equal(suggest['11'].action,'match');assert.equal(suggest['11'].id,'match');
for(const k of ['4','5','6','7','8','10','12','13'])assert.equal(suggest[k],undefined,'row '+k+' must be held');
assert.equal(B.sameMemoGroup(as,as[4]).length,2);
assert.equal(B.sameMemoGroup(as,as[6]).length,0);
assert.equal(JSON.stringify(autoBase),autosnap);
assert.equal(B.suggestions(as,{...autoBase,bankAccounts:[{id:'a',manager:'社協管理'}]},'a',autoCats)['2'],undefined);
let sequence=0;const autoPlan=B.prepareRegistration(autoCombined,autoBase,'a',suggest,autoCats,()=> 'auto-'+(++sequence));assert.equal(autoPlan.added.length,5);assert.equal(autoPlan.matched.length,1);
const reRows=B.candidates(autoCombined,autoPlan.next,'a');assert.equal(Object.keys(B.suggestions(reRows,autoPlan.next,'a',autoCats)).length,0);
const duplicateClaims=[...as,{...as[11],key:'other-match',balance:999}];assert.equal(B.suggestions(duplicateClaims,autoBase,'a',autoCats)['11'],undefined);
console.log('PASS: conservative category suggestions, learned memo and exact match, conflicting/related/unknown/settlement held, group classification and repeated import protection');
const bulkState={bankAccounts:[{id:'a',opening:0,manager:'自己管理'}],bankEntries:[],entries:[],paypayTransactions:[]};
const bulkBatch=B.combine([B.yucho(header+data)]);
let seq=0;
const bulk=B.prepareBulk(bulkBatch,bulkState,'a',autoCats,()=> 'bulk-'+(++seq));
assert.equal(bulk.pending,2);assert(bulk.added.every(e=>e.category==='その他'&&e.bankImportUnclassified));assert.equal(bulk.added.length,2);assert.equal(bulk.observedCount,2);
assert.deepEqual(bulk.next.bankAccounts[0].officialBalances,[{date:'2026-12-01',amount:11000},{date:'2026-12-02',amount:10500}]);
assert.equal(bulk.next.bankAccounts[0].opening,0);
assert.equal(B.prepareBulk(bulkBatch,bulk.next,'a',autoCats,()=> 'repeat').changes,0);
const sameDayConflict={...bulkState,bankEntries:[{id:'r',accountId:'a',date:'2026-12-02',kind:'expense',amount:999,category:'趣味'}]};
const conflictPlan=B.prepareBulk(bulkBatch,sameDayConflict,'a',autoCats,()=> 'conflict-'+(++seq));
assert.equal(conflictPlan.referenceConflicts,1);assert.equal(conflictPlan.next.bankAccounts[0].officialBalances.length,1);
const related={...bulkState,entries:[{date:'2026-12-02',amount:500}]};
assert.equal(B.prepareBulk(bulkBatch,related,'a',autoCats,()=> 'rel-'+(++seq)).pending,2);
console.log('PASS: bulk records ambiguous classification as other income/expense, official residuals, replay protection, conflicts hold and confirmed balances preserve original opening');
// Official residual checkpoints require a bijection of physical bank movements,
// not a many-to-one match or ambiguous same-amount rows lacking balances.
const dup={...bulk.next,bankAccounts:bulkState.bankAccounts,bankEntries:[...bulk.next.bankEntries,{...bulk.next.bankEntries[0],id:'duplicate'}]};
const dupPlan=B.prepareBulk(bulkBatch,dup,'a',autoCats,()=> 'unexpected');
assert.equal(dupPlan.added.length,0);assert.equal(dupPlan.observedCount,1);assert.equal(dupPlan.referenceConflicts,1);
const noBalance={...bulkState,bankEntries:[{id:'unknown',accountId:'a',date:'2026-12-01',kind:'income',amount:1000,category:'その他',memo:'別の摘要'}]};
const heldAnchor=B.prepareBulk(bulkBatch,noBalance,'a',autoCats,()=> 'hold-'+(++seq));
assert.equal(heldAnchor.held,1);assert.equal(heldAnchor.referenceConflicts,1);assert.equal(heldAnchor.observedCount,1);
const original={...bulk.next.bankEntries[1],amount:500},split=[{...original,amount:300,supportSource:original.id,reconcileOriginal:original,passbookBalance:undefined},{id:'split-2',accountId:'a',kind:'expense',date:original.date,amount:200,supportSource:original.id,passbookBalance:10500}];
const splitState={...bulk.next,bankAccounts:bulkState.bankAccounts,bankEntries:[bulk.next.bankEntries[0],...split]};
const splitPlan=B.prepareBulk(bulkBatch,splitState,'a',autoCats,()=> 'unexpected');
assert.equal(splitPlan.already,2);assert.equal(splitPlan.added.length,0);assert.equal(splitPlan.observedCount,2);
assert.deepEqual(splitPlan.next.bankEntries,splitState.bankEntries);
const invalidSplit={...splitState,bankEntries:[bulk.next.bankEntries[0],split[0],{...split[1],amount:199}]};
const invalidPlan=B.prepareBulk(bulkBatch,invalidSplit,'a',autoCats,()=> 'unexpected');
assert.equal(invalidPlan.held,1);assert.equal(invalidPlan.referenceConflicts,1);
const mismatchedPdf=B.combine([{...B.yucho(header+data),format:'pdf',summaryMatches:false}]);
const pdfPlan=B.prepareBulk(mismatchedPdf,bulkState,'a',autoCats,()=> 'pdf-'+(++seq));
assert.equal(pdfPlan.added.length,2);assert.equal(pdfPlan.observedCount,0);assert.equal(pdfPlan.referenceConflicts,2);
assert(B.statementAccount('りそな銀行（自己管理）','resona'));assert(!B.statementAccount('埼玉りそな銀行','resona'));assert(B.statementAccount('ゆうちょ銀行（社協管理）','yucho'));assert(!B.statementAccount('ゆうちょ銀行','resona'));
console.log('PASS: one-to-one statement balance anchors, split-original replay, unresolved or contradictory statement held, bank identity scope');

// Ver.1.0.153: account-scoped exact overlaps and ordered same-day merge.
const generic=rows=>B.resonaCsv('取引日,摘要,入金額,出金額,残高\n'+rows.map(r=>r.join(',')).join('\n'));
const first=['2026-12-01','A',100,'',1100],anchor=['2026-12-01','B','',20,1080],last=['2026-12-01','C',50,'',1130];
const left=generic([first,anchor]),right=generic([anchor,last]);
const ordered=B.combine([right,left]);
assert.deepEqual(ordered.rows.map(r=>r.balance),[1100,1080,1130]);assert.equal(ordered.duplicates,1);assert.equal(ordered.segments,1);
assert.equal(ordered.accountCheck,'unknown');
assert.throws(()=>B.combine([left,generic([first,['2026-12-01','D','',30,1070]])]),/取引順/);
assert.throws(()=>B.combine([left,generic([last])]),/共通明細/);
const later=generic([['2026-12-04','E',100,'',1300]]);
const gaps=B.combine([later,left]);assert.equal(gaps.segments,2);assert.equal(gaps.balanceGaps,1);
assert.equal(B.combine([left,generic([['2026-12-04','E',100,'',1180]])]).balanceGaps,0);
const differentAccount=B.resonaCsv(F.encode(F.rows.map((r,i)=>r.map((v,j)=>i>0&&j===11?'0000002':v))));
assert.throws(()=>B.combine([mygate,differentAccount]),/異なる口座/);
assert.equal(B.combine([mygate,mygate]).accountCheck,'known');
assert.equal(B.combine([mygate,rc]).accountCheck,'partial');
const y1=B.yucho(header.replace('非公開','12345-12345678')+data);
const y2=B.yucho(header.replace('非公開','12345-12345679')+data);
assert.equal(B.combine([y1,y1]).accountCheck,'known');
assert.throws(()=>B.combine([y1,y2]),/異なる口座/);
assert(!JSON.stringify(B.combine([y1,y1])).includes('12345678'));
assert(!JSON.stringify(B.combine([y1,y1])).includes('123456'));
assert.throws(()=>B.combine([y1,B.yucho(header+data.replace('123456','765432'))]),/識別番号/);
assert.throws(()=>B.combine([y1,B.yucho(header+data.replace('1000,,テスト,,11000','1100,,テスト,,11000'))]),/識別番号/);
console.log('PASS v153: cross-file account and row-ID mismatch, transient metadata, exact same-day order, branching and disconnected overlap held, independent balance gaps');

// Indexed related-candidate lookup must preserve old candidate membership/order.
const indexState={bankAccounts:[{id:'a',name:'選択口座'},{id:'b',name:'別銀行'}],entries:[],bankEntries:[],paypayTransactions:[]};
const days=Array.from({length:20},(_,i)=>'2026-12-'+String(i+1).padStart(2,'0'));
for(let i=0;i<6000;i++){
 const date=days[i%days.length],amount=100+i%101,id='idx'+i;
 if(i%3===0)indexState.entries.push({id,date,amount});
 else if(i%3===1)indexState.bankEntries.push({id,date,amount,accountId:i%2?'a':'b'});
 else indexState.paypayTransactions.push({id,date,inc:amount,out:i%2?amount:0,type:'テスト',merchant:'店'});
}
const probes=Array.from({length:1000},(_,i)=>({date:days[i%20],amount:100+i%101,kind:'expense',balance:0,key:String(i)}));
const indexed=B.candidates({rows:probes},indexState,'a');
const snap=JSON.stringify(indexState);
for(let i=0;i<probes.length;i+=11){
 const r=probes[i],near=x=>Math.abs(Date.parse(x.date)-Date.parse(r.date))<=3*86400000;
 const legacy=[...indexState.entries.filter(x=>x.amount===r.amount&&near(x)).map(x=>({...x,account:'現金・電子決済'})),...indexState.bankEntries.filter(x=>x.accountId!=='a'&&x.amount===r.amount&&near(x)).map(x=>({...x,account:'別銀行'})),...indexState.paypayTransactions.filter(x=>(x.inc===r.amount||x.out===r.amount)&&near(x)).map(x=>({...x,account:'PayPay',memo:x.type+' '+(x.merchant||'')}))];
 assert.deepEqual(indexed[i].other,legacy);
}
assert.equal(JSON.stringify(indexState),snap);
console.log('PASS v153: indexed candidates equal reference filter in original source order; PayPay is not duplicated; 6,000 records, 1,000 probes');
