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
return Object.freeze({inspect});
});
