/* Stage 6-B: internal read-only reconciliation planner for future authorized bank adapters.
 * NOT a provider API, not a login implementation, no network, no import/commit bridge.
 * An adapter must first authenticate and map a provider response to this internal schema.
 * All identifiers must already be scoped pseudonymous digests, never raw account numbers.
 */
(function(root,factory){
 const api=factory(typeof module==='object'&&module.exports?require('./ledger-bank-import.js'):root.LedgerBankImport);
 if(typeof module==='object'&&module.exports)module.exports=api;else root.LedgerOfficialSync=api;
})(globalThis,Bank=>{
'use strict';
const SCHEMA='ledger.official-bank.v1',providers=new Set(['resona','yucho']),MAX=2000;
const reject=()=>{throw Error('公式API用の内部明細形式・残高連続性が不正です。')};
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,k)=>obj(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const integer=v=>Number.isSafeInteger(v)&&Math.abs(v)<=999999999;
const memo=v=>typeof v==='string'&&v.length<=120&&v===v.trim()&&!/[\x00-\x1f\x7f@＠]|https?:\/\/|www\.|[0-9]{8,}|認証|パスワード|口座番号|カード番号|電話番号|住所/i.test(v);
const signed=r=>r.kind==='income'?r.amount:-r.amount;
const rowKeys=['transactionHash','date','kind','amount','balance','memo','status','currency'];
function normalize(packet){
 if(!keys(packet,['schema','provider','accountHash','from','through','opening','closing','complete','rows'])||
   packet.schema!==SCHEMA||!providers.has(packet.provider)||!hash(packet.accountHash)||packet.complete!==true||
   !date(packet.from)||!date(packet.through)||packet.from>packet.through||
   !integer(packet.opening)||!integer(packet.closing)||!Array.isArray(packet.rows)||packet.rows.length>MAX)reject();
 let balance=packet.opening,previous=packet.from;const seen=new Set(),rows=[];
 for(const r of packet.rows){
  if(!keys(r,rowKeys)||!hash(r.transactionHash)||seen.has(r.transactionHash)||!date(r.date)||r.date<previous||r.date>packet.through||
   !['income','expense'].includes(r.kind)||!integer(r.amount)||r.amount<=0||!integer(r.balance)||!memo(r.memo)||r.status!=='booked'||r.currency!=='JPY')reject();
  balance+=signed(r);if(!integer(balance)||balance!==r.balance)reject();
  seen.add(r.transactionHash);previous=r.date;
  rows.push(Object.freeze({date:r.date,kind:r.kind,amount:r.amount,balance:r.balance,memo:r.memo||'摘要なし',
   key:packet.provider+':'+packet.accountHash+':'+r.transactionHash}));
 }
 if(balance!==packet.closing)reject();
 return Object.freeze({provider:packet.provider,accountHash:packet.accountHash,from:packet.from,through:packet.through,opening:packet.opening,closing:packet.closing,rows:Object.freeze(rows)});
}
// Exact matches are only candidates until a provider/account binding is verified.
// Unknown or conflicted source rows are held; no data or cursors are written.
function plan(packet,state,binding,categories){
 const normalized=normalize(packet);
 if(!keys(binding,['provider','accountHash','ledgerAccountId'])||binding.provider!==normalized.provider||binding.accountHash!==normalized.accountHash||
  typeof binding.ledgerAccountId!=='string'||!(state.bankAccounts||[]).some(a=>a.id===binding.ledgerAccountId))reject();
 const accountId=binding.ledgerAccountId,rows=Bank.candidates({rows:normalized.rows},state,accountId);
 const suggestions=Bank.suggestions(rows,state,accountId,categories);
 const claims=new Map(),tuples=new Map();
 const tuple=r=>JSON.stringify([r.date,r.kind,r.amount,r.balance]);
 for(const r of rows){
  const k=tuple(r);tuples.set(k,(tuples.get(k)||0)+1);
  for(const e of [...r.exact,...r.match])claims.set(e.id,(claims.get(e.id)||0)+1);
 }
 // Stable ID comparisons must precede approximate cross-channel matching.
 // The candidate key is intentionally not a raw provider transaction identifier.
 const decisions=rows.map(r=>{
  const stableId='official:'+r.key;
  const stored=(state.bankEntries||[]).filter(e=>e.id===stableId);
  const result=(status,reason,extra={})=>Object.freeze({key:r.key,status,reason,date:r.date,kind:r.kind,amount:r.amount,...extra});
  if(stored.length){
   const e=stored[0];
   return stored.length===1&&e.accountId===accountId&&e.date===r.date&&e.kind===r.kind&&e.amount===r.amount&&(e.passbookBalance??e.balance)===r.balance
    ?result('existing','同じ公式明細IDが登録済み'):result('hold','公式明細IDの内容が既存記録と相違');
  }
  if(tuples.get(tuple(r))!==1||r.split||r.exact.length>1||r.match.length>1)return result('hold','同日・同額・残高または内訳が曖昧');
  if(r.exact.length===1){
   const e=r.exact[0];
   if(r.same.length===1&&claims.get(e.id)===1)return result('existing','日付・入出金・金額・残高が一意に一致',{ledgerId:e.id});
   return result('hold','既存明細への対応が複数');
  }
  if(r.other.length)return result('hold','現金・他口座・電子決済との関連候補');
  const suggestion=suggestions[r.key];
  if(r.same.length){
   return suggestion?.action==='match'&&claims.get(suggestion.id)===1?result('match_candidate','摘要も一致する既存明細',{ledgerId:suggestion.id}):result('hold','同日・同額の既存明細を確認');
  }
  if(r.canAdd&&suggestion?.action==='add'&&suggestion.category!=='その他'&&suggestion.category!=='現金振替'&&suggestion.category!=='口座間振替'){
   return result('add_candidate','確定明細・残高連続性と科目候補を確認',{ledgerId:stableId,category:suggestion.category});
  }
  return result('hold','未分類・振替・支払元が不明');
 });
 const counts={existing:0,hold:0,match_candidate:0,add_candidate:0};
 for(const r of decisions)counts[r.status]++;
 return Object.freeze({provider:normalized.provider,accountId,counts:Object.freeze(counts),decisions:Object.freeze(decisions),mutated:false,liveApiConnected:false});
}
return Object.freeze({SCHEMA,normalize,plan});
});
