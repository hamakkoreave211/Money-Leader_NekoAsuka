'use strict';
const assert=require('node:assert/strict');
const {webcrypto,createHash}=require('node:crypto');
const A=require('../app/src/main/assets/ledger-auto-delta.js'),P=require('../tools/produce_auto_delta.cjs');
const hash=s=>createHash('sha256').update(s).digest('hex');
const seed={schema:A.SCHEMA,kind:'connection',streamId:'a'.repeat(32),revision:0};
const base={version:1,dataRevision:203,opening:0,entries:[],bankEntries:[],orders:[],purchaseRecords:[],paypayTransactions:[],notificationRecords:[],supportPlans:[],bankAccounts:[{id:'test-bank',name:'試験銀行',opening:0}]};
const expense=(i,date)=>({id:'cash'+i,type:'cash',date,kind:'expense',category:'食料品',memo:'合成試験',amount:1000+i});
const evidence=r=>({id:r.id,eventHash:hash('settled:'+r.id),status:'settled',funding:r.type==='cash'?'cash':'bank',category:'confirmed',channels:[r.type==='cash'?'receipt':'bank-statement']});
const candidate=r=>({rows:[r],evidence:[evidence(r)]});
const date=i=>new Date(Date.UTC(2026,9,1+i)).toISOString().slice(0,10);
const pack=r=>A.parse(r.raw);
(async()=>{
 const p=pack(await P.produce(base,seed,candidate(expense(0,date(0)))));
 const edited={...base,entries:[{id:'manual',date:date(0),kind:'income',category:'給与',memo:'合成',amount:999}]};
 assert.equal((await P.produce(base,p,candidate(expense(1,date(1))))).reason,'waiting_ack');
 assert.equal((await P.produce(edited,p,candidate(expense(1,date(1))))).reason,'pending_base_changed');
 assert.equal((await A.prepare(edited,p,seed.streamId,webcrypto)).status,'held');
 const fingerprint=await A.digest(p,webcrypto);
 assert.equal((await P.rebasePending(edited,p,'0'.repeat(64))).reason,'pending_identity_mismatch');
 assert.equal((await P.rebasePending(base,p,fingerprint)).reason,'base_unchanged');
 assert.equal((await P.rebasePending({...edited,dataRevision:202},p,fingerprint)).reason,'older_backup');
 const corrected=pack(await P.rebasePending(edited,p,fingerprint));
 assert.equal(corrected.revision,p.revision);assert.deepEqual(corrected.packet,p.packet);assert.deepEqual(corrected.evidence,p.evidence);
 const initial=JSON.stringify(edited);
 const fixed=await A.prepare(edited,corrected,seed.streamId,webcrypto);
 assert.equal(fixed.status,'ready');assert.equal(fixed.next.entries.length,2);assert.equal(JSON.stringify(edited),initial);
 const applied=(await A.prepare(base,p,seed.streamId,webcrypto)).next;
 assert.equal((await P.rebasePending(applied,p,fingerprint)).reason,'not_pending_predecessor');
 assert.equal((await A.prepare(applied,corrected,seed.streamId,webcrypto)).status,'held');
 const collision={...base,entries:[{id:'manual2',date:date(0),kind:'expense',category:'食料品',memo:'合成',amount:1000}]};
 assert.equal((await P.rebasePending(collision,p,fingerprint)).reason,'candidate_rejected');
 // 365 simulated publication/reception cycles. Private data is never used.
 let state=structuredClone(base),current=seed,expenses=0,income=0,balance=0;
 for(let day=0;day<365;day++){
  let row;
  if(day%7===0){balance+=5000+day;row={id:'bank'+day,type:'bank',date:date(day),kind:'income',category:'給与',memo:'合成試験',amount:5000+day,accountId:'test-bank',passbookBalance:balance};income+=row.amount}
  else {row=expense(day,date(day));expenses+=row.amount}
  const next=await P.produce(state,current,candidate(row));assert.equal(next.status,'ready','publish cycle '+day);
  const packet=pack(next);assert.equal(packet.revision,day+1);
  assert.equal((await P.produce(state,packet,candidate(row))).reason,'waiting_ack');
  const before=JSON.stringify(state),plan=await A.prepare(state,packet,seed.streamId,webcrypto);
  assert.equal(plan.status,'ready');assert.equal(plan.changes,1);assert.equal(JSON.stringify(state),before);
  // Simulate crash before commit, then same packet retry.
  if(day%17===0)assert.deepEqual((await A.prepare(state,packet,seed.streamId,webcrypto)).next,plan.next);
  // Simulate an ordinary save and subsequent restart from JSON bytes.
  state=JSON.parse(JSON.stringify({...plan.next,dataRevision:state.dataRevision+1}));
  assert.equal((await A.prepare(state,packet,seed.streamId,webcrypto)).status,'repeat');
  assert.equal((await P.acknowledgement(state,packet)).status,'acknowledged');
  if(current.kind==='delta')assert.equal((await A.prepare(state,current,seed.streamId,webcrypto)).status,'held');
  current=packet;
 }
 assert.equal(state.entries.length+state.bankEntries.length,365);
 assert.equal(state.entries.reduce((s,r)=>s+r.amount,0),expenses);
 assert.equal(state.bankEntries.reduce((s,r)=>s+r.amount,0),income);
 assert.equal(state.autoDeltaHistory.revision,365);assert.equal(Object.keys(state.autoDeltaHistory.receipts).length,365);
 console.log('PASS: explicit stale-base recovery, identity, older/conflicting/previously applied holds; 365 simulated days, restart, pre-save interruption, retry, receipt and old packet rejection; exact totals');
})().catch(e=>{console.error(e);process.exitCode=1});
