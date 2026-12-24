const assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const A=require('../app/src/main/assets/ledger-auto-delta.js');
const S='1'.repeat(32),hash=n=>String(n).repeat(64),base={dataRevision:194,entries:[],bankEntries:[],bankAccounts:[{id:'bank1'}],orders:[],supportPlans:[],purchaseRecords:[],paypayTransactions:[],notificationRecords:[]};
const cash={id:'cash1',type:'cash',date:'2026-12-21',kind:'expense',category:'食費',memo:'商品',amount:537,items:[{name:'商品',amount:537,category:'食費'}]};
const proof=(r,n=2)=>({id:r.id,eventHash:hash(n),status:'settled',funding:r.type,category:'review',channels:['receipt','handwritten-note']});
const envelope=async(s,rows,evidence,revision=(s.autoDeltaHistory?.revision??0)+1)=>({schema:A.SCHEMA,kind:'delta',streamId:S,revision,baseRevision:s.dataRevision,baseHash:await A.digest(s,webcrypto),packet:{schema:'neko-money-delta-v1',batchId:'a'+revision,rows},evidence});
const plan=(s,p,b=S)=>A.prepare(s,p,b,webcrypto);
(async()=>{
 const original=JSON.stringify(base);
 assert.equal((await plan(base,A.parse(JSON.stringify({schema:A.SCHEMA,kind:'connection',streamId:S,revision:0})))).status,'empty');
 const p=await envelope(base,[cash],[proof(cash)]);
 const result=await plan(base,p);
 assert.equal(result.status,'ready');assert.equal(result.changes,1);
 assert.equal(result.next.entries[0].category,'その他');assert.equal(result.next.entries[0].items[0].category,'その他');
 assert.match(result.next.entries[0].memo,/^その他（要確認）/);
 assert.equal(JSON.stringify(base),original);
 assert.equal((await plan(result.next,p)).status,'repeat');
 // v161: a valid-shaped but damaged receipt history must never be
 // displayed as an acknowledged repeat. A reset seed must also hold.
 const reset={schema:A.SCHEMA,kind:'connection',streamId:S,revision:0};
 const saved=JSON.stringify(result.next);
 for(const receipts of [{},{[p.evidence[0].eventHash]:hash(9)}]){
  const damaged={...result.next,autoDeltaHistory:{...result.next.autoDeltaHistory,receipts}};
  assert(A.validHistory(damaged.autoDeltaHistory));const old=JSON.stringify(damaged);
  const bad=await plan(damaged,p);
  assert.equal(bad.status,'held');assert.match(bad.reason,/受領記録/);
  assert.equal(bad.next,damaged);assert.equal(bad.changes,0);assert.equal(JSON.stringify(damaged),old);
 }
 const resetResult=await plan(result.next,reset);
 assert.equal(resetResult.status,'held');assert.match(resetResult.reason,/初期/);
 assert.equal(resetResult.next,result.next);assert.equal(resetResult.changes,0);assert.equal(JSON.stringify(result.next),saved);

 assert.equal((await plan({...base,entries:[{date:'2026-12-20',kind:'expense',amount:537}]},p)).status,'held');
 assert.equal((await plan(base,p,'2'.repeat(32))).status,'held');
 const changed={...p,packet:{...p.packet,batchId:'other'}};
 assert.equal((await plan(result.next,changed)).status,'held');
 const again={...cash,id:'cash2'};
 const repeat=await plan(result.next,await envelope(result.next,[again],[proof(again)]));
 assert.equal(repeat.status,'ready');assert.equal(repeat.changes,0);assert.equal(repeat.next.entries.length,1);
 assert.equal((await plan(result.next,await envelope(result.next,[{...again,amount:538}],[proof(again)]))).status,'held');
 assert.equal((await plan(result.next,await envelope(result.next,[again],[proof(again,3)]))).status,'held');
 assert.equal((await plan(base,await envelope(base,[cash,{...cash,id:'cash2'}],[proof(cash),proof({...cash,id:'cash2'},3)]))).status,'held');
 const mail=await envelope(base,[cash],[{...proof(cash),channels:['gmail']}]);await assert.rejects(()=>plan(base,mail));
 const unknown=await envelope(base,[{...cash,accountId:'x'}],[proof(cash)]);await assert.rejects(()=>plan(base,unknown));
 const bank={id:'bank1',type:'bank',date:'2026-12-20',kind:'income',category:'給与',memo:'給与',amount:12345,accountId:'bank1',passbookBalance:22345};
 const bp={...proof(bank),channels:['bank-statement'],category:'confirmed',funding:'bank'};
 const b=await plan(base,await envelope(base,[bank],[bp]));assert.equal(b.status,'ready');assert.equal(b.next.bankEntries.length,1);
 const br=await plan(base,await envelope(base,[bank],[{...bp,category:'review'}]));assert.equal(br.next.bankEntries[0].bankImportUnclassified,true);
 const pp={id:'pp1',type:'paypay',record:{id:hash(6),date:'2026-12-21',time:'12:01:00',type:'支払い',out:400,inc:0,merchant:'テスト',method:'残高',balanceIn:0,pointsIn:0,balanceOut:400,pointsOut:0}};
 const ppProof={...proof(pp,6),funding:'paypay',channels:['official-csv']};
 const ppPlan=await plan(base,await envelope(base,[pp],[ppProof]));
 assert.equal(ppPlan.status,'ready');assert.equal(ppPlan.next.paypayTransactions[0].autoNeedsReview,true);
 const PayPay=require('../app/src/main/assets/ledger-paypay.js');
 assert.equal(PayPay.postings(ppPlan.next,'2026-12',new Map()).rows[0].category,'その他');
 assert.equal(PayPay.reviewState({...ppPlan.next.paypayTransactions[0],review:{category:'食費',evidence:[]}},new Map()).pending,false);
 const order={id:'order1',type:'order',orderId:'111-2222222-3333333',date:'2026-12-21',amount:123,summary:'注文',sources:['amazon'],schedule:[]};
 const purchase={id:'purchase1',type:'purchase',date:'2026-12-21',dateBasis:'購入日',site:'Amazon',memo:'注文',kind:'expense',amount:123,status:'購入',sources:['公式明細'],links:['order:'+order.orderId]};
 const ref=(r,n)=>({id:r.id,eventHash:hash(n),status:'reference',funding:'reference',category:'reference',channels:['gmail']});
 const o=await plan(base,await envelope(base,[order,purchase],[ref(order,4),ref(purchase,5)]));
 assert.equal(o.status,'ready');assert.equal(o.next.orders.length,1);assert.equal(o.next.purchaseRecords.length,1);assert.equal(o.next.entries.length,0);
 assert.equal((await plan(base,await envelope(base,[purchase],[ref(purchase,5)]))).status,'held');
 // A manually allocated original bank transaction must not be imported
 // again as a new income/expense. Preserve the original and both parts.
 const originalBank={...bank,id:'basebank',amount:12345};
 const parts=[{...originalBank,amount:7000,supportSource:'basebank',reconcileOriginal:originalBank},{...originalBank,id:'part2',amount:5345,supportSource:'basebank'}];
 const splitState={...base,bankEntries:parts};
 const splitBefore=JSON.stringify(splitState);
 assert.equal((await plan(splitState,await envelope(splitState,[bank],[bp]))).status,'held');
 assert.equal(JSON.stringify(splitState),splitBefore);
 const invalidSplit={...splitState,bankEntries:[parts[0],{...parts[1],amount:5300}]};
 const otherBank={...bank,amount:111};
 assert.equal((await plan(invalidSplit,await envelope(invalidSplit,[otherBank],[bp]))).status,'held');
 // A new linked purchase must not silently duplicate a stored unlinked
 // history row. A genuinely distinct date basis (order vs payment) may coexist.
 const unlinked={...purchase,id:'unlinked',links:[]};delete unlinked.type;
 const previous={...base,orders:o.next.orders,purchaseRecords:[unlinked]};
 assert.equal((await plan(previous,await envelope(previous,[purchase],[ref(purchase,5)]))).status,'held');
 const differentBasis={...purchase,dateBasis:'支払日'};
 assert.equal((await plan(previous,await envelope(previous,[differentBasis],[ref(differentBasis,5)]))).status,'ready');
 console.log('PASS: bank split replay and invalid original held; unlinked versus linked purchase duplicate held; distinct date basis preserved');
 assert.equal(A.retryDelay('ok',4),10000);assert.equal(A.retryDelay('held'),15000);
 assert.deepEqual([1,2,3,4,5,100].map(n=>A.retryDelay('error',n)),[15000,30000,60000,120000,120000,120000]);
 assert.throws(()=>A.parse(' '.repeat(A.MAX_BYTES+1)));
 console.log('PASS: atomic auto delta, backup identity, receipt replay, duplicates, proof, reference links, category review and rollback');
})().catch(e=>{console.error(e);process.exit(1)});
