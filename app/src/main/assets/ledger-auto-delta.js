/* Atomic automatic reflection of a user-selected, privately reconciled delta.
 * Never treats a packet as provider authentication. No network/persistence. */
(function(root,factory){const c=typeof module==='object'&&module.exports;const api=factory(c?require('./ledger-data.js'):root.LedgerData,c?require('./ledger-paypay.js'):root.LedgerPayPay,c?require('./ledger-notifications.js'):root.LedgerNotifications,c?require('./ledger-bank-import.js'):root.LedgerBankImport);if(c)module.exports=api;else root.LedgerAutoDelta=api})(globalThis,(Data,PayPay,Notices,Bank)=>{
'use strict';
const SCHEMA='aurelia-ledger-auto-delta-v1',MAX_ROWS=100,MAX_BYTES=512*1024,MAX_RECEIPTS=20000;
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)&&!/^0+$/.test(v);
const stream=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v)&&!/^0+$/.test(v);
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,k)=>obj(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const int=(v,min=0,max=2147483647)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
const stable=v=>JSON.stringify(v,(_,x)=>obj(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
async function digest(v,crypto=globalThis.crypto){
 const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(stable(v)));
 return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
// Receipt identity ignores only the batch-local row ID. Both publisher and
// consumer use this exact canonicalization when verifying acknowledgement.
function receiptHash(r,e,crypto){const {id:rowId,...facts}=r,{id:eid,...proof}=e;return digest({facts,proof},crypto)}
async function receiptsMatch(h,p,crypto=globalThis.crypto){
 if(!h?.receipts||p.kind!=='delta')return false;
 for(let i=0;i<p.packet.rows.length;i++){
  const e=p.evidence[i];
  if(!Object.hasOwn(h.receipts,e.eventHash)||h.receipts[e.eventHash]!==await receiptHash(p.packet.rows[i],e,crypto))return false;
 }
 return true;
}
const revision=s=>s.dataRevision??194;
const sources=new Set(['official-csv','official-pdf','official-screen','bank-statement','receipt','handwritten-note','gmail','yahoo-mail','notification']);
const direct=new Set(['official-csv','official-pdf','official-screen','bank-statement','receipt']);
const types=new Set(['cash','bank','paypay','order','purchase','yahoo-mail-reference']);
const rowKeys={
 cash:'id type date kind category memo amount store payment cashSettlement items',
 bank:'id type date kind category memo amount accountId passbookBalance',
 paypay:'id type record',
 order:'id type orderId date amount summary sources schedule installments',
 purchase:'id type date dateBasis site memo kind amount status sources links',
 'yahoo-mail-reference':'id type record'
};
const allowed=(v,k)=>obj(v)&&Object.keys(v).every(x=>k.split(' ').includes(x));
const strictRow=r=>allowed(r,rowKeys[r.type])&&
 (r.type!=='cash'||r.items===undefined||Array.isArray(r.items)&&r.items.every(x=>allowed(x,'name amount category')))&&
 (r.type!=='paypay'||allowed(r.record,'id date time type out inc merchant method balanceIn pointsIn balanceOut pointsOut productName'))&&
 (r.type!=='order'||Array.isArray(r.schedule)&&r.schedule.every(x=>allowed(x,'date amount')));
const settledTypes=new Set(['cash','bank','paypay']);
function validHistory(h){
 return h===undefined||keys(h,['streamId','revision','packetHash','receipts'])&&stream(h.streamId)&&int(h.revision,1)&&hex(h.packetHash)&&obj(h.receipts)&&Object.keys(h.receipts).length<=MAX_RECEIPTS&&Object.entries(h.receipts).every(([k,v])=>hex(k)&&hex(v));
}
function validEvidence(e,r){
 if(!keys(e,['id','eventHash','status','funding','category','channels'])||e.id!==r.id||!hex(e.eventHash)||!['settled','reference'].includes(e.status)||!['cash','bank','paypay','reference'].includes(e.funding)||!['confirmed','review','reference'].includes(e.category)||!Array.isArray(e.channels)||!e.channels.length||e.channels.length>9||new Set(e.channels).size!==e.channels.length||e.channels.some(c=>!sources.has(c)))return false;
 if(!settledTypes.has(r.type))return e.status==='reference'&&e.funding==='reference'&&e.category==='reference';
 // Financial entries require concrete source evidence, not a notice/mail alone.
 if(e.status!=='settled'||e.category==='reference'||!e.channels.some(c=>direct.has(c)))return false;
 if(r.type==='cash')return e.funding==='cash'&&e.channels.includes('receipt')&&(!r.payment||r.kind==='expense'&&r.cashSettlement===true)&&!r.walletMode;
 if(r.type==='bank')return e.funding==='bank'&&e.channels.includes('bank-statement')&&int(r.passbookBalance,0,999999999);
 return e.funding==='paypay'&&e.channels.includes('official-csv')&&e.eventHash===r.record?.id&&PayPay.valid([r.record]);
}
function validate(p){
 if(!obj(p)||p.schema!==SCHEMA||!stream(p.streamId))throw Error('自動反映専用ファイルの形式が不正です。');
 if(p.kind==='connection'){
  if(!keys(p,['schema','kind','streamId','revision'])||p.revision!==0)throw Error('接続用ファイルの形式が不正です。');
  return;
 }
 if(!keys(p,['schema','kind','streamId','revision','baseRevision','baseHash','packet','evidence'])||p.kind!=='delta'||!int(p.revision,1)||!int(p.baseRevision,194,Number.MAX_SAFE_INTEGER)||!hex(p.baseHash)||!keys(p.packet,['schema','batchId','rows'])||p.packet.schema!==Data.schema||!id(p.packet.batchId)||!Array.isArray(p.packet.rows)||!p.packet.rows.length||p.packet.rows.length>MAX_ROWS||!Array.isArray(p.evidence)||p.evidence.length!==p.packet.rows.length)throw Error('照合済み差分の形式・件数が不正です。');
 const ids=new Set(),proofs=new Set();
 for(let i=0;i<p.packet.rows.length;i++){
  const r=p.packet.rows[i],e=p.evidence[i];
  if(!obj(r)||!id(r.id)||ids.has(r.id)||!types.has(r.type)||!strictRow(r)||!validEvidence(e,r)||proofs.has(e.eventHash))throw Error('照合根拠・取引ID・支払情報が不正または重複しています。');
  ids.add(r.id);proofs.add(e.eventHash);
 }
}
function parse(raw){
 if(typeof raw!=='string'||new TextEncoder().encode(raw).length>MAX_BYTES)throw Error('自動反映ファイルが大きすぎます。');
 const p=JSON.parse(raw);validate(p);return p;
}
const movement=r=>r.type==='cash'||r.type==='bank'?{date:r.date,kind:r.kind,amount:r.amount}:r.type==='paypay'&&['支払い','返金'].includes(r.record?.type)?{date:r.record.date,kind:r.record.type==='支払い'?'expense':'income',amount:r.record.out||r.record.inc,paypayId:r.record.id}:null;
const nearby=(a,b)=>a&&b&&!(a.paypayId&&b.paypayId&&a.paypayId!==b.paypayId)&&a.kind===b.kind&&a.amount===b.amount&&typeof a.date==='string'&&typeof b.date==='string'&&Math.abs(Date.parse(a.date)-Date.parse(b.date))<=86400000;
const transfer=r=>['現金振替','口座間振替'].includes(r.category);
const knownMovements=(s,originals)=>[...(s.entries||[]),...(s.bankEntries||[]),...originals.rows.filter(r=>r.splitOriginal)].concat((s.paypayTransactions||[]).map(r=>movement({type:'paypay',record:r})).filter(Boolean),Notices.walletPostings(s).rows);
function held(state,reason,rows=[]){return {status:'held',reason,rows,next:state,changes:0}}
async function prepare(state,p,binding,crypto=globalThis.crypto){
 validate(p);
 if(!stream(binding)||binding!==p.streamId||!validHistory(state.autoDeltaHistory))return held(state,'接続先または反映履歴が一致しません。');
 const history=state.autoDeltaHistory;
 if(history&&history.streamId!==binding)return held(state,'以前の自動反映先とは異なります。自動登録を停止します。');
 if(p.kind==='connection')return history?held(state,'反映履歴がある接続先に初期接続ファイルが戻っています。最新版の差分を確認してください。'):{status:'empty',reason:'連携中・照合済み差分待ち',next:state,changes:0};
 const ph=await digest(p,crypto);
 if(history&&p.revision<=history.revision){
  if(p.revision===history.revision&&ph===history.packetHash)return await receiptsMatch(history,p,crypto)?{status:'repeat',reason:'反映済みの同一差分',next:state,changes:0}:held(state,'反映済み番号の受領記録が欠落または相違しています。バックアップと照合してください。');
  return held(state,'旧版または同一番号の異なるファイルを検出しました。');
 }
 if(p.revision!==(history?.revision??0)+1||p.baseRevision!==revision(state)||p.baseHash!==await digest(state,crypto))return held(state,'帳簿が更新されたか差分の順序が異なります。最新版バックアップと再照合してください。');
 const originals=Bank.originalMovements(state.bankEntries||[]);
 const rows=[],accepted=[],prior=history?.receipts||{},receipts={...prior},known=knownMovements(state,originals),pending=[];
 for(let i=0;i<p.packet.rows.length;i++){
  const r=p.packet.rows[i],e=p.evidence[i];
  // Ignore batch-local row IDs only for receipt identity; all other facts
  // and normalized evidence must remain identical on later receipt replay.
  const rh=await receiptHash(r,e,crypto);
  if(Object.hasOwn(prior,e.eventHash)){
   if(prior[e.eventHash]!==rh)return held(state,'以前の取引IDと内容が相違しています。',[r.id]);
   continue;
  }
  let v=r;
  if(settledTypes.has(r.type)){
   if(r.type!=='paypay'){
    if(r.type==='bank'&&originals.conflicts.some(x=>x.accountId===r.accountId&&x.date===r.date))return held(state,'同日の銀行元明細・分割内訳が相違しています。',[r.id]);
    if(transfer(r)||r.walletMode)return held(state,'振替・チャージ元の確定処理は個別確認が必要です。',[r.id]);
    if(e.category==='review')v={...r,category:'その他',memo:(r.type==='bank'?'':'その他（要確認）\n')+String(r.memo||''),...(r.items?{items:r.items.map(x=>({...x,category:'その他'}))}:{})};
    else if(r.category==='その他')return held(state,'科目の要確認指定が不足しています。',[r.id]);
   }
   const m=movement(v);
   // Existing exact PayPay ID is checked by LedgerData.merge and Rust.
   const exactPP=r.type==='paypay'&&(state.paypayTransactions||[]).some(x=>x.id===r.record.id);
   if(m&&!exactPP&&(known.some(x=>nearby(m,x))||pending.some(x=>nearby(m,x))))return held(state,'既存または同じ差分内の取引と重複する可能性があります。',[r.id]);
   if(m&&!exactPP)pending.push(m);
  }
  if(r.type==='purchase'&&(state.purchaseRecords||[]).concat(rows.filter(x=>x.type==='purchase')).some(x=>x.id!==r.id&&x.site===r.site&&x.dateBasis===r.dateBasis&&(!r.links?.length||!x.links?.length)&&nearby(r,x)))return held(state,'購入履歴の同日・同額候補があります。',[r.id]);
  rows.push(v);accepted.push({row:v,evidence:e});receipts[e.eventHash]=rh;
 }
 if(Object.keys(receipts).length>MAX_RECEIPTS)return held(state,'照合履歴の保存上限です。');
 let plan;
 try{
  plan=rows.length?Data.prepare(state,{...p.packet,rows}):{next:state,changes:0,lines:[]};
  if(plan.repeat)return held(state,'同じ差分IDが別経路で登録済みです。');
  if(plan.lines.some(r=>r.candidate||r.result==='登録済み候補（追加しない）'))return held(state,'同日・同額の登録済み候補があります。');
  // A link may point only to a record that actually exists in the same
  // committed state. References never create an additional payment.
  for(const r of rows.filter(x=>x.type==='purchase'))for(const ref of r.links||[]){
   const pos=ref.indexOf(':'),table=({entry:'entries',paypay:'paypayTransactions',order:'orders'})[ref.slice(0,pos)];
   if(!table||!(plan.next[table]||[]).some(x=>x.id===ref.slice(pos+1)))return held(state,'購入履歴の照合先が見つかりません。',[r.id]);
  }
 }catch(e){return held(state,'既存明細との相違または帳簿登録条件の不一致があります。');}
 // Apply review markers only to newly inserted records, never overwrite a user's classification.
 const bankReview=new Set(accepted.filter(x=>x.row.type==='bank'&&x.evidence.category==='review').map(x=>'delta:'+p.packet.batchId+':'+x.row.id));
 const ppReview=new Set(accepted.filter(x=>x.row.type==='paypay'&&x.evidence.category==='review'&&['支払い','返金'].includes(x.row.record.type)&&!(state.paypayTransactions||[]).some(y=>y.id===x.row.record.id)).map(x=>x.row.record.id));
 const marked={...plan.next};
 if(bankReview.size)marked.bankEntries=marked.bankEntries.map(x=>bankReview.has(x.id)?{...x,bankImportUnclassified:true}:x);
 if(ppReview.size)marked.paypayTransactions=marked.paypayTransactions.map(x=>ppReview.has(x.id)?{...x,autoNeedsReview:true}:x);
 const next={...marked,autoDeltaHistory:{streamId:binding,revision:p.revision,packetHash:ph,receipts}};
 if(!validHistory(next.autoDeltaHistory))return held(state,'反映履歴の形式が不正です。');
 return {status:'ready',reason:'照合済み差分の一括保存が可能',next,changes:plan.changes,rows:accepted,paypay:accepted.filter(x=>x.row.type==='paypay').map(x=>x.row.record)};
}
// Keep the receipt queues responsive while a temporarily unavailable SAF
// provider is retried. A manual check/resume may still bypass the delay.
function retryDelay(code,failures=0){
 if(code==='error')return Math.min(120000,15000*2**Math.min(3,Math.max(0,failures-1)));
 return code==='held'?15000:10000;
}
return Object.freeze({SCHEMA,MAX_BYTES,validHistory,validate,parse,digest,receiptsMatch,prepare,retryDelay});
});
