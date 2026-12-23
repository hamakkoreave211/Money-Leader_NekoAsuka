const assert=require('node:assert/strict'),{webcrypto}=require('node:crypto'),I=require('../app/src/main/assets/ledger-import.js'),D=require('../app/src/main/assets/ledger-data.js');
const H=['取引日','出金金額（円）','入金金額（円）','取引内容','取引先','取引方法','取引番号','利用者'];
const x=['2026/12/20 09:01:02','1,200','-','支払い','テスト店','PayPay残高','test-private-transaction-01','test-private-user'];
const y=['2026/12/20 09:00:00','-','2,000','チャージ','テスト銀行','りそな銀行 *****99','test-private-transaction-02','test-private-user'];
const encode=rows=>rows.map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n');
(async()=>{
 const raw=encode([H,x,y]),base64=Buffer.from(raw).toString('base64');
 assert.equal(I.decodeBase64(base64).text,raw);
 assert.equal(I.decode(Uint8Array.from([0x93,0xfa,0x95,0x74,0x2c,0x31,0x0d,0x0a])).encoding,'shift_jis');
 assert.equal(I.decode(Uint8Array.from([0x93,0xfa,0x95,0x74,0x2c,0x31,0x0d,0x0a])).text,'日付,1\r\n');
 assert.throws(()=>I.decode(Uint8Array.from([0,1,2])),/CSV/);
 assert.throws(()=>I.decode(Uint8Array.from([255,254,32,0])),/UTF-16/);
 assert.throws(()=>I.csv('a,"b'),/引用符/);assert.throws(()=>I.csv('a,"b"x'),/引用符/);
 assert.deepEqual(I.csv('日付,摘要,金額\r\n"12/20","A,B","1,000"'),[['日付','摘要','金額'],['12/20','A,B','1,000']]);
 const bank='2026/12/20,振込,1200';assert.equal(I.csv(bank).length,1);
 await assert.rejects(I.packet(bank,webcrypto),/取引明細|項目/);
 const packet=await I.packet(raw,webcrypto),reversed=await I.packet(encode([H,y,x]),webcrypto);
 assert.equal(packet.batchId,reversed.batchId);assert.equal(packet.rows.length,2);assert(!JSON.stringify(packet).includes('test-private'));assert(!JSON.stringify(packet).includes('*****99'));
 const old={version:1,opening:500,dataRevision:199,entries:[],bankEntries:[],orders:[]};
 const oldJson=JSON.stringify(old),stage=D.prepare(old,packet);assert.equal(stage.changes,2);assert.equal(JSON.stringify(old),oldJson);assert.equal(stage.next.opening,500);assert.deepEqual(stage.next.entries,[]);
 assert.equal(D.prepare(stage.next,packet).changes,0);
 assert.equal(D.prepare(stage.next,reversed).changes,0);
 const conflict=[...x];conflict[1]='1,250';const altered=await I.packet(encode([H,conflict]),webcrypto);assert.throws(()=>D.prepare(stage.next,altered),/異なります/);
 await assert.rejects(I.packet(encode([H,x.slice(0,-1)]),webcrypto),/列数/);
 // A real format quirk: a payment and its near-simultaneous points award can share one transaction ID.
 const reward=['2026/12/20 09:01:03','-','6','ポイント、残高の獲得','テスト店','PayPayポイント',x[6],'test-private-user'];
 const paired=await I.packet(encode([H,x,reward]),webcrypto);
 const multi=await I.packet(I.combineCsv([encode([H,reward]),encode([H,x,x])]),webcrypto);
 assert.deepEqual(multi,paired);assert.throws(()=>I.combineCsv([encode([H,x]),bank]),/見出し/);
 assert.equal(paired.rows.length,2);
 const payment=paired.rows.find(r=>r.record.type==='支払い'),points=paired.rows.find(r=>r.record.type==='ポイント、残高の獲得');
 const expected=require('node:crypto').createHash('sha256').update('paypay:related-event:v1:'+payment.id+'|'+points.record.type+'|'+points.record.date+'T'+points.record.time).digest('hex');
 assert.equal(points.id,expected);
 const both=D.prepare(old,paired).next;
 assert.equal(D.prepare(both,await I.packet(encode([H,reward]),webcrypto,both.paypayTransactions)).changes,0);
 assert.equal(D.prepare(both,await I.packet(encode([H,x,reward]),webcrypto,both.paypayTransactions)).changes,0);
 const tooLate=[...reward];tooLate[0]='2026/12/20 09:05:00';
 await assert.rejects(I.packet(encode([H,x,tooLate]),webcrypto),/同じ取引番号/);
 const wrongStore=[...reward];wrongStore[4]='別の店舗';
 await assert.rejects(I.packet(encode([H,x,wrongStore]),webcrypto),/同じ取引番号/);
 console.log('PASS: stage-one CSV UTF-8/Shift_JIS, quoted fields, invalid-input refusal, privacy, stable batch ID, preview no mutation, existing duplicate/conflict protection');
})().catch(e=>{console.error(e);process.exit(1)})

assert.throws(()=>require('../app/src/main/assets/ledger-import.js').csv('%PDF-1.4\n%%EOF'),/CSV/);
