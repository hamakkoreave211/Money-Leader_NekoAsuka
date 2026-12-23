/* Private scheduled publisher's pure validation stage. No network or secrets.
 * Candidate rows must be independently verified against authorised sources.
 * Keep all input/output files private; never commit personal transaction data. */
'use strict';
const fs = require('node:fs');
const {webcrypto} = require('node:crypto');
const A = require('../app/src/main/assets/ledger-auto-delta.js');
const Import = require('../app/src/main/assets/ledger-import.js');
const SCHEMA='neko-money-delta-v1';
const digest=x=>A.digest(x,webcrypto);
const held=reason=>({status:'held',reason});
function validBackup(s) {
 return s && s.version===1 && Number.isSafeInteger(s.dataRevision) && s.dataRevision>=194 &&
  ['entries','bankEntries','orders','purchaseRecords','paypayTransactions','notificationRecords','bankAccounts'].every(k=>Array.isArray(s[k])) &&
  A.validHistory(s.autoDeltaHistory);
}
async function acknowledgement(s,current) {
 if(!validBackup(s))return held('invalid_backup');
 A.validate(current);
 const h=s.autoDeltaHistory;
 if(current.kind==='connection')return h?held('stream_reset_or_stale_file'):{status:'acknowledged'};
 if(!h || h.revision<current.revision){
  // Do not replace an unacknowledged packet. Diagnose a changed base only
  // when this backup appears to be its immediate predecessor.
  const predecessor=h?h.streamId===current.streamId&&h.revision===current.revision-1:current.revision===1;
  if(predecessor&&(s.dataRevision!==current.baseRevision||await digest(s)!==current.baseHash))
   return held('pending_base_changed');
  return held('waiting_ack');
 }
 if(h.streamId!==current.streamId || h.revision!==current.revision || h.packetHash!==await digest(current))
  return held('acknowledgement_mismatch');
 for(let i=0;i<current.packet.rows.length;i++){
  const {id,...facts}=current.packet.rows[i],{id:eid,...proof}=current.evidence[i];
  if(h.receipts[proof.eventHash]!==await digest({facts,proof}))return held('receipt_mismatch');
 }
 return {status:'acknowledged'};
}
async function paypayCandidates(s,csvBytes) {
 if(!csvBytes.length)return {rows:[],evidence:[],reviewCount:0};
 const text=Import.combineCsv(csvBytes.map(b=>Import.decode(b).text));
 const records=await Import.parse(text,webcrypto,s.paypayTransactions);
 const old=new Map(s.paypayTransactions.map(t=>[t.id,t])),rows=[],evidence=[];
 let reviewCount=0;
 for(const record of records){
  if(old.has(record.id)){
   const prior=old.get(record.id);
   if(!['id','date','time','type','out','inc','merchant','method','balanceIn','pointsIn','balanceOut','pointsOut'].every(k=>prior[k]===record[k]))throw Error('Existing PayPay transaction differs');
   continue;
  }
  // Charge/source or unclear funding require independent corroboration. This
  // path accepts only fully allocated PayPay spending, refunds and rewards.
  if(record.type==='チャージ'||record.balanceOut+record.pointsOut!==record.out||
     record.balanceIn+record.pointsIn!==record.inc){reviewCount++;continue;}
  rows.push({id:record.id,type:'paypay',record});
  evidence.push({id:record.id,eventHash:record.id,status:'settled',funding:'paypay',
   category:'review',channels:['official-csv']});
 }
 return {rows,evidence,reviewCount};
}
async function produce(s,current,candidates) {
 const ack=await acknowledgement(s,current);
 if(ack.status!=='acknowledged')return ack;
 if(!Array.isArray(candidates?.rows)||!Array.isArray(candidates?.evidence)||
    candidates.rows.length!==candidates.evidence.length||candidates.rows.length>100)
  return held('invalid_candidate_batch');
 if(!candidates.rows.length)return {status:'unchanged',reason:'no_verified_changes'};
 const {rows,evidence}=candidates;
 // Deterministic batch identity across retries; a new base/stream gets a new batch.
 const revision=current.revision+1,baseHash=await digest(s);
 const batchId='auto_'+await digest({streamId:current.streamId,revision,baseHash,rows,evidence});
 const p={schema:A.SCHEMA,kind:'delta',streamId:current.streamId,revision,
  baseRevision:s.dataRevision,baseHash,packet:{schema:SCHEMA,batchId,rows},evidence};
 const raw=JSON.stringify(p);
 const plan=await A.prepare(s,A.parse(raw),current.streamId,webcrypto);
 if(plan.status!=='ready')return held('candidate_rejected');
 if(!plan.changes)return {status:'unchanged',reason:'already_registered'};
 return {status:'ready',revision,changes:plan.changes,raw};
}
// Explicit recovery, never called by the periodic producer. The caller must
// have stopped the sole publisher and confirmed a newly exported device
// backup and the pending packet hash. Keep the same revision and evidence;
// the device still rejects a replacement if the old packet was applied.
async function rebasePending(s,current,expectedHash) {
 if(!validBackup(s))return held('invalid_backup');
 A.validate(current);
 if(current.kind!=='delta'||expectedHash!==await digest(current))return held('pending_identity_mismatch');
 const h=s.autoDeltaHistory;
 if(h?h.streamId!==current.streamId||h.revision!==current.revision-1:current.revision!==1)
  return held('not_pending_predecessor');
 if(s.dataRevision<current.baseRevision)return held('older_backup');
 const baseHash=await digest(s);
 if(current.baseHash===baseHash&&s.dataRevision===current.baseRevision)return held('base_unchanged');
 const p={...current,baseRevision:s.dataRevision,baseHash};
 const raw=JSON.stringify(p);
 let plan;
 try{plan=await A.prepare(s,A.parse(raw),p.streamId,webcrypto)}catch(e){return held('candidate_rejected')}
 if(plan.status!=='ready')return held('candidate_rejected');
 return {status:'ready',revision:p.revision,changes:plan.changes,raw};
}
module.exports={acknowledgement,paypayCandidates,produce,rebasePending};
async function main(){
 const [backup,current,normalized,out,...csv]=process.argv.slice(2);
 if(!backup||!current||!normalized||!out||csv.length>10)throw Error('Usage: node tools/produce_auto_delta.cjs BACKUP CURRENT_DELTA CANDIDATES NEW_OUTPUT [VERIFIED_PAYPAY_CSV ...]');
 const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
 const s=read(backup),p=A.parse(fs.readFileSync(current,'utf8'));
 const ack=await acknowledgement(s,p);
 if(ack.status!=='acknowledged'){console.log(JSON.stringify(ack));return;}
 const c=read(normalized);
 if(!Array.isArray(c.rows)||!Array.isArray(c.evidence)||c.rows.length!==c.evidence.length)throw Error('Invalid normalized candidate shape');
 const pp=await paypayCandidates(s,csv.map(f=>fs.readFileSync(f)));
 const result=await produce(s,p,{rows:[...c.rows,...pp.rows],evidence:[...c.evidence,...pp.evidence]});
 const {raw,...status}=result;
 if(result.status==='ready')fs.writeFileSync(out,raw,{flag:'wx',mode:0o600});
 console.log(JSON.stringify({...status,paypayReviewCount:pp.reviewCount}));
}
if(require.main===module)main().catch(()=>{console.error('Validation failed; no file published.');process.exitCode=1});
