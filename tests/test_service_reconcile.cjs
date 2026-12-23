const assert=require('node:assert/strict'),P=require('../app/src/main/assets/ledger-service-reconcile.js'),crypto=require('node:crypto').webcrypto;
const h=c=>c.repeat(64),ts=Date.parse('2026-12-20T12:00:00+09:00');
const services=P.SERVICES;
function notice(service,overrides={}){
 return {id:h('a'),service,origin:'Gmail API（取引メール）',event:'注文',amount:500,receivedAt:ts,disposition:'reference',details:{date:'2026-12-20',dateBasis:'注文日',gmailReceiptHash:h('b')},...overrides};
}
(async()=>{
 for(const service of services){
  const r=notice(service),s={notificationRecords:[r],entries:[{id:'local',date:'2026-12-20',kind:'expense',amount:500,payment:service,category:'その他',memo:'秘密の商品'}],purchaseRecords:[]};
  const before=JSON.stringify(s),p=await P.prepare(s,service,'2026-12',crypto);
  assert.equal(JSON.stringify(s),before);assert.equal(p.incoming.length,1);assert.equal(p.known.length,1);
  assert.deepEqual(p.incoming[0],[h('a'),h('b'),20261220,1,500,4,9,4]);
  assert.equal(p.known[0][3],2);assert.equal(p.known[0][1],null);assert.equal(p.known[0][6],9);
  assert(!JSON.stringify([p.incoming,p.known]).includes('秘密の商品'));assert(!JSON.stringify([p.incoming,p.known]).includes('"local"'));
 }
 const amazonId='123-1234567-1234567';
 const s={notificationRecords:[notice('Amazon',{details:{date:'2026-12-20',dateBasis:'注文日',amazonOrderId:amazonId}})],orders:[{id:amazonId,date:'2026-12-20',amount:700,amazonAmount:500,sources:['amazon','paidy']}]};
 const p=await P.prepare(s,'Amazon','2026-12',crypto);assert.equal(p.incoming[0][1],p.known[0][1]);assert.equal(p.known[0][4],500);assert(!JSON.stringify(p).includes(amazonId));
 const paidy=await P.prepare({...s,notificationRecords:[notice('Paidy')]},'Paidy','2026-12',crypto);assert.equal(paidy.known[0][1],null);assert.equal(paidy.known[0][4],700);
 const refund=notice('Uber Eats',{event:'返金',amount:null,details:{gmailReceiptHash:h('b')}});
 const unknown=await P.prepare({notificationRecords:[refund]},'Uber Eats','2026-12',crypto);assert.equal(unknown.incoming[0][2],0);assert.equal(unknown.incoming[0][4],0);
 for(const service of ['メルペイ','Google Play']){
  const origin=service==='メルペイ'?'メルカリ（メルペイ）':'Google Play';
  const r=notice(service,{event:'支払い',origin,disposition:'wallet',details:{date:'2026-12-20',dateBasis:'取引日',time:'11:59:00',method:service+'残高',merchant:'仮店舗',walletHash:h('c')}});
  const w=await P.prepare({notificationRecords:[r]},service,'2026-12',crypto);
  assert.deepEqual(w.incoming[0],[h('a'),h('c'),20261220,2,500,1,2,5]);
 }
 await assert.rejects(P.prepare(s,'PayPay','2026-12',crypto));
 await assert.rejects(P.prepare(s,'Amazon','2026-13',crypto));
 const empty=await P.prepare(s,'Amazon','2026-11',crypto);assert.equal(empty.incoming.length,0);
 // Six-service review: similar amounts of unrelated services never prove settlement.
 const payment=(service,i,extra={})=>notice(service,{id:i.toString(16).padStart(64,'0'),event:'支払い',details:{date:'2026-12-20',dateBasis:'取引日',gmailReceiptHash:(100+i).toString(16).padStart(64,'0')},...extra});
 const records=P.PAYMENT_SERVICES.map((service,i)=>payment(service,i+1));
 const ledger=(id,service,extra={})=>({id,payment:service,kind:'expense',date:'2026-12-20',amount:500,category:'その他',...extra});
 const payments={notificationRecords:records,entries:[ledger('other','楽天ペイ')]};
 const before=JSON.stringify(payments);
 for(const service of P.PAYMENT_SERVICES)assert.equal(P.reviewPayments(payments)[service].missing,1,service);
 assert.equal(JSON.stringify(payments),before);
 const candidates={...payments,entries:[...payments.entries,...P.PAYMENT_SERVICES.map((service,i)=>ledger('row'+i,service,service==='Paidy'?{category:'Paidy'}:{}))]};
 for(const service of P.PAYMENT_SERVICES)assert.equal(P.reviewPayments(candidates)[service].rows[0].status,'candidate',service);
 const transfer={...payments,entries:[ledger('transfer','PayPay',{transferId:'x'}),ledger('charge','Google Play',{walletMode:'cash-charge'}),ledger('purchase','Paidy',{items:[{name:'仮商品'}]})]};
 for(const service of ['PayPay','Google Play','Paidy'])assert.equal(P.reviewPayments(transfer)[service].missing,1,service);
 const next={...payments,entries:[ledger('next','Uber Eats',{date:'2026-12-21'})]};
 assert.equal(P.reviewPayments(next)['Uber Eats'].rows[0].status,'date-difference');
 const repeated={...candidates,notificationRecords:[...records,payment('PayPay',12)]};
 assert(P.reviewPayments(repeated).PayPay.rows.every(r=>r.status==='ambiguous'));
 const refundState={notificationRecords:[payment('メルペイ',13,{event:'返金',details:{date:'2026-12-20',dateBasis:'返金日'}})],entries:[ledger('p','メルペイ')]};
 assert.equal(P.reviewPayments(refundState)['メルペイ'].rows[0].status,'missing');
 refundState.entries.push(ledger('refund','メルペイ',{kind:'income',category:'返金'}));
 assert.equal(P.reviewPayments(refundState)['メルペイ'].rows[0].status,'candidate');
 for(const [event,status] of [['注文','order-reference'],['請求・支払予定','bill-reference'],['チャージ','nonpayment-reference'],['ポイント','nonpayment-reference']]){
  const q=P.reviewPayments({notificationRecords:[payment('Paidy',15,{event})]});
  assert.equal(q.Paidy.rows[0].status,status);assert.equal(q.Paidy.missing,0);
 }
 const noDate=P.reviewPayments({notificationRecords:[payment('Amazon',16,{details:{}})]});
 assert.equal(noDate.Amazon.rows[0].status,'details-needed');
 const N=require('../app/src/main/assets/ledger-notifications.js');
 assert(N.reconcile(s).matched.has(s.notificationRecords[0].id)); // Amazon amount, not combined Paidy amount
 // Cross-book review does not count order/reference rows as money or
 // treat identical values in one book as duplicate transactions.
 const doc={source:'receipt',date:'2026-12-20',kind:'expense',amount:500,memo:'商品',receiptKey:'physical-receipt-A'};
 const cashA=ledger('cashA','Amazon',{documentEvidence:[doc,{...doc,source:'note'}]}),cashB=ledger('cashB','楽天ペイ',{documentEvidence:[doc]});
 const bankA={id:'bankA',accountId:'bank',date:'2026-12-20',kind:'expense',amount:500,category:'食費',memo:'購入',passbookBalance:9000};
 const crossState={entries:[cashA,cashB],bankEntries:[bankA],orders:[{id:'orderA',date:bankA.date,amount:500}],purchaseRecords:[{id:'purchaseA',date:bankA.date,amount:500,links:['entry:missing']}],notificationRecords:[]};
 const snapshot=JSON.stringify(crossState),cross=P.reviewCrossChannels(crossState);
 assert.equal(JSON.stringify(crossState),snapshot);assert.equal(cross.counts['領収書'],2);assert.equal(cross.counts['手書きノート'],1);
 assert.equal(cross.findings.filter(x=>x.status==='cross-candidate').length,1);assert.equal(cross.findings.filter(x=>x.status==='receipt-reused').length,1);assert.equal(cross.findings.filter(x=>x.status==='missing-link').length,1);
 assert(!P.reviewCrossChannels({entries:[cashA,{...cashB,documentEvidence:[]}]}).findings.length);
 assert(!P.reviewCrossChannels({entries:[cashA],bankEntries:[bankA]},N.reconcile({}),new Map([['bankA','cashA']])).findings.length);
 assert(!P.reviewCrossChannels({entries:[cashA],bankEntries:[{...bankA,category:'現金振替'}]}).findings.length);
 assert(P.reviewCrossChannels({bankEntries:[bankA,{...bankA,id:'bankB'}]}).findings.some(x=>x.status==='bank-duplicate'));
 const transferOut={...bankA,category:'口座間振替',transferId:'pairA'},transferIn={...transferOut,id:'bankB',accountId:'bank2',kind:'income'};
 assert(!P.reviewCrossChannels({bankEntries:[transferOut,transferIn]}).findings.length);
 assert(P.reviewCrossChannels({bankEntries:[transferOut]}).findings.some(x=>x.status==='transfer-conflict'));
 assert(P.reviewCrossChannels({bankEntries:[transferOut,{...transferIn,amount:501}]}).findings.some(x=>x.status==='transfer-conflict'));

 assert(P.reviewCrossChannels({entries:[{...cashA,documentEvidence:[{...doc,amount:501}]}]}).findings.some(x=>x.status==='document-conflict'));
 const original={...bankA,amount:1000},parts=[{...bankA,amount:400,supportSource:'bankA',reconcileOriginal:original},{...bankA,id:'bankB',amount:600,supportSource:'bankA'}];
 assert(!P.reviewCrossChannels({bankEntries:parts}).findings.length);
 assert(P.reviewCrossChannels({bankEntries:[parts[0],{...parts[1],amount:599}]}).findings.some(x=>x.status==='split-conflict'));
 console.log('PASS: cross-channel evidence, duplicate receipt keys, distinct same-value purchases, links, bank original amounts, transfers, immutability');
 console.log('PASS: six-service review, same-service exclusive candidates, transfers excluded, distinct orders/bills/charges, refunds, no ledger mutation');
 console.log('PASS: all five real-source adapters, canonical Amazon order scope, Paidy distinct identity, wallet proof, no inferred date, no raw IDs or ledger mutation');
})().catch(e=>{console.error(e);process.exit(1)});
