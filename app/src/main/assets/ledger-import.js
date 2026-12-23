/* Official statement ingestion: local CSV decoding, preview and PayPay normalization. */
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./ledger-paypay.js'):root.LedgerPayPay);if(typeof module==='object'&&module.exports)module.exports=api;else root.LedgerImport=api})(globalThis,PayPay=>{
'use strict';
const fail=m=>{throw Error(m)};
const headers=['取引日','出金金額（円）','入金金額（円）','取引内容','取引先','取引方法','取引番号'];
const MAX_ROWS=30001,MAX_BYTES=5*1024*1024;
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=999999999;
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const time=s=>typeof s==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(s);
const str=(s,n)=>typeof s==='string'&&s.length<=n;
const types=new Set(['支払い','チャージ','ポイント、残高の獲得','返金']);
const idPattern=/^[0-9a-f]{64}$/;
function csv(text){
 if(typeof text!=='string'||new TextEncoder().encode(text).length>MAX_BYTES)fail('CSVの容量が上限を超えています。');
 text=text.replace(/^\uFEFF/,'');
 if(/^\s*%PDF-/.test(text.slice(0,1024)))fail('公式取引CSVを選択してください。');
 if(text.includes('\uFFFD')||text.includes('\0'))fail('文字コード不正、またはCSV以外のファイルです。');
 const rows=[];let row=[],field='',quoted=false,closed=false;
 const fieldEnd=()=>{if(field.length>4096||row.length>=80)fail('CSVの列または項目が大きすぎます。');row.push(field);field='';closed=false};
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
async function parse(text,cryptoApi=globalThis.crypto,existing=[]){
 const rows=csv(text);if(rows.length>20001)fail('PayPayの取引明細が多すぎます。');if(rows.length<2)fail('PayPayの取引明細がありません。');
 const cols=rows.shift();if(new Set(cols).size!==cols.length||headers.some(h=>!cols.includes(h)))fail('PayPay公式CSVの項目が見つかりません。');
 const ix=Object.fromEntries(cols.map((x,i)=>[x,i]));if(!cryptoApi?.subtle)fail('安全な取引番号の照合が利用できません。');
 if(!PayPay.valid(existing))fail("既存PayPay明細が不正です。");
 const entries=[],groups=new Map(),old=new Map(existing.map(x=>[x.id,x]));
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
   
   const group=groups.get(id)||[];
   if(!group.some(prev=>same(prev,v)))group.push(v);
   groups.set(id,group);
  }catch(e){fail('CSV '+(i+2)+'行目：'+e.message)}
 }
 // A previously verified real CSV uses the same transaction number for a payment and its points award.
 // Retain the historical payment hash and use the exact previously adopted related-event hash.
 const isReward=r=>r?.type==='ポイント、残高の獲得';
 const t=r=>Date.parse(r.date+'T'+r.time+'+09:00');
 const related=(payment,reward)=>payment?.type==='支払い'&&isReward(reward)&&!!payment.merchant&&payment.date===reward.date&&payment.merchant===reward.merchant&&Math.abs(t(payment)-t(reward))<=60000&&reward.pointsIn===reward.inc&&reward.balanceIn===0&&reward.out===0;
 async function derived(reward){
  const bytes=new TextEncoder().encode('paypay:related-event:v1:'+reward.id+'|'+reward.type+'|'+reward.date+'T'+reward.time);
  const id=Array.from(new Uint8Array(await cryptoApi.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  return {...reward,id};
 }
 for(const [id,group] of groups){
  if(group.length===1){
   let r=group[0];
   if(isReward(r)){
    const alternate=await derived(r),legacy=old.get(id),previous=old.get(alternate.id);
    if(previous){if(!same(previous,alternate))fail('登録済みポイント獲得と内容が異なります。');r=alternate;}
    else if(related(legacy,r))r=alternate;
    else if(legacy&&!same(legacy,r))fail('同じ取引番号の内容が異なります。');
   }
   entries.push(r);continue;
  }
  const payment=group.find(x=>x.type==='支払い'),reward=group.find(isReward);
  if(group.length!==2||!related(payment,reward))fail('同じ取引番号の内容が異なります。個別確認が必要です。');
  const previous=old.get(id);
  if(previous&&!same(previous,payment))fail('登録済み支払いと内容が異なります。');
  const special=await derived(reward),priorReward=old.get(special.id);
  if(priorReward&&!same(priorReward,special))fail('登録済みポイント獲得と内容が異なります。');
  entries.push(payment,special);
 }
 if(!PayPay.valid(entries))fail('同じ取引番号の明細が一意に定まりません。');
 return entries.sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
}
const same=(a,b)=>['id','date','time','type','out','inc','merchant','method','balanceIn','pointsIn','balanceOut','pointsOut'].every(k=>a[k]===b[k]);
function validRow(v){return PayPay.valid([v])}
function decode(bytes){
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX_BYTES)fail('CSVの容量が不正です（最大5MB）。');
 if(bytes[0]===0xff&&bytes[1]===0xfe||bytes[0]===0xfe&&bytes[1]===0xff)fail('UTF-16のCSVは未対応です。UTF-8かShift_JISで保存してください。');
 for(const encoding of ['utf-8','shift_jis']){
  let text;try{text=new TextDecoder(encoding,{fatal:true}).decode(bytes)}catch{continue}
  if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text))fail('CSV以外のデータが含まれています。');
  return {text,encoding};
 }
 fail('CSVの文字コードを判定できません。');
}
function decodeBase64(data){if(typeof data!=='string'||data.length>Math.ceil(MAX_BYTES/3)*4)fail('CSVの容量が上限を超えています。');return decode(Uint8Array.from(atob(data),c=>c.charCodeAt(0)))}
async function packet(text,cryptoApi=globalThis.crypto,existing=[]){
 const records=await parse(text,cryptoApi,existing);
 if(records.length>2000)fail('一度に登録できる明細は2,000件までです。公式CSVの対象期間を分けてください。');
 // Sorted normalized values only. Original CSV, unmasked transaction IDs and user name are never persisted.
 const rows=records.map(record=>({id:record.id,type:'paypay',record}));
 const ordered=[...rows].sort((a,b)=>a.id.localeCompare(b.id));
 const hash=Array.from(new Uint8Array(await cryptoApi.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(ordered)))),b=>b.toString(16).padStart(2,'0')).join('');
 return {schema:'neko-money-delta-v1',batchId:'paypay_csv_'+hash,rows};
}
// Combine PayPay files before normalizing IDs, including related payment/reward
// events that might be split between files. Do not silently omit invalid inputs.
function combineCsv(texts){
 if(!Array.isArray(texts)||!texts.length||texts.length>10)fail('CSVは1〜10ファイルを選択してください。');
 const parts=texts.map(csv),header=parts[0][0];
 if(!header||!headers.every(h=>header.includes(h))||new Set(header).size!==header.length)fail('PayPay公式CSVの見出しが不正です。');
 const body=[];
 for(const rows of parts){
  const cols=rows[0];
  if(!cols||rows.length<2||cols.length!==header.length||new Set(cols).size!==cols.length||header.some(h=>!cols.includes(h)))fail('CSV間で見出しが一致しません。');
  const order=header.map(h=>cols.indexOf(h));
  for(const r of rows.slice(1)){if(r.length!==cols.length)fail('CSVの列数が一致しません。');body.push(order.map(i=>r[i]));}
 }
 const escape=x=>'"'+String(x).replaceAll('"','""')+'"';
 return [header,...body].map(r=>r.map(escape).join(',')).join('\n');
}
return {parse,csv,decode,decodeBase64,packet,combineCsv};

});
