/* Private notification ingestion. No raw message persistence, network, or UI actions. */
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./ledger-paypay.js'):root.LedgerPayPay);if(typeof module==='object'&&module.exports)module.exports=api;else root.LedgerNotifications=api})(globalThis,PayPay=>{
'use strict';
const LIMIT=20000,hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v),
 services=new Set(['PayPay','Amazon','Paidy','Uber Eats','メルペイ','楽天ペイ','d払い','Google Play','Yahoo!ショッピング','その他']),
 origins=new Set(['PayPay','Amazon','Paidy','Uber Eats','メルカリ（メルペイ）','楽天ペイ','d払い','Google Play','Gmail（領収・注文通知のみ）','Yahoo!メール（領収・注文通知のみ）','領収・注文メール（手動）']),
 events=new Set(['支払い','注文','返金','チャージ','ポイント','請求・支払予定','要確認']),
 dispositions=new Set(['reference','posted','existing','conflict']),
 money=v=>v===null||Number.isSafeInteger(v)&&v>0&&v<=999999999,
 validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,
 validTime=v=>typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(v);
const safeText=v=>typeof v==='string'&&v.length>0&&v.length<=160&&v===v.trim()&&!/[\x00-\x1f\x7f@＠]|https?:\/\/|www\.|[0-9]{8,}|認証|パスワード|住所|電話番号|口座番号|カード番号/i.test(v);
const orderId=v=>typeof v==='string'&&/^\d{3}-\d{7}-\d{7}$/.test(v);
const detailKeys=['date','dateBasis','productName','merchant','category','categoryBasis','paypayHash','amazonOrderId','time','method'];
const validDetails=d=>d===undefined||d&&typeof d==='object'&&!Array.isArray(d)&&Object.keys(d).every(k=>detailKeys.includes(k))&&
 (d.date===undefined?d.dateBasis===undefined:validDate(d.date)&&['注文日','取引日','返金日'].includes(d.dateBasis))&&
 ['productName','merchant'].every(k=>d[k]===undefined||safeText(d[k]))&&
 (d.paypayHash===undefined||hash(d.paypayHash))&&(d.amazonOrderId===undefined||orderId(d.amazonOrderId))&&(d.time===undefined||validTime(d.time))&&(d.method===undefined||['PayPay残高','PayPayポイント'].includes(d.method))&&
 (d.category===undefined?d.categoryBasis===undefined:safeText(d.category)&&['登録済み商品','品名ルール'].includes(d.categoryBasis));
const RULES=[
 ['ジュース',/ジュース|炭酸飲料|コーラ|サイダー|緑茶|ウーロン茶|ミネラルウォーター|缶コーヒー/],
 ['食料品',/弁当|おにぎり|食パン|牛乳|ヨーグルト|卵|惣菜|ハンバーガー|ラーメン|米飯/],
 ['交通費',/乗車券|交通定期券|特急券|運賃/],
 ['日用品',/洗剤|歯ブラシ|歯磨き粉|トイレットペーパー|ティッシュ|シャンプー/],
 ['医療費',/診療費|処方薬|調剤料/],
 ['衣服',/シャツ|ズボン|靴下|ジャケット/],
 ['書籍',/参考書|問題集|単行本|電子書籍|辞典/],
 ['趣味',/鉄道模型|Nゲージ|プラモデル/],
 ['通信費',/携帯電話料金|通信料金|インターネット利用料/],
 ['水道光熱費',/電気料金|ガス料金|水道料金/],
 ['家賃',/家賃|賃貸住宅賃料/]
];
function inferCategory(s,productName){
 if(!safeText(productName))return {};
 const allowed=new Set(s.categories?.expense||RULES.map(r=>r[0]));
 const normalize=v=>String(v||'').normalize('NFKC').replace(/\s+/g,' ').trim();
 const name=normalize(productName),past=new Set((s.entries||[]).filter(e=>e.kind==='expense'&&allowed.has(e.category)&&e.category!=='その他'&&[e.memo,...(e.items||[]).map(i=>i.name)].some(x=>normalize(x)===name)).map(e=>e.category));
 if(past.size===1)return {category:[...past][0],categoryBasis:'登録済み商品'};
 if(past.size>1)return {};
 const matches=RULES.filter(([c,re])=>allowed.has(c)&&re.test(name));
 return matches.length===1?{category:matches[0][0],categoryBasis:'品名ルール'}:{};
}
function classify(s,r){
 const d=r.details||{},result={};
 if(validDate(d.date)&&['注文日','取引日','返金日'].includes(d.dateBasis)&&d.date<=receiptDate(r.receivedAt))Object.assign(result,{date:d.date,dateBasis:d.dateBasis});
 if(safeText(d.productName))result.productName=d.productName;
 if(safeText(d.merchant))result.merchant=d.merchant;
 if(r.service==='PayPay'&&r.event==='支払い'&&hash(d.paypayHash))result.paypayHash=d.paypayHash;
 if(r.service==='Amazon'&&r.event==='注文'&&orderId(d.amazonOrderId))result.amazonOrderId=d.amazonOrderId;
 if(['支払い','注文'].includes(r.event))Object.assign(result,inferCategory(s,result.productName));
 return result;
}
function displayDate(r){return r.details?.date||receiptDate(r.receivedAt)}
function dateBasis(r){return r.details?.dateBasis||'通知受信日'}
function displayMemo(r,format){const d=r.details||{};return [r.event,d.productName||'商品名未確認',d.merchant?'【'+d.merchant+'】':'','金額：'+(r.amount===null?'未確認':format(r.amount)),'科目：'+(d.category?d.category+'（自動判定）':'未確認')].filter(Boolean).join(' ／ ')}
const validBase=r=>r&&hash(r.id)&&services.has(r.service)&&origins.has(r.origin)&&events.has(r.event)&&money(r.amount)
 &&Number.isSafeInteger(r.receivedAt)&&r.receivedAt>=946684800000&&r.receivedAt<=4102444800000;
function validRecords(rows){return rows===undefined||Array.isArray(rows)&&rows.length<=LIMIT&&rows.every(r=>validBase(r)&&dispositions.has(r.disposition)&&(r.transactionHash===undefined||hash(r.transactionHash))&&validDetails(r.details)&&(!r.details?.paypayHash||r.service==='PayPay'&&r.event==='支払い'&&(!r.transactionHash||r.transactionHash===r.details.paypayHash))&&(!r.details?.amazonOrderId||r.service==='Amazon'&&r.event==='注文')&&Object.keys(r).every(k=>['id','service','origin','event','amount','receivedAt','disposition','transactionHash','details'].includes(k)))&&new Set(rows.map(r=>r.id)).size===rows.length}
function receiptDate(t){return new Date(t+9*3600000).toISOString().slice(0,10)}
function dateDiff(a,b){return Math.abs(Date.parse(a)-Date.parse(b))}
function proofRow(r){
 const p=r.proof;
 if(r.service!=='PayPay'||r.origin!=='PayPay'||r.event!=='支払い'||!r.amount||!p||!hash(p.id)||!validDate(p.date)||!validTime(p.time)||dateDiff(p.date,receiptDate(r.receivedAt))>86400000||
 typeof p.merchant!=='string'||!p.merchant.trim()||p.merchant.length>160||/[\r\n\t]/.test(p.merchant)||!['PayPay残高','PayPayポイント'].includes(p.method))return null;
 // Explicit JST transaction time; avoid stale or future receipts even if delayed.
 const tx=Date.parse(p.date+'T'+p.time+'+09:00');
 if(tx>r.receivedAt+5*60000||r.receivedAt-tx>86400000)return null;
 const row={id:p.id,date:p.date,time:p.time,type:'支払い',out:r.amount,inc:0,merchant:p.merchant,method:p.method,
  balanceIn:0,pointsIn:0,balanceOut:p.method==='PayPay残高'?r.amount:0,pointsOut:p.method==='PayPayポイント'?r.amount:0};
 return PayPay.valid([row])?row:null;
}
function related(s,r){
 // An existing real payment with the same amount near this date may be another
 // representation of the same transaction. Leave it untouched rather than count twice.
 const near=(date)=>validDate(date)&&dateDiff(date,r.date)<=86400000;
 return (s.entries||[]).some(e=>e.kind==='expense'&&e.amount===r.out&&near(e.date))||
 (s.bankEntries||[]).some(e=>e.kind==='expense'&&e.amount===r.out&&near(e.date));
}
function plan(s,rows){
 if(!validRecords(s.notificationRecords)||!PayPay.valid(s.paypayTransactions)||!Array.isArray(rows)||rows.length>500)throw Error('通知データ形式が不正です。');
 const records=[...(s.notificationRecords||[])],seen=new Set(records.map(r=>r.id)),pp=[...(s.paypayTransactions||[])],ids=[],byId=new Map(pp.map(r=>[r.id,r]));let added=0,posted=0,held=0;
 for(const r of rows){
  if(!validBase(r))throw Error('通知データ形式が不正です。');
  if(seen.has(r.id)){ids.push(r.id);continue;}
  if(records.length>=LIMIT)break;
  let disposition='reference',transactionHash;
  const details=classify(s,r);
  const proof=proofRow(r);
  if(proof){
   if(details.productName)proof.productName=details.productName;
   Object.assign(details,{date:proof.date,dateBasis:'取引日',time:proof.time,method:proof.method,paypayHash:proof.id});
   if(safeText(proof.merchant))details.merchant=proof.merchant;
  }
  if(proof){
   transactionHash=proof.id;
   const previous=byId.get(proof.id);
   if(previous)disposition=PayPay.same(previous,proof)&&(!previous.productName||!proof.productName||previous.productName===proof.productName)?'existing':'conflict';
   else if(pp.length>=LIMIT||related({...s,paypayTransactions:pp},proof)){disposition='conflict';}
   else{pp.push(proof);byId.set(proof.id,proof);posted++;disposition='posted';}
  }
  if(disposition==='reference'||disposition==='conflict')held++;
  records.push({id:r.id,service:r.service,event:r.event,origin:r.origin,amount:r.amount,receivedAt:r.receivedAt,disposition,...(Object.keys(details).length?{details}:{}),...(transactionHash?{transactionHash}:{})});seen.add(r.id);ids.push(r.id);added++;
 }
 return {next:added?{...s,notificationRecords:records,...(posted?{paypayTransactions:pp}:{})}:s,ids,added,posted,held,remaining:rows.length-ids.length};
}
// Stage 4: read-only, repeatable reconciliation against current authoritative
// records. No accounting entries, edits, deletion, or revision increments.
const norm=v=>String(v||'').normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();
const shop=v=>norm(PayPay.storeName(v));
const tuple=(service,date,amount,merchant,product)=>JSON.stringify([service,date,amount,shop(merchant),norm(product)]);
function sameKnown(a,b,normal=norm){return !a||!b||normal(a)===normal(b)}
function identity(r){
 const d=r.details||{};
 if(r.service==='PayPay'&&r.event==='支払い'&&(r.transactionHash||d.paypayHash))return 'paypay:'+(r.transactionHash||d.paypayHash);
 if(r.service==='Amazon'&&r.event==='注文'&&d.amazonOrderId)return 'order:'+d.amazonOrderId;
 return '';
}
function compatible(r,p){
 const a=r.details||{},b=p.details||{};
 return r.event===p.event&&r.amount!==null&&r.amount===p.amount&&sameKnown(a.date,b.date)&&sameKnown(a.merchant,b.merchant,shop)&&sameKnown(a.productName,b.productName)&&sameKnown(a.time,b.time)&&sameKnown(a.method,b.method);
}
function exactPayPay(r,p){
 const d=r.details||{};
 if(!p||p.type!=='支払い'||r.amount===null||p.out!==r.amount)return false;
 if(!sameKnown(d.date,p.date)||(d.merchant&&shop(d.merchant)!==shop(p.merchant))||!sameKnown(d.productName,p.productName)||!sameKnown(d.time,p.time)||!sameKnown(d.method,p.method))return false;
 // Legacy conflict records did not retain complete proof fields; do not hide them.
 if(r.disposition==='conflict'&&(!d.time||!d.method||!d.date||!d.merchant))return false;
 if(d.method&&(p.balanceOut!==(d.method==='PayPay残高'?r.amount:0)||p.pointsOut!==(d.method==='PayPayポイント'?r.amount:0)))return false;
 return true;
}
function reconcile(s){
 const rs=s.notificationRecords||[],matched=new Map(),duplicates=new Map(),ambiguous=new Set(),pending=new Set(),identities=new Map(),candidates=new Map(),claims=new Map(),keys=new Map();
 const pp=new Map((s.paypayTransactions||[]).map(r=>[r.id,r])),orders=new Map((s.orders||[]).map(r=>[r.id,r]));
 function candidate(key,ref){if(!keys.has(key))keys.set(key,new Set());keys.get(key).add(ref)}
 // Fully specified existing payment; no guessing from amount/day alone.
 for(const e of s.entries||[]){
  if(e.kind!=='expense'||!e.payment||e.walletMode==='cash-charge'||e.transfer||['現金振替','口座間振替'].includes(e.category)||!e.store||!e.amount)continue;
  const product=e.items?.length===1?e.items[0].name:e.items?.length?null:e.memo;
  if(!safeText(product)||!safeText(e.store))continue;
  candidate(tuple(e.payment,e.date,e.amount,e.store,product),'entry:'+e.id);
 }
 for(const p of pp.values())if(p.type==='支払い'&&safeText(p.merchant)&&safeText(p.productName))candidate(tuple('PayPay',p.date,p.out,p.merchant,p.productName),'paypay:'+p.id);
 for(const r of rs){
  const d=r.details||{},id=identity(r);
  if(id){
   if(!identities.has(id))identities.set(id,[]);identities.get(id).push(r);
   if(id.startsWith('paypay:')){
    const p=pp.get(id.slice(7));
    if(p){if(exactPayPay(r,p))matched.set(r.id,id);else ambiguous.add(r.id);}else if(r.disposition==='conflict')ambiguous.add(r.id);
   }else{
    const o=orders.get(id.slice(6));
    if(o){if(!o.conflict&&o.sources?.includes('amazon')&&r.amount!==null&&o.amount===r.amount&&validDate(o.date)&&sameKnown(d.date,o.date))matched.set(r.id,id);else ambiguous.add(r.id);}
   }
   // An explicit but unmatched identifier must not be rebound to another
   // transaction by similar text. Distinct identifiers are distinct records.
   continue;
  }
  if(r.disposition==='conflict'){ambiguous.add(r.id);continue}
  if(r.event!=='支払い'||!d.date||d.dateBasis!=='取引日'||!r.amount||!d.merchant||!d.productName)continue;
  const refs=keys.get(tuple(r.service,d.date,r.amount,d.merchant,d.productName));
  if(refs?.size===1){const ref=[...refs][0];candidates.set(r.id,ref);if(!claims.has(ref))claims.set(ref,[]);claims.get(ref).push(r.id)}
  else if(refs?.size>1)ambiguous.add(r.id);
 }
 // A single unidentified reference must have an exclusive, unclaimed existing
 // payment. Repeated indistinguishable purchases remain visible.
 const claimed=new Set(matched.values());
 for(const [id,ref] of candidates)if(claims.get(ref).length===1&&!claimed.has(ref))matched.set(id,ref);else ambiguous.add(id);
 // Only collapse duplicate *references* sharing the same explicit ID and
 // nonconflicting evidence. Keep originals in backup. No identity guessing.
 for(const [id,group] of identities){
  if(group.length<2)continue;
  if(group.some(r=>ambiguous.has(r.id))||group.some(r=>!compatible(r,group[0]))||['date','merchant','productName','time','method'].some(k=>new Set(group.map(r=>r.details?.[k]).filter(Boolean).map(k==='merchant'?shop:norm)).size>1)){
   for(const r of group)if(!matched.has(r.id))ambiguous.add(r.id);
   continue;
  }
  const known=group.find(r=>matched.has(r.id));
  if(known){
   for(const r of group)if(!matched.has(r.id))duplicates.set(r.id,known.id);
   continue;
  }
  const ranked=group.slice().sort((a,b)=>Object.keys(b.details||{}).length-Object.keys(a.details||{}).length||a.receivedAt-b.receivedAt||a.id.localeCompare(b.id));
  for(const r of ranked.slice(1))duplicates.set(r.id,ranked[0].id);
 }
 for(const r of rs)if(!matched.has(r.id)&&!duplicates.has(r.id)&&!ambiguous.has(r.id))pending.add(r.id);
 return {matched,duplicates,ambiguous,pending};
}
function visibleRecords(s,period,service){
 const result=reconcile(s);
 return (s.notificationRecords||[]).filter(r=>displayDate(r).startsWith(period)&&(!service||r.service===service)&&!result.matched.has(r.id)&&!result.duplicates.has(r.id)).map(r=>({...r,reconcileStatus:result.ambiguous.has(r.id)?'重複・相違の可能性／計上外':'通知参考／計上外'}));
}
return {validRecords,plan,receiptDate,visibleRecords,displayDate,dateBasis,displayMemo,inferCategory,reconcile};
});
