const assert=require('node:assert/strict');
const A=require('../app/src/main/assets/ledger-projection-audit.js');
const row=(kind,values)=>({kind,values});
const book=title=>({title,headers:['日付','内訳','入金','出金'],rows:[row('income',['日付','商品','¥1,000','']),row('expense',['日付','商品','','¥500']),row('reference',['日付','通知','','要確認']),row('total',['','合計','¥1,000','¥500']),row('net',['','収支','¥500',''])]});
const report={books:['現金出納帳','預金出納帳 — 試験口座','電子決済帳 — 試験サービス','購入履歴（参考）','総勘定元帳'].map(book),income:1000,expense:500,net:500,incomeRows:[{amount:1000}],expenseRows:[{amount:500}]};
const before=JSON.stringify(report),ok=A.inspect(report);
assert.equal(ok.failures.length,0);assert.equal(ok.checks.length,6);assert.equal(JSON.stringify(report),before);
const wrong=structuredClone(report);wrong.books[0].rows[3].values[3]='¥501';assert.match(A.inspect(wrong).failures[0],/現金出納帳.*差異/);
wrong.net=499;assert.match(A.inspect(wrong).failures[1],/収支計算書/);
const missing=structuredClone(report);missing.books.splice(1,1);assert.match(A.inspect(missing).failures[0],/預金出納帳：未生成/);
const empty=structuredClone(report);empty.books[2].rows=[];assert.match(A.inspect(empty).checks.find(x=>x.startsWith('電子決済帳')),/明細なし/);
console.log('PASS: all six local report categories, display totals/format, missing report, no mutation, no external reconciliation claim');
const compact={layout:'compact-v105',month:'2026-10',endMonth:'2026-11',income:1000,expense:1500,net:-500,
 incomeRows:[{amount:1000}],expenseRows:[{amount:1500}],spending:[{amount:1500}],
 plan:{life:7000,hair:1000,total:8000,count:1,rows:[{date:'2026-11-15',life:7000,hair:1000,total:8000}]},
 monthlyComparison:[{month:'2026-10',income:1000,expense:500,net:500,life:0,count:0},{month:'2026-11',income:0,expense:1000,net:-1000,life:7000,count:1}],
 books:[{title:'預金残高',headers:['口座','金額'],rows:[row('balance',['銀行','−¥50'])]},
 {title:'統合取引帳（現金・預金・電子決済）',headers:['日付','口座','勘定科目','内訳','収入','支出'],rows:[row('income',['10/1','現金','給与','給与','¥1,000','']),row('expense',['11/1','現金','食料品','商品','','¥1,500']),row('total',['','','','合計','¥1,000','¥1,500']),row('net',['','','','収支','','▲¥500'])]}]};
const snapshot=JSON.stringify(compact);
assert.deepEqual(A.inspectCompact(compact).failures,[]);
assert.equal(A.inspectCompact(compact).checks.length,4);
assert.equal(JSON.stringify(compact),snapshot);
for(const change of [
 r=>r.books[1].rows[2].values[5]='¥1,501',
 r=>r.books[1].rows[1].values[5]='要確認',
 r=>r.books[1].rows[3].values[5]='¥500',
 r=>r.monthlyComparison[1].life=0,
 r=>r.monthlyComparison[0].month='2026-09',
 r=>r.plan.rows[0].total=9000,
 r=>r.spending[0].amount=1,
 r=>r.books[0].rows[0].values[1]='不明'
]){const r=structuredClone(compact);change(r);assert(A.inspectCompact(r).failures.length>0)}
console.log('PASS: compact range, negative net, displayed rows, actual/plan separation, and tamper checks');
const monthlyMutations=[
 r=>r.books[0].rows.at(-1).values[2]='¥499',
 r=>r.books[0].rows.at(-1).values[2]='',
 r=>r.books[0].rows.splice(-1),
 r=>{const b=r.books[0];b.rows[0].values[2]='';b.rows[3].values[2]='要確認'},
 r=>{const b=r.books[0];[b.rows[2],b.rows[4]]=[b.rows[4],b.rows[2]]},
 r=>r.spending=[{amount:499}]
];
for(const mutate of monthlyMutations){const r=structuredClone(report);mutate(r);assert(A.inspect(r).failures.length>0)}
const purchase=structuredClone(report);purchase.books[3]={title:'購入履歴（参考）',headers:['日付','内訳','収入','支出','合計'],rows:[row('expense',['日付','商品','','¥500','¥500']),row('total',['','合計','¥0','¥500','▲¥500'])]};
assert.deepEqual(A.inspect(purchase).failures,[]);
purchase.books[3].rows.at(-1).values[4]='¥500';assert(A.inspect(purchase).failures.length);
const amazon=structuredClone(report);amazon.books[2]={title:'電子決済帳 — Amazon',headers:['日付','内訳','入金','出金','注文額（参考）'],rows:[row('expense',['日付','商品','','¥500','']),row('expense',['日付','注文','','','¥700']),row('total',['','合計','¥0','¥500','¥700']),row('net',['','実支払','¥0','¥500','¥0']),row('net',['','注文参考','¥0','¥0','▲¥700'])]};
assert.deepEqual(A.inspect(amazon).failures,[]);
amazon.books[2].rows.at(-1).values[4]='▲¥701';assert(A.inspect(amazon).failures.length);
console.log('PASS: monthly footer net, zero/unknown guard, footer order, purchase reference and order-reference balance, pie sum');
