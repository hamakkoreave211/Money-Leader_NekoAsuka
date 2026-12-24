'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const C=require('../app/src/main/assets/ledger-capacity.js');
const read=p=>fs.readFileSync(p,'utf8');
const assets='app/src/main/assets/',page=read(assets+'index.html');
// Compare diagnostic limits to actual existing validators (no protocol changes).
assert.match(read('app/src/main/java/jp/neko/moneyocr/BackupIntegrity.java'),/MAX_BYTES=12\*1024\*1024/);
assert.match(read(assets+'ledger-auto-delta.js'),/MAX_RECEIPTS=20000/);
assert.match(page,/v\.receipts\.length<=20000/);
assert.match(read(assets+'ledger-notifications.js'),/LIMIT=20000/);
assert.match(read(assets+'ledger-data.js'),/rows\.length<=20000/);
assert.match(read(assets+'ledger-paypay.js'),/MAX_ROWS=20000/);
assert.match(read(assets+'ledger-export-import.js'),/REF_LIMIT=2000/);
assert.match(read(assets+'ledger-official-transaction.js'),/LIMIT=12000/);
assert.match(page,/function validOfficialBalances\(v\).*v\.length<=20000/);
const base={version:1,entries:[],dataRevision:205};
const snap=JSON.stringify({...base,memo:'日本語🐈'}),ordinary=C.inspect(snap);
assert.equal(ordinary.status,'normal');assert.equal(ordinary.metrics[0].used,Buffer.byteLength(snap));assert.equal(ordinary.metrics.length,9);
assert.equal(C.inspect(null).status,'unsaved');
for(const invalid of ['', '{}','null','{"version":1,"entries":[],"purchaseRecords":9}','{"version":1,"entries":[],"autoDeltaHistory":{"receipts":[]}}','{"version":1,"entries":[],"officialBankSync":{"accounts":[{}]}}'])assert.throws(()=>C.inspect(invalid));
const rows=n=>Array.from({length:n},()=>null);
const status=(field,n)=>C.inspect(JSON.stringify({...base,[field]:rows(n)})).status;
for(const field of ['purchaseRecords','notificationRecords','paypayTransactions']){
 for(const [n,expected] of [[15999,'normal'],[16000,'warning'],[18999,'warning'],[19000,'critical'],[19999,'critical'],[20000,'limit'],[20001,'limit']])assert.equal(status(field,n),expected);
}
for(const [n,expected] of [[1599,'normal'],[1600,'warning'],[1900,'critical'],[2000,'limit']])assert.equal(status('officialExportReferences',n),expected);
const at=(raw,k)=>C.inspect(raw).metrics.find(m=>m.key===k);
const auto=JSON.stringify({...base,autoDeltaHistory:{receipts:Object.fromEntries(Array.from({length:20000},(_,i)=>['s'+i,'v']))}});
assert.equal(at(auto,'autoDelta').level,'limit');assert.equal(at(auto,'autoDelta').used,20000);
assert.equal(at(JSON.stringify({...base,itemEvidenceHistory:{receipts:rows(19000)}}),'itemEvidence').level,'critical');
assert.equal(at(JSON.stringify({...base,officialBankSync:{accounts:[{receipts:rows(5000)},{receipts:rows(4600)}]}}),'bankReceipts').level,'warning');
assert.equal(at(JSON.stringify({...base,bankAccounts:[{officialBalances:rows(10000)},{officialBalances:rows(19000)}]}),'bankBalances').used,19000);
for(const [n,expected] of [[Math.ceil(12*1024*1024*.8)-1,'normal'],[Math.ceil(12*1024*1024*.8),'warning'],[Math.ceil(12*1024*1024*.95),'critical'],[12*1024*1024,'limit'],[12*1024*1024+1,'limit']]){
 const prefix=JSON.stringify(base);assert.equal(at(prefix+' '.repeat(n-Buffer.byteLength(prefix)),'backup').level,expected);
}
// Exercise real UI function with a fake DOM/storage; no reads outside Import,
// no writes even for errors, recovery protected state, or a missing snapshot.
const from=page.indexOf('function renderLedgerCapacity()'),to=page.indexOf('function renderRead()',from);
assert(from>=0&&to>from);assert.match(page,/id="ledgerCapacityStatus"[^>]*role="status"/);
assert.match(page,/if\(t==='data'\)\{[^}]*renderLedgerCapacity\(\);return\}/);
assert.equal((page.match(/renderLedgerCapacity\(\);/g)||[]).length,1);
const nodes={ledgerCapacityStatus:{},ledgerCapacityRows:{children:[],replaceChildren(){this.children=[]},append(x){this.children.push(x)}}};
let raw=snap,reads=0;const ctx=vm.createContext({LedgerCapacity:C,recoveryRequired:false,KEY:'synthetic',yenFormatter:new Intl.NumberFormat('ja-JP'),$:id=>nodes[id],el:(tag,text,cls)=>({tag,text,cls}),localStorage:{getItem:k=>{assert.equal(k,'synthetic');reads++;return raw},setItem(){throw Error('write forbidden')},removeItem(){throw Error('delete forbidden')}}});
vm.runInContext(page.slice(from,to),ctx);
const run=()=>vm.runInContext('renderLedgerCapacity()',ctx);
run();assert.equal(nodes.ledgerCapacityStatus.textContent,'余裕あり');assert.equal(nodes.ledgerCapacityRows.children.length,10);
raw=auto;run();assert.equal(nodes.ledgerCapacityStatus.textContent,'上限に到達');assert(nodes.ledgerCapacityRows.children.some(x=>x.text.includes('削除せず')));
raw='broken';run();assert.equal(nodes.ledgerCapacityStatus.textContent,'容量を確認できません');assert.equal(nodes.ledgerCapacityRows.children.length,0);
raw=null;run();assert.equal(nodes.ledgerCapacityStatus.textContent,'未保存');ctx.recoveryRequired=true;const before=reads;run();assert.equal(nodes.ledgerCapacityStatus.textContent,'読込保護中');assert.equal(reads,before);
assert.equal(snap,JSON.stringify({...base,memo:'日本語🐈'}));
console.log('PASS: exact UTF-8, 9 limits, 80%/95%/100% boundary, multi-account aggregate/max, invalid/recovery/missing guard, read-only Import UI');
