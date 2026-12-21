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
 console.log('PASS: all five real-source adapters, canonical Amazon order scope, Paidy distinct identity, wallet proof, no inferred date, no raw IDs or ledger mutation');
})().catch(e=>{console.error(e);process.exit(1)});
