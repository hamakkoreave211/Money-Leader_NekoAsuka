/* Local report consistency only. No claim of external reconciliation. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.LedgerProjectionAudit=api})(globalThis,()=>{
'use strict';
const TYPES=['現金出納帳','預金出納帳','電子決済帳','購入履歴','総勘定元帳'];
const amount=v=>{
 if(v===''||v==='未確認'||v==='要確認')return 0;
 if(typeof v!=='string'||!/^¥(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(v))throw Error('金額形式');
 const n=Number(v.slice(1).replaceAll(',',''));if(!Number.isSafeInteger(n))throw Error('金額上限');return n;
};
// Footer fields must be numeric, not blank or unresolved. Detail fields may
// be empty for reference records, but totals cannot silently turn into zero.
const footerAmount=v=>{if(typeof v!=='string'||!v.startsWith('¥'))throw Error('合計金額形式');return amount(v)};
function signedNet(v){return typeof v==='string'&&v.startsWith('▲')?-footerAmount(v.slice(1)):footerAmount(v)}
function checkNetFields(row,i,e,net,plainNegative=false){
 const v=row.values,zero=x=>x===''||x==='¥0';
 const ok=net<0?zero(v[i])&&(plainNegative?footerAmount(v[e])===-net:signedNet(v[e])===net):zero(v[e])&&footerAmount(v[i])===net;
 if(!ok)throw Error('最終収支の差異');
}
const CATEGORY_BOOK='勘定科目別入出金帳';
function hasCategoryBook(report){return report?.categoryBookVersion!==undefined||Array.isArray(report?.books)&&report.books.some(b=>b?.title===CATEGORY_BOOK)}
function verifyCategoryBook(report){
 if(report.categoryBookVersion!==undefined&&report.categoryBookVersion!==1)throw Error('帳票形式');
 const indexes=report.books.map((b,i)=>b.title===CATEGORY_BOOK?i:-1).filter(i=>i>=0);
 const lastBank=report.books.reduce((n,b,i)=>b.title.startsWith('預金出納帳')?i:n,-1);
 if(indexes.length!==1||lastBank<0||indexes[0]!==lastBank+1)throw Error('預金出納帳の直後に勘定科目別入出金帳が必要');
 const b=report.books[indexes[0]],rows=b.rows;
 if(b.headers.join('|')!=='勘定科目|入金|出金'||!Array.isArray(rows)||rows.length<2)throw Error('列数不一致');
 const expected=(rs)=>{const m=new Map();for(const r of rs){if(!Number.isSafeInteger(r.amount)||r.amount<0)throw Error('金額不正');if(r.amount)m.set(r.name,(m.get(r.name)||0)+r.amount)}return m};
 const groups=[new Map(),new Map()],add=(m,k,v)=>{if(v){const n=(m.get(k)||0)+v;if(!Number.isSafeInteger(n))throw Error('金額上限');m.set(k,n)}},same=(a,b)=>a.size===b.size&&[...a].every(([k,v])=>b.get(k)===v);
 for(const r of rows.slice(0,-2)){
  if(!Array.isArray(r.values)||r.values.length!==3||typeof r.values[0]!=='string'||!r.values[0].trim())throw Error('明細形式');
  const v=r.values,inc=footerAmount(v[1]),exp=footerAmount(v[2]);
  if(r.kind==='reward'){if(r.excluded!==true||!v[0].endsWith('（収支対象外）'))throw Error('収支対象外表示');continue}
  if(r.kind!=='category'||r.excluded)throw Error('科目行形式');
  add(groups[0],v[0],inc);add(groups[1],v[0],exp);
 }
 if(!same(groups[0],expected(report.incomeRows))||!same(groups[1],expected(report.expenseRows)))throw Error('科目別入出金と収支集計の差異');
 const t=rows.at(-2),n=rows.at(-1);
 if(t.kind!=='total'||n.kind!=='net'||t.values.length!==3||n.values.length!==3||footerAmount(t.values[1])!==report.income||footerAmount(t.values[2])!==report.expense)throw Error('入出金合計の差異');
 checkNetFields(n,1,2,report.income-report.expense);
}
function inspect(report){
 const failures=[],checks=[];
 if(!report||!Array.isArray(report.books))throw Error('帳票未生成');
 if(hasCategoryBook(report))try{verifyCategoryBook(report);checks.push(CATEGORY_BOOK)}catch(e){failures.push(CATEGORY_BOOK+'：'+e.message)}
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
    if(!Number.isSafeInteger(income)||!Number.isSafeInteger(expense)||income!==footerAmount(totals[0].values[i])||expense!==footerAmount(totals[0].values[e]))throw Error('明細と表示合計の差異');
    const net=income-expense,subtotal=totals[0],tail=b.rows.slice(b.rows.indexOf(subtotal)+1);
    if(tail.some(r=>r.kind!=='net')||b.rows.slice(0,b.rows.indexOf(subtotal)).some(r=>r.kind==='net'))throw Error('合計欄の順序');
    const purchase=b.title.startsWith('購入履歴')&&b.headers.includes('合計');
    const referenceOrders=b.title==='電子決済帳 — Amazon'||b.title==='電子決済帳 — Paidy';
    if(purchase){
     if(tail.length!==0||signedNet(subtotal.values[b.headers.indexOf('合計')])!==net)throw Error('購入履歴（参考）の差額');
    }else{
     if(tail.length!==(referenceOrders?2:1))throw Error('最終収支欄不一致');
     checkNetFields(tail[0],i,e,net,referenceOrders);
     if(referenceOrders){
      const j=b.headers.indexOf('注文額（参考）');
      if(j<0||footerAmount(tail[1].values[i])!==0||footerAmount(tail[1].values[e])!==0||signedNet(tail[1].values[j])!==-footerAmount(subtotal.values[j]))throw Error('注文参考収支の差異');
     }
    }
    checks.push(b.title);
   }catch(e){failures.push(b.title+'：'+e.message)}
  }
 }
 try{
  const sum=rows=>rows.reduce((n,r)=>{if(!Number.isSafeInteger(r.amount)||r.amount<0)throw Error('金額不正');return n+r.amount},0);
  if(!Number.isSafeInteger(report.income)||!Number.isSafeInteger(report.expense)||sum(report.incomeRows)!==report.income||sum(report.expenseRows)!==report.expense||(report.spending!==undefined&&sum(report.spending)!==report.expense)||report.net!==report.income-report.expense)throw Error('科目別合計または最終収支の差異');
  checks.push('収支計算書');
 }catch(e){failures.push('収支計算書：'+e.message)}
 return {checks,failures};
}
// Compact Financial Report: validate exactly the rows and figures that are
// displayed and exported. This is an internal consistency check, not proof
// that a bank or provider has supplied every transaction.
function inspectCompact(report){
 const current=report?.categoryBookVersion===1;
 const failures=[],checks=[],check=(name,fn)=>{try{fn();checks.push(name)}catch(e){failures.push(name+'：'+e.message)}};
 const expect=(ok,msg='集計不一致')=>{if(!ok)throw Error(msg)};
 const positive=n=>{expect(Number.isSafeInteger(n)&&n>=0,'金額不正');return n};
 const add=(a,b)=>positive(positive(a)+positive(b));
 const sum=(rows,field='amount')=>rows.reduce((n,r)=>add(n,r[field]),0);
 const money=v=>{expect(typeof v==='string'&&v.startsWith('¥'),'金額形式');return amount(v)};
 const date=d=>{expect(typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d,'日付形式');return d};
 const month=m=>{expect(typeof m==='string'&&/^\d{4}-(?:0[1-9]|1[0-2])$/.test(m),'年月形式');return Number(m.slice(0,4))*12+Number(m.slice(5))-1};
 check('収支・勘定科目・支出内訳',()=>{
  expect(report.layout==='compact-v105','帳票形式');positive(report.income);positive(report.expense);
  expect(sum(report.incomeRows)===report.income&&sum(report.expenseRows)===report.expense&&sum(report.spending)===report.expense&&report.net===report.income-report.expense);
  // New reports use a six-slice maximum: the first five categories and
  // the remainder, or every category if there are at most six.
  if(current){
   const rows=report.expenseRows,limit=rows.length<=6?rows.length:5;
   const expected=rows.slice(0,limit).map(({name,amount})=>({name,amount}));
   if(rows.length>limit)expected.push({name:'その他の勘定科目',amount:sum(rows.slice(limit))});
   expect(report.spending.length===expected.length&&report.spending.every((r,i)=>r.name===expected[i].name&&r.amount===expected[i].amount),'支出グラフの科目別内訳の差異');
  }
 });
 check('月別実績・生活費予定',()=>{
  const first=month(report.month),last=month(report.endMonth),rows=report.monthlyComparison,p=report.plan;
  const periodAudit=report.supportPeriodVersion===1;
  expect(report.supportPeriodVersion===undefined||periodAudit,'支援期間の形式');
  if(periodAudit)expect(Array.isArray(p.items)&&Number.isSafeInteger(p.actual)&&Number.isSafeInteger(p.actualCount)&&p.actualCount>=0,'支援期間の形式');
  const signed=n=>{expect(Number.isSafeInteger(n),'収支金額不正');return n};
  const dates=new Set();
  expect(last>=first&&last-first<12&&rows.length===last-first+1,'対象期間不一致');
  if(report.fromDate!==undefined||report.toDate!==undefined)expect(date(report.fromDate)<=date(report.toDate)&&report.fromDate.startsWith(report.month+'-')&&report.toDate.startsWith(report.endMonth+'-'),'指定日付不一致');
  const scheduled=new Map();for(const r of p.rows){const m=month(date(r.date).slice(0,7));expect(m>=first&&m<=last&&(!report.fromDate||r.date>=report.fromDate&&r.date<=report.toDate),'支援予定の対象期間不一致');
   if(r.items!==undefined){expect(Array.isArray(r.items)&&r.items.every(x=>typeof x.category==='string'&&x.category.trim()));expect(sum(r.items)===r.total&&sum(r.items.filter(x=>x.category==='生活費'))===r.life&&sum(r.items.filter(x=>x.category==='散髪代'))===r.hair)}else expect(add(r.life,r.hair)===r.total);
   if(periodAudit){
    const q=r.supportPeriod;
    expect(q&&typeof q==='object'&&q.start===r.date&&!dates.has(r.date),'支援期間の形式');dates.add(r.date);
    expect(q.end===null||date(q.end)>=r.date,'支援期間の対象日付');
    if(r.endDate!==undefined)expect(q.end===r.endDate,'支援期間の対象日付');
    expect(q.days===(q.end===null?null:(Date.parse(q.end)-Date.parse(r.date))/86400000+1),'支援期間の日数');
    if(q.through===null)expect(q.actual===undefined&&q.income===undefined&&q.expense===undefined&&r.actualCashNet===undefined,'支援期間と実際の収支の差異');
    else{
     expect(date(q.through)>=r.date&&(q.end===null||q.through<=q.end)&&month(q.through.slice(0,7))<=last&&(!report.toDate||q.through<=report.toDate),'支援期間の対象日付');
     expect(signed(q.actual)===positive(q.income)-positive(q.expense)&&r.actualCashNet===q.actual,'支援期間と実際の収支の差異');
    }
   }
   const v=scheduled.get(m)||{life:0,count:0,actual:0,actualCount:0};if(r.actualCashNet!==undefined){v.actual=signed(v.actual+signed(r.actualCashNet));v.actualCount++}scheduled.set(m,{...v,life:add(v.life,r.life),count:add(v.count,1)})}
  if(periodAudit){const ordered=[...p.rows].sort((a,b)=>a.date.localeCompare(b.date));for(let i=1;i<ordered.length;i++)expect(ordered[i-1].supportPeriod.end!==null&&ordered[i-1].supportPeriod.end<ordered[i].date,'支援期間の重複')}
  rows.forEach((r,i)=>{const v=scheduled.get(first+i)||{life:0,count:0,actual:0,actualCount:0};expect(month(r.month)===first+i&&r.net===positive(r.income)-positive(r.expense)&&r.life===v.life&&r.count===v.count);if(periodAudit||r.actualCount!==undefined)expect(r.actualCount===v.actualCount&&r.actual===v.actual)});
  expect(sum(rows,'income')===report.income&&sum(rows,'expense')===report.expense&&sum(rows,'life')===p.life&&sum(rows,'count')===p.count);
  expect(sum(p.rows,'life')===p.life&&sum(p.rows,'hair')===p.hair&&sum(p.rows,'total')===p.total&&p.rows.length===p.count);
  if(p.items!==undefined){expect(sum(p.items)===p.total);const by=new Map();for(const r of p.rows)for(const x of (r.items??[{category:'生活費',amount:r.life},{category:'散髪代',amount:r.hair}]))by.set(x.category,add(by.get(x.category)||0,x.amount));expect(p.items.length===by.size&&new Set(p.items.map(x=>x.category)).size===by.size&&p.items.every(x=>by.get(x.category)===x.amount),'支援予定の科目別内訳の差異')}else expect(add(p.life,p.hair)===p.total);
  if(periodAudit||p.actualCount!==undefined)expect(p.actualCount===sum(rows,'actualCount')&&p.actual===rows.reduce((n,r)=>signed(n+signed(r.actual)),0));
 });
 check('預金残高',()=>{
  expect([2,4].includes(report.books.filter(b=>b.title!==CATEGORY_BOOK).length)&&report.books[0].title==='預金残高','帳票構成');
  const b=report.books[0];expect(b.headers.join('|')==='口座|金額','列数不一致');
  for(const r of b.rows){expect(r.kind==='balance'&&r.values.length===2&&typeof r.values[0]==='string','残高明細形式');const v=r.values[1];money(v.startsWith('−')?v.slice(1):v)}
 });
 if(hasCategoryBook(report))check(CATEGORY_BOOK,()=>verifyCategoryBook(report));
 check('取引帳・最終収支',()=>{
  const books=report.books.slice(1).filter(b=>b.title!==CATEGORY_BOOK),cashElectronic=report.expenseScope==='cash-electronic';
  expect(report.expenseScope===undefined||cashElectronic||report.expenseScope==='self-managed','集計範囲不正');
  if(cashElectronic)expect(books.length===3,'現金・電子決済・預金帳が必要');
  const titles=books.length===1?['統合取引帳（現金・預金・電子決済）']:['預金出納帳','現金出納帳','電子決済帳'];
  expect(books.map(b=>b.title).sort().join('|')===titles.sort().join('|'),'帳票構成');
  let allIn=0,allOut=0;
  const monthly=new Map(report.monthlyComparison.map(r=>[r.month,{income:0,expense:0}]));
  const addMonthly=(r,kind,n,b)=>{if(!current)return;const m=monthly.get(r.date.slice(0,7));expect(m,'対象月外の取引');if(kind==='income'||!cashElectronic||b.title!=='預金出納帳')m[kind]=add(m[kind],n)};
  for(const b of books){
   expect(b.headers.join('|')==='日付|口座|勘定科目|内訳|収入|支出','帳票構成');
   let inc=0,exp=0;const rows=b.rows;expect(rows.length>=2,'合計欄未生成');
   for(let i=0;i<rows.length-2;i++){const r=rows[i],v=r.values;expect(v.length===6,'列数不一致');if(report.fromDate)expect(date(r.date)>=report.fromDate&&r.date<=report.toDate&&v[0].startsWith(r.date.replaceAll('-','/')),'指定期間外の取引');
    if(current){
     const d=date(r.date),m=d.slice(0,7);expect(monthly.has(m),'対象月外の取引');
     const prefix=report.fromDate?d.replaceAll('-','/'):Number(d.slice(5,7))+'月'+Number(d.slice(8))+'日';
     expect(v[0]===prefix||v[0].startsWith(prefix+'\n'),'取引日と表示日付の差異');
    }
    if(r.displayOnly===true){expect(r.kind==='expense'&&v[4]===''&&v[5]==='','未配分商品の金額欄は空欄');continue}
    if(r.kind==='income'){expect(v[5]==='');const n=money(v[4]);inc=add(inc,n);addMonthly(r,'income',n,b)}
    else if(r.kind==='expense'){expect(v[4]==='');const n=money(v[5]);exp=add(exp,n);addMonthly(r,'expense',n,b)}
    else throw Error('収支外の明細');
   }
   const t=rows.at(-2),n=rows.at(-1),v=n.values,net=inc-exp;
   expect(t.values.length===6&&v.length===6&&t.kind==='total'&&money(t.values[4])===inc&&money(t.values[5])===exp,'明細と表示合計の差異');
   expect(n.kind==='net'&&(net<0?v[4]===''&&v[5].startsWith('▲')&&money(v[5].slice(1))===-net:v[5]===''&&money(v[4])===net),'最終収支の差異');
   allIn=add(allIn,inc);if(!cashElectronic||b.title!=='預金出納帳')allOut=add(allOut,exp);
  }
  expect(allIn===report.income&&allOut===report.expense,'対象帳簿と表示合計の差異');
  if(current)for(const r of report.monthlyComparison){const m=monthly.get(r.month);expect(m&&m.income===r.income&&m.expense===r.expense,'月別実績と取引明細の差異')}
 });
 return {checks,failures};
}
return Object.freeze({inspect,inspectCompact});
});
