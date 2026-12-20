/* Stage 6-C: atomic ledger and checkpoint preparation for a future authenticated
 * read-only bank adapter. Internal protocol, not a bank API. No native bridge,
 * credential, network request, live connector, or authorization in this release.
 * A future caller MUST verify the actual provider grant and account binding
 * outside this module before preparing a batch. Restored history is NOT consent.
 */
(function(root,factory){
 const common=typeof module==='object'&&module.exports;
 const api=factory(common?require('./ledger-official-sync.js'):root.LedgerOfficialSync,common?require('./ledger-bank-import.js'):root.LedgerBankImport);
 if(common)module.exports=api;else root.LedgerOfficialTransaction=api;
})(globalThis,(Sync,Bank)=>{
'use strict';
const LIMIT=12000,MAX_ACCOUNTS=16,providers=new Set(['resona','yucho']);
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,k)=>obj(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const amount=v=>Number.isSafeInteger(v)&&Math.abs(v)<=999999999;
const id=v=>typeof v==='string'&&v.length>0&&v.length<=240&&!/[\x00-\x1f\x7f]/.test(v);
const signature=r=>JSON.stringify([r.date,r.kind,r.amount,r.balance]);
const entrySig=e=>signature({...e,balance:e.passbookBalance??e.balance});
const scopeKey=(p,a)=>p+':'+a;
const nextDay=v=>new Date(Date.parse(v)+86400000).toISOString().slice(0,10);
const txHash=r=>r.key.slice(-64);
const sourceKeys=['transactionHash','ledgerId','date','kind','amount','balance'];
const scopeKeys=['provider','accountHash','ledgerAccountId','from','through','opening','closing','receipts'];
const validReceipt=r=>keys(r,sourceKeys)&&hash(r.transactionHash)&&id(r.ledgerId)&&day(r.date)&&['income','expense'].includes(r.kind)&&amount(r.amount)&&r.amount>0&&amount(r.balance);
function validHistory(h){
 if(h===undefined)return true;
 if(!keys(h,['version','accounts'])||h.version!==1||!Array.isArray(h.accounts)||h.accounts.length>MAX_ACCOUNTS)return false;
 let total=0;const scopes=new Set(),accounts=new Set(),ledgerIds=new Set();
 for(const s of h.accounts){
  if(!keys(s,scopeKeys)||!providers.has(s.provider)||!hash(s.accountHash)||!id(s.ledgerAccountId)||!day(s.from)||!day(s.through)||s.from>s.through||!amount(s.opening)||!amount(s.closing)||!Array.isArray(s.receipts))return false;
  const k=scopeKey(s.provider,s.accountHash);if(scopes.has(k)||accounts.has(s.ledgerAccountId))return false;
  scopes.add(k);accounts.add(s.ledgerAccountId);total+=s.receipts.length;if(total>LIMIT)return false;
  const tx=new Set();let balance=s.opening,previous=s.from;
  for(const r of s.receipts){
   if(!validReceipt(r)||r.date<previous||r.date>s.through||tx.has(r.transactionHash)||ledgerIds.has(r.ledgerId))return false;
   balance+=r.kind==='income'?r.amount:-r.amount;if(!amount(balance)||balance!==r.balance)return false;
   previous=r.date;tx.add(r.transactionHash);ledgerIds.add(r.ledgerId);
  }
  if(balance!==s.closing)return false;
 }
 return true;
}
function held(state,reason,decisions=[]){return {status:'held',reason,decisions,next:state,changes:0,advanced:false}}
function prepare(state,packet,binding,categories,normalizeMemo=v=>v){
 const normalized=Sync.normalize(packet),plan=Sync.plan(packet,state,binding,categories),{provider,accountHash,rows,from,through,opening,closing}=normalized;
 if(!validHistory(state.officialBankSync))return held(state,'保存済みの公式明細履歴が不正');
 const history=state.officialBankSync??{version:1,accounts:[]},k=scopeKey(provider,accountHash);
 const old=history.accounts.find(a=>scopeKey(a.provider,a.accountHash)===k),accountId=binding.ledgerAccountId;
 if((old&&old.ledgerAccountId!==accountId)||history.accounts.some(a=>scopeKey(a.provider,a.accountHash)!==k&&a.ledgerAccountId===accountId))return held(state,'別口座との結付けは変更しない');
 const byHash=new Map((old?.receipts||[]).map(r=>[r.transactionHash,r]));
 const byLedger=new Map(history.accounts.flatMap(a=>a.receipts.map(r=>[r.ledgerId,r.transactionHash])));
 if(old){
  // Only contiguous complete periods, or verifiable overlaps of known transactions.
  // Earlier unobserved dates require a separate explicit rebaseline, never a guess.
  if(from<old.from||from>nextDay(old.through))return held(state,'取得範囲に欠落または未確認の過去年月がある');
  let expectedOpening=old.opening;for(const r of old.receipts){if(r.date>=from)break;expectedOpening=r.balance;}
  if(opening!==expectedOpening)return held(state,'取得開始時の残高が既存チェックポイントと相違');
  const expected=old.receipts.filter(r=>r.date>=from&&r.date<=through);
  const overlap=rows.filter(r=>r.date<=old.through);
  if(expected.length!==overlap.length||expected.some((r,i)=>txHash(overlap[i])!==r.transactionHash||signature(r)!==signature(overlap[i])))return held(state,'重複取得期間の明細が相違・欠落');
  if(through<=old.through){
   const expectedClosing=expected.at(-1)?.balance??expectedOpening;
   if(expectedClosing!==closing)return held(state,'再取得時の残高が相違');
  }
 }
 const bankRows=state.bankEntries||[],decisions=plan.decisions,claims=new Set(),receipts=[],choices=Object.create(null),ids=[];
 for(let i=0;i<rows.length;i++){
  const r=rows[i],d=decisions[i],known=byHash.get(txHash(r));
  let ledgerId;
  if(known){
   const found=bankRows.filter(e=>e.id===known.ledgerId&&e.accountId===accountId);
   if(signature(known)!==signature(r)||found.length!==1||entrySig(found[0])!==signature(r))return held(state,'登録済み取引が変更・削除されている',decisions);
   ledgerId=known.ledgerId;
  }else{
   if(old&&r.date<=old.through)return held(state,'取得済み日付の未知取引',decisions);
   if(d.status==='hold')return held(state,d.reason,decisions);
   ledgerId=d.ledgerId||'official:'+r.key;
   if(byLedger.has(ledgerId))return held(state,'別の公式取引に対応済みの帳簿明細',decisions);
   if(d.status==='match_candidate')choices[r.key]={action:'match',id:ledgerId};
   if(d.status==='add_candidate'){choices[r.key]={action:'add',category:d.category,reviewed:false};ids.push(ledgerId);}
  }
  if(claims.has(ledgerId))return held(state,'複数の公式明細が同じ帳簿明細に対応',decisions);
  claims.add(ledgerId);receipts.push({transactionHash:txHash(r),ledgerId,date:r.date,kind:r.kind,amount:r.amount,balance:r.balance});
 }
 // Verified repeats never write or change the provider checkpoint.
 if(old&&through<=old.through)return {status:'repeat',reason:'確認済みの完全一致',decisions,next:state,changes:0,advanced:false};
 let draft;
 try{
  // Reuse the ledger's existing safe registration function. This creates a
  // copy; persistence remains the future authorized caller's responsibility.
  const queue=[...ids],result=Bank.prepareRegistration({rows},state,accountId,choices,categories,()=>queue.shift(),normalizeMemo);
  if(queue.length)return held(state,'登録候補IDの対応が不完全',decisions);
  draft=result.next;
 }catch(e){return held(state,'帳簿の登録候補を確定できない',decisions)}
 const verified=[...(old?.receipts||[]),...receipts.filter(r=>!byHash.has(r.transactionHash))];
 for(const r of receipts){
  const entries=(draft.bankEntries||[]).filter(e=>e.id===r.ledgerId&&e.accountId===accountId);
  if(entries.length!==1||entrySig(entries[0])!==signature(r))return held(state,'登録候補と公式明細の最終照合が相違',decisions);
 }
 const scope={provider,accountHash,ledgerAccountId:accountId,from:old?.from??from,through,opening:old?.opening??opening,closing,receipts:verified};
 const nextHistory={version:1,accounts:[...history.accounts.filter(a=>scopeKey(a.provider,a.accountHash)!==k),scope]};
 if(!validHistory(nextHistory))return held(state,'公式明細履歴の保存上限または整合性エラー',decisions);
 return {status:'ready',reason:'帳簿明細と取得済み期間を同時保存可能',decisions,next:{...draft,officialBankSync:nextHistory},changes:receipts.filter(r=>!byHash.has(r.transactionHash)).length,advanced:true};
}
// Pure prepare + one synchronous atomic store callback. A failed write returns
// original state; no separate cursor/ack update, nor external async operation.
// Future connector must hold its authorization/ledger serialization lock.
function save(state,packet,binding,categories,persist,normalizeMemo){
 const draft=prepare(state,packet,binding,categories,normalizeMemo);
 if(draft.status!=='ready')return draft;
 try{
  if(persist(draft.next)!==true)return held(state,'保存失敗：取得済み期間を進めない',draft.decisions);
 }catch(e){return held(state,'保存失敗：取得済み期間を進めない',draft.decisions)}
 return {...draft,status:'saved'};
}
return Object.freeze({validHistory,prepare,save});
});
