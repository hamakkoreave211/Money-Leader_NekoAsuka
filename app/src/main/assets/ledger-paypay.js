/* Normalized PayPay evidence: no parser or raw CSV retained in APK. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.LedgerPayPay=api})(globalThis,()=>{
'use strict';
const MAX_ROWS=20000,fail=m=>{throw Error(m)};
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=999999999;
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const time=s=>typeof s==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(s);
const str=(s,n)=>typeof s==='string'&&s.length<=n;
const types=new Set(['支払い','チャージ','ポイント、残高の獲得','返金']);
const idPattern=/^[0-9a-f]{64}$/;
const same=(a,b)=>['id','date','time','type','out','inc','merchant','method','balanceIn','pointsIn','balanceOut','pointsOut'].every(k=>a[k]===b[k]);
function storeName(s){const n=String(s||'').trim().replace(/^セブン[-－]イレブン(?=\s*[-－]|[ 　]|$)/,'セブンイレブン');return /^(?:Yahoo[!！]?\s*ショッピング|ヤフーショッピング)$/i.test(n)?'Yahooショッピング':n.replace(/\s*[-－]\s*/g,'　')}
function displayStoreSuffix(value){return String(value||'').replace(/【([^】]+)】$/,(all,store)=>/[➡\u2192]/.test(store)||/^(?:型番|型式|品番|規格|サイズ|色|製品番号)/.test(store)||/^[A-Za-z0-9]+(?:[-－][A-Za-z0-9]+)+$/.test(store)?all:'【'+storeName(store)+'】')}
function productLabel(name,store){const raw=String(name||'').trim(),m=storeName(store);if(!m)return displayStoreSuffix(raw);const marketplaceShop=m==='Yahooショッピング'&&raw.match(/^(.*)／(東豊精工Yahoo[!！]ショップ)[）)]$/);if(marketplaceShop)return marketplaceShop[1]+'）【'+marketplaceShop[2]+'】';const n=raw;if(n.endsWith('【'+m+'】'))return n;const suffix=n.match(/^(.*)【([^】]+)】$/);if(suffix&&storeName(suffix[2])===m)return suffix[1]+'【'+m+'】';return ((n&&storeName(n)!==m)?n:'商品名未確認')+'【'+m+'】'}
function chargeLabel(source,service){const from=String(source||'').trim(),to=String(service||'').trim();return 'チャージ【'+(!from||from==='未確認'?'チャージ元未確認':from)+'➡'+(to||'決済サービス未確認')+'】'}
function memo(row,category=row.type){if(row.type==='チャージ')return chargeLabel(row.method,'PayPay');if(row.type==='支払い')return productLabel(row.productName||'商品名未確認',row.merchant);if(row.type==='ポイント、残高の獲得'||row.type==='返金')return productLabel(category,row.merchant);return [category,row.merchant,row.method].filter(Boolean).join(' ／ ')}
function merge(prev,row){
 if(!same(prev,row))fail('登録済み取引と内容が異なります。取引番号を確認してください。');
 if(prev.productName&&row.productName&&prev.productName!==row.productName)fail('既存の商品名と異なります。原本を確認してください。');
 return !prev.productName&&row.productName?{...prev,productName:row.productName}:prev;
}
const reviewExcluded=new Set(['現金振替','口座間振替','ポイント還元','残高還元','還元（内訳未確認）','還元（内訳要確認）','ポイント・残高獲得','その他（未確認）','その他（要確認）','未分類（要確認）']);
function validReview(v){return v===undefined||!!v&&typeof v==='object'&&Object.keys(v).every(k=>['category','evidence'].includes(k))&&typeof v.category==='string'&&v.category.trim()===v.category&&v.category.length>0&&v.category.length<=60&&!reviewExcluded.has(v.category)&&Array.isArray(v.evidence)&&v.evidence.length<=MAX_ROWS&&v.evidence.every(id=>idPattern.test(id))&&new Set(v.evidence).size===v.evidence.length}
function reviewState(r,reviews){
 const evidence=reviews?.get(r.id)||[],actual=['支払い','返金'].includes(r.type);
 const reviewed=actual&&r.review&&validReview(r.review)?new Set(r.review.evidence):null,approved=!!reviewed&&evidence.every(id=>reviewed.has(id));
 return {pending:actual&&(evidence.length>0||r.autoNeedsReview===true)&&!approved,category:approved?r.review.category:null,evidence};
}
function validRow(v){
 return !!v&&typeof v.id==='string'&&idPattern.test(v.id)&&date(v.date)&&time(v.time)&&types.has(v.type)&&[v.out,v.inc,v.balanceIn,v.pointsIn,v.balanceOut,v.pointsOut].every(money)&&
 (v.type==='支払い'?v.out>0&&v.inc===0:v.inc>0&&v.out===0)&&v.balanceIn+v.pointsIn<=v.inc&&v.balanceOut+v.pointsOut<=v.out&&str(v.merchant,160)&&str(v.method,100)&&(v.autoNeedsReview===undefined||v.autoNeedsReview===true&&['支払い','返金'].includes(v.type))&&validReview(v.review)&&(v.review===undefined||['支払い','返金'].includes(v.type))&&(v.productName===undefined||v.type==='支払い'&&str(v.productName,160)&&!!v.productName.trim()&&v.productName===v.productName.trim()&&!/[\r\n]/.test(v.productName));
}
function valid(rows){return rows===undefined||Array.isArray(rows)&&rows.length<=MAX_ROWS&&rows.every(validRow)&&new Set(rows.map(r=>r.id)).size===rows.length}
function candidates(state,row){
 if(row.type==='支払い')return (state.entries||[]).filter(e=>e.date===row.date&&e.kind==='expense'&&e.payment==='PayPay'&&e.amount===row.out);
 if(row.type==='返金')return (state.entries||[]).filter(e=>e.date===row.date&&e.kind==='income'&&e.amount===row.inc&&(e.payment==='PayPay'||/PayPay.*返金|返金.*PayPay/.test(e.memo||'')));
 if(row.type==='チャージ'&&row.method==='りそな銀行'){
  const accountIds=new Set((state.bankAccounts||[]).filter(a=>/りそな/.test(a.name)).map(a=>a.id));
  return (state.bankEntries||[]).filter(e=>accountIds.has(e.accountId)&&e.date===row.date&&e.kind==='expense'&&e.amount===row.inc&&/PayPay|ペイペイ/i.test(e.memo)&&/チャージ/.test(e.memo));
 }
 return [];
}
// Build a bounded per-operation movement index, keeping all ambiguous candidates
// and their original ordering. No change to amount/date/source match criteria.
function candidateIndex(state){
 const payments=new Map(),refunds=new Map(),charges=new Map(),key=(date,amount)=>JSON.stringify([date,amount]);
 const append=(map,e)=>{const k=key(e.date,e.amount);let list=map.get(k);if(!list)map.set(k,list=[]);list.push(e)};
 for(const e of state.entries||[]){
  if(e.kind==='expense'&&e.payment==='PayPay')append(payments,e);
  if(e.kind==='income'&&(e.payment==='PayPay'||/PayPay.*返金|返金.*PayPay/.test(e.memo||'')))append(refunds,e);
 }
 const accountIds=new Set((state.bankAccounts||[]).filter(a=>/りそな/.test(a.name)).map(a=>a.id));
 for(const e of state.bankEntries||[])if(accountIds.has(e.accountId)&&e.kind==='expense'&&/PayPay|ペイペイ/i.test(e.memo)&&/チャージ/.test(e.memo))append(charges,e);
 return row=>row.type==='支払い'?(payments.get(key(row.date,row.out))||[]):row.type==='返金'?(refunds.get(key(row.date,row.inc))||[]):row.type==='チャージ'&&row.method==='りそな銀行'?(charges.get(key(row.date,row.inc))||[]):[];
}
function plan(state,rows){
 if(!valid(rows)||!rows?.length||!valid(state.paypayTransactions))fail('取引明細が不正です。');
 const next=[...(state.paypayTransactions||[])],old=new Map(next.map((x,i)=>[x.id,i])),lines=[],lookup=candidateIndex(state);
 for(const row of rows){
  const at=old.get(row.id),prev=at===undefined?null:next[at];
  const combined=prev?merge(prev,row):row,updated=!!prev&&combined!==prev;
  if(updated)next[at]=combined;else if(!prev){old.set(row.id,next.length);next.push(row)}
  lines.push({row:combined,added:!prev,updated,candidates:lookup(row).length});
 }
 if(!valid(next))fail('保存件数が上限を超えています。');
 const changes=lines.filter(x=>x.added||x.updated).length;
 return {next:changes?{...state,paypayTransactions:next.sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time))}:state,lines,changes};
}
function totals(rows){
 return rows.reduce((t,r)=>{
  if(r.type==='支払い')t.payments+=r.out;
  if(r.type==='チャージ')t.charges+=r.inc;
  if(r.type==='ポイント、残高の獲得')t.rewards+=r.inc;
  if(r.type==='返金')t.refunds+=r.inc;
  t.balanceChange+=r.balanceIn-r.balanceOut;t.pointsChange+=r.pointsIn-r.pointsOut;
  t.unallocated+=r.inc+r.out-r.balanceIn-r.pointsIn-r.balanceOut-r.pointsOut;return t;
 },{payments:0,charges:0,rewards:0,refunds:0,balanceChange:0,pointsChange:0,unallocated:0});
}
// Project saved official transactions into accounting without saving duplicate rows.
function withSupplement(row,supplements){const productName=supplements?.get(row.id)?.productName;return row.type==="支払い"&&!row.productName&&productName?{...row,productName}:row}
function postings(state,period,reviews,supplements,lookup=candidateIndex(state)){
 const records=(state.paypayTransactions||[]).filter(r=>r.date.startsWith(period+'-'));
 const matches=records.map(r=>({r,c:lookup(r)})),uses=new Map(),posted=new Map();
 for(const n of state.notificationRecords||[])if(n.disposition==='posted'){let byName=posted.get(n.transactionHash);if(!byName)posted.set(n.transactionHash,byName=new Map());const product=n.details?.productName;if(!byName.has(product))byName.set(product,n.details?.category)}

 for(const {r,c} of matches)if(r.type==='チャージ')for(const e of c)uses.set(e.id,(uses.get(e.id)||0)+1);
 const rows=[],held=new Set(),matchedBank=new Set();
 for(const {r,c} of matches){
  if(['支払い','返金'].includes(r.type)&&c.length){held.add(r.id);continue}
  if(r.type==='チャージ'&&c.length===1&&uses.get(c[0].id)===1)matchedBank.add(c[0].id);
  if(r.type==='ポイント、残高の獲得'){
   const parts=[['ポイント還元',r.pointsIn],['残高還元',r.balanceIn],['還元（内訳未確認）',r.inc-r.pointsIn-r.balanceIn]];
   for(const [category,amount] of parts)if(amount>0)rows.push({id:'paypay:'+r.id+':'+category,date:r.date,time:r.time,kind:'income',amount,account:'PayPay（生計費）',category,memo:memo(r,category),flowExcluded:true,reward:true});
   continue;
  }
  const inferred=r.type==='支払い'?posted.get(r.id)?.get(r.productName):null;
  const review=reviewState(r,reviews),suggested=supplements?.get(r.id)?.category||inferred,category=review.pending?'その他':review.category||(!reviewExcluded.has(suggested)?suggested:null)|| (r.type==='チャージ'?'口座間振替':r.type==='返金'?'PayPay返金':'PayPay（生計費）');
  rows.push({id:'paypay:'+r.id,date:r.date,time:r.time,kind:r.out?'expense':'income',amount:r.out||r.inc,account:'PayPay（生計費）',category,memo:memo(withSupplement(r,supplements)),reviewPending:review.pending,flowExcluded:r.type==='チャージ'});
 }
 return {rows,held,matchedBank,totals:totals(records),supplements};
}
// Minimal numeric wire for the one-time read-only native preview. No raw
// transaction number, merchant, memo, email, credentials or provider account ID.
function rustPreviewRows(rows){
 if(!valid(rows))fail('PayPayの明細形式が不正です。');
 return (rows||[]).map(r=>{
  const amount=r.out||r.inc,event={'支払い':2,'返金':3,'チャージ':4,'ポイント、残高の獲得':8}[r.type];
  const balance=r.out?r.balanceOut:r.balanceIn,points=r.out?r.pointsOut:r.pointsIn;
  let funding=9;
  if(event===4)funding=r.method==='りそな銀行'?4:r.method==='セブン銀行ATM'?1:9;
  else if(balance===amount&&points===0)funding=2;
  else if(points===amount&&balance===0)funding=3;
  else if(balance>0&&points>0&&balance+points===amount)funding=8;
  return [r.id,Number(r.date.replaceAll('-','')),event,amount,funding];
 });
}
return {valid,plan,candidates,candidateIndex,totals,same,merge,postings,reviewState,withSupplement,productLabel,storeName,displayStoreSuffix,chargeLabel,memo,rustPreviewRows};
});
