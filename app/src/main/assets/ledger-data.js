/* Independent, local-only transaction delta format. No network or image access. */
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./ledger-paypay.js'):root.LedgerPayPay,()=>typeof module==='object'&&module.exports?require('./ledger-notifications.js'):root.LedgerNotifications);if(typeof module==='object'&&module.exports)module.exports=api;else root.LedgerData=api})(globalThis,(PayPay,notifications)=>{
'use strict';
const schema='neko-money-delta-v1',limit=2000;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const obj=o=>o&&typeof o==='object'&&!Array.isArray(o);
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const amount=v=>Number.isSafeInteger(v)&&v>0&&v<=999999999;
const str=(v,n=500)=>typeof v==='string'&&v.length<=n;
const fail=m=>{throw Error(m)};
const stable=o=>JSON.stringify(o, function(k,v){return obj(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v});
const purchaseValid=v=>obj(v)&&key(v.id)&&date(v.date)&&['注文日','購入日','支払日','返金日','振込予定日'].includes(v.dateBasis)&&str(v.site,160)&&!!v.site.trim()&&str(v.memo,2000)&&!!v.memo.trim()&&['income','expense'].includes(v.kind)&&(v.amount===null||amount(v.amount))&&str(v.status,200)&&Array.isArray(v.sources)&&v.sources.length>0&&v.sources.length<=12&&v.sources.every(x=>str(x,100)&&x.trim())&&Array.isArray(v.links)&&v.links.length<=20&&v.links.every(x=>str(x,300)&&x.trim())&&new Set(v.links).size===v.links.length;
const validPurchases=rows=>rows===undefined||Array.isArray(rows)&&rows.length<=20000&&rows.every(purchaseValid)&&new Set(rows.map(r=>r.id)).size===rows.length&&new Set(rows.flatMap(r=>r.links)).size===rows.reduce((n,r)=>n+r.links.length,0);
const typed=(r,batch)=>{
 if(!obj(r)||!key(r.id)||!['cash','bank','order','support','paypay','purchase','wallet-start','yahoo-mail-reference'].includes(r.type))fail('明細IDまたは種類が不正です。');
 const id='delta:'+batch+':'+r.id;
 if(r.type==='yahoo-mail-reference'){
  const api=notifications(),x=r.record;
  // Deliberately reject all unknown fields, payment proofs and raw message/ID data.
  if(Object.keys(r).some(k=>!['id','type','record'].includes(k))||!obj(x)||x.id!==r.id||
   x.origin!==api.YAHOO_SCREEN||Object.keys(x).some(k=>!['id','service','origin','event','amount','receivedAt','details'].includes(k)))fail('Yahoo!メール参考明細の形式が不正です。');
  const value={...x,disposition:'reference'};
  if(!api.validRecords([value]))fail('Yahoo!メール参考明細の注文番号ハッシュ・日付・内容を確認してください。');
  return {table:'notificationRecords',id:x.id,value};
 }
 if(r.type==='wallet-start'){
  if(r.service!=='Google Play'||!date(r.date)||!Number.isSafeInteger(r.amount)||r.amount<0||r.amount>999999999||r.basis!=='reconciled')fail('電子マネー開始残高の形式が不正です。');
  return {table:'walletStarts',id:r.service,value:{id:r.service,date:r.date,amount:r.amount,basis:r.basis}};
 }
 if(r.type==='purchase'){
  const value={id:r.id,date:r.date,dateBasis:r.dateBasis,site:r.site,memo:r.memo,kind:r.kind,amount:r.amount,status:r.status,sources:r.sources,links:r.links};
  if(!purchaseValid(value))fail('購入履歴の形式が不正です。');
  return {table:'purchaseRecords',id:r.id,value};
 }
 if(r.type==='paypay'){
  const x=r.record;
  if(!PayPay.valid([x]))fail('PayPay明細の形式が不正です。');
  const {id,date,time,type,out,inc,merchant,method,balanceIn,pointsIn,balanceOut,pointsOut}=x;
  return {table:'paypayTransactions',id,value:{id,date,time,type,out,inc,merchant,method,balanceIn,pointsIn,balanceOut,pointsOut,...(x.productName===undefined?{}:{productName:x.productName})}};
 }
 if(r.type==='support'){
  if(!date(r.date)||!amount(r.life)||!Number.isSafeInteger(r.hair)||r.hair<0||r.hair>999999999||r.total!==r.life+r.hair)fail('支援予定の内訳が不正です。');
  return {table:'supportPlans',id:r.date,value:{date:r.date,life:r.life,hair:r.hair,total:r.total}};
 }
 if(r.type==='order'){
  if(typeof r.orderId!=='string'||!/^\d{3}-\d{7}-\d{7}$/.test(r.orderId)||r.date!=null&&!date(r.date)||r.amount!=null&&!amount(r.amount)||!str(r.summary??'')||!Array.isArray(r.sources)||!r.sources.length||r.sources.some(x=>!['amazon','paidy'].includes(x))||!Array.isArray(r.schedule)||r.schedule.length>120||r.schedule.some(x=>!obj(x)||!date(x.date)||!amount(x.amount))||r.installments!=null&&(!Number.isSafeInteger(r.installments)||r.installments<1))fail('注文の明細形式が不正です。');
  return {table:'orders',id:r.orderId,value:{id:r.orderId,date:r.date??null,amount:r.amount??null,summary:r.summary??'',sources:[...new Set(r.sources)],schedule:r.schedule.map(x=>({date:x.date,amount:x.amount})),installments:r.installments??null}};
 }
 if(!date(r.date)||!amount(r.amount)||!['expense','income'].includes(r.kind)||!str(r.category,100)||!r.category.trim()||!str(r.memo))fail('取引日・科目・金額を確認してください。');
 const value={id,date:r.date,kind:r.kind,category:r.category,memo:r.memo,amount:r.amount};
 if(r.type==='bank'){
  if(!str(r.accountId,200)||!r.accountId)fail('口座IDを指定してください。');
  value.accountId=r.accountId;
  if(own(r,'passbookBalance')){if(!Number.isSafeInteger(r.passbookBalance))fail('取引後残高が不正です。');value.passbookBalance=r.passbookBalance}
 }else{
  if(own(r,'store')){if(!str(r.store))fail('店名の形式が不正です。');value.store=r.store}
  if(own(r,'payment')){if(!str(r.payment,100))fail('決済サービスの形式が不正です。');value.payment=r.payment}
  if(own(r,'walletMode')){if(value.payment!=='Google Play'||r.kind!=='expense'||!['cash-charge','balance-payment'].includes(r.walletMode)||r.cashSettlement||((r.category==='口座間振替')!==(r.walletMode==='cash-charge')))fail('Google Play残高取引の形式が不正です。');value.walletMode=r.walletMode;}
  if(own(r,'cashSettlement')){if(r.cashSettlement!==true||r.kind!=='expense'||!value.payment)fail('現金決済の形式が不正です。');value.cashSettlement=true}
  if(own(r,'items')){
   if(!Array.isArray(r.items)||r.items.length>100||r.items.some(x=>!obj(x)||!str(x.name)||!x.name.trim()||x.amount!==null&&(!Number.isSafeInteger(x.amount)||x.amount<0||x.amount>999999999)||x.category!=null&&!str(x.category,100)))fail('商品内訳の形式が不正です。');
   value.items=r.items.map(x=>({name:x.name,amount:x.amount,...(x.category!=null?{category:x.category}:{})}));
   if(value.items.every(x=>x.amount!==null)&&value.items.reduce((n,x)=>n+x.amount,0)!==value.amount)fail('商品内訳合計が一致しません。');
  }
 }
 return {table:r.type==='bank'?'bankEntries':'entries',id,value};
};
// Description corrections require a unique existing ID and a matching prior snapshot.
function descriptionCorrection(stage,r){
 const cash=r.type==='cash-description-correction',table=cash?'entries':'purchaseRecords';
 if(!Array.isArray(r.targetIds)||!r.targetIds.length||r.targetIds.length>5||new Set(r.targetIds).size!==r.targetIds.length||r.targetIds.some(x=>!str(x,300)||!x.trim())||!obj(r.expected)||!obj(r.corrected))fail('訂正差分の対象または形式が不正です。');
 const matches=(stage[table]||[]).filter(x=>r.targetIds.includes(x.id));
 if(matches.length!==1)fail('訂正対象が一意に見つかりません。既存明細を確認してください。');
 const old=matches[0],before=r.expected,after=r.corrected;
 const identity=cash?['date','kind','category','amount','store','payment','cashSettlement']:['date','dateBasis','site','memo','kind','amount'];
 const required=cash?[...identity,'memo','items']: [...identity,'status'];
 if(required.some(k=>!own(before,k))||identity.some(k=>stable(old[k])!==stable(before[k])))fail('訂正対象の取引情報が一致しません。既存明細は変更しません。');
 let next;
 if(cash){
  if(!str(before.memo)||!str(after.memo)||!after.memo.trim()||Object.keys(after).some(k=>!['memo','items'].includes(k))||!Array.isArray(before.items)||!Array.isArray(after.items)||!Array.isArray(old.items)||!old.items.length||old.items.length!==before.items.length||old.items.length!==after.items.length)fail('内訳訂正の形式が不正です。');
  const describe=x=>({name:x.name,amount:x.amount,category:x.category});
  if(after.items.some((x,i)=>!obj(x)||!str(x.name)||!x.name.trim()||Object.keys(x).some(k=>!['name','amount','category'].includes(k))||!obj(before.items[i])||stable(x.amount)!==stable(before.items[i].amount)||stable(x.category)!==stable(before.items[i].category)))fail('内訳訂正では金額や勘定科目を変更できません。');
  const oldItems=old.items.map(describe),oldIsBefore=old.memo===before.memo&&stable(oldItems)===stable(before.items),oldIsAfter=old.memo===after.memo&&stable(oldItems)===stable(after.items);
  if(!oldIsBefore&&!oldIsAfter)fail('訂正前の内訳が一致しません。既存明細は変更しません。');
  next={...old,memo:after.memo,items:old.items.map((x,i)=>({...x,name:after.items[i].name}))};
 }else{
  if(!str(before.status,200)||!str(after.status,200)||!after.status.trim()||!Array.isArray(after.sources)||!after.sources.length||after.sources.some(x=>!str(x,100)||!x.trim())||Object.keys(after).some(k=>!['status','sources'].includes(k)))fail('購入履歴の訂正形式が不正です。');
  if(old.status!==before.status&&old.status!==after.status)fail('訂正前の購入履歴の照合状態が一致しません。既存明細は変更しません。');
  next={...old,status:after.status,sources:[...new Set([...old.sources,...after.sources])]};
  if(!purchaseValid(next))fail('購入履歴の訂正結果が不正です。');
 }
 const unchanged=stable(old)===stable(next);
 if(!unchanged)stage[table][stage[table].indexOf(old)]=next;
 return {table,value:next,before:old,result:unchanged?'登録済み':'内訳・照合情報を訂正',candidate:false};
}
// Image-derived corrections are prepared privately by the user's assistant.
// Require an exact saved snapshot, explicit evidence kinds and a unique target.
// Never create payments, change their date/total/funding, or infer a fee from a difference.
const imageSources=new Set(['手書きノート','注文明細書画像']);
const evidenceValid=v=>Array.isArray(v)&&v.length>=1&&v.length<=2&&new Set(v).size===v.length&&v.every(x=>imageSources.has(x));
const codFeeItem=n=>/^(?:代引き|代引|代金引換)手数料(?:[ 　]*[【（(][^】）)]+[】）)])?$/.test(n);
function imageCorrection(stage,r){
 const table=r.type==='cash-cod-breakdown-correction'?'entries':r.type==='purchase-detail-correction'?'purchaseRecords':'notificationRecords';
 if(!str(r.targetId,300)||!r.targetId.trim()||!obj(r.expected)||!obj(r.corrected)||!evidenceValid(r.evidence))fail('画像照合差分の対象・根拠が不正です。');
 const rows=stage[table]||[],matches=rows.filter(x=>x.id===r.targetId);
 if(matches.length!==1)fail('画像照合の訂正対象が一意に見つかりません。');
 const old=matches[0],after=r.corrected;
 if(stable(old)!==stable(r.expected))fail('画像照合前の明細が一致しません。登録済みデータを確認してください。');
 let next;
 if(table==='entries'){
  if(old.kind!=='expense'||old.transfer||old.transferId||old.walletMode||['現金振替','口座間振替'].includes(old.category)||!amount(old.amount)||Object.keys(after).some(k=>!['memo','items'].includes(k))||!str(after.memo)||!after.memo.trim()||!Array.isArray(after.items)||!after.items.length||after.items.length>100)fail('代引き内訳の訂正形式が不正です。');
  if(after.items.some(x=>!obj(x)||!str(x.name)||!x.name.trim()||Object.keys(x).some(k=>!['name','amount','category'].includes(k))||!Number.isSafeInteger(x.amount)||x.amount<0||x.amount>999999999||x.category!==undefined&&(!str(x.category,100)||!x.category.trim())))fail('画像で確認した各内訳の金額を指定してください。');
  if(!after.items.some(x=>codFeeItem(x.name)))fail('代引き手数料の内訳を指定してください。');
  if(after.items.reduce((n,x)=>n+x.amount,0)!==old.amount)fail('画像で確認した内訳と元の支払総額が一致しません。');
  // Preserve existing category totals; do not move funds between categories in a fee correction.
  const categoryTotals=items=>{
   const totals=new Map();for(const x of items){const k=x.category||old.category;totals.set(k,(totals.get(k)||0)+x.amount)}
   return [...totals].filter(([,v])=>v!==0).sort(([a],[b])=>a.localeCompare(b));
  };
  const complete=Array.isArray(old.items)&&old.items.length&&old.items.every(x=>Number.isSafeInteger(x.amount)&&x.amount>=0)&&old.items.reduce((n,x)=>n+x.amount,0)===old.amount;
  const previous=complete?old.items:[{amount:old.amount,category:old.category}];
  if(stable(categoryTotals(previous))!==stable(categoryTotals(after.items)))fail('代引き内訳訂正では勘定科目別金額を変更できません。');
  const items=after.items.map(x=>({name:x.name,amount:x.amount,...(x.category===undefined?{}:{category:x.category})}));
  if(stable(old.items)===stable(items)&&old.memo===after.memo)next=old;
  else{
   const history={type:'cod-fee-image',line:r.evidence.join('・')+'による内訳照合（支払総額維持）'};
   next={...old,memo:after.memo,items,importHistory:[...(old.importHistory||[]),history]};
  }
 }else if(table==='purchaseRecords'){
  if(Object.keys(after).some(k=>!['memo','status'].includes(k))||!str(after.memo,2000)||!after.memo.trim()||!str(after.status,200)||!after.status.trim())fail('購入履歴の画像照合訂正形式が不正です。');
  next={...old,memo:after.memo,status:after.status,sources:[...new Set([...old.sources,...r.evidence])]};
  if(!purchaseValid(next))fail('購入履歴の画像照合結果が不正です。');
 }else{
  // An existing mail reference can be enriched manually; original reference and payment status are unchanged.
  if(old.disposition!=='reference'||old.transactionHash||Object.keys(after).some(k=>!['carrier','fee','codFee'].includes(k))||!own(after,'carrier')||!own(after,'fee')||!own(after,'codFee'))fail('代引き参考明細の画像照合訂正形式が不正です。');
  next={...old,details:{...old.details,shippingOverride:{carrier:after.carrier,fee:after.fee,codFee:after.codFee}}};
  if(!notifications().validRecords([next]))fail('送料・代引き手数料の画像照合結果が不正です。');
 }
 const unchanged=stable(old)===stable(next);
 if(!unchanged)rows[rows.indexOf(old)]=next;
 return {table,value:next,before:old,result:unchanged?'登録済み':'内訳・照合情報を訂正',candidate:false,evidence:r.evidence};
}
function prepare(state,packet,manualCorrection){
 if(!obj(packet)||packet.schema!==schema||!key(packet.batchId)||!Array.isArray(packet.rows)||!packet.rows.length||packet.rows.length>limit)fail('明細差分ファイルの形式が不正です。');
 const correctionOnly=packet.rows.some(r=>r?.type==='transaction-correction');
 if(correctionOnly&&(typeof manualCorrection!=='function'||packet.rows.length>100||packet.rows.some(r=>r?.type!=='transaction-correction')))fail('既存取引の訂正は訂正専用ファイルを手動で確認・登録してください。');
 const ids=new Set,targets=new Set,lines=[];let stage={...state};
 if(!correctionOnly)for(const k of ['entries','bankEntries','orders','supportPlans'])stage[k]=[...(state[k]||[])];
 if(!PayPay.valid(state.paypayTransactions))fail('既存PayPay明細が不正です。');
 if(!validPurchases(state.purchaseRecords))fail('既存購入履歴が不正です。');
 if(state.walletStarts||packet.rows.some(r=>r?.type==='wallet-start'))stage.walletStarts=[...(state.walletStarts||[])];
 if(state.purchaseRecords||packet.rows.some(r=>r?.type==='purchase'))stage.purchaseRecords=[...(state.purchaseRecords||[])];
 if(state.notificationRecords||packet.rows.some(r=>['notification-cod-correction','yahoo-mail-reference'].includes(r?.type)))stage.notificationRecords=[...(state.notificationRecords||[])];
 if(state.paypayTransactions||packet.rows.some(r=>r?.type==='paypay'))stage.paypayTransactions=[...(state.paypayTransactions||[])];
 const batches=state.ledgerDataImports||{};
 if(!obj(batches))fail('差分登録履歴が不正です。');
 if(own(batches,packet.batchId)){
  return {next:state,lines:[],repeat:true,changes:0};
 }
 for(const r of packet.rows){
  if(!obj(r)||!key(r.id)||ids.has(r.id))fail('明細IDが不正または重複しています。');ids.add(r.id);
  if(r.type==='transaction-correction'){
   if(targets.has(r.targetRef))fail('同じ取引の訂正は1ファイルにつき1件です。');targets.add(r.targetRef);
   const result=manualCorrection(stage,r);stage=result.next;lines.push(result.line);continue;
  }
  if(['cash-cod-breakdown-correction','purchase-detail-correction','notification-cod-correction'].includes(r.type)){lines.push(imageCorrection(stage,r));continue}
  if(['cash-description-correction','purchase-status-correction'].includes(r.type)){lines.push(descriptionCorrection(stage,r));continue}
  const t=typed(r,packet.batchId);
  const a=stage[t.table],v=t.value,old=a.find(x=>(t.table==='supportPlans'?x.date:x.id)===t.id);
  if(t.table==='bankEntries'&&!(state.bankAccounts||[]).some(x=>x.id===v.accountId))fail('登録先口座が存在しません。');
  let result='追加',candidate=false;
  if(old){
   if(t.table==='paypayTransactions'){
    const combined=PayPay.merge(old,v);
    if(combined===old)result='登録済み';else{a[a.indexOf(old)]=combined;result='不足情報を追加'}
   }else if(t.table==='orders'){
    const combined={...old};
    for(const k of ['date','amount','summary','installments']){if((old[k]==null||old[k]===''||(k==='summary'&&old[k]==='商品未確認'))&&v[k]!=null&&v[k]!=='')combined[k]=v[k];else if(v[k]!=null&&v[k]!==''&&old[k]!==v[k])fail('既存注文と差分の内容が一致しません。注文を個別確認してください。')}
    combined.sources=[...new Set([...old.sources,...v.sources])];
    if(old.schedule.length&&v.schedule.length&&stable(old.schedule)!==stable(v.schedule))fail('既存注文の支払予定が一致しません。');
    if(!old.schedule.length)combined.schedule=v.schedule;
    if(stable(combined)===stable(old))result='登録済み';else{a[a.indexOf(old)]=combined;result='不足情報を追加'}
   }else if(Object.keys(v).every(k=>stable(v[k])===stable(old[k])))result='登録済み';
   else fail('既存明細と同じIDで内容が異なります。既存データは変更しません。');
  }else if(t.table==='paypayTransactions'){
   candidate=PayPay.candidates(state,v).length>0;a.push(v);
  }else if(t.table==='entries'||t.table==='bankEntries'){
   const match=x=>x.date===v.date&&x.kind===v.kind&&x.amount===v.amount;
   const same=a.filter(x=>match(x)&&(t.table!=='bankEntries'||x.accountId===v.accountId));
   const identical=same.find(x=>x.memo===v.memo&&x.category===v.category&&(x.payment||'')===(v.payment||'')&&(x.store||'')===(v.store||''));
   if(identical&&identical.walletMode!==v.walletMode)fail('既存の同一取引の資金手段が異なります。原本照合が必要です。');
   if(identical)result='登録済み候補（追加しない）';
   else{
    const other=t.table==='bankEntries'?stage.entries:stage.bankEntries;
    candidate=same.length>0||other.some(x=>x.date===v.date&&x.amount===v.amount);
    a.push(v);
   }
  }else a.push(v);
  lines.push({table:t.table,value:v,result,candidate});
 }
 if(!validPurchases(stage.purchaseRecords))fail('購入履歴の保存形式が不正です。');
 const refs=new Set();for(const r of stage.purchaseRecords||[])for(const ref of r.links){if(refs.has(ref))fail('購入履歴と取引の照合先が重複しています。');refs.add(ref)}
 if(!PayPay.valid(stage.paypayTransactions))fail('PayPayの保存件数が上限を超えています。');
 if(!notifications().validRecords(stage.notificationRecords))fail('通知参考明細の保存形式が不正、または保存件数が上限を超えています。');
 const changes=lines.filter(x=>x.result==='追加'||x.result==='不足情報を追加'||x.result==='内訳・照合情報を訂正'||x.result==='勘定科目・内訳を訂正').length;
 if(changes){stage.ledgerDataImports={...batches,[packet.batchId]:true};}
 return {next:changes?stage:state,lines,changes,repeat:false,correctionOnly};
}
return {schema,prepare,validPurchases};
});
