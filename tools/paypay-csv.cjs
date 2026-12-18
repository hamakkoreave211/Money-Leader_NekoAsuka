/* PayPay official CSV: local-only, no raw file retention, separate from cash balances. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.LedgerPayPay=api})(globalThis,()=>{
'use strict';
const fail=m=>{throw Error(m)};
const headers=['取引日','出金金額（円）','入金金額（円）','取引内容','取引先','取引方法','取引番号'];
const MAX_ROWS=20000,MAX_BYTES=5*1024*1024;
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=999999999;
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const time=s=>typeof s==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(s);
const str=(s,n)=>typeof s==='string'&&s.length<=n;
const types=new Set(['支払い','チャージ','ポイント、残高の獲得','返金']);
const idPattern=/^[0-9a-f]{64}$/;
function csv(text){
 if(typeof text!=='string'||new TextEncoder().encode(text).length>MAX_BYTES)fail('CSVの容量が上限を超えています。');
 text=text.replace(/^\uFEFF/,'');
 if(text.includes('\uFFFD')||text.includes('\0'))fail('UTF-8のCSVを選択してください。');
 const rows=[];let row=[],field='',quoted=false,closed=false;
 const fieldEnd=()=>{row.push(field);field='';closed=false};
 const rowEnd=()=>{fieldEnd();if(row.some(x=>x!==''))rows.push(row);row=[];if(rows.length>MAX_ROWS+1)fail('CSVの件数が上限を超えています。')};
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++}else{quoted=false;closed=true}}else field+=c;continue}
  if(c===','){fieldEnd();continue}
  if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;rowEnd();continue}
  if(closed)fail('CSVの引用符が不正です。');
  if(c==='"'){if(field!=='')fail('CSVの引用符が不正です。');quoted=true;continue}
  field+=c;
 }
 if(quoted)fail('CSVの引用符が閉じていません。');if(field!==''||row.length||closed)rowEnd();return rows;
}
function number(raw){
 const s=String(raw??'').trim().normalize('NFKC');
 if(s===''||s==='-')return 0;
 if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(s))fail('金額が不正です。');
 const v=Number(s.replaceAll(',',''));if(!money(v))fail('金額が上限を超えています。');return v;
}
function normalizedMethod(raw,type,out,inc){
 const m=raw.trim().normalize('NFKC');
 if(type==='チャージ'){
  if(/りそな銀行/.test(m))return {method:'りそな銀行',balanceIn:inc,pointsIn:0,balanceOut:0,pointsOut:0};
  if(/セブン銀行ATM/.test(m))return {method:'セブン銀行ATM',balanceIn:inc,pointsIn:0,balanceOut:0,pointsOut:0};
  return {method:m.replace(/\s*\*+\d+.*$/,'').slice(0,100)||'未確認',balanceIn:inc,pointsIn:0,balanceOut:0,pointsOut:0};
 }
 if(m==='PayPay残高')return {method:'PayPay残高',balanceIn:inc,pointsIn:0,balanceOut:out,pointsOut:0};
 if(m==='PayPayポイント')return {method:'PayPayポイント',balanceIn:0,pointsIn:inc,balanceOut:0,pointsOut:out};
 if(type==='支払い'){
  const match=[...m.matchAll(/PayPay(ポイント|残高)\s*\(([\d,]+)円\)/g)];
  if(match.length===2&&new Set(match.map(x=>x[1])).size===2){
   const values=Object.fromEntries(match.map(x=>[x[1],number(x[2])]));
   if(values['ポイント']+values['残高']===out)return {method:'残高・ポイント併用',balanceIn:0,pointsIn:0,balanceOut:values['残高'],pointsOut:values['ポイント']};
  }
 }
 // Other payment methods and unclear breakdowns remain unallocated.
 return {method:m.replace(/\s*\*+\d+.*$/,'').slice(0,100)||'未確認',balanceIn:0,pointsIn:0,balanceOut:0,pointsOut:0};
}
async function parse(text,cryptoApi=globalThis.crypto){
 const rows=csv(text);if(rows.length<2)fail('PayPayの取引明細がありません。');
 const cols=rows.shift();if(new Set(cols).size!==cols.length||headers.some(h=>!cols.includes(h)))fail('PayPay公式CSVの項目が見つかりません。');
 const ix=Object.fromEntries(cols.map((x,i)=>[x,i]));if(!cryptoApi?.subtle)fail('安全な取引番号の照合が利用できません。');
 const entries=[],seen=new Map();
 for(let i=0;i<rows.length;i++){
  try{
   const r=rows[i];if(r.length!==cols.length)fail('列数が一致しません。');
   const get=k=>r[ix[k]]??'';
   const stamp=get('取引日').trim().replaceAll('/','-').split(/\s+/);
   if(stamp.length!==2||!date(stamp[0])||!time(stamp[1]))fail('日付・時刻が不正です。');
   const type=get('取引内容').trim(),out=number(get('出金金額（円）')),inc=number(get('入金金額（円）'));
   if(!types.has(type)||(type==='支払い'?(out<=0||inc!==0):(inc<=0||out!==0)))fail('未対応の取引区分、または金額が不正です。');
   const transaction=get('取引番号').trim();if(!transaction||transaction.length>256)fail('取引番号が不正です。');
   const foreign=get('海外出金金額').trim();
   if(foreign&&foreign!=='-'&&foreign!=='0')fail('外貨取引は個別確認が必要です。');
   const bytes=new TextEncoder().encode('paypay:'+transaction);
   const id=Array.from(new Uint8Array(await cryptoApi.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
   const merchant=get('取引先').replace(/\s+/g,' ').trim().slice(0,160);
   const v={id,date:stamp[0],time:stamp[1],type,out,inc,merchant,...normalizedMethod(get('取引方法'),type,out,inc)};
   if(!validRow(v))fail('明細の形式が不正です。');
   if(seen.has(id)){if(!same(seen.get(id),v))fail('同じ取引番号の内容が異なります。');continue}
   seen.set(id,v);entries.push(v);
  }catch(e){fail('CSV '+(i+2)+'行目：'+e.message)}
 }
 return entries.sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
}
const same=(a,b)=>['id','date','time','type','out','inc','merchant','method','balanceIn','pointsIn','balanceOut','pointsOut'].every(k=>a[k]===b[k]);
function validRow(v){return require('../app/src/main/assets/ledger-paypay.js').valid([v])}
return {parse};
});
