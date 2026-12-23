/* Private notification ingestion. No raw message persistence, network, or UI actions. */
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./ledger-paypay.js'):root.LedgerPayPay,typeof module==='object'&&module.exports?require('./ledger-bank-import.js'):root.LedgerBankImport);if(typeof module==='object'&&module.exports)module.exports=api;else root.LedgerNotifications=api})(globalThis,(PayPay,Bank)=>{
'use strict';
const LIMIT=20000,GMAIL_API='Gmail API（取引メール）',YAHOO_SCREEN='Yahoo!メール（公式画面確認）',dateBases=['注文日','取引日','返金日','チャージ日','請求日','付与日'],hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v),
 purchaseServices=new Set(['楽天市場','Yahoo!ショッピング', 'Yahoo!フリマ', 'メルカリ', 'モノタロウ', '駿河屋', 'Joshin web', 'ABC-MART', 'ブックオフ', 'マクドナルド', 'セブンイレブン', 'ケンタッキーフライドチキン', 'ホビーセンターカトー（オンライン）', 'EVANGELION STORE', 'タグアーツ', '東豊精工']),
 deliveryServices=new Set(['ヤマト運輸','佐川急便','日本郵便']),
 services=new Set(['PayPay','Amazon','Paidy','Uber Eats','メルペイ','楽天ペイ','d払い','Google Play','au PAY','Suica','ICOCA','PASMO','WAON','nanaco','FamiPay','楽天Edy','QUICPay','iD',...purchaseServices,...deliveryServices,'りそなグループ','ゆうちょ銀行','その他']),
 origins=new Set(['PayPay','Amazon','Paidy','Uber Eats','メルカリ（メルペイ）','楽天ペイ','d払い','Google Play','Gmail（領収・注文通知のみ）','Gmail API（取引メール）','Yahoo!メール（領収・注文通知のみ）',YAHOO_SCREEN,'領収・注文メール（手動）','メルカリ（購入通知）','楽天ペイ（楽天Edy）','au PAY','Suica','ICOCA','PASMO','WAON','nanaco','FamiPay','Yahoo!ショッピング','Yahoo!フリマ','モノタロウ','駿河屋','Joshin web','ABC-MART','ブックオフ','マクドナルド','セブンイレブン','ケンタッキーフライドチキン','りそなグループアプリ','ゆうちょ通帳アプリ','その他のアプリ通知']),
 events=new Set(['支払い','注文','返金','チャージ','ポイント','請求・支払予定','要確認','代引き','入金','出金']),
 dispositions=new Set(['reference','posted','existing','conflict','wallet']),
 money=v=>v===null||Number.isSafeInteger(v)&&v>0&&v<=999999999,
 validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,
 validTime=v=>typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(v);
const safeText=v=>typeof v==='string'&&v.length>0&&v.length<=160&&v===v.trim()&&!/[\x00-\x1f\x7f@＠]|https?:\/\/|www\.|[0-9]{8,}|認証|パスワード|住所|電話番号|口座番号|カード番号/i.test(v);
const orderId=v=>typeof v==='string'&&/^\d{3}-\d{7}-\d{7}$/.test(v);
const walletMethods=Object.freeze({'メルペイ':'メルペイ残高','楽天ペイ':'楽天キャッシュ','d払い':'d払い残高','Google Play':'Google Play残高','au PAY':'au PAY残高'});
const walletOrigins=Object.freeze({'メルペイ':'メルカリ（メルペイ）','楽天ペイ':'楽天ペイ','d払い':'d払い','Google Play':'Google Play','au PAY':'au PAY'});
const validBalance=v=>Number.isSafeInteger(v)&&v>=0&&v<=999999999;
const sourcePackage=v=>typeof v==='string'&&v.length<=200&&/^[A-Za-z][A-Za-z0-9_]*(?:[.][A-Za-z][A-Za-z0-9_]*)+$/.test(v);
const banks=Object.freeze({'りそなグループ':{origin:'りそなグループアプリ',pkg:'jp.co.resona_gr.ss.SmartApp'},'ゆうちょ銀行':{origin:'ゆうちょ通帳アプリ',pkg:'jp.japanpost.jp_bank.bankbookapp'}});
const bankReference=r=>Object.hasOwn(banks,r.service)||Object.values(banks).some(b=>b.origin===r.origin);
const validBankReference=r=>{
 if(!bankReference(r))return true;
 const b=Object.hasOwn(banks,r.service)?banks[r.service]:null,d=r.details;
 return !!b&&r.origin===b.origin&&['入金','出金','要確認'].includes(r.event)&&(r.event!=='要確認'||r.amount===null)&&
 !!d&&d.sourcePackage===b.pkg&&Object.keys(d).every(k=>['sourcePackage','date','dateBasis'].includes(k))&&
 (d.date===undefined?d.dateBasis===undefined:validDate(d.date)&&d.dateBasis==='取引日'&&r.event!=='要確認'&&(r.disposition===undefined||d.date<=receiptDate(r.receivedAt)))&&
 !Object.hasOwn(r,'proof')&&!Object.hasOwn(r,'transactionHash')&&(r.disposition===undefined||r.disposition==='reference')&&
 Object.keys(r).every(k=>['id','service','origin','event','amount','receivedAt','disposition','details'].includes(k));
};
const detailKeys=['sourcePackage','date','dateBasis','productName','merchant','category','categoryBasis','paypayHash','amazonOrderId','purchaseHash','gmailReceiptHash','channelReceiptHash','time','method','walletHash','walletAfter','deliveryCarrier','shippingFee','codFee','trackingHash','codOrder','shippingOverride'];
const referenceEvents=new Set(['支払い','注文','返金','チャージ','請求・支払予定']),payPayReferenceEvents=new Set(['支払い','返金','チャージ']);
const mailOrigins=new Set([GMAIL_API,'Gmail（領収・注文通知のみ）','Yahoo!メール（領収・注文通知のみ）']);
const shippingOverrideValid=v=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>['carrier','fee','codFee'].includes(k))&&Object.hasOwn(v,'carrier')&&Object.hasOwn(v,'fee')&&(v.carrier===null||safeText(v.carrier)&&v.carrier.length<=60)&&(v.fee===null||validBalance(v.fee))&&(v.codFee===undefined||v.codFee===null||validBalance(v.codFee));
const validDetails=d=>d===undefined||d&&typeof d==='object'&&!Array.isArray(d)&&Object.keys(d).every(k=>detailKeys.includes(k))&&
 (d.sourcePackage===undefined||sourcePackage(d.sourcePackage))&&
 (d.date===undefined?d.dateBasis===undefined:validDate(d.date)&&dateBases.includes(d.dateBasis))&&
 ['productName','merchant'].every(k=>d[k]===undefined||safeText(d[k]))&&
 (d.paypayHash===undefined||hash(d.paypayHash))&&(d.amazonOrderId===undefined||orderId(d.amazonOrderId))&&(d.purchaseHash===undefined||hash(d.purchaseHash))&&(d.gmailReceiptHash===undefined||hash(d.gmailReceiptHash))&&(d.channelReceiptHash===undefined||hash(d.channelReceiptHash))&&(d.time===undefined||validTime(d.time))&&(d.method===undefined||['PayPay残高','PayPayポイント',...Object.values(walletMethods)].includes(d.method))&&(d.walletHash===undefined||hash(d.walletHash))&&(d.walletAfter===undefined||validBalance(d.walletAfter))&&
 (d.deliveryCarrier===undefined||deliveryServices.has(d.deliveryCarrier))&&(d.shippingFee===undefined||validBalance(d.shippingFee))&&(d.codFee===undefined||validBalance(d.codFee))&&(d.trackingHash===undefined||deliveryServices.has(d.deliveryCarrier)&&hash(d.trackingHash))&&(d.codOrder===undefined||d.codOrder===true)&&(d.shippingOverride===undefined||shippingOverrideValid(d.shippingOverride))&&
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
 if(r.origin!==GMAIL_API&&sourcePackage(d.sourcePackage))result.sourcePackage=d.sourcePackage;
 if(r.origin==='その他のアプリ通知')return result;
 if(bankReference(r)){
  if(validDate(d.date)&&d.date<=receiptDate(r.receivedAt))Object.assign(result,{date:d.date,dateBasis:'取引日'});
  return result;
 }
 if(validDate(d.date)&&dateBases.includes(d.dateBasis)&&d.date<=receiptDate(r.receivedAt))Object.assign(result,{date:d.date,dateBasis:d.dateBasis});
 if(safeText(d.productName))result.productName=d.productName;
 if(safeText(d.merchant))result.merchant=d.merchant;
 if(r.service==='PayPay'&&payPayReferenceEvents.has(r.event)&&hash(d.paypayHash))result.paypayHash=d.paypayHash;
 if(r.service==='Amazon'&&r.event==='注文'&&orderId(d.amazonOrderId))result.amazonOrderId=d.amazonOrderId;
 if(purchaseServices.has(r.service)&&r.event==='注文'&&hash(d.purchaseHash))result.purchaseHash=d.purchaseHash;
 if(r.origin===GMAIL_API&&r.service!=='その他'&&hash(d.gmailReceiptHash))result.gmailReceiptHash=d.gmailReceiptHash;
 if(r.origin!==GMAIL_API&&r.origin!=='その他のアプリ通知'&&r.service!=='その他'&&referenceEvents.has(r.event)&&sourcePackage(d.sourcePackage)&&!r.proof&&hash(d.channelReceiptHash))result.channelReceiptHash=d.channelReceiptHash;
 if(mailOrigins.has(r.origin)&&r.service!=='その他'&&['支払い','注文','代引き'].includes(r.event)){
  if(deliveryServices.has(d.deliveryCarrier))result.deliveryCarrier=d.deliveryCarrier;
  if(validBalance(d.shippingFee))result.shippingFee=d.shippingFee;
  if(validBalance(d.codFee))result.codFee=d.codFee;
  if(result.deliveryCarrier&&hash(d.trackingHash))result.trackingHash=d.trackingHash;
  if(d.codOrder===true&&r.event!=='代引き')result.codOrder=true;
 }
 if(r.origin!==YAHOO_SCREEN&&['支払い','注文'].includes(r.event))Object.assign(result,inferCategory(s,result.productName));
 return result;
}
function displayDate(r){return r.details?.date||receiptDate(r.receivedAt)}
function dateBasis(r){return r.details?.dateBasis||'通知受信日'}
// Carrier-first evidence requires an exact carrier-scoped tracking hash, never date/amount resemblance.
function hasShipping(r){const d=r.details||{};return r.event==='代引き'||d.codOrder||!!d.deliveryCarrier||d.shippingFee!==undefined||d.codFee!==undefined||!!d.shippingOverride}
function shippingEvidence(s,r){
 const d=r.details||{};
 const override=d.shippingOverride;
 const matches=d.trackingHash?(s?.notificationRecords||[]).filter(x=>x.event==='代引き'&&x.details?.trackingHash===d.trackingHash&&x.details.deliveryCarrier===d.deliveryCarrier):[];
 const carrierValues=new Set(matches.map(x=>x.details.deliveryCarrier)),fees=new Set(matches.map(x=>x.details.shippingFee).filter(validBalance));
 const codFees=new Set(matches.map(x=>x.details.codFee).filter(validBalance));
 const codFee=codFees.size>1?null:codFees.size===1?[...codFees][0]:validBalance(d.codFee)?d.codFee:null;
 if(override)return {...override,codFee:Object.hasOwn(override,'codFee')?override.codFee:codFee,basis:'手動確認'};
 if(carrierValues.size>1||fees.size>1)return {carrier:null,fee:null,codFee,basis:'配送通知に相違あり'};
 const carrier=carrierValues.size===1?[...carrierValues][0]:d.deliveryCarrier||null;
 const fee=fees.size===1?[...fees][0]:validBalance(d.shippingFee)?d.shippingFee:null;
 return {carrier,fee,codFee,basis:matches.length||r.event==='代引き'?'配送通知':carrier||fee!==null?'購入明細・メール':'未確認'};
}
function shippingLabel(carrier,fee){return '送料【'+(carrier||'配送業者')+'】'+(carrier&&fee!==null?'':'（未確認）')}
function displayMemo(r,format,s){const d=r.details||{};
 if(bankReference(r))return [r.event,r.amount===null?'金額要確認':format(r.amount),'銀行明細との照合用（計上外）'].join(' ／ ');
 const shipping=hasShipping(r)?shippingEvidence(s,r):null;
 const extra=shipping?shippingLabel(shipping.carrier,shipping.fee)+(shipping.fee===null?'':'：'+format(shipping.fee))+'（'+shipping.basis+'）':'';
 const conflict=r.reconcileStatus==='重複・相違の可能性／計上外'?'相違・重複候補（集計外）':'';
 const cod=shipping&&(r.event==='代引き'||d.codOrder||d.codFee!==undefined||shipping.codFee!=null||Object.hasOwn(d.shippingOverride||{},'codFee'))?'代引き手数料'+(shipping.codFee==null?'（未確認）':'：'+format(shipping.codFee)):'';
 if(r.event==='代引き')return ['代引き代金：'+(r.amount===null?'未確認':format(r.amount)),'受取・支払未確認',extra,cod,conflict].filter(Boolean).join(' ／ ');
 if(r.origin==='その他のアプリ通知')return r.event+' ／ 金額：'+format(r.amount)+' ／ 通知元：'+d.sourcePackage+'（未確認）'+(conflict?' ／ '+conflict:'');
 return [r.event,d.productName||'商品名未確認',d.merchant?'【'+d.merchant+'】':'','金額：'+(r.amount===null?'未確認':format(r.amount)),'科目：'+(d.category?d.category+'（自動判定）':'未確認'),extra,cod,conflict].filter(Boolean).join(' ／ ')}
// Official-screen evidence is imported as a reference only, never a payment.
const validYahooScreen=r=>r.origin!==YAHOO_SCREEN||(
 purchaseServices.has(r.service)&&r.event==='注文'&&!Object.hasOwn(r,'proof')&&
 Object.keys(r.details||{}).every(k=>['date','dateBasis','purchaseHash','merchant','productName'].includes(k))&&
 validDetails(r.details)&&validDate(r.details?.date)&&r.details.dateBasis==='注文日'&&
 hash(r.details.purchaseHash)&&r.details.date<=receiptDate(r.receivedAt));
const validBase=r=>r&&hash(r.id)&&services.has(r.service)&&origins.has(r.origin)&&events.has(r.event)&&money(r.amount)&&(deliveryServices.has(r.service)===(r.event==='代引き'))&&(r.event!=='代引き'||mailOrigins.has(r.origin)&&r.details?.deliveryCarrier===r.service)
 &&(r.origin!=='その他のアプリ通知'||r.service==='その他'&&sourcePackage(r.details?.sourcePackage)&&r.amount!==null)&&(!['入金','出金'].includes(r.event)||r.origin==='その他のアプリ通知'||bankReference(r))
 &&Number.isSafeInteger(r.receivedAt)&&r.receivedAt>=946684800000&&r.receivedAt<=4102444800000&&validYahooScreen(r)&&validBankReference(r);
function validRecords(rows){return rows===undefined||Array.isArray(rows)&&rows.length<=LIMIT&&rows.every(r=>validBase(r)&&dispositions.has(r.disposition)&&(r.origin!=='その他のアプリ通知'||r.disposition==='reference'&&r.transactionHash===undefined&&Object.keys(r.details||{}).every(k=>k==='sourcePackage'))&&(![GMAIL_API,YAHOO_SCREEN].includes(r.origin)||r.disposition==='reference'&&r.transactionHash===undefined)&&(r.transactionHash===undefined||hash(r.transactionHash))&&validDetails(r.details)&&(r.event!=='代引き'||r.disposition==='reference'&&!r.transactionHash&&r.details?.deliveryCarrier===r.service)&&(!r.details?.shippingOverride||r.disposition==='reference'&&mailOrigins.has(r.origin))&&(!r.details?.gmailReceiptHash||r.origin===GMAIL_API&&r.disposition==='reference'&&r.service!=='その他')&&(!r.details?.channelReceiptHash||r.origin!==GMAIL_API&&r.origin!=='その他のアプリ通知'&&r.disposition==='reference'&&r.service!=='その他'&&referenceEvents.has(r.event)&&sourcePackage(r.details.sourcePackage)&&!r.transactionHash)&&(!r.details?.paypayHash||r.service==='PayPay'&&payPayReferenceEvents.has(r.event)&&(!r.transactionHash||r.transactionHash===r.details.paypayHash))&&(!(r.disposition==='wallet'||r.details?.walletHash)||validWalletRecord(r))&&(!r.details?.amazonOrderId||r.service==='Amazon'&&r.event==='注文')&&(!r.details?.purchaseHash||purchaseServices.has(r.service)&&r.event==='注文'&&r.disposition==='reference')&&Object.keys(r).every(k=>['id','service','origin','event','amount','receivedAt','disposition','transactionHash','details'].includes(k)))&&new Set(rows.map(r=>r.id)).size===rows.length}
// Date/amount/direction identify candidates, never a notification's identity
// or an exact bank account. Index both directions so one ledger movement
// cannot silently account for several similar notifications.
function bankReview(s){
 const accounts=new Map(),services=new Set(),index=new Map(),result=new Map(),claims=new Map(),blocked=new Set();
 const key=(service,date,kind,amount)=>JSON.stringify([service,date,kind,amount]);
 const dayKey=(service,date,kind)=>JSON.stringify([service,date,kind]);
 for(const a of s.bankAccounts||[]){
  const service=Bank.bankService(a.name);
  if(service){accounts.set(a.id,service);services.add(service)}
 }
 const physical=Bank.originalMovements(s.bankEntries||[]);
 for(const e of physical.conflicts){const service=accounts.get(e.accountId);if(service&&validDate(e.date))blocked.add(dayKey(service,e.date,e.kind))}
 for(const e of physical.rows){
  const service=accounts.get(e.accountId);
  if(!service||!validDate(e.date)||!['income','expense'].includes(e.kind)||!money(e.amount)||!e.amount)continue;
  const k=key(service,e.date,e.kind,e.amount),v=index.get(k)||{count:0,sourceCount:0,balanceSourceCount:0,conflictCount:0};
  v.count++;
  const balance=e.passbookBalance??e.balance;
  const sources=(e.documentEvidence||[]).filter(x=>['passbook','bankApp'].includes(x.source));
  const evidence=sources.filter(x=>x.date===e.date&&x.kind===e.kind&&x.amount===e.amount);
  if(sources.length!==evidence.length||Number.isSafeInteger(balance)&&evidence.some(x=>Number.isSafeInteger(x.balance)&&x.balance!==balance))v.conflictCount++;
  if(evidence.some(x=>x.balance===undefined||balance===undefined||x.balance===balance))v.sourceCount++;
  if(Number.isSafeInteger(balance)&&evidence.some(x=>x.balance===balance))v.balanceSourceCount++;
  index.set(k,v);
 }
 const incoming=[];
 for(const r of s.notificationRecords||[]){
  if(!bankReference(r)||!validBankReference(r)||!validBase(r))continue;
  const kind=r.event==='入金'?'income':'expense',days=!r.amount||!['入金','出金'].includes(r.event)?[]:
   (r.details.date?[0]:[-86400000,0,86400000]).map(offset=>new Date(Date.parse(displayDate(r))+offset).toISOString().slice(0,10));
  const keys=days.map(d=>key(r.service,d,kind,r.amount));
  for(const k of keys)claims.set(k,(claims.get(k)||0)+1);
  incoming.push({r,kind,days,keys});
 }
 for(const {r,kind,days,keys} of incoming){
  let count=0,sourceCount=0,balanceSourceCount=0,conflictCount=0,status,message,competing=0;
  for(const k of keys){
   const v=index.get(k);if(v){count+=v.count;sourceCount+=v.sourceCount;balanceSourceCount+=v.balanceSourceCount;conflictCount+=v.conflictCount;competing=Math.max(competing,(claims.get(k)||1)-1)}
  }
  if(!days.length){status='details-needed';message='入出金・金額要確認'}
  else if(!services.has(r.service)){status='no-account';message='対象口座未設定'}
  else if(days.some(d=>blocked.has(dayKey(r.service,d,kind)))){status='conflict';message='内訳分割の原本要確認'}
  else if(conflictCount){status='conflict';message='登録済み明細と原本資料に相違（要確認）'}
  else if(!count){status='missing';message='銀行明細に候補なし'}
  else if(count>1||competing){status='ambiguous';message='照合候補'+count+'件（要確認）'+(competing?' ／ 同一候補に複数通知':'')}
  else if(!r.details.date){status='received-date';message='照合候補1件（受信日±1日・要確認）'}
  else {status='candidate';message='照合候補1件（要確認）'}
  if(sourceCount)message+=' ／ 原本資料付候補'+sourceCount+'件';
  if(balanceSourceCount)message+='（残高記録一致 '+balanceSourceCount+'件）';
  result.set(r.id,{count,sourceCount,balanceSourceCount,conflictCount,competing,status,message});
 }
 return result;
}
// Only the selected, already-validated official file is compared here.
// This is preview-only: no new bank movement or notification is created.
function bankStatementReview(combined,s,accountId){
 const account=(s.bankAccounts||[]).find(a=>a.id===accountId);
 if(!account||!Bank.statementAccount(account.name,combined.source)||!combined.rows?.length)return new Map();
 const service=Bank.bankService(account.name),dates=combined.rows.map(r=>r.date).sort(),first=dates[0],last=dates.at(-1);
 const receipts=(s.notificationRecords||[]).filter(r=>{
  if(!bankReference(r)||!validBase(r)||r.service!==service)return false;
  const d=displayDate(r);
  return r.details.date?d>=first&&d<=last:Date.parse(d)>=Date.parse(first)-86400000&&Date.parse(d)<=Date.parse(last)+86400000;
 });
 const rows=combined.rows.map((r,i)=>({...r,id:'preview:'+i,accountId,passbookBalance:r.balance,documentEvidence:[{source:'bankApp',date:r.date,kind:r.kind,amount:r.amount,balance:r.balance}]}));
 return bankReview({bankAccounts:[account],bankEntries:rows,notificationRecords:receipts});
}
function bankReviewSummary(audit,records,service,from='2026-10-01'){
 const q={total:0,candidate:0,missing:0,review:0,details:0,source:0};
 for(const r of records||[]){
  const v=audit.get(r.id);if(!v||r.service!==service||displayDate(r)<from)continue;
  q.total++;if(v.status==='candidate')q.candidate++;
  else if(v.status==='missing')q.missing++;
  else if(v.status==='details-needed'||v.status==='no-account')q.details++;
  else q.review++;
  if(v.sourceCount)q.source++;
 }
 return q;
}
function receiptDate(t){return new Date(t+9*3600000).toISOString().slice(0,10)}
function dateDiff(a,b){return Math.abs(Date.parse(a)-Date.parse(b))}
function proofFields(r){
 const p=r.proof,allowed=r.service==='PayPay'?r.origin==='PayPay'&&['PayPay残高','PayPayポイント'].includes(p?.method):Object.hasOwn(walletMethods,r.service)&&walletOrigins[r.service]===r.origin&&walletMethods[r.service]===p?.method;
 if(!allowed||!['支払い','返金'].includes(r.event)||!r.amount||!p||!hash(p.id)||!validDate(p.date)||!validTime(p.time)||dateDiff(p.date,receiptDate(r.receivedAt))>86400000||!safeText(p.merchant)||(p.afterBalance!==undefined&&(!validBalance(p.afterBalance)||p.method==='PayPayポイント')))return null;
 const tx=Date.parse(p.date+'T'+p.time+'+09:00');
 if(tx>r.receivedAt+5*60000||r.receivedAt-tx>86400000)return null;
 return p;
}
function proofRow(r){
 const p=proofFields(r);if(!p||r.service!=='PayPay')return null;
 const out=r.event==='支払い'?r.amount:0,inc=r.event==='返金'?r.amount:0;
 const row={id:p.id,date:p.date,time:p.time,type:r.event,out,inc,merchant:p.merchant,method:p.method,
  balanceIn:p.method==='PayPay残高'?inc:0,pointsIn:p.method==='PayPayポイント'?inc:0,balanceOut:p.method==='PayPay残高'?out:0,pointsOut:p.method==='PayPayポイント'?out:0};
 return PayPay.valid([row])?row:null;
}
function validWalletRecord(r){
 const d=r.details||{};
 return r.disposition==='wallet'&&Object.hasOwn(walletMethods,r.service)&&walletOrigins[r.service]===r.origin&&['支払い','返金'].includes(r.event)&&r.amount>0&&hash(d.walletHash)&&validDate(d.date)&&validTime(d.time)&&safeText(d.merchant)&&d.method===walletMethods[r.service]&&!!proofFields({...r,proof:{id:d.walletHash,date:d.date,time:d.time,merchant:d.merchant,method:d.method,afterBalance:d.walletAfter}});
}
// Keyed by UTC calendar day, direction and amount; check adjacent dates
// without scanning the entire legacy ledger for every receipt.
function movementIndex(rows){
 const index=new Map();
 for(const e of rows){
  if(!validDate(e.date)||!['income','expense'].includes(e.kind)||!Number.isSafeInteger(e.amount)||e.amount<=0)continue;
  const key=JSON.stringify([e.date,e.kind,e.amount]);let v=index.get(key);
  if(!v){v={unassigned:false,services:new Set()};index.set(key,v)}
  if(!e.payment)v.unassigned=true;else v.services.add(e.payment);
 }
 return (date,kind,amount,service)=>{
  if(!validDate(date))return false;const day=Date.parse(date);
  for(const offset of [-86400000,0,86400000]){
   const d=new Date(day+offset).toISOString().slice(0,10),v=index.get(JSON.stringify([d,kind,amount]));
   if(v&&(service===undefined||v.unassigned||v.services.has(service)))return true;
  }
  return false;
 };
}
// Same stable Gmail message ID can be enriched after a parser upgrade, but
// never overwrite known values, user categories, another source, or accounting.
function enrichGmail(s,old,r){
 if(r.origin!==GMAIL_API||![GMAIL_API,'Gmail（領収・注文通知のみ）'].includes(old.origin)||old.disposition!=='reference'||old.transactionHash||old.service!==r.service||old.event!==r.event||old.receivedAt!==r.receivedAt)return null;
 if(old.amount!==null&&r.amount!==null&&old.amount!==r.amount)return null;
 const incoming=classify(s,r),details={...(old.details||{})};
 const factKeys=['date','dateBasis','productName','merchant','paypayHash','amazonOrderId','purchaseHash','gmailReceiptHash','deliveryCarrier','shippingFee','codFee','trackingHash','codOrder'];
 for(const k of factKeys)if(details[k]!==undefined&&incoming[k]!==undefined&&details[k]!==incoming[k])return null;
 let changed=false,amount=old.amount;
 if(amount===null&&r.amount!==null){amount=r.amount;changed=true}
 for(const k of factKeys)if(details[k]===undefined&&incoming[k]!==undefined){details[k]=incoming[k];changed=true}
 if(details.category===undefined&&['支払い','注文'].includes(r.event)){
  const category=inferCategory(s,details.productName);
  if(category.category){Object.assign(details,category);changed=true}
 }
 if(!changed)return null;
 const result={...old,origin:GMAIL_API,amount,...(Object.keys(details).length?{details}:{})};
 return validRecords([result])?result:null;
}
function plan(s,rows){
 if(!validRecords(s.notificationRecords)||!PayPay.valid(s.paypayTransactions)||!Array.isArray(rows)||rows.length>500)throw Error('通知データ形式が不正です。');
 const records=[...(s.notificationRecords||[])],seen=new Map(records.map((r,i)=>[r.id,i])),pp=[...(s.paypayTransactions||[])],ids=[],byId=new Map(pp.map(r=>[r.id,r]));let added=0,posted=0,held=0,enriched=0;
 let related; // Reference-only notices never need a payment-candidate index.
 for(const r of rows){
  if(!validBase(r)||r.event==='代引き'&&r.details?.deliveryCarrier!==r.service)throw Error('通知データ形式が不正です。');
  if(seen.has(r.id)){const i=seen.get(r.id),next=enrichGmail(s,records[i],r);if(next){records[i]=next;enriched++}ids.push(r.id);continue;}
  if(records.length>=LIMIT)continue;
  let disposition='reference',transactionHash;
  const details=classify(s,r);
  const fields=proofFields(r),proof=proofRow(r);
  if(fields&&r.service!=='PayPay'){disposition='wallet';Object.assign(details,{date:fields.date,dateBasis:r.event==='返金'?'返金日':'取引日',time:fields.time,method:fields.method,merchant:fields.merchant,walletHash:fields.id});if(fields.afterBalance!==undefined)details.walletAfter=fields.afterBalance;}
  if(proof){
   if(details.productName&&r.event==='支払い')proof.productName=details.productName;
   Object.assign(details,{date:proof.date,dateBasis:r.event==='返金'?'返金日':'取引日',time:proof.time,method:proof.method,paypayHash:proof.id});
   if(safeText(proof.merchant))details.merchant=proof.merchant;
   if(fields.afterBalance!==undefined)details.walletAfter=fields.afterBalance;
  }
  if(proof){
   transactionHash=proof.id;
   const previous=byId.get(proof.id);
   if(previous)disposition=PayPay.same(previous,proof)&&(!previous.productName||!proof.productName||previous.productName===proof.productName)?'existing':'conflict';
   else if(pp.length>=LIMIT||(related??=movementIndex([...(s.entries||[]),...(s.bankEntries||[])]))(proof.date,proof.out?'expense':'income',proof.out||proof.inc)){disposition='conflict';}
   else{pp.push(proof);byId.set(proof.id,proof);posted++;disposition='posted';}
  }
  if(disposition==='reference'||disposition==='conflict')held++;
  records.push({id:r.id,service:r.service,event:r.event,origin:r.origin,amount:r.amount,receivedAt:r.receivedAt,disposition,...(Object.keys(details).length?{details}:{}),...(transactionHash?{transactionHash}:{})});seen.set(r.id,records.length-1);ids.push(r.id);added++;
 }
 return {next:added||enriched?{...s,notificationRecords:records,...(posted?{paypayTransactions:pp}:{})}:s,ids,added,enriched,posted,held,remaining:rows.length-ids.length};
}
// Native queue recovery: leave malformed rows unacknowledged, but allow
// unrelated valid rows to be saved. An invalid row sharing an ID blocks all
// occurrences of that ID rather than accidentally acknowledging corrupt data.
function planInbox(s,rows){
 if(!Array.isArray(rows)||rows.length>500)throw Error('通知データ形式が不正です。');
 const badIds=new Set(rows.filter(r=>!validBase(r)&&hash(r?.id)).map(r=>r.id));
 const safe=rows.filter(r=>validBase(r)&&!badIds.has(r.id));
 const result=plan(s,safe);
 return {...result,invalid:rows.length-safe.length};
}
// Stage 4: read-only, repeatable reconciliation against current authoritative
// records. No accounting entries, edits, deletion, or revision increments.
const norm=v=>String(v||'').normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();
const shop=v=>norm(PayPay.storeName(v));
const tuple=(service,date,amount,merchant,product)=>JSON.stringify([service,date,amount,shop(merchant),norm(product)]);
function sameKnown(a,b,normal=norm){return !a||!b||normal(a)===normal(b)}
function identity(r){
 const d=r.details||{};
 if(r.service==='PayPay'&&payPayReferenceEvents.has(r.event)&&(r.transactionHash||d.paypayHash))return 'paypay:'+(r.transactionHash||d.paypayHash);
 if(r.service==='Amazon'&&r.event==='注文'&&d.amazonOrderId)return 'order:'+d.amazonOrderId;
 if(purchaseServices.has(r.service)&&r.event==='注文'&&d.purchaseHash)return 'purchase:'+r.service+':'+d.purchaseHash;
 if(d.gmailReceiptHash||d.channelReceiptHash)return 'gmail:'+r.service+':'+r.event+':'+(d.gmailReceiptHash||d.channelReceiptHash);
 return '';
}
function compatible(r,p){
 const a=r.details||{},b=p.details||{};
 return r.event===p.event&&r.amount!==null&&r.amount===p.amount&&sameKnown(a.date,b.date)&&sameKnown(a.merchant,b.merchant,shop)&&sameKnown(a.productName,b.productName)&&sameKnown(a.time,b.time)&&sameKnown(a.method,b.method);
}
// A shared ID only removes a reference from view if all explicit facts agree.
// Zero yen is evidence, not an absent value. Manual overrides are independent
// from original source facts; two conflicting overrides must also stay visible.
function referenceGroupConflict(group){
 const fields=['date','dateBasis','merchant','productName','time','method','deliveryCarrier','shippingFee','codFee','trackingHash'];
 for(const key of fields){
  const values=group.map(r=>r.details?.[key]).filter(v=>v!==undefined&&v!==null);
  const normalize=key==='merchant'?shop:typeof values[0]==='number'?v=>v:norm;
  if(new Set(values.map(normalize)).size>1)return true;
 }
 const overrides=group.map(r=>r.details?.shippingOverride).filter(Boolean);
 return new Set(overrides.map(v=>JSON.stringify([v.carrier,v.fee,Object.hasOwn(v,'codFee')?v.codFee:'absent']))).size>1;
}
function exactPayPay(r,p){
 const d=r.details||{};
 if(!p||p.type!==r.event||r.amount===null||(p.out||p.inc)!==r.amount)return false;
 if(!sameKnown(d.date,p.date)||(d.merchant&&shop(d.merchant)!==shop(p.merchant))||!sameKnown(d.productName,p.productName)||!sameKnown(d.time,p.time)||!sameKnown(d.method,p.method))return false;
 // Legacy conflict records did not retain complete proof fields; do not hide them.
 if(r.disposition==='conflict'&&(!d.time||!d.method||!d.date||!d.merchant))return false;
 if(d.method&&(p.balanceOut+p.balanceIn!==(d.method==='PayPay残高'?r.amount:0)||p.pointsOut+p.pointsIn!==(d.method==='PayPayポイント'?r.amount:0)))return false;
 return true;
}
// Project only independently proven direct wallet transactions. Avoid adding
// identical/possibly already recorded entries and preserve all receipt evidence.
function walletPostings(s,period=''){
 const groups=new Map(),rows=[],added=new Map(),duplicates=new Map(),held=new Set();
 const legacy=(s.entries||[]).concat(s.bankEntries||[]).filter(e=>!e.transfer&&!e.transferId&&e.walletMode!=='cash-charge'&&!['現金振替','口座間振替'].includes(e.category)&&!/^出金\(.+チャージ\)$/.test(e.memo||''));
 const potentialMatch=movementIndex(legacy);
 for(const r of s.notificationRecords||[])if(validWalletRecord(r)){
  const key=r.service+':'+r.details.walletHash;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);
 }
 for(const [key,group] of groups){
  const r=group[0],d=r.details,kind=r.event==='返金'?'income':'expense';
  if(group.some(x=>!compatible(r,x))||['date','merchant','productName','time','method','walletAfter'].some(k=>new Set(group.map(x=>x.details[k]).filter(v=>v!==undefined).map(k==='merchant'?shop:norm)).size>1)){for(const x of group)held.add(x.id);continue;}
  const best=group.slice().sort((a,b)=>Object.keys(b.details).length-Object.keys(a.details).length||a.receivedAt-b.receivedAt)[0],b=best.details;
  const potential=potentialMatch(d.date,kind,r.amount,r.service);
  if(potential){for(const x of group)held.add(x.id);continue;}
  const category=kind==='income'?'電子決済返金':b.category||'その他';
  const row={id:'wallet:'+key,noticeId:best.id,date:b.date,time:b.time,service:r.service,account:r.service,kind,amount:r.amount,category,memo:PayPay.productLabel(b.productName||(kind==='income'?'返金':'商品名未確認'),b.merchant),merchant:b.merchant,productName:b.productName||'商品名未確認',...(b.walletAfter===undefined?{}:{afterBalance:b.walletAfter})};
  if(!period||row.date.startsWith(period))rows.push(row);
  added.set(best.id,row.id);for(const x of group)if(x!==best)duplicates.set(x.id,best.id);
 }
 return {rows,added,duplicates,held};
}
// Known PayPay balance anchor from a verified direct notification. A trusted
// explicit opening balance is also usable. Never invent an opening balance.
function paypayBalance(s,end){
 const rows=(s.paypayTransactions||[]).filter(r=>r.date<=end).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)),byId=new Map(rows.map(r=>[r.id,r]));
 if(!rows.length)return null;
 const anchors=(s.notificationRecords||[]).filter(r=>['posted','existing'].includes(r.disposition)&&r.details?.method==='PayPay残高'&&validBalance(r.details?.walletAfter)&&r.origin==='PayPay'&&byId.has(r.transactionHash)&&!!proofFields({...r,proof:{id:r.transactionHash,date:r.details?.date,time:r.details?.time,merchant:r.details?.merchant,method:r.details?.method,afterBalance:r.details?.walletAfter}})&&exactPayPay(r,byId.get(r.transactionHash))).map(r=>({row:byId.get(r.transactionHash),amount:r.details.walletAfter}));
 anchors.sort((a,b)=>(a.row.date+a.row.time).localeCompare(b.row.date+b.row.time));
 const anchor=anchors.at(-1),opening=s.walletOpening?.PayPay;
 if(!anchor&&!validBalance(opening))return {unknown:true};
 if(anchor&&anchors.some(a=>a.row.id===anchor.row.id&&a.amount!==anchor.amount))return {unknown:true};
 let value=anchor?anchor.amount:opening;
 const after=anchor?rows.filter(r=>r.date+r.time>anchor.row.date+anchor.row.time):rows;
 if(anchor&&rows.some(r=>r.id!==anchor.row.id&&r.date+r.time===anchor.row.date+anchor.row.time&&r.balanceIn!==r.balanceOut))return {unknown:true};
 for(const r of after){
  if(r.out+r.inc!==r.balanceIn+r.pointsIn+r.balanceOut+r.pointsOut)return {unknown:true};
  value+=r.balanceIn-r.balanceOut;
  if(!validBalance(value))return {unknown:true};
 }
 return {amount:value,basis:anchor?'通知の取引後残高':'確認済み開始残高',date:anchor?.row.date||null,time:anchor?.row.time||null};
}
function reconcile(s){
 const rs=s.notificationRecords||[],matched=new Map(),duplicates=new Map(),ambiguous=new Set(),pending=new Set(),identities=new Map(),candidates=new Map(),claims=new Map(),keys=new Map();
 const wp=walletPostings(s),pp=new Map((s.paypayTransactions||[]).map(r=>[r.id,r])),orders=new Map((s.orders||[]).map(r=>[r.id,r]));
 function candidate(key,ref){if(!keys.has(key))keys.set(key,new Set());keys.get(key).add(ref)}
 // Fully specified existing payment; no guessing from amount/day alone.
 for(const e of s.entries||[]){
  if(e.kind!=='expense'||!e.payment||e.walletMode==='cash-charge'||e.transfer||e.transferId||e.flowExcluded||['現金振替','口座間振替'].includes(e.category)||!e.store||!e.amount)continue;
  const product=e.items?.length===1?e.items[0].name:e.items?.length?null:e.memo;
  if(!safeText(product)||!safeText(e.store))continue;
  candidate(tuple(e.payment,e.date,e.amount,e.store,product),'entry:'+e.id);
 }
 for(const p of pp.values())if(p.type==='支払い'&&safeText(p.merchant)&&safeText(p.productName))candidate(tuple('PayPay',p.date,p.out,p.merchant,p.productName),'paypay:'+p.id);
 for(const p of wp.rows)if(p.kind==='expense'&&safeText(p.productName)&&p.productName!=='商品名未確認')candidate(tuple(p.service,p.date,p.amount,p.merchant,p.productName),p.id);
 for(const r of rs){
  if(wp.added.has(r.id)||wp.duplicates.has(r.id))continue;
  const d=r.details||{},id=identity(r);
  if(id){
   if(!identities.has(id))identities.set(id,[]);identities.get(id).push(r);
   if(id.startsWith('paypay:')){
    const p=pp.get(id.slice(7));
    if(p){if(exactPayPay(r,p))matched.set(r.id,id);else ambiguous.add(r.id);}else if(r.disposition==='conflict')ambiguous.add(r.id);
   }else if(id.startsWith('order:')){
    const o=orders.get(id.slice(6));
    if(o){if(!o.conflict&&o.sources?.includes('amazon')&&r.amount!==null&&(o.amazonAmount??o.amount)===r.amount&&validDate(o.date)&&sameKnown(d.date,o.date))matched.set(r.id,id);else ambiguous.add(r.id);}
   }
   // An explicit but unmatched identifier must not be rebound to another
   // transaction by similar text. Distinct identifiers are distinct records.
   continue;
  }
  if(r.disposition==='conflict'){ambiguous.add(r.id);continue}
  if(r.origin==='その他のアプリ通知'||r.event!=='支払い'||!d.date||d.dateBasis!=='取引日'||!r.amount||!d.merchant||!d.productName)continue;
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
  if(group.some(r=>ambiguous.has(r.id))||group.some(r=>!compatible(r,group[0]))||referenceGroupConflict(group)){
   // Official rows and already-posted money are unchanged. Keep all conflicting
   // reference-only evidence visible, even if one reference matched the CSV.
   for(const r of group){
    if(r.disposition==='reference')matched.delete(r.id);
    if(!matched.has(r.id))ambiguous.add(r.id);
   }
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
 for(const [id,ref] of wp.added){matched.set(id,ref);ambiguous.delete(id);}
 for(const [id,ref] of wp.duplicates){duplicates.set(id,ref);matched.delete(id);ambiguous.delete(id);}
 for(const id of wp.held)if(!matched.has(id))ambiguous.add(id);
 for(const r of rs)if(!matched.has(r.id)&&!duplicates.has(r.id)&&!ambiguous.has(r.id))pending.add(r.id);
 return {matched,duplicates,ambiguous,pending};
}
// Reclassify or supplement only an independently recorded payment/refund
// with an explicit, identical transaction ID. Never infer identity from
// date/amount, import notification money, or overwrite a saved product name.
function paypayEvidence(s){
 const result=reconcile(s),official=new Map((s.paypayTransactions||[]).filter(r=>['支払い','返金'].includes(r.type)).map(r=>[r.id,r])),reviews=new Map(),products=new Map(),supplements=new Map();
 for(const r of s.notificationRecords||[]){
  const key=identity(r);if(!key.startsWith('paypay:'))continue;
  const id=key.slice(7),p=official.get(id);if(!p)continue;
  if(result.ambiguous.has(r.id)){
   if(!reviews.has(id))reviews.set(id,[]);reviews.get(id).push(r.id);continue;
  }
  const product=r.details?.productName;
  if(p.type!=='支払い'||result.matched.get(r.id)!==key||!safeText(product)||!exactPayPay(r,p))continue;
  if(!products.has(id))products.set(id,[]);products.get(id).push(product);
 }
 for(const ids of reviews.values())ids.sort();
 for(const [id,names] of products){
  if(reviews.has(id)||new Set(names.map(norm)).size!==1)continue;
  const p=official.get(id),productName=p.productName||names.slice().sort()[0];
  if(!safeText(productName))continue;
  supplements.set(id,{productName,...inferCategory(s,productName)});
 }
 return {reviews,supplements};
}
function paypayReviews(s){return paypayEvidence(s).reviews}
function visibleRecords(s,period,service,includeShipping=false){
 const result=reconcile(s),official=new Map((s.paypayTransactions||[]).map(r=>['paypay:'+r.id,r]));
 return (s.notificationRecords||[]).filter(r=>displayDate(r).startsWith(period)&&(!service||r.service===service)&&(!result.matched.has(r.id)||includeShipping&&hasShipping(r))&&!result.duplicates.has(r.id)).map(r=>{
  const key=identity(r),p=official.get(key),conflict=result.ambiguous.has(r.id),linked=conflict&&p&&['支払い','返金'].includes(p.type);
  return {...r,...(linked?{reviewRef:key}:{}),reconcileStatus:conflict?'重複・相違の可能性／計上外':'通知参考／計上外'};
 });
}
return {YAHOO_SCREEN,bankReference,bankReview,bankStatementReview,bankReviewSummary,isPurchaseService:s=>purchaseServices.has(s),validRecords,plan,planInbox,receiptDate,visibleRecords,displayDate,dateBasis,displayMemo,hasShipping,shippingLabel,shippingEvidence,inferCategory,reconcile,paypayEvidence,paypayReviews,walletPostings,paypayBalance};
});
