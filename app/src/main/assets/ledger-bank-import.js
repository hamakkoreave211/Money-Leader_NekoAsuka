/* Bank statement normalization for the two verified official formats. Read-only; no bank or cash writes. */
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./ledger-import.js'):root.LedgerImport);if(typeof module==='object'&&module.exports)module.exports=api;else root.LedgerBankImport=api})(globalThis,I=>{
'use strict';
const fail=m=>{throw Error(m)};
const norm=v=>String(v??'').normalize('NFKC').trim();
const date=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const integer=(v,blank=false,signed=false)=>{
 const s=norm(v).replace(/円$/,'').replace(/−/g,'-');
 if(blank&&!s)return 0;
 if(!(signed?/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)$/:/^(?:\d+|\d{1,3}(?:,\d{3})+)$/).test(s))fail('明細の金額形式が不正です。');
 const n=Number(s.replaceAll(',',''));if(!Number.isSafeInteger(n)||Math.abs(n)>999999999)fail('明細の金額が上限を超えています。');return n;
};
const description=v=>norm(v).replace(/\s+/g,' ').slice(0,300);
function row(day,change,balance,memo){
 if(!date(day)||!Number.isSafeInteger(change)||!change||!Number.isSafeInteger(balance))fail('取引日・増減額・残高が不正です。');
 return {date:day,kind:change>0?'income':'expense',amount:Math.abs(change),balance,memo:description(memo)||'摘要なし'};
}
const signed=r=>r.kind==='income'?r.amount:-r.amount;
function finish(source,rows,expected){
 if(!rows.length||rows.length>2000)fail('対象明細は1〜2,000件で指定してください。');
 const consistent=a=>a.every((r,i)=>!i||r.date>=a[i-1].date&&a[i-1].balance+signed(r)===r.balance);
 if(!consistent(rows)){const rev=[...rows].reverse();if(!consistent(rev))fail('日付順・取引後残高の連続性が一致しません。原本を確認してください。');rows=rev;}
 if(expected!==undefined&&expected!==rows.length)fail('明細件数が一致しません。');
 const income=rows.reduce((n,r)=>n+(r.kind==='income'?r.amount:0),0),expense=rows.reduce((n,r)=>n+(r.kind==='expense'?r.amount:0),0);
 return {source,rows,opening:rows[0].balance-signed(rows[0]),closing:rows.at(-1).balance,income,expense,first:rows[0].date,last:rows.at(-1).date};
}
function yucho(text){
 const rows=I.csv(text),head=['取引日','入出金明細ID','受入金額(円)','払出金額(円)','詳細1','詳細2','現在(貸付)高'];
 const h=rows.findIndex(r=>head.every((x,i)=>norm(r[i])===x));
 if(h<0||h>20||!rows.slice(0,h).some(r=>norm(r[0])==='お客さま口座情報'))fail('ゆうちょ公式CSVの見出しが見つかりません。');
 const count=rows.slice(0,h).map(r=>norm(r[0]).match(/^明細件数:\s*(\d+)$/)).find(Boolean);
 if(!count)fail('ゆうちょ公式CSVの明細件数が見つかりません。');
 const ids=new Set(),records=rows.slice(h+1).map((r,i)=>{
  try{
   if(r.length<7||r.slice(7).some(x=>norm(x)))fail('列数が一致しません。');
   const stamp=norm(r[0]),id=norm(r[1]),inc=integer(r[2],true),out=integer(r[3],true);
   if(!/^\d{8}$/.test(stamp)||!/^\d{1,40}$/.test(id)||ids.has(id)||((inc>0)===(out>0)))fail('日付・取引識別番号・入出金区分が不正です。');
   ids.add(id);
   return row(stamp.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'),inc-out,integer(r[6],false,true),[r[4],r[5]].map(description).filter(Boolean).join(' ／ '));
  }catch(e){fail('ゆうちょ明細 '+(i+1)+'件目：'+e.message)}
 });
 return finish('yucho',records,Number(count[1]));
}
// PDFBox supplies text glyphs in normalized A4 coordinates, only in memory.
// Group by fixed columns and date-row baselines; do not parse header account data.
function resona(pages){
 if(!Array.isArray(pages)||!pages.length||pages.length>60)fail('りそなPDFのページ数が不正です。');
 const records=[];
 function lines(glyphs){
  const arr=[];
  for(const g of [...glyphs].sort((a,b)=>a[1]-b[1]||a[0]-b[0])){
   let l=arr.at(-1);if(!l||Math.abs(l.y-g[1])>3){l={y:g[1],gs:[]};arr.push(l)}l.gs.push(g);
  }
  return arr.map(l=>({y:l.y,t:description(l.gs.sort((a,b)=>a[0]-b[0]).map(g=>g[2]).join(''))}));
 }
 let header=false,summaryIncome=null,summaryExpense=null;
 for(const [p,all] of pages.entries()){
  if(!Array.isArray(all)||all.length>18000||all.some(g=>!Array.isArray(g)||g.length!==3||!Number.isFinite(g[0])||!Number.isFinite(g[1])||typeof g[2]!=='string'||g[2].length>16))fail('PDFの文字情報が不正です。');
  const col=(min,max,lo=0,hi=841)=>lines(all.filter(g=>g[0]>=min&&g[0]<max&&g[1]>=lo&&g[1]<hi));
  if(p===0){
   const h=col(35,100,470,505).find(l=>l.t==='日付');
   header=!!h&&col(240,320,470,505).some(l=>l.t==='入出金')&&col(360,445,470,505).some(l=>l.t==='残高')&&col(180,420,100,150).some(l=>l.t==='入出金明細');
   if(!header)fail('りそなマイゲートの確認済みPDF形式ではありません。');
   const totals=col(240,350,405,465).map(l=>l.t).filter(t=>/^[+\-−](?:\d+|\d{1,3}(?:,\d{3})+)円$/.test(t));
   const inc=totals.filter(t=>t.startsWith('+')),out=totals.filter(t=>/^[\-−]/.test(t));
   if(inc.length===1&&out.length===1){summaryIncome=integer(inc[0],false,true);summaryExpense=-integer(out[0],false,true);}
  }
  const minY=p===0?505:20,dates=col(35,103,minY,810),amounts=col(240,345,minY,810),balances=col(350,450,minY,810);
  const isDay=l=>/^\d{4}\.\d{2}\.\d{2}$/.test(l.t);
  const days=dates.filter(isDay);
  const moneyLine=l=>/^[+\-−]?(?:\d+|\d{1,3}(?:,\d{3})+)円$/.test(l.t);
  // Reject partial or unmatched transaction rows rather than omit them.
  const aa=amounts.filter(l=>moneyLine(l)&&/^[+\-−]/.test(l.t)),bb=balances.filter(moneyLine);
  if(!days.length||days.length!==aa.length||days.length!==bb.length)fail('PDFの取引日・金額・残高の件数が一致しません。');
  for(const d of days){
   const a=aa.filter(l=>Math.abs(l.y-d.y)<8),b=bb.filter(l=>Math.abs(l.y-d.y)<8);
   if(a.length!==1||b.length!==1)fail('PDFの金額と日付の対応を確定できません。');
   const memo=col(103,240,d.y-20,d.y+20).map(l=>l.t).join(' ');
   records.push(row(d.t.replaceAll('.','-'),integer(a[0].t,false,true),integer(b[0].t,false,true),memo));
  }
 }
 const result=finish('resona',records);
 return {...result,summaryIncome,summaryExpense,summaryMatches:summaryIncome===null||summaryExpense===null?null:summaryIncome===result.income&&summaryExpense===result.expense};
}
function compare(result,state,accountId){
 const bank=(state.bankEntries||[]).filter(r=>r.accountId===accountId),cash=state.entries||[],paypay=state.paypayTransactions||[];
 return result.rows.map(r=>{
  const same=bank.filter(x=>x.date===r.date&&x.kind===r.kind&&x.amount===r.amount);
  const exact=same.filter(x=>(x.passbookBalance??x.balance)===r.balance);
  const related=cash.some(x=>x.date===r.date&&x.amount===r.amount)||paypay.some(x=>x.date===r.date&&(x.inc===r.amount||x.out===r.amount))||(state.bankEntries||[]).some(x=>x.accountId!==accountId&&x.date===r.date&&x.amount===r.amount);
  return {...r,status:!accountId?'口座未選択':exact.length===1&&same.length===1?'登録済み候補':same.length?'重複候補':related?'関連取引候補':'未照合',matchCount:same.length};
 });
}
return {yucho,resona,compare};
});
