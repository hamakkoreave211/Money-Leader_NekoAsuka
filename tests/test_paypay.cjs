const assert=require('node:assert/strict'),{webcrypto}=require('node:crypto'),pay=require('../app/src/main/assets/ledger-paypay.js'),api=require('../app/src/main/assets/ledger-data.js'),csv=require('../tools/paypay-csv.cjs');
const header=['取引日','出金金額（円）','入金金額（円）','海外出金金額','通貨','変換レート（円）','利用国','取引内容','取引先','取引方法','支払い区分','利用者','取引番号'];
const quote=s=>'"'+String(s).replaceAll('"','""')+'"';
const row=(time,out,inc,type,merchant,method,id)=>['2026/12/01 '+time,out,inc,'-','-','-','-',type,merchant,method,'-','テスト利用者',id];
const sample=[header,row('09:00:00','-','1,000','チャージ','テスト銀行','りそな銀行 *****00','test-A'),row('10:00:00','700','-','支払い','仮店舗, 売場','PayPayポイント (200円), PayPay残高 (500円)','test-B'),row('11:00:00','-','50','ポイント、残高の獲得','テスト','PayPayポイント','test-C')];
const encode=rows=>'\uFEFF'+rows.map(r=>r.map(quote).join(',')).join('\r\n')+'\r\n';
(async()=>{
 const records=await csv.parse(encode(sample),webcrypto);assert.equal(records.length,3);assert(pay.valid(records));assert.equal(records[0].method,'りそな銀行');assert.equal(records[1].merchant,'仮店舗, 売場');assert(!JSON.stringify(records).includes('*****00'));assert(!JSON.stringify(records).includes('テスト利用者'));assert(!JSON.stringify(records).includes('test-A'));
 assert.deepEqual(pay.totals(records),{payments:700,charges:1000,rewards:50,refunds:0,balanceChange:500,pointsChange:-150,unallocated:0});
 const state={version:1,opening:500,entries:[{id:'existing',date:'2026-12-01',kind:'expense',amount:700,payment:'PayPay',memo:'テスト',category:'その他'}],bankEntries:[],orders:[]};
 const packet={schema:api.schema,batchId:'pp-test',rows:records.map(r=>({id:r.id,type:'paypay',record:r}))};
 let p=api.prepare(state,packet);assert.equal(p.changes,3);assert.deepEqual(p.next.entries,state.entries);assert.equal(p.next.opening,500);assert.equal(p.lines[1].candidate,true);assert.equal(p.next.paypayTransactions.length,3);
 assert.equal(api.prepare(p.next,packet).changes,0);assert.equal(api.prepare(p.next,{...packet,batchId:'pp-overlap'}).changes,0);
 const altered={...records[1],merchant:'異なる店舗'};assert.throws(()=>api.prepare(p.next,{...packet,batchId:'pp-conflict',rows:[{id:altered.id,type:'paypay',record:altered}]}),/異なります/);
 const invalid={...records[0],inc:-100};assert.throws(()=>api.prepare(state,{...packet,rows:[{id:invalid.id,type:'paypay',record:invalid}]}),/不正/);
 await assert.rejects(csv.parse(encode([header,sample[1].slice(0,-1)]),webcrypto),/列数/);
 const repeat=await csv.parse(encode([...sample,sample[1]]),webcrypto);assert.equal(repeat.length,3);
 console.log('PASS: official CSV parsing, minimized data, point split, transfers, overlap deduplication, candidate matching and conflict rejection');
})().catch(e=>{console.error(e);process.exit(1)});
