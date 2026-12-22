/* Local report consistency only. No claim of external reconciliation. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.LedgerProjectionAudit=api})(globalThis,()=>{
'use strict';
const TYPES=['現金出納帳','預金出納帳','電子決済帳','購入履歴','総勘定元帳'];
const amount=v=>{
 if(v===''||v==='未確認'||v==='要確認')return 0;
 if(typeof v!=='string'||!/^¥(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(v))throw Error('金額形式');
 const n=Number(v.slice(1).replaceAll(',',''));if(!Number.isSafeInteger(n))throw Error('金額上限');return n;
};
function inspect(report){
 const failures=[],checks=[];
 if(!report||!Array.isArray(report.books))throw Error('帳票未生成');
 for(const prefix of TYPES){
  const books=report.books.filter(b=>b.title.startsWith(prefix));
  if(!books.length){failures.push(prefix+'：未生成');continue}
  for(const b of books){
   try{
    if(!Array.isArray(b.rows)||!Array.isArray(b.headers)||b.rows.some(r=>!Array.isArray(r.values)||r.values.length!==b.headers.length))throw Error('列数不一致');
    if(!b.rows.length){checks.push(b.title+'：明細なし');continue}
    const i=b.headers.findIndex(k=>k==='入金'||k==='収入'),e=b.headers.findIndex(k=>k==='出金'||k==='支出');
    const totals=b.rows.filter(r=>r.kind==='total');
    if(i<0||e<0||totals.length!==1)throw Error('合計欄不一致');
    const detail=b.rows.filter(r=>!['total','net'].includes(r.kind));
    const income=detail.reduce((n,r)=>n+amount(r.values[i]),0),expense=detail.reduce((n,r)=>n+amount(r.values[e]),0);
    if(!Number.isSafeInteger(income)||!Number.isSafeInteger(expense)||income!==amount(totals[0].values[i])||expense!==amount(totals[0].values[e]))throw Error('明細と表示合計の差異');
    checks.push(b.title);
   }catch(e){failures.push(b.title+'：'+e.message)}
  }
 }
 try{
  const sum=rows=>rows.reduce((n,r)=>{if(!Number.isSafeInteger(r.amount)||r.amount<0)throw Error('金額不正');return n+r.amount},0);
  if(!Number.isSafeInteger(report.income)||!Number.isSafeInteger(report.expense)||sum(report.incomeRows)!==report.income||sum(report.expenseRows)!==report.expense||report.net!==report.income-report.expense)throw Error('科目別合計または最終収支の差異');
  checks.push('収支計算書');
 }catch(e){failures.push('収支計算書：'+e.message)}
 return {checks,failures};
}
// Compact Financial Report: validate exactly the rows and figures that are
// displayed and exported. This is an internal consistency check, not proof
// that a bank or provider has supplied every transaction.
function inspectCompact(report){
 const failures=[],checks=[],check=(name,fn)=>{try{fn();checks.push(name)}catch(e){failures.push(name+'：'+e.message)}};
 const expect=(ok,msg='集計不一致')=>{if(!ok)throw Error(msg)};
 const positive=n=>{expect(Number.isSafeInteger(n)&&n>=0,'金額不正');return n};
 const add=(a,b)=>positive(positive(a)+positive(b));
 const sum=(rows,field='amount')=>rows.reduce((n,r)=>add(n,r[field]),0);
 const money=v=>{expect(typeof v==='string'&&v.startsWith('¥'),'金額形式');return amount(v)};
 const month=m=>{expect(typeof m==='string'&&/^\d{4}-(?:0[1-9]|1[0-2])$/.test(m),'年月形式');return Number(m.slice(0,4))*12+Number(m.slice(5))-1};
 check('収支・勘定科目・支出内訳',()=>{
  expect(report.layout==='compact-v105','帳票形式');positive(report.income);positive(report.expense);
  expect(sum(report.incomeRows)===report.income&&sum(report.expenseRows)===report.expense&&sum(report.spending)===report.expense&&report.net===report.income-report.expense);
 });
 check('月別実績・生活費予定',()=>{
  const first=month(report.month),last=month(report.endMonth),rows=report.monthlyComparison,p=report.plan;
  expect(last>=first&&last-first<12&&rows.length===last-first+1,'対象期間不一致');
  const scheduled=new Map();for(const r of p.rows){const m=month(r.date.slice(0,7));expect(m>=first&&m<=last,'支援予定の対象期間不一致');expect(add(r.life,r.hair)===r.total);const v=scheduled.get(m)||{life:0,count:0};scheduled.set(m,{life:add(v.life,r.life),count:add(v.count,1)})}
  rows.forEach((r,i)=>{const v=scheduled.get(first+i)||{life:0,count:0};expect(month(r.month)===first+i&&r.net===positive(r.income)-positive(r.expense)&&r.life===v.life&&r.count===v.count)});
  expect(sum(rows,'income')===report.income&&sum(rows,'expense')===report.expense&&sum(rows,'life')===p.life&&sum(rows,'count')===p.count);
  expect(sum(p.rows,'life')===p.life&&sum(p.rows,'hair')===p.hair&&sum(p.rows,'total')===p.total&&add(p.life,p.hair)===p.total&&p.rows.length===p.count);
 });
 check('預金残高',()=>{
  expect(report.books.length===2&&report.books[0].title==='預金残高','帳票構成');
  const b=report.books[0];expect(b.headers.join('|')==='口座|金額','列数不一致');
  for(const r of b.rows){expect(r.kind==='balance'&&r.values.length===2&&typeof r.values[0]==='string','残高明細形式');const v=r.values[1];money(v.startsWith('−')?v.slice(1):v)}
 });
 check('統合取引帳・最終収支',()=>{
  const b=report.books[1];expect(b.title==='統合取引帳（現金・預金・電子決済）'&&b.headers.join('|')==='日付|口座|勘定科目|内訳|収入|支出','帳票構成');
  let inc=0,exp=0;const rows=b.rows;expect(rows.length>=2,'合計欄未生成');
  for(let i=0;i<rows.length;i++){const r=rows[i],v=r.values;expect(v.length===6,'列数不一致');
   if(i===rows.length-2){expect(r.kind==='total'&&money(v[4])===report.income&&money(v[5])===report.expense);continue}
   if(i===rows.length-1){expect(r.kind==='net');expect(report.net<0?v[4]===''&&v[5].startsWith('▲')&&money(v[5].slice(1))===-report.net:v[5]===''&&money(v[4])===report.net);continue}
   if(r.kind==='income'){expect(v[5]==='');inc=add(inc,money(v[4]))}
   else if(r.kind==='expense'){expect(v[4]==='');exp=add(exp,money(v[5]))}
   else throw Error('収支外の明細');
  }
  expect(inc===report.income&&exp===report.expense,'明細と表示合計の差異');
 });
 return {checks,failures};
}
return Object.freeze({inspect,inspectCompact});
});
