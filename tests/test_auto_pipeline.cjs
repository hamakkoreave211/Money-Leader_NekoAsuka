/* Synthetic integration regression. Never opens a real backup or a Drive file. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {webcrypto, createHash} = require('node:crypto');
const A = require('../app/src/main/assets/ledger-auto-delta.js');
const script = path.resolve(__dirname, '../tools/produce_auto_delta.cjs');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-synthetic-pipeline-'));
const write = (f, v) => fs.writeFileSync(path.join(root,f), JSON.stringify(v), {mode:0o600});
const read = f => fs.readFileSync(path.join(root,f),'utf8');
const exists = f => fs.existsSync(path.join(root,f));
const ref = (id, channel) => ({id,eventHash:createHash('sha256').update('synthetic:'+id).digest('hex'),
 status:'reference',funding:'reference',category:'reference',channels:[channel]});
const settled = (id,funding,channels,category='confirmed') => ({...ref(id,channels[0]),status:'settled',funding,category,channels});
const seed={schema:A.SCHEMA,kind:'connection',streamId:'9'.repeat(32),revision:0};
const backup={version:1,dataRevision:201,entries:[],bankEntries:[],orders:[],purchaseRecords:[],
 paypayTransactions:[],notificationRecords:[],supportPlans:[],bankAccounts:[{id:'fixture-bank-a'},{id:'fixture-bank-b'}]};
const order=(id,orderId,source,amount)=>({id,type:'order',orderId,date:'2026-12-01',amount,summary:'合成テスト',sources:[source],schedule:[]});
const purchase=(id,site,date,amount,links=[])=>({id,type:'purchase',date,dateBasis:'購入日',site,memo:'合成テスト',kind:'expense',amount,status:'購入参考',sources:['合成テスト'],links});
const bank=(id,accountId,date,amount)=>({id,type:'bank',date,kind:'income',category:'給与',memo:'合成テスト',amount,accountId,passbookBalance:10000+amount});
const orders=[order('amazon','999-0000000-0000001','amazon',111),order('paidy','999-0000000-0000002','paidy',222)];
const rows=[...orders,
 purchase('amazon_purchase','Amazon','2026-12-01',111,['order:'+orders[0].orderId]),
 purchase('paidy_purchase','Paidy','2026-12-01',222,['order:'+orders[1].orderId]),
 purchase('google_play','Google Play','2026-12-02',333),
 purchase('merpay','メルペイ','2026-12-03',444),
 {id:'uber_cash',type:'cash',date:'2026-12-04',kind:'expense',category:'食料品',memo:'合成テスト',store:'仮店舗',payment:'Uber Eats',cashSettlement:true,amount:555},
 bank('resona','fixture-bank-a','2026-12-06',666),
 bank('japanpost','fixture-bank-b','2026-12-07',777)];
const evidence=[ref('amazon','gmail'),ref('paidy','official-screen'),
 ref('amazon_purchase','gmail'),ref('paidy_purchase','official-screen'),ref('google_play','gmail'),
 ref('merpay','official-screen'),settled('uber_cash','cash',['receipt','handwritten-note'],'review'),
 settled('resona','bank',['bank-statement']),settled('japanpost','bank',['bank-statement'])];
function run(base,cur,cand,out,...csv){
 const r=spawnSync(process.execPath,[script,base,cur,cand,out,...csv].map((x,i)=>i===0?x:path.join(root,x)),{encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);
 return JSON.parse(r.stdout);
}
(async()=>{
 const I=require('../app/src/main/assets/ledger-export-import.js');
 const g=await I.google([JSON.stringify([{orderHistory:{orderId:'GPA.1111-2222-3333-44444',creationTime:'2026-12-01T01:00:00Z',lineItem:[{doc:{title:'合成注文'},quantity:'1'}],totalPrice:'¥333',refundAmount:'¥0'}}])],webcrypto);
 backup.officialExportReferences=I.mergeReferences(undefined,g).rows;
 write('backup.json',backup);write('current.json',seed);write('candidates.json',{rows,evidence});write('empty.json',{rows:[],evidence:[]});
 fs.writeFileSync(path.join(root,'paypay.csv'),
  '取引日,出金金額（円）,入金金額（円）,取引内容,取引先,取引方法,取引番号\n2026/12/05 12:01:01,888,,支払い,仮店舗,PayPay残高,synthetic-pipeline-1\n',
  {mode:0o600});
 const initial=read('backup.json'),initialSeed=read('current.json');
 const emitted=run('backup.json','current.json','candidates.json','out1.json','paypay.csv');
 assert.equal(emitted.status,'ready');assert.equal(emitted.revision,1);assert.equal(emitted.changes,10);
 assert.equal(read('backup.json'),initial);assert.equal(read('current.json'),initialSeed);
 assert.equal(fs.statSync(path.join(root,'out1.json')).mode&0o777,0o600);
 // Simulate byte-preserving receipt by the app, not a real Drive write.
 fs.copyFileSync(path.join(root,'out1.json'),path.join(root,'received.json'));
 const p=A.parse(read('received.json'));assert.equal(p.baseHash,await A.digest(backup,webcrypto));
 assert.equal(p.evidence.length,10);assert.equal(p.packet.rows.length,10);
 assert.equal(run('backup.json','received.json','candidates.json','pending.json').reason,'waiting_ack');
 assert(!exists('pending.json'));
 const plan=await A.prepare(backup,p,seed.streamId,webcrypto);
 assert.equal(plan.status,'ready');assert.equal(plan.changes,10);
 const saved={...plan.next,dataRevision:backup.dataRevision+1};
 assert.deepEqual(saved.officialExportReferences,backup.officialExportReferences);
 assert.equal(saved.entries.length,1);assert.equal(saved.entries[0].amount,555);
 assert.equal(saved.entries[0].category,'その他');assert.equal(saved.entries[0].cashSettlement,true);
 assert.equal(saved.bankEntries.length,2);assert.equal(saved.bankEntries.reduce((n,x)=>n+x.amount,0),1443);
 assert.equal(saved.orders.length,2);assert.equal(saved.purchaseRecords.length,4);
 assert.equal(saved.paypayTransactions.length,1);assert.equal(saved.paypayTransactions[0].out,888);
 assert.equal(Object.keys(saved.autoDeltaHistory.receipts).length,10);
 assert.equal((await A.prepare(saved,p,seed.streamId,webcrypto)).status,'repeat');
 assert.equal((await A.prepare({...backup, dataRevision:202},p,seed.streamId,webcrypto)).status,'held');
 write('ack.json',saved);
 assert.equal(run('ack.json','received.json','empty.json','empty-out.json','paypay.csv').status,'unchanged');
 assert(!exists('empty-out.json'));
 const next=purchase('next_purchase','Google Play','2026-12-08',999);
 write('next.json',{rows:[next],evidence:[ref(next.id,'gmail')]});
 assert.equal(run('ack.json','received.json','next.json','out2.json').revision,2);
 const p2=A.parse(read('out2.json'));assert.equal(p2.revision,2);assert.equal(p2.baseHash,await A.digest(saved,webcrypto));
 assert.equal((await A.prepare(saved,p2,seed.streamId,webcrypto)).status,'ready');
 const badAck={...saved,autoDeltaHistory:{...saved.autoDeltaHistory,receipts:{}}};write('bad-ack.json',badAck);
 assert.equal(run('bad-ack.json','received.json','next.json','bad-out.json').reason,'receipt_mismatch');
 assert(!exists('bad-out.json'));
 console.log('PASS: CLI -> file -> consumer -> local save -> receipt -> next packet; 6 services and 2 banks; no duplicate, no real data, no real upload');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(root,{recursive:true,force:true}));
