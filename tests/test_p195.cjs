const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
class Element{
 constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.value='';this.checked=false;this.style={};this.dataset={};this.hidden=false;this._text='';this.classes=new Set();this.classList={add:x=>this.classes.add(x),remove:x=>this.classes.delete(x),contains:x=>this.classes.has(x),toggle:(x,f)=>f?this.classes.add(x):this.classes.delete(x)}}
 append(...x){this.children.push(...x)} appendChild(x){this.append(x);return x} prepend(...x){this.children.unshift(...x)} replaceChildren(...x){this.children=x;this._text=''} set textContent(v){this._text=String(v);this.children=[]}get textContent(){return this._text+this.children.map(x=>typeof x==='string'?x:x?.textContent??'').join('')} get options(){return this.children} get lastChild(){return this.children.at(-1)}
 setAttribute(k,v){this[k]=v} addEventListener(){} removeEventListener(){} remove(){} showModal(){this.open=true} close(){this.open=false} focus(){} scrollIntoView(){} querySelectorAll(sel){const out=[];const [tag,attr,val]=(sel.match(/^(\w+)(?:\[(\w+)=(\w+)\])?$/)||[]).slice(1);for(const n of this.children){if(!(n instanceof Element))continue;if((!tag||n.tagName===tag.toUpperCase())&&(!attr||n[attr]===val))out.push(n);out.push(...n.querySelectorAll(sel))}return out} querySelector(s){return this.querySelectorAll(s)[0]||null}
}
const html=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/index.html'),'utf8'),script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const old={version:1,opening:10000,entries:[{id:'x',kind:'expense',date:'2026-12-03',category:'日用品',memo:'用品',amount:100}],bankAccounts:[{id:'a',name:'テスト口座',opening:15000}],bankEntries:[{id:'b',accountId:'a',date:'2026-12-03',kind:'expense',category:'その他',memo:'テスト',amount:1000,documentEvidence:[{source:'passbook',date:'2026-12-03',kind:'expense',amount:1000,memo:'テスト'}]}],categoryMemory:[{kind:'expense',key:'用品',category:'日用品'}],categoryRules:[{kind:'expense',match:'起動検証専用の品目',category:'日用品'}],orders:[],supportPlans:[]};
const nodes=new Map(),store=new Map([['neko_money_master_v1',JSON.stringify(old)]]),doc={body:new Element('body'),createElement:t=>new Element(t),createTextNode:s=>String(s),getElementById(id){if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id)},addEventListener(){}};
const c=vm.createContext({console,Blob,document:doc,window:{},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},alert:console.log,confirm:()=>true,prompt:()=>null,crypto:require('node:crypto').webcrypto,LedgerPayPay:require('../app/src/main/assets/ledger-paypay.js'),LedgerData:require('../app/src/main/assets/ledger-data.js'),LedgerNotifications:require('../app/src/main/assets/ledger-notifications.js'),LedgerOfficialTransaction:require('../app/src/main/assets/ledger-official-transaction.js')});
const run=s=>vm.runInContext(s,c);run(script);assert.equal(run('recoveryRequired'),false);assert.equal(run('valid(state)'),true);
// v141: cold restart with an existing rule, non-default revision and already populated storage.
function bootStored141(raw){
 const cells=new Map(),persist=new Map([['neko_money_master_v1',raw]]),writes=[];
 const document={body:new Element('body'),createElement:t=>new Element(t),createTextNode:s=>String(s),getElementById(id){if(!cells.has(id))cells.set(id,new Element());return cells.get(id)},addEventListener(){}};
 const context=vm.createContext({console,Blob,document,window:{},localStorage:{getItem:k=>persist.get(k)||null,setItem:(k,v)=>{writes.push(k);persist.set(k,v)}},alert:()=>{},confirm:()=>false,prompt:()=>null,crypto:require('node:crypto').webcrypto,LedgerPayPay:require('../app/src/main/assets/ledger-paypay.js'),LedgerData:require('../app/src/main/assets/ledger-data.js'),LedgerNotifications:require('../app/src/main/assets/ledger-notifications.js'),LedgerOfficialTransaction:require('../app/src/main/assets/ledger-official-transaction.js')});
 const exec=code=>vm.runInContext(code,context);exec(script);return {cells,persist,writes,exec};
}
const stored141=JSON.stringify({...old,dataRevision:204,cashCountReference:{date:'2026-12-20',amount:9900,book:9900,checkedAt:1}});
for(let attempt=0;attempt<2;attempt++){
 const b=bootStored141(stored141);
 assert.equal(b.exec('recoveryRequired'),false);
 assert.equal(b.exec('dataP(state)'),'P204');
 assert.equal(b.cells.get('dataVersion').textContent,'P204');
 assert.equal(b.exec('JSON.stringify(state)'),stored141);
 assert.equal(b.persist.get('neko_money_master_v1'),stored141);
 assert.equal(b.cells.get('ledgerRecoveryNotice').hidden,true);
 assert.deepEqual(b.writes,[]);
}
const invalid141='{"invalid":true}',blocked141=bootStored141(invalid141);
assert.equal(blocked141.exec('recoveryRequired'),true);
assert.equal(blocked141.cells.get('dataVersion').textContent,'読込保護中');
assert.equal(blocked141.cells.get('ledgerRecoveryNotice').hidden,false);
assert.equal(blocked141.cells.get('export').disabled,true);
assert.equal(blocked141.exec('commit({...state,opening:123})'),false);
blocked141.cells.get('export').onclick();
assert.equal(blocked141.persist.get('neko_money_master_v1'),invalid141);
assert.deepEqual(blocked141.writes,[]);
console.log('PASS: cold restart of populated nondefault P204 with category rule, byte preservation and read-failure backup guard');

for(const tab of ['home','ledger','summary','bank','accounts','paidy','data','settings','report'])run('switchTab('+JSON.stringify(tab)+')');
assert.equal(run('Object.keys(tabs).length'),8);
const navState=run('JSON.stringify(state)');c.window.scrollTo=(x,y)=>{assert.equal(x,0);assert.equal(y,0)};
for(const tab of ['home','bank','daily','paidy','data','settings','categories','home']){
 run('switchTab('+JSON.stringify(tab)+')');
 assert.equal(run('pageIds.filter(id=>!$(id).hidden).join(",")'),tab);
 assert.equal(nodes.get(tab).dataset.turn,undefined);
}
assert.equal(run('JSON.stringify(state)'),navState);
assert(!/turn-next|turn-prev|rotateY\(/.test(html));
assert.equal(run('KEY'),'neko_money_master_v1');assert.equal(run('cashBalance()'),9900);assert.equal(run('dataP(state)'),'P194');
assert.equal(run('commit({...state,opening:11000})'),true);assert.equal(run('dataP(state)'),'P194');assert.equal(run('commit({...state,opening:10000})'),true);assert.equal(run('dataP(state)'),'P194');
run("switchTab('ledger');openEdit();");assert.equal(nodes.get('editor').open,true);
const packet={schema:'neko-money-delta-v1',batchId:'test1',rows:[{id:'c',type:'cash',date:'2026-12-05',kind:'expense',category:'日用品',memo:'用品テスト',amount:320},{id:'d',type:'bank',date:'2026-12-06',kind:'income',accountId:'a',category:'その他',memo:'入金テスト',amount:500},{id:'e',type:'support',date:'2026-12-07',life:5000,hair:0,total:5000},{id:'f',type:'order',orderId:'123-1234567-1234567',date:'2026-12-01',amount:1000,summary:'テスト用品',sources:['amazon'],schedule:[]}]};
c.packet=packet;run("switchTab('data');showDelta(JSON.stringify(packet))");assert.match(nodes.get('deltaPreview').textContent,/4件追加/);nodes.get('deltaPreview').querySelectorAll('button').find(x=>x.textContent==='確認した明細を登録').onclick();assert.match(nodes.get('deltaPreview').textContent,/4件を反映/);
const saved=JSON.parse(store.get('neko_money_master_v1'));assert.equal(saved.dataRevision,195);assert.equal(run('dataP(state)'),'P195');assert.equal(nodes.get('dataVersion').textContent,'P195');assert.equal(saved.entries.length,2);assert.equal(saved.bankEntries.length,2);assert.equal(saved.orders.length,1);assert.equal(saved.supportPlans.length,1);assert.deepEqual(saved.categoryMemory,old.categoryMemory);assert.deepEqual(saved.bankEntries[0].documentEvidence,old.bankEntries[0].documentEvidence);assert.equal(saved.opening,old.opening);
run('showDelta(JSON.stringify(packet))');assert.match(nodes.get('deltaPreview').textContent,/反映済み/);assert.equal(run('dataP(state)'),'P195');
const api=c.LedgerData;assert.throws(()=>api.prepare(saved,{...packet,batchId:'another',rows:[{...packet.rows[1],accountId:'nonexistent'}]}),/口座/);assert.throws(()=>api.prepare(saved,{...packet,batchId:'another',rows:[{...packet.rows[0],amount:-1}]}),/金額/);
assert.throws(()=>api.prepare(saved,{...packet,batchId:'another',rows:[packet.rows[0],packet.rows[0]]}),/重複/);
assert.equal(api.prepare(saved,{...packet,batchId:'another',rows:[packet.rows[0]]}).changes,0);
assert.equal(api.prepare(saved,{...packet,batchId:'another',rows:[{...packet.rows[3],sources:['paidy'],schedule:[{date:'2027-01-27',amount:1000}]}]}).changes,1);
for(const tab of ['home','ledger','summary','bank','accounts','paidy','settings'])run('switchTab('+JSON.stringify(tab)+')');
run("commit({...state,opening:12345})");assert.equal(run('dataP(state)'),'P195');
c.packet2={...packet,batchId:'test2',rows:[{...packet.rows[0],id:'new',memo:'新規',amount:321}]};
run("switchTab('data');showDelta(JSON.stringify(packet2))");
nodes.get('deltaPreview').querySelectorAll('button').find(x=>x.textContent==='確認した明細を登録').onclick();
assert.equal(run('dataP(state)'),'P196');
const snapshot2=run('JSON.stringify(state)');c.snapshot2=snapshot2;
run("commit(JSON.parse(snapshot2),true)");assert.equal(run('dataP(state)'),'P196');
c.old=old;run("commit(old,true)");assert.equal(run('dataP(state)'),'P194');
run("commit(JSON.parse(snapshot2),true)");assert.equal(run('dataP(state)'),'P196');
assert(!/OCR|ML Kit|画像取り込み/.test(html.replace(/data:font\/woff2;base64,[A-Za-z0-9+/=]+/g,"")));assert(!/id="(?:capture|reconcileService|reconcileStatus|toData)"/.test(html));
// Fresh Android application ID: separate empty storage, then restore an old backup.
store.clear();c.oldBackup=JSON.stringify(old);
run('state={version:1,opening:0,entries:[]}; recoveryRequired=false; render()');
assert.equal(run('cashBalance()'),0);assert.equal(run('dataP(state)'),'P194');
doc.getElementById('pasteData').value=c.oldBackup;
nodes.get('pasteApply').onclick();
const restored=JSON.parse(store.get('neko_money_master_v1'));
assert.equal(restored.dataRevision,194);
const restoredContent={...restored};delete restoredContent.dataRevision;
assert.deepEqual(restoredContent,old);
assert.equal(run('cashBalance()'),9900);assert.equal(run('dataP(state)'),'P194');
assert.match(html,/Ver\.1\.0\.36/);
console.log('PASS: startup, old data, 10 tabs, 4 delta types, no duplicate, invalid input rejection, order supplement, existing evidence preserved, delta-only version increments, backup restore and fresh-install migration');

assert.equal(run('dataP(state)'),'P194');
assert(!run('pageIds.includes("capture")'));
console.log('PASS: obsolete reconciliation page removed, unchanged data version');
const ppRow={id:'a'.repeat(64),date:'2026-12-04',time:'10:15:00',type:'支払い',out:800,inc:0,merchant:'テスト店舗',method:'PayPay残高',balanceIn:0,pointsIn:0,balanceOut:800,pointsOut:0};
c.ppPacket={schema:'neko-money-delta-v1',batchId:'ui-paypay',rows:[{id:ppRow.id,type:'paypay',record:ppRow}]};
run("switchTab('data');showDelta(JSON.stringify(ppPacket))");
assert.match(nodes.get('deltaPreview').textContent,/PayPay/);
nodes.get('deltaPreview').querySelectorAll('button').find(x=>x.textContent==='確認した明細を登録').onclick();
assert.equal(run('state.paypayTransactions.length'),1);assert.equal(run('dataP(state)'),'P195');
assert.equal(run('cashBalance()'),9900);
nodes.get('month').value='2026-12';run("switchTab('paidy')");
assert.match(nodes.get('paidy').textContent,/PayPay公式明細/);assert.match(nodes.get('paidy').textContent,/テスト店舗/);
console.log('PASS: PayPay normalized delta import, reference display, unchanged cash balance');
// Existing official records are now projected into all accounting views, not copied into cash.
assert.equal(run("accounting(state,'2026-12').totals.expense.get('PayPay（生計費）')"),800);
assert.equal(run("accounting(state,'2026').totals.expense.get('PayPay（生計費）')"),800);
assert.equal(run("accounting(state,'2026-11').totals.expense.get('PayPay（生計費）')"),undefined);
assert.match(nodes.get('paidy').textContent,/入出金合計（注文除外）.*800/);
run("accountingMonth='2026-12';renderAccounts()");
assert.match(nodes.get('accounts').textContent,/PayPay/);assert(!nodes.get('accounts').textContent.includes('PayPay（生計費）'));
assert.match(nodes.get('accounts').textContent,/テスト店舗/);
assert.equal(run('dataP(state)'),'P195');
c.charge={...ppRow,id:'b'.repeat(64),type:'チャージ',method:'りそな銀行',out:0,inc:1000,balanceOut:0,balanceIn:1000};
c.reward={...ppRow,id:'c'.repeat(64),type:'ポイント、残高の獲得',method:'PayPayポイント',out:0,inc:50,balanceOut:0,pointsIn:50};
c.refund={...ppRow,id:'d'.repeat(64),type:'返金',out:0,inc:50,balanceOut:0,balanceIn:50};
run("state={...state,paypayTransactions:[...state.paypayTransactions,charge,reward,refund]}");
assert.equal(run("accounting(state,'2026-12').totals.income.get('口座間振替')"),undefined);
assert.equal(run("accounting(state,'2026-12').totals.income.get('ポイント還元')"),undefined);
assert.equal(run("accounting(state,'2026-12').totals.income.get('PayPay返金')"),50);
assert.equal(run("accounting(state,'2026-12').rows.find(r=>r.category==='ポイント還元').amount"),50);
assert.equal(run("generalLedgerRows(accounting(state,'2026-12').rows).find(r=>r.values[0]==='ポイント還元').kind"),'reward');
assert.equal(run("categoryFlowRows(state,'2026-12').find(r=>r.category==='ポイント還元').income"),50);
assert.equal(run("accounting(state,'2026-12').rows.filter(r=>r.account==='PayPay（生計費）').length"),4);
assert.equal(run("cashBalance()"),9900);
c.manual={id:'manual',date:ppRow.date,kind:'expense',amount:800,payment:'PayPay',category:'日用品',memo:'テスト店舗'};
run("state={...state,entries:[...state.entries,manual]}");
assert.equal(run("accounting(state,'2026-12').totals.expense.get('PayPay（生計費）')"),undefined);
assert.equal(run("accounting(state,'2026-12').pp.held.size"),1);
run("state={...state,orders:[{id:'test',date:'2026-12-04',amount:3000,summary:'テスト',sources:['amazon'],schedule:[]}]}");
assert.equal(run("amazonOrderTotal(state,'2026')"),3000);
assert.equal(run("accounting(state,'2026-12').totals.expense.get('Amazon（未確認）')"),undefined);
console.log('PASS: actual PayPay postings, charges and rewards excluded, refund, duplicate hold, period filters, separate Amazon amount and preserved P');
// Shop labels and supplemental product names: no new payment or change of facts.
c.namedShop={...ppRow,id:'f'.repeat(64),merchant:'Yahoo!ショッピング'};
run("state={version:1,opening:0,entries:[],dataRevision:195,paypayTransactions:[namedShop]}; commit(state,true)");
assert.equal(run("generalLedgerRows(accounting(state,'2026-12').rows).find(r=>r.values[2]==='PayPay（生計費）').values[3]"),'商品名未確認【Yahooショッピング】');
c.supplement={schema:'neko-money-delta-v1',batchId:'shop-details',rows:[{id:c.namedShop.id,type:'paypay',record:{...c.namedShop,productName:'テスト商品'}}]};
run("switchTab('data');showDelta(JSON.stringify(supplement))");
assert.match(nodes.get('deltaPreview').textContent,/不足情報を追加/);
assert.match(nodes.get('deltaPreview').textContent,/テスト商品/);
const previousVersion=run('dataRevision(state)');
nodes.get('deltaPreview').querySelectorAll('button').find(x=>x.textContent==='確認した明細を登録').onclick();
assert.equal(run('dataRevision(state)'),previousVersion+1);
assert.equal(run('state.paypayTransactions.length'),1);
assert.equal(run("accounting(state,'2026-12').totals.expense.get('PayPay（生計費）')"),800);
assert.equal(run("generalLedgerRows(accounting(state,'2026-12').rows).find(r=>r.values[2]==='PayPay（生計費）').values[3]"),'テスト商品【Yahooショッピング】');
run("showDelta(JSON.stringify(supplement))");assert.match(nodes.get('deltaPreview').textContent,/反映済み/);
assert.equal(run('dataRevision(state)'),previousVersion+1);
c.conflict={...c.supplement,batchId:'conflict',rows:[{...c.supplement.rows[0],record:{...c.supplement.rows[0].record,productName:'矛盾'}}]};
run("showDelta(JSON.stringify(conflict))");assert.match(nodes.get('deltaPreview').textContent,/異なります/);
c.oldAgain={...c.supplement,batchId:'old-again',rows:[{id:c.namedShop.id,type:'paypay',record:c.namedShop}]};
run("showDelta(JSON.stringify(oldAgain))");assert.match(nodes.get('deltaPreview').textContent,/0件追加/);
assert.equal(run("state.paypayTransactions[0].productName"),'テスト商品');
assert.equal(run("accountingMemo({kind:'expense',store:'モノタロウ',memo:'工具'})"),'工具【モノタロウ】');
assert.equal(run("accountingMemo({kind:'expense',store:'店舗A',memo:'商品【店舗A】'})"),'商品【店舗A】');
assert.equal(run("accountingMemo({kind:'expense',memo:'切符代'})"),'切符代');
assert.equal(run("generalLedgerRows([{date:'2026-12-01',kind:'expense',account:'現金',category:'日用品',amount:150,store:'店舗B',items:[{name:'品物A',amount:100},{name:'品物B',amount:50}]}])[0].values[3]"),'品物A【店舗B】');
assert.equal(run("LedgerPayPay.memo({...namedShop,merchant:'Yahoo!フリマ',productName:'商品'})"),'商品【Yahoo!フリマ】');
console.log('PASS: all known shops, no invented product, delta enrichment, conflict/overlap protection, unchanged totals and revision until confirmed import');
assert.match(html,/\.ledger-table td,\.ledger-table \.pay-tag,\.transaction-bold,\.transaction-bold \.pay-tag,\.entry \.row\{font-weight:700\}/);
assert.equal(run("LedgerPayPay.memo({...charge,merchant:'PayPay',method:'りそな銀行'})"),'チャージ【りそな銀行➡PayPay】');
assert.equal(run("LedgerPayPay.memo({...charge,merchant:'PayPay',method:'セブン銀行ATM'})"),'チャージ【セブン銀行ATM➡PayPay】');
assert.equal(run("LedgerPayPay.memo({...charge,merchant:'PayPay',method:'未確認'})"),'チャージ【チャージ元未確認➡PayPay】');
assert.equal(run("LedgerPayPay.memo({...reward,merchant:'Yahoo!ショッピング'},'ポイント還元')"),'ポイント還元【Yahooショッピング】');
assert.equal(run("bankLedgerMemo({kind:'expense',memo:'出金(PayPayチャージ)'},'りそな銀行')"),'チャージ【りそな銀行➡PayPay】');
assert.equal(run("bankLedgerMemo({kind:'income',memo:'入金'},'りそな銀行')"),'入金');
assert.equal(run("bankDisplayMemo({kind:'expense',memo:'出金(PayPayチャージ)'})"),'出金(PayPayチャージ)');
console.log('PASS: shared bold transaction CSS, known and unknown charge sources, bank display labels, untouched original matching and reward label');
assert.match(html,/\.ledger-table \.entry-expense td,\.transaction-bold \.entry-expense td,\.account-red\{color:#b91c1c\}/);
assert.match(html,/\.ledger-table \.entry-income td,\.transaction-bold \.entry-income td,\.account-blue\{color:#1759b5\}/);
assert.match(html,/\.ledger-table \.entry-reward td,\.transaction-bold \.entry-reward td,\.account-green\{color:#18734b\}/);
assert.equal(run("LedgerPayPay.storeName('セブン-イレブン - 南海天下茶屋駅')"),'セブンイレブン　南海天下茶屋駅');
assert.equal(run("LedgerPayPay.productLabel('工具 AB-123','店舗A - 支店B')"),'工具 AB-123【店舗A　支店B】');
assert.equal(run("LedgerPayPay.productLabel('工具【型番AB-123】','店舗A-支店B')"),'工具【型番AB-123】【店舗A　支店B】');
assert.equal(run("LedgerPayPay.productLabel('工具【店舗A-支店B】','店舗A-支店B')"),'工具【店舗A　支店B】');
assert.equal(run("LedgerPayPay.displayStoreSuffix('工具【型番AB-123】')"),'工具【型番AB-123】');
assert.equal(run("LedgerPayPay.displayStoreSuffix('工具【店舗A-支店B】')"),'工具【店舗A　支店B】');
assert.equal(run("LedgerPayPay.displayStoreSuffix('チャージ【りそな銀行➡PayPay】')"),'チャージ【りそな銀行➡PayPay】');
run("state={version:1,opening:0,entries:[],dataRevision:195,paypayTransactions:[namedShop,charge,reward,refund]};commit(state,true);accountingMonth='2026-12';renderAccounts()");
const ar=nodes.get('accounts').querySelectorAll('tr').find(x=>x.parentNode?.className==='general-ledger')||nodes.get('accounts').querySelectorAll('tr').find(x=>x.textContent.includes('PayPay')&&x.textContent.includes('商品名要確認'));
assert.equal(ar.className,'entry-expense');
assert(ar.children.every(x=>x.className.includes('account-red')));
nodes.get('month').value='2026-12';run("switchTab('paidy')");
const pp=nodes.get('paidy').querySelectorAll('tr');assert(pp.some(x=>x.className==='entry-excluded'&&x.textContent.includes('チャージ 【')));
assert(pp.some(x=>x.className==='entry-excluded'&&x.textContent.includes('ポイント還元')));
assert(pp.some(x=>x.className==='entry-expense'&&x.textContent.includes('商品名要確認')));
assert.equal(run('dataP(state)'),'P195');
console.log('PASS: unified directional colors, red PayPay expense cells, blue charge, green reward, store separators and product code preservation');
assert.match(html,/\.category-flow \.ledger-table td:first-child\{color:#202832\}/);
assert(!/\.entry-(?:income|expense|reward) \.pay-tag\{color:inherit/.test(html));
assert.match(html,/\.pay-tag\.brand-paypay\{color:#fff;background:#e50038\}/);
const brand=run("payTag('PayPay')");assert.equal(brand.className,'pay-tag brand-paypay');assert.equal(brand.textContent,'PayPay');
const amz=run("payTag('Amazon（未確認）')");assert.equal(amz.className,'pay-tag brand-amazon');assert.equal(amz.textContent,'Amazon【オンライン】（要確認）');assert.equal(amz.children[1].className,'brand-status');
assert.equal(run("payTag('Paidy').className"),'pay-tag brand-paidy');
assert.equal(run("payTag('ICOCA').className"),'pay-tag brand-icoca');
assert.equal(run("payTag('その他電子決済').className"),'pay-tag brand-other');
run("accountingMonth='2026-12';renderAccounts()");
const cf=nodes.get('accounts').querySelectorAll('tr').find(x=>x.children.length===3&&x.children[0]?.textContent==='PayPay');
assert(cf.children[0].className.includes('category-cell'));assert.equal(cf.children[1].className,'num account-blue');assert.equal(cf.children[2].className,'num account-red');
console.log('PASS: neutral summary categories, independent brand marks and order verification status');
assert.match(html,/\.brand-amazon \.brand-name\{[^}]*text-transform:lowercase/);
assert.match(html,/\.pay-tag\.brand-paidy\{color:#cf0878/);
assert.match(html,/\.brand-paidy \.brand-mark\{[^}]*background:#e6007e/);
for(const name of ['PayPay','Paidy','楽天ペイ','メルペイ','楽天Edy']){
 c.brandName=name;const t=run('payTag(brandName)');
 assert.equal(t.textContent,name);assert.equal(t.children[0].className,'brand-mark');assert.equal(t.children[0]['aria-hidden'],'true');
}
assert.equal(run("payTag('Amazon（未確認）').textContent"),'Amazon【オンライン】（要確認）');
console.log('PASS: brand-specific wordmark details, readable original service names, no data changes');

assert.match(html,/width:112px;min-width:112px;max-width:112px;height:28px/);
assert.match(html,/\.brand-paypay \.brand-mark\{[^}]*border:1.5px solid #fff/);
assert.match(html,/\.pay-tag\.brand-amazon\{[^}]*background:#fff0d7/);

for(const name of run("Object.keys(paymentBrands)").filter(n=>n!=="Amazon")){c.brandName=name;const t=run("payTag(brandName)");assert.equal(t.textContent,name+(run('onlineMerchants.has(brandName)')?'【オンライン】':''));assert.equal(t.children[0].className,"brand-mark");assert.equal(t.children[0]["aria-hidden"],"true");const cls=t.className.split(" ")[1];assert.match(html,new RegExp("\\.pay-tag\\."+cls+"\\{[^}]*background:#[0-9a-f]{6}"));}
assert.equal(run("payTag('Amazon').children[0].className"),"brand-name");
console.log("PASS: all service marks and backgrounds, compact fixed width, Amazon preserved");

const stable=JSON.stringify(run('state'));
run("state={...state,orders:[{id:'testAmazon',date:'2026-12-02',amount:3000,summary:'工具【Amazon】',sources:['amazon'],schedule:[]},{id:'testBoth',date:'2026-12-04',amount:2000,summary:'書籍',sources:['amazon','paidy'],installments:1,schedule:[]}]}");
const savedUI=JSON.stringify(run('state'));const pBefore=run('dataP(state)');
nodes.get('month').value='2026-12';run("paymentRange='month';paymentSelection='PayPay';switchTab('paidy')");
const serviceMenu=()=>nodes.get('paidy').querySelectorAll('select').find(x=>x.id==='paymentLedgerService');
assert.equal(serviceMenu().value,'PayPay');
const expectedUnimplemented=['楽天ペイ','d払い','au PAY','Suica','ICOCA','PASMO','WAON','nanaco','楽天Edy','FamiPay','QUICPay','iD'];
assert.deepEqual(Array.from(run('unimplementedPaymentServices()')),expectedUnimplemented);
assert.deepEqual(serviceMenu().children.filter(o=>!o.disabled).map(o=>o.value),['PayPay','Amazon','Paidy','Uber Eats','メルペイ','Google Play']);
for(const name of expectedUnimplemented){const o=serviceMenu().children.find(o=>o.value===name);assert(o.disabled);assert.equal(o.textContent,name+'（未実装）');assert.equal(o.className,'payment-unimplemented')}
const pendingCatalog=nodes.get('paidy').querySelectorAll('details').find(d=>d.className==='payment-unimplemented-catalog');
assert.equal(pendingCatalog.querySelectorAll('strong').length,12);
assert(pendingCatalog.querySelectorAll('strong').every(x=>x.textContent==='（未実装）'&&x.className==='payment-unimplemented'));
assert.match(html,/\.payment-unimplemented\{color:#8b0000!important;font-weight:900!important\}/);
serviceMenu().value='楽天ペイ';serviceMenu().onchange();assert.equal(serviceMenu().value,'PayPay');assert.equal(run('paymentSelection'),'PayPay');
assert.equal(JSON.stringify(run('state')),savedUI);assert.equal(run('dataP(state)'),pBefore);
assert.equal(nodes.get('paidy').querySelectorAll('table').filter(t=>t.className==='ledger-table pay-table').length,1);
assert(!nodes.get('paidy').textContent.replaceAll('【オンライン】','').includes('Amazon注文帳'));
const selectService=n=>{const menu=serviceMenu();menu.value=n;menu.onchange()};
selectService('Amazon');
const aTable=nodes.get('paidy').querySelectorAll('table').find(t=>t.className==='ledger-table pay-table');
assert.equal(aTable.children[0].textContent,'日付口座勘定科目内訳入金出金照合');
assert.equal(aTable.children.filter(t=>t.children[1]?.className?.startsWith('account-cell')&&t.children[1]?.textContent==='電子決済').length,2);
assert(aTable.textContent.includes('工具')&&!aTable.textContent.includes('【Amazon】'));
assert(aTable.textContent.includes('注文合計（支払と別集計）¥5,000'));
assert(!aTable.textContent.includes('PayPay'));
assert.equal(run("electronicRows(state,'2026-12','Amazon').payments"),0);
selectService('Paidy');
assert(nodes.get('paidy').textContent.includes('後払いの支払予定・実績'));
assert(!nodes.get('paidy').textContent.includes('工具'));
assert(!run("electronicServiceOptions(state).includes('ICOCA')"));
selectService('Amazon');run("paymentRange='year';paymentYear='2026';renderPaidy()");
assert(nodes.get('paidy').textContent.includes('注文合計（支払と別集計）¥5,000'));
run("accountingMonth='2026-12';renderAccounts()");
assert(!nodes.get('accounts').textContent.replaceAll('【オンライン】','').includes('Amazon注文帳（支払と別集計）'));
assert.equal(JSON.stringify(run('state')),savedUI);assert.equal(run('dataP(state)'),pBefore);
assert.match(html,/\.pay-table td\.service-cell,\.transaction-bold td\.service-cell\{text-align:center/);
console.log('PASS: per-service selection, one shared ledger, centered badges, Amazon moved with separate totals, annual selection, Paidy plans, unchanged state and P');
// The wordmark and the purpose suffix are separate display nodes; no change to the source values.
for(const name of run('Object.keys(paymentBrands)')){
 c.brandLabel=name+'（生計費）'; const cell=run("ledgerServiceCell(brandLabel,'account-red')");
 assert.equal(cell.textContent,name==='PayPay'?name:name+(run('onlineMerchants.has(brandLabel.split("（")[0])')?'【オンライン】':'')+'（生計費）');
 assert.equal(cell.className,'account-red');
 assert.equal(cell.children[0].className,'ledger-service-label');
 assert.equal(cell.children[0].children[0].className,run("payTag(brandLabel.split('（')[0]).className"));
 assert.equal(cell.children[0].children[1],name==='PayPay'?'':'（生計費）');
}
assert.equal(run("ledgerServiceCell('現金').children.length"),0);
assert.equal(run("ledgerServiceCell('PayPayポイント').children.length"),0);
assert.match(html,/\.ledger-service-label\{[^}]*color:inherit/);
run("state={...state,entries:[...state.entries,{id:'logo-cash',kind:'expense',date:'2026-12-12',category:'PayPay（生計費）',memo:'現金テスト',amount:110}],bankAccounts:[{id:'logo-bank',name:'テスト銀行',opening:1000}],bankEntries:[{id:'logo-deposit',accountId:'logo-bank',kind:'income',date:'2026-12-13',category:'Paidy（後払い）',memo:'預金テスト',amount:345}]}");
nodes.get('month').value='2026-12';
const uiSnapshot=JSON.stringify(run('state'));
run("switchTab('ledger')");
const cashCells=nodes.get('entries').querySelectorAll('td').filter(n=>n.textContent==='PayPay');
assert(cashCells.some(n=>n.className.includes('category-cell')&&!n.querySelectorAll('img').length));
run("bankMonth='2026-12';bankRange='month';switchTab('bank')");
assert(nodes.get('bank').querySelectorAll('td').some(n=>n.textContent==='Paidy（後払い）'&&!n.querySelectorAll('img').length));
run("switchTab('summary')");
assert(nodes.get('summary').querySelectorAll('td').some(n=>n.textContent==='PayPay'&&!n.querySelectorAll('img').length));
run("accountingMode='month';accountingMonth='2026-12';renderAccounts()");
const totalLedger=nodes.get('accounts').querySelectorAll('table').find(n=>n.className==='ledger-table general-ledger');
assert(totalLedger.children.some(r=>r.children[0]?.textContent==='PayPay'&&!r.children[0].querySelectorAll('img').length&&r.className==='entry-expense'));
assert(totalLedger.children.some(r=>r.children[0]?.textContent==='Paidy（後払い）'&&!r.children[0].querySelectorAll('img').length&&r.className==='entry-income'));
assert(totalLedger.textContent.includes('現金テスト')&&totalLedger.textContent.includes('預金テスト'));
assert.equal(JSON.stringify(run('state')),uiSnapshot);
console.log('PASS: all known service brands, suffixes retain cell color, cash/bank/category/general ledger, unchanged memos and state');
// Expense marks are a presentation rule, never a change to source amount or sum.
assert.match(html,/#accounts \.general-ledger th:nth-child\(2\),#accounts \.general-ledger td:nth-child\(2\)\{text-align:center\}/);
assert.equal(run('netYen(0)'),'¥0');assert.equal(run('netYen(110)'),'¥110');assert.equal(run('netYen(-110)'),'▲¥110');assert.equal(run('yen(-110)'),'−¥110');
run("state={...state,bankEntries:[...state.bankEntries,{id:'triangle-bank',accountId:'logo-bank',kind:'expense',date:'2026-12-14',category:'日用品',memo:'振替なしテスト',amount:222}]}");
const noMutation=JSON.stringify(run('state'));
nodes.get('month').value='2026-12';run("switchTab('ledger')");
const ct=nodes.get('entries').querySelectorAll('table')[0];
assert(ct.querySelectorAll('td').some(n=>n.textContent==='¥110'));
const cashTotal=ct.querySelectorAll('tr').find(r=>r.className==='ledger-total');assert.match(cashTotal.children[2].textContent,/^¥/);assert.equal(cashTotal.children[2].className,'num account-red');
run("bankMonth='2026-12';switchTab('bank')");
const br=nodes.get('bank').querySelectorAll('tr').find(r=>r.textContent.includes('振替なしテスト'));assert.equal(br.children[5].textContent,'¥222');assert.match(br.className,/entry-expense/);
const bi=nodes.get('bank').querySelectorAll('tr').find(r=>r.textContent.includes('預金テスト'));assert.equal(bi.children[4].textContent,'¥345');
run("switchTab('summary')");
const summaryRows=nodes.get('summary').querySelectorAll('tr').filter(r=>r.children[2]?.tagName==='TD'&&r.children[2].textContent);
assert(summaryRows.every(r=>r.children[2].textContent.startsWith('¥')&&r.children[2].className===(r.className==='entry-excluded'?'num account-green':'num account-red')));
run("accountingMode='month';accountingMonth='2026-12';renderAccounts()");
const gt=nodes.get('accounts').querySelectorAll('table').find(t=>t.className==='ledger-table general-ledger');
for(const row of gt.children.filter(r=>r.className==='entry-expense')){assert.match(row.children[5].textContent,/^¥/);assert.match(row.children[5].className,/account-red/);assert.equal(row.children[4].textContent,'')}
assert(gt.children.filter(r=>r.className==='entry-expense').length>0);
const pl=nodes.get('accounts').querySelectorAll('table').find(t=>t.children.some(r=>r.children[0]?.textContent==='支出合計'));
for(const r of pl.children.filter(r=>r.className==='entry-expense'||r.children[0]?.textContent==='支出合計'))assert.match(r.children[1].textContent,/^¥/);
run("paymentRange='month';paymentSelection='Amazon';switchTab('paidy')");
const et=nodes.get('paidy').querySelectorAll('table').find(t=>t.className==='ledger-table pay-table');
for(const r of et.children.filter(r=>['entry-expense','ledger-total'].includes(r.className))){const td=r.children[r.className==='ledger-total'?2:5];assert.match(td.textContent,/^¥/);assert.match(td.className,/account-red/)}
assert.equal(JSON.stringify(run('state')),noMutation);
console.log('PASS: centered dates, expense amounts and totals without markers across cash, bank, category, general ledger, P&L and electronic payments');
// Only net flows may display the triangle. Negative balances and assets keep a normal minus.
const savedNetState=JSON.stringify(run('state'));
run("switchTab('bank')");
const positiveBankNet=nodes.get('bank').querySelectorAll('tr').find(r=>r.className==='account-net');
assert.equal(positiveBankNet.children[1].textContent,'¥123');assert.match(positiveBankNet.children[1].className,/account-blue/);
assert.equal(run("balanceCard('負残高',-100).textContent"),'負残高¥100');
assert.equal(run("balanceCard('期間収支',-100,true).textContent"),'期間収支▲¥100');
run("state={...state,bankEntries:[...state.bankEntries,{id:'net-negative',accountId:'logo-bank',date:'2026-12-16',kind:'expense',category:'日用品',memo:'赤字テスト',amount:1500}]}");
run("renderBank()");
const negBankNet=nodes.get('bank').querySelectorAll('tr').find(r=>r.className==='account-net');assert.equal(negBankNet.children[1].textContent,'▲¥1,377');assert.match(negBankNet.children[1].className,/account-red/);
const negBalance=nodes.get('bank').querySelectorAll('tr').find(r=>r.className==='account-total');assert.equal(negBalance.children[3].textContent,'¥377');
assert(!negBalance.textContent.includes('▲'));
const beforeNetRender=JSON.stringify(run('state'));run("renderAccounts()");
for(const row of nodes.get('accounts').querySelectorAll('tr')){
 if(row.textContent.includes('▲'))assert(['収支差額','収支差額（対象外取引を除く）','元帳差額（振替等含む）'].includes(row.children[0].textContent));
}
assert.equal(JSON.stringify(run('state')),beforeNetRender);
console.log('PASS: negative final net only, positive net no marker, negative balance uses minus, no data mutation');

// Each independent final-net row follows the same negative/zero/positive rule.
for(const amount of [-100,0,100]){
 c.netAmount=amount;
 const row=run("(()=>{const t=el('table');appendFlowNet(t,'収支差額',netAmount,2);return t.children[0]})()");
 assert.equal(row.children[1].textContent,amount<0?'▲¥100':amount===0?'¥0':'¥100');
 assert.equal(row.children[1].className,amount<0?'num account-red':'num account-blue');
}
assert.equal(ct.querySelectorAll('tr').filter(r=>r.className==='account-net').length,1);
assert.equal(ct.querySelectorAll('tr').filter(r=>r.className==='ledger-total'&&r.textContent.includes('▲')).length,0);
console.log('PASS: distinct final net row with negative, zero, positive presentation; cash outflow total never marked');

const amazonNet=et.children.find(r=>r.className==='account-net');
assert.equal(amazonNet.children[0].textContent,'注文収支（参考）');
const expectedOrder=run("amazonOrderTotal(state,'2026-12')");
assert.equal(amazonNet.children[1].textContent,run("netYen(-amazonOrderTotal(state,'2026-12'))"));
run("paymentSelection='Amazon';renderPaidy()");
assert.equal(JSON.stringify(run('state')),beforeNetRender);
nodes.get('month').value='2030-01';run("paymentRange='month';renderPaidy()");
const emptyAmazon=nodes.get('paidy').querySelectorAll('table').find(t=>t.className==='ledger-table pay-table');
assert.equal(emptyAmazon.children.find(r=>r.className==='account-net').children[1].textContent,'¥0');
console.log('PASS: Amazon order net separate from actual payments, zero no mark');

const sampleTotals=run("electronicLedgerTable([], [['入出金合計（注文除外）', 140,200],['注文額（参考）', 123]],60)");
const sampleRows=sampleTotals.querySelectorAll('tr').filter(r=>r.className==='ledger-total');
assert.equal(sampleRows[0].children[2].textContent,'¥140');
assert.equal(sampleRows[0].children[1].textContent,'¥200');
assert.equal(sampleRows[0].children[2].className,'num account-red');
assert.equal(sampleRows[1].children[1].textContent,'');
assert.equal(sampleTotals.querySelectorAll('tr').find(r=>r.className==='account-net').children[1].textContent,'¥60');
console.log('PASS: separate income total, order row income blank, positive net correct');

// Verify actual displayed total values and colors on every transactional ledger.
const matchesTotal=(r,i,j,inc,exp)=>{assert(r);assert.equal(r.children[i].textContent,inc);assert.equal(r.children[j].textContent,exp);assert.match(r.children[i].className,/account-blue/);assert.match(r.children[j].className,/account-red/);assert(!r.textContent.includes('▲'));};
nodes.get('month').value='2026-12';
run("switchTab('ledger')");
const allCash=nodes.get('entries').querySelectorAll('tr').find(r=>r.className==='ledger-total');
assert.equal(allCash.children[0].textContent,'入出金合計');
const cashExpected=run("(()=>{const ids=new Set(actualCash(state).map(x=>x.id));const rows=monthly('2026-12').filter(e=>ids.has(e.id)).concat(cashTransfers().filter(e=>e.date.startsWith('2026-12-')));return [yen(sum(rows,'income')),yen(sum(rows,'expense'))]})()");
matchesTotal(allCash,1,2,...cashExpected);
run("bankMonth='2026-12';bankRange='month';switchTab('bank')");
const allBank=nodes.get('bank').querySelectorAll('tr').find(r=>r.className==='account-total');
assert.equal(allBank.children[0].textContent,'入出金合計');
matchesTotal(allBank,1,2,'¥345','¥1,722');
run("switchTab('summary')");
const allSummary=nodes.get('summary').querySelectorAll('tr').find(r=>r.className==='account-total');
const expectedFlow=run("(()=>{const totals=summaryFlowTotals(accounting(state,'2026-12'));return ['income','expense'].map(k=>yen([...totals[k].values()].reduce((a,b)=>a+b,0)))})()");
assert.equal(allSummary.children[0].textContent,'入出金合計');
matchesTotal(allSummary,1,2,...expectedFlow);
run("accountingMode='month';accountingMonth='2026-12';renderAccounts()");
const allAccounts=nodes.get('accounts').querySelectorAll('table').find(t=>t.children.some(r=>r.children[0]?.textContent==='入出金合計'));
matchesTotal(allAccounts.children.find(r=>r.className==='account-total'),1,2,...expectedFlow);
const allGeneral=nodes.get('accounts').querySelectorAll('table').find(t=>t.className==='ledger-table general-ledger').children.find(r=>r.className==='account-total');
const expectedGeneral=run("(()=>{const g=ledgerPeriodTotals(accounting(state,'2026-12').rows);return [yen(g.income),yen(g.expense)]})()");
assert.equal(allGeneral.children[0].textContent,'入出金合計');
matchesTotal(allGeneral,1,2,...expectedGeneral);
const allPL=nodes.get('accounts').querySelectorAll('table').find(t=>t.children.some(r=>r.children[0]?.textContent==='支出合計'));
const incomePL=allPL.children.find(r=>r.children[0]?.textContent==='収入合計'),expensePL=allPL.children.find(r=>r.children[0]?.textContent==='支出合計');
assert.equal(incomePL.children[1].textContent,expectedFlow[0]);assert.match(incomePL.children[1].className,/account-blue/);
assert.equal(expensePL.children[1].textContent,expectedFlow[1]);assert.match(expensePL.children[1].className,/account-red/);
for(const service of run('electronicServiceOptions(state)')){
 c.service=service;
 run("paymentSelection=service;paymentRange='month';renderPaidy()");
 const total=nodes.get('paidy').querySelectorAll('table').find(t=>t.className==='ledger-table pay-table').children.find(r=>r.className==='ledger-total');
 const expected=run("(()=>{const {rows,payments}=electronicRows(state,'2026-12',service);return [yen(rows.filter(r=>!r.order).reduce((n,r)=>n+(r.inc||0),0)),yen(payments)]})()");
 matchesTotal(total,1,2,...expected);
}
assert.equal(JSON.stringify(run('state')),beforeNetRender);
console.log('PASS: explicit colored incoming/outgoing totals in cash, bank, category summary, accounts, general ledger, P&L and every electronic service');

const notebookBefore=JSON.stringify(run('state'));
run("switchTab('home')");
assert.equal(nodes.get('pageTitle').textContent,'Home');
assert.equal(nodes.get('pageNumber').textContent,'1 / 8');
assert.equal(nodes.get('prevPage').disabled,true);
const pageOrder140=['home','categories','cashManagement','bank','daily','paidy','data','settings'];
assert.equal(nodes.get('nav').children.map(b=>b.dataset.tab).join(','),pageOrder140.join(','));
for(let i=1;i<pageOrder140.length;i++){
 nodes.get('nextPage').onclick();
 assert.equal(run('activePage'),pageOrder140[i]);
 assert.equal(nodes.get('pageNumber').textContent,(i+1)+' / 8');
 assert.equal(nodes.get(pageOrder140[i]).hidden,false);
 assert.equal(nodes.get(pageOrder140[i-1]).hidden,true);
 assert.equal(nodes.get(pageOrder140[i]).dataset.turn,undefined);
}
for(let i=pageOrder140.length-2;i>=0;i--){
 nodes.get('prevPage').onclick();
 assert.equal(run('activePage'),pageOrder140[i]);
 assert.equal(nodes.get('pageNumber').textContent,(i+1)+' / 8');
}
assert.equal(nodes.get('home').dataset.turn,undefined);
for(const [id,title] of Object.entries({home:'Home',bank:'Bank Book',daily:'Daily Transactions',paidy:'Payments',data:'Import',categories:'Assets & Accounts',settings:'Financial Report'})){
 nodes.get('nav').children.find(x=>x.dataset.tab===id).onclick();
 assert.equal(nodes.get('pageTitle').textContent,id==='settings'?title+'―収支レポート―':title);
 assert.equal(nodes.get(id).hidden,false);
 assert.equal(nodes.get('nav').children.find(x=>x.dataset.tab===id)['aria-current'],'page');
}
assert.equal(nodes.get('nextPage').disabled,true);
assert.equal(JSON.stringify(run('state')),notebookBefore);
console.log('PASS: notebook page navigation, central headings, and unchanged state');

assert.match(html,/font-src 'self' data:/);
assert.match(html,/main>h1\{font-family:var\(--pen-font\);font-style:italic;font-weight:700/);
assert.match(html,/main>#dataVersion\{font-family:var\(--pen-font\);font-style:italic;font-weight:700/);
assert.equal((html.match(/url\(["']ledger-pen-(?:regular|bold)\.woff2["']\)/g)||[]).length,2);
for(const [name,sha] of [['regular','b764b13498b534e917381e6875af467c8e355b95eae976122116a1fba9571e79'],['bold','6947a7980c0e94110ce59a78a274019d581179cbbb0391f4c9e732ae8134eaff']]){
 const buf=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/ledger-pen-'+name+'.woff2'));
 assert.equal(buf.subarray(0,4).toString(),'wOF2');assert.equal(require('node:crypto').createHash('sha256').update(buf).digest('hex'),sha);
}
console.log('PASS: local italic fonts and typography applied without state changes');

const reportStateBefore=JSON.stringify(run('state'));
for(const month of ['2026-10','2026-11','2026-12','1900-01']){
 c.reportTestMonth=month;const data=run('statementData(state,reportTestMonth)'), accounting=run('summaryFlowTotals(accounting(state,reportTestMonth))');
 assert.equal(data.income,[...accounting.income.values()].reduce((a,b)=>a+b,0));
 assert.equal(data.expense,[...accounting.expense.values()].reduce((a,b)=>a+b,0));
 assert.equal(data.net,data.income-data.expense);
 assert.ok(data.books.some(b=>b.title==='現金出納帳'));
 assert.ok(data.books.some(b=>b.title==='総勘定元帳'));
 assert.ok(data.books.some(b=>b.title.startsWith('電子決済帳')));
 assert.ok(data.books.every(b=>b.rows.every(r=>r.values.length===b.headers.length)));
 assert.equal(data.spending.reduce((a,b)=>a+b.amount,0),data.expense);
 assert.equal(data.incomeRows.reduce((a,b)=>a+b.amount,0),data.income);
 assert.equal(data.expenseRows.reduce((a,b)=>a+b.amount,0),data.expense);
}
run("reportMonth=reportEndMonth='2026-12';switchTab('report')");
assert.equal(nodes.get('pageTitle').textContent,'Financial Report―収支レポート―');
assert.match(nodes.get('report').textContent,/最終収支/);
assert.match(nodes.get('report').textContent,/支出の内訳/);
assert.match(nodes.get('report').textContent,/PDF保存/);
assert.equal(nodes.get('nextPage').disabled,true);
assert.equal(JSON.stringify(run('state')),reportStateBefore);
const native=fs.readFileSync(path.join(__dirname,'../app/src/main/java/jp/neko/moneyocr/LedgerActivity.java'),'utf8');
assert.match(native,/application\/pdf/);
assert.match(native,/case "pdf": startPdf/);
assert.match(html,/<h1 lang="en">Aurelia Ledger<\/h1>/);
console.log('PASS: monthly statement totals equal accounting, all category shares sum, navigation and PDF save binding');

// Ver.1.0.38: payment menu order and removed shortcut (Data import remains).
const paymentMenuSnapshot=JSON.stringify(run('state'));
run("paymentSelection='PayPay';switchTab('paidy')");
const paymentMenuOptions=nodes.get('paidy').querySelectorAll('select').find(e=>e.id==='paymentLedgerService').options.filter(e=>!e.disabled).map(e=>e.value);
assert.deepEqual(paymentMenuOptions,['PayPay','Amazon','Paidy','Uber Eats','メルペイ','Google Play']);
assert.equal(paymentMenuOptions.filter(v=>v==='メルペイ').length,1);
assert(!nodes.get('paidy').querySelectorAll('button').some(b=>b.textContent==='購入・支払明細を反映'));
assert(!html.includes('documentImportPanel'));
assert.equal(JSON.stringify(run('state')),paymentMenuSnapshot);
assert.match(html,/Ver\.1\.0\.93/);
run("switchTab('data')");
assert.equal(nodes.get('data').hidden,false);
assert.equal(run('typeof showDelta'),'function');
console.log('PASS: Merpay before Rakuten Pay, payment shortcut removed, Data page and state preserved');

const priorToNav=JSON.stringify(run('state'));
run("switchTab('purchases')");
assert.equal(nodes.get('pageTitle').textContent,'Daily Transactions');
assert.equal(nodes.get('pageNumber').textContent,'5 / 8');
assert.match(nodes.get('entries').textContent,/現金出納帳/);assert.equal(nodes.get('entries').querySelectorAll('table').length,1);
assert.equal(run("pageIds.includes('purchases')"),false);
nodes.get('nextPage').onclick();
assert.equal(nodes.get('pageTitle').textContent,'Payments');
assert.equal(nodes.get('pageNumber').textContent,'6 / 8');
nodes.get('nextPage').onclick();
assert.equal(nodes.get('pageTitle').textContent,'Import');
assert.equal(nodes.get('pageNumber').textContent,'7 / 8');
assert.equal(nodes.get('data').hidden,false);
assert.equal(typeof nodes.get('chooseDelta').onclick,'function');
nodes.get('nextPage').onclick();
assert.equal(nodes.get('pageTitle').textContent,'Financial Report―収支レポート―');
assert.equal(nodes.get('pageNumber').textContent,'8 / 8');
assert.equal(nodes.get('nextPage').disabled,true);
nodes.get('prevPage').onclick();nodes.get('prevPage').onclick();
assert.equal(nodes.get('pageTitle').textContent,'Payments');
nodes.get('prevPage').onclick();nodes.get('prevPage').onclick();
assert.equal(nodes.get('pageTitle').textContent,'Bank Book');
assert.equal(nodes.get('pageNumber').textContent,'4 / 8');
assert.equal(nodes.get('nav').children.length,8);
assert(!nodes.get('nav').children.some(b=>b.textContent==='Reconcile'));
assert(!/#capture|#toData|const reconcileStatus/.test(html));
assert.equal(JSON.stringify(run('state')),priorToNav);
console.log('PASS: eight-page navigation, integrated Daily Transactions -> Payments -> Import, backup and data preserved');

// Ver.1.0.40: payment source and presentation-only general ledger line break.
const beforeUber=JSON.stringify(run('state'));
assert.equal(run("payTag('Uber Eats').className"),'pay-tag brand-ubereats');
assert.equal(run("purchasePlatforms.has('Uber Eats')"),true);
assert.equal(run("electronicNames.has('Uber Eats')"),false);
assert.equal(run("normalizeBankPayment('ウーバーイーツ')"),'Uber Eats');
assert.equal(run("generalLedgerMemo('商品名未確認【セブンイレブン　南海天下茶屋駅】')"),'商品名未確認【セブンイレブン　南海天下茶屋駅】');
assert.equal(run("generalLedgerMemo('工具【型番AB-123】')"),'工具【型番AB-123】');
const uber={id:'uber-synthetic',kind:'expense',date:'2026-12-19',category:'食料品',memo:'テスト注文',payment:'Uber Eats',amount:1200};
c.uber=uber;
assert.equal(run("valid({...JSON.parse(localStorage.getItem(KEY)),entries:[...JSON.parse(localStorage.getItem(KEY)).entries,uber]})"),true);
assert.equal(run("electronicRows({...state,entries:[...state.entries,uber]},'2026-12','Uber Eats').payments"),1200);
assert.equal(run("walletData({...state,entries:[...state.entries,uber]}).balances.has('Uber Eats')"),false);
assert.equal(JSON.stringify(run('state')),beforeUber);
run("paymentSelection='Uber Eats';switchTab('paidy')");
assert.ok(nodes.get('paidy').textContent.includes('Uber Eats【オンライン】帳簿'));
const brandsNative=fs.readFileSync(path.join(__dirname,'../app/src/main/java/jp/neko/moneyocr/ReportPdf.java'),'utf8');
for (const n of run('Object.keys(paymentBrands)')) assert.ok(brandsNative.includes('"'+n+'"'),'PDF badge missing: '+n);
console.log('PASS: Uber Eats source, no inferred wallet, compact general ledger, all PDF brand names');

// Ver.1.0.41: only report presentation changes; in-app general ledger and stored names remain intact.
assert.equal(run("generalLedgerPdfMemo(generalLedgerMemo('商品名未確認【セブンイレブン　南海天下茶屋駅】'))"),'商品名未確認\n【セブンイレブン　南海天下茶屋駅】');
assert.equal(run("generalLedgerPdfMemo('商品未確認\\n【Yahooショッピング】')"),'商品未確認\n【Yahooショッピング】');
assert.equal(run("generalLedgerPdfMemo('たばこ\\nライター【店名】')"),'たばこ\nライター\n【店名】');
const beforeReport41=JSON.stringify(run('state'));
const reportLedger41=run("statementData(state,'2026-12').books.find(b=>b.title==='総勘定元帳')");
const appLedger41=run("generalLedgerRows(accounting(state,'2026-12').rows)");
assert.equal(reportLedger41.rows.length,appLedger41.length+2);
for(let i=0;i<appLedger41.length;i++){
 const expected=Array.from(appLedger41[i].values);
 c.memo41=expected[3];expected[3]=run('ledgerDetailLayout(memo41)');
 assert.deepEqual(Array.from(reportLedger41.rows[i].values),expected.map(v=>v.replaceAll("未確認","要確認")));
}
assert.equal(JSON.stringify(run('state')),beforeReport41);
assert.match(brandsNative,/new Brand\("Amazon","",/);
console.log('PASS: compact PDF memo, original app memo and transactions preserved, centered service badges, Amazon smile mark');

// Ver.1.0.42: grouped store suffix, branch layout, cash settlement separation.
assert.equal(run("storeDisplay('マクドナルド北野田駅東口店')"),'マクドナルド\n北野田駅東口店');
assert.equal(run("storeDisplay('ケンタッキーフライドチキン 狭山亀の甲店')"),'ケンタッキーフライドチキン\n狭山亀の甲店');
assert.equal(run("groupedProductMemo(['商品A','商品B'],'店舗A')"),'商品A ／ 商品B【店舗A】');
assert.equal(run("groupedProductMemo(['商品A【店舗A】','商品B【店舗A】'],'店舗A')"),'商品A ／ 商品B【店舗A】');
assert.equal(run("LedgerPayPay.productLabel('鉄道模型（Nゲージ用「SP幌」（灰／6個）／東豊精工Yahoo!ショップ）','Yahoo!ショッピング')"),'鉄道模型（Nゲージ用「SP幌」（灰／6個））【東豊精工Yahoo!ショップ】');
const cashSettlementRow={id:'test-mcash',type:'cash',date:'2026-11-25',kind:'expense',category:'趣味',memo:'架空のコンビニ現金支払',amount:1234,store:'テスト店舗',payment:'メルペイ',cashSettlement:true};
const cashSettlementPacket={schema:api.schema,batchId:'test-mcash',rows:[cashSettlementRow]};
const cashSettlementInitial={version:1,opening:5000,entries:[],bankEntries:[],orders:[]};
const cashSettlementNext=api.prepare(cashSettlementInitial,cashSettlementPacket).next;
c.cashSettlementNext=cashSettlementNext;
assert.equal(run('valid(cashSettlementNext)'),true);
assert.equal(run('actualCash(cashSettlementNext).length'),1);
assert.equal(run("electronicRows(cashSettlementNext,'2026-11','メルペイ').payments"),1234);
assert.equal(run("electronicRows(cashSettlementNext,'2026-11','メルペイ').rows[0].status"),'現金支払確認済み');
assert.equal(run("accounting(cashSettlementNext,'2026-11').totals.expense.get('趣味')"),1234);
assert.equal(run('walletData(cashSettlementNext).purchases.size'),0);
assert.equal(api.prepare(cashSettlementNext,cashSettlementPacket).changes,0);
console.log('PASS: 1.0.42 branch display, one grouped store suffix, marketplace shop, cash settlement without double counting');

const histBase={version:1,opening:10000,entries:[{id:'ptest',kind:'expense',date:'2026-11-28',category:'趣味',memo:'模型',amount:1200,store:'テスト店'}],bankEntries:[],orders:[]};
const histRow={type:'purchase',id:'ptest-order',date:'2026-11-20',dateBasis:'注文日',site:'テスト店',memo:'模型',kind:'expense',amount:1200,status:'注文・支払照合',sources:['架空注文メール','帳簿'],links:['entry:ptest']};
const histPacket={schema:api.schema,batchId:'ptest-order',rows:[histRow]};
const histNext=api.prepare(histBase,histPacket).next;c.histBase=histBase;c.histNext=histNext;
assert.equal(run('valid(histNext)'),true);
assert.equal(run("purchaseRowsForPeriod(histNext,'2026-11').length"),1);
assert.equal(run("purchaseRowsForPeriod(histNext,'2026-11')[0].date"),'2026-11-20');
assert.equal(run("cashBalance(histNext)"),run("cashBalance(histBase)"));
assert.equal(run("accounting(histNext,'2026-11').totals.expense.get('趣味')"),1200);
assert.equal(api.prepare(histNext,histPacket).changes,0);
assert.throws(()=>api.prepare(histNext,{...histPacket,batchId:'different',rows:[{...histRow,id:'duplicate'}]}),/重複|不正/);
assert.equal(run("statementBooks(histNext,'2026-11',accounting(histNext,'2026-11')).at(-1).title"),'購入履歴（参考）');
console.log('PASS: reference-only purchase history, purchase date, duplicate link protection, PDF projection, unchanged accounting');

// 1.0.44: date basis, display-only cleanup, same-transaction grouping, footer colspans, local logos.
assert.equal(run("ledgerDate('2026-12-03','23:29:13','支払日')"),'12月3日【支払日】\n23:29:13');
assert.equal(run("ledgerDate('2026-12-03')"),'12月3日');
assert.equal(run("merchantParts('ABC MARTオンラインストア').name"),'ABC-MART');
assert.equal(run("merchantParts('セブンイレブン 南海天下茶屋駅').branch"),'南海天下茶屋駅店');
const display44=run("purchaseHistoryBook(histNext,'2026-11')");
assert.equal(display44.rows[0].values[0],'11月20日【注文日】');
assert.equal(display44.rows[0].values[2],'模型');
assert.equal(histNext.purchaseRecords[0].sources[0],'架空注文メール');
assert.equal(run("purchaseHistoryDisplay({site:'セブンイレブン 南海天下茶屋駅',memo:'商品名未確認',links:['paypay:p']},{paypayTransactions:[{id:'p',merchant:'セブンイレブン 南海天下茶屋駅',time:'12:34:56'}]}).site"),'PayPay');
assert.match(run("purchaseHistoryDisplay({site:'セブンイレブン 南海天下茶屋駅',memo:'商品名未確認',links:['paypay:p']},{paypayTransactions:[{id:'p',merchant:'セブンイレブン 南海天下茶屋駅'}]}).memo"),/南海天下茶屋駅店/);
c.group44={version:1,opening:1000,entries:[{id:'a',date:'2026-12-03',kind:'expense',category:'趣味',memo:'模型',amount:150,store:'テスト店',items:[{name:'模型',amount:100},{name:'送料',amount:50}]},{id:'b',date:'2026-12-03',kind:'expense',category:'趣味',memo:'模型２',amount:10,store:'テスト店'}],bankEntries:[],orders:[]};
const group44=run("statementData(group44,'2026-12').books.find(b=>b.title==='現金出納帳')");
assert.equal(group44.rows[0].group,group44.rows[1].group);assert.equal(group44.rows[0].categoryGroup,group44.rows[1].categoryGroup);assert.notEqual(group44.rows[0].group,group44.rows[2].group);
c.book44=group44;const table44=run('statementBookTable(book44)').querySelectorAll('table')[0];
assert.equal(table44.children[1].children[0].rowSpan,3);assert.equal(table44.children[1].children[2].rowSpan,3);assert.equal(table44.children[1].children[5].textContent,'¥100');assert.equal(table44.children[2].children[2].textContent,'¥50');assert.equal(table44.children.at(-2).children[0].colSpan,4);
assert.equal(run('bookFooterLabelSpan(purchaseHistoryHeaders)'),3);
store.set('aurelia_authorized_logos_v1',JSON.stringify({'モノタロウ':'data:image/png;base64,AAAA','unknown':'data:image/png;base64,BBBB'}));
assert.equal(run("merchantPlate('モノタロウ').querySelector('img').tagName"),'IMG');assert.equal(run("Object.keys(logoCache()).length"),1);
assert.equal(run("statementData(group44,'2026-12').logos['モノタロウ']"),'data:image/png;base64,AAAA');
store.delete('aurelia_authorized_logos_v1');
assert.match(brandsNative,/footerSpan/);assert.match(brandsNative,/accountGroup/);assert.match(brandsNative,/drawBitmap/);
console.log('PASS: 1.0.44 date precision, concise purchase description, correct PayPay/store split, per-transaction and category grouping, footer merge, shared local logo projection');
// 1.0.45 display regressions: raw source records are not modified.
const before45=JSON.stringify(run('state'));
assert.equal(run("displayPaymentLabel('PayPay（生計費）')"),'PayPay');
assert.equal(run("ledgerServiceCell('PayPay（生計費）','category-cell').textContent"),'PayPay');
assert.equal(run("option('PayPay（生計費）','PayPay（生計費）').value"),'PayPay（生計費）');
assert.equal(run("option('PayPay（生計費）','PayPay（生計費）').textContent"),'PayPay');
assert.equal(run("generalLedgerMemo('鉄道模型（Nゲージ鉄道模型用貫通幌「SP幌」 （グレー／6ケ入・M））【ショップ】')"),'鉄道模型（Nゲージ鉄道模型用貫通幌「SP幌」\n（グレー／6ケ入・M））【ショップ】');
assert.equal(run("generalLedgerMemo('ビッグマック（ポテトL・コーヒーM） ／ マックフライポテト(L) ／ プレミアムローストコーヒーM ／ 配達・サービス手数料（割引後） 【マクドナルド北野田駅東口店】')"),'ビッグマック（ポテトL・コーヒーM） 【マクドナルド北野田駅東口店】');
assert.equal(run("itemLedgerMemo('配達・サービス手数料（割引後）')"),'手数料');
assert.equal(run("generalLedgerMemo('倍ビッグマック（ポテトL・ファンタメロンL）・マックフライポテト(L)・配達・サービス手数料【Uber Eats】')"),'倍ビッグマック（ポテトL・ファンタメロンL） 【Uber Eats】');
assert.equal(run("JSON.stringify(flowNetCells(0))"),'["¥0",""]');
assert.equal(run("JSON.stringify(flowNetCells(123))"),'["¥123",""]');
assert.equal(run("JSON.stringify(flowNetCells(-123))"),'["","▲¥123"]');
assert.equal(run("JSON.stringify(flowNetCells(-123,false))"),'["","¥123"]');
const history45=run("purchaseHistoryBook(group44,'2026-12')");
assert(history45.rows.slice(0,-1).every(r=>!r.values.at(-1).includes('▲')));
assert.match(history45.rows.at(-1).values.at(-1),/^▲/);
c.history45=history45;
const historyTable45=run('statementBookTable(history45)').querySelectorAll('table')[0];
assert.match(historyTable45.children.at(-1).children.at(-1).className,/account-red/);
c.test45={title:'電子決済帳 — Paidy',headers:['日付','決済サービス','内訳','入金','出金','注文額（参考）','照合'],rows:[{kind:'expense',values:['12月2日','Paidy','模型','','','¥100','注文']},{kind:'total',values:['','','入出金合計','¥0','¥0','¥100','']},{kind:'net',values:['','','明細収支','¥0','','','']}]};
const table45=run("statementBookTable(test45)").querySelectorAll('table')[0];
assert.match(table45.children[1].children[6].className,/reconcile-cell/);
assert.equal(table45.children.at(-1).children[1].textContent,'¥0');
assert.match(table45.children.at(-1).children[1].className,/account-blue/);
assert.equal(table45.children.at(-1).children[2].textContent,'');
assert.equal(JSON.stringify(run('state')),before45);
assert.match(brandsNative,/summaryGrid/);assert.match(brandsNative,/Paint.Align.CENTER/);
console.log('PASS: 1.0.45 label-only cleanup, explicit SP line break, fee and meal display simplification, column-specific net, final triangle/color and unchanged state');

// 1.0.46: display-only styling and complete report footers.
const snapshot46=JSON.stringify(run('state'));
assert.equal(run("balanceCard('現金残高',-100).textContent"),'現金残高▲¥100');
assert.equal(run("balanceCard('現金・預金合計',-100).textContent"),'現金・預金合計▲¥100');
assert.equal(run("ledgerYen(-100)"),'¥100');
assert.equal(run("displayPaymentLabel('Paidy未照合予定（参考）')"),'Paidy');
for(const memo of ['チャージ【りそな銀行➡PayPay】','ポイント還元【Yahooショッピング】','鉄道模型（Nゲージ鉄道模型用貫通幌「SP幌」\n（グレー／6ケ入・M））【ショップ】','商品名未確認【店】']){
 c.memo46=memo;const formatted=run('ledgerDetailLayout(memo46)');assert(formatted.includes('\n【'));assert(!formatted.includes('\n\n'));c.memo46=formatted;assert.equal(run('ledgerDetailLayout(memo46)'),formatted);
}
assert.deepEqual(Array.from(run('completeFlowNetCells(0)')),['¥0','¥0']);
assert.deepEqual(Array.from(run('completeFlowNetCells(-100,false)')),['¥0','¥100']);
assert.deepEqual(Array.from(run('completeFlowNetCells(-100,true)')),['¥0','▲¥100']);
const books46=run("statementData(group44,'2026-12').books");
for(const b of books46.filter(x=>x.title.startsWith('電子決済帳')&&x.rows.length)){
 const footer=b.rows.filter(r=>r.kind==='net'||r.kind==='total');
 assert(footer.every(r=>r.values.slice(3,6).every(v=>/^▲?¥/.test(v))));
 assert(footer.slice(0,-1).every(r=>!r.values.some(v=>v.includes('▲'))));
}
assert.match(html,/#accounts \.general-ledger td\.num/);
assert.match(brandsNative,/if\(excluded\)return GREEN/);
assert.equal(JSON.stringify(run('state')),snapshot46);
console.log('PASS: 1.0.46 home triangles, unsigned red ledger amounts, excluded-flow color, idempotent memo layout, complete distinct electronic totals, unchanged state');

// 1.0.47: preserve retailer and manufacturer while making the specific part line compact.
const katoRaw='鉄道模型（ホビーセンターカトー 102047E4 813系2200番代前面行先表示Assyパーツ／Joshin web）【Yahooショッピング】';
const katoExpected='102047E4 813系2200番代前面行先表示Assyパーツ\n【ホビーセンターカトー ／ Joshin web ／ Yahooショッピング】';
c.katoRaw=katoRaw;c.katoExpected=katoExpected;
assert.equal(run('ledgerDetailLayout(katoRaw)'),katoExpected);
assert.equal(run('ledgerDetailLayout(katoExpected)'),katoExpected);
c.katoHistory='ホビーセンターカトー 102047E4 813系2200番代前面行先表示Assyパーツ\n【Joshin web】\n【Yahooショッピング】';
assert.equal(run('ledgerDetailLayout(katoHistory)'),katoExpected);
const stable47=JSON.stringify(run('state'));
assert(run("purchasePlatforms.has('Google Play')&&!electronicNames.has('Google Play')"));
assert(run("electronicServiceOptions(state).includes('Google Play')"));
assert.equal(run("normalizeBankPayment('出金（グーグルプレイ代）')"),'出金(Google Play代)');
assert.equal(run("payTag('Google Play').textContent"),'Google Play【オンライン】');
assert.match(brandsNative,/new Brand\("Google Play"/);
const gpBank={id:'gp-bank',accountId:'gp-account',date:'2026-12-15',kind:'expense',category:'趣味',memo:'出金(Google Play代)',amount:500};
const gpReceipt={id:'gp-receipt',date:'2026-12-15',kind:'expense',category:'趣味',memo:'アプリ購入',payment:'Google Play',amount:500};
c.gpBank=gpBank;c.gpReceipt=gpReceipt;
const gpRaw=run("({...state,bankAccounts:[{id:'gp-account',name:'テスト銀行',opening:5000}],bankEntries:[gpBank],entries:[],orders:[],paypayTransactions:[],purchaseRecords:[]})");c.gpRaw=gpRaw;
assert.equal(run("electronicRows(gpRaw,'2026-12','Google Play').payments"),500);
assert.equal(run("electronicRows(gpRaw,'2026-12','Google Play').rows.length"),1);
assert.equal(run("statementData(gpRaw,'2026-12').books.find(b=>b.title==='電子決済帳 — Google Play').rows[0].values[5]"),'¥500');
assert.equal(run("statementData(gpRaw,'2026-12').expense"),500);
assert.equal(run("valid({...gpRaw,entries:[gpReceipt]})"),true);
assert.equal(run("electronicRows({...gpRaw,entries:[gpReceipt]},'2026-12','Google Play').payments"),500);
assert.equal(run("directPurchaseCandidate(gpBank,gpReceipt)"),true);
assert.equal(run("walletData({...gpRaw,entries:[gpReceipt]}).balances.has('Google Play')"),false);
assert.equal(run("managedPanel({...gpRaw,opening:-10000},'2026-12-31',true).querySelectorAll('div').find(x=>x.className==='money balance-negative'&&x.textContent==='▲¥5,500')?.textContent"),'▲¥5,500');
assert.equal(JSON.stringify(run('state')),stable47);
console.log('PASS: Ver.1.0.47 compact manufacturer/seller layout, Home red triangle, Google Play entry/payment/reference/PDF, no duplicate service totals, no inferred wallet, preserved state');

// 1.0.48: unrelated hypothetical cash charges, dated opening and wallet purchases.
const walletBase={version:1,opening:60000,entries:[],bankEntries:[],orders:[],supportPlans:[],paypayTransactions:[],purchaseRecords:[],dataRevision:197};
const walletPacket={schema:'neko-money-delta-v1',batchId:'wallet-example',rows:[
 {type:'wallet-start',id:'start',service:'Google Play',date:'2026-12-01',amount:1000,basis:'reconciled'},
 {type:'cash',id:'charge',date:'2026-12-06',amount:3000,kind:'expense',category:'口座間振替',memo:'チャージ',payment:'Google Play',walletMode:'cash-charge'},
 {type:'cash',id:'purchase',date:'2026-12-06',amount:2000,kind:'expense',category:'その他',memo:'テストアプリ',payment:'Google Play',walletMode:'balance-payment'}
]};
const wp=api.prepare(walletBase,walletPacket);
c.walletExample=wp.next;c.walletBase=walletBase;
assert.equal(run('valid(walletExample)'),true);
assert.equal(wp.changes,3);
assert.equal(run("walletData(walletExample,'2026-11-30').balances.has('Google Play')"),false);
assert.equal(run("walletData(walletExample,'2026-12-31').balances.get('Google Play')"),2000);
assert.equal(run("accounting(walletExample,'2026-12').totals.expense.get('その他')"),2000);
assert.equal(run("accounting(walletExample,'2026-12').assets.find(x=>x[0]==='現金')[1]"),57000);
assert.equal(run("accounting(walletExample,'2026-12').asset"),59000);
assert.equal(run("electronicRows(walletExample,'2026-12','Google Play').payments"),2000);
assert.equal(run("electronicRows(walletExample,'2026-12','Google Play').rows[0].inc"),3000);
assert.equal(run("purchaseRowsForPeriod(walletExample,'2026-12').length"),1);
assert.equal(run("statementData(walletExample,'2026-12').expense"),2000);
assert.equal(run("accounting(walletExample,'2026-12').rows.filter(x=>x.category==='口座間振替').length"),2);
assert.equal(api.prepare(wp.next,walletPacket).changes,0);
assert.throws(()=>api.prepare(wp.next,{...walletPacket,batchId:'bad-date',rows:[{...walletPacket.rows[0],amount:5000}]}),/同じID/);
assert.equal(run("valid({...walletExample,walletStarts:undefined})"),false);
console.log('PASS: dated Google Play opening, cash transfer sides, paid wallet balance, P&L/PDF and purchase-history isolation, idempotence');

// 1.0.51: earlier verified wallet purchases, without imaginary funding.
const historyPacket={schema:'neko-money-delta-v1',batchId:'wallet-history-example',rows:[
 {type:'cash',id:'history1',date:'2026-10-21',amount:2400,kind:'expense',category:'Google Play',memo:'テストアプリA',payment:'Google Play',walletMode:'balance-payment'},
 {type:'cash',id:'history2',date:'2026-11-20',amount:3100,kind:'expense',category:'Google Play',memo:'テストアプリB',payment:'Google Play',walletMode:'balance-payment'}
]};
const history=api.prepare(wp.next,historyPacket);c.historyWallet=history.next;
assert.equal(history.changes,2);
assert.equal(run('valid(historyWallet)'),true);
assert.equal(run("valid({...historyWallet,walletStarts:undefined})"),false);
assert.equal(run("valid({...historyWallet,entries:historyWallet.entries.map(e=>e.date==='2026-10-21'?{...e,category:'口座間振替',walletMode:'cash-charge'}:e)})"),false);
assert.equal(run("historicalWalletBalanceUnknown(historyWallet,'2026-10-31')"),true);
assert.equal(run("walletData(historyWallet,'2026-11-30').balances.has('Google Play')"),false);
assert.equal(run("walletData(historyWallet,'2026-12-31').balances.get('Google Play')"),2000);
assert.equal(run("walletData(historyWallet,'2026-12-31').pending.size"),0);
assert.equal(run("accounting(historyWallet,'2026-10').totals.expense.get('Google Play')"),2400);
assert.equal(run("accounting(historyWallet,'2026-11').totals.expense.get('Google Play')"),3100);
assert.equal(run("accounting(historyWallet,'2026-12').assets.find(x=>x[0]==='現金')[1]"),57000);
assert.equal(run("accounting(historyWallet,'2026-12').asset"),59000);
assert.equal(run("JSON.stringify(statementData(historyWallet,'2026-12'))"),run("JSON.stringify(statementData(walletExample,'2026-12'))"));
assert.match(run("statementData(historyWallet,'2026-10').books.find(b=>b.title==='電子決済帳 — Google Play').note"),/期間末残高：要確認/);
assert.match(run("electronicRows(historyWallet,'2026-11','Google Play').rows[0].status"),/当時残高未照合/);
assert.equal(api.prepare(history.next,historyPacket).changes,0);
console.log('PASS: historical confirmed wallet payments, unknown historical balance, unchanged reconciled future wallet and statement, no double cash debit, repeat safe');

// 1.0.52: exact existing description corrections; no balance/amount/category movement.
const itemList=[{name:'仮の商品',amount:1200,category:'趣味'},{name:'差額未確認',amount:100,category:'趣味'}];
const originalCash={id:'example-cash-id',date:'2026-11-13',kind:'expense',category:'趣味',memo:'仮の商品・差額未確認',amount:1300,store:'店舗A',payment:'メルペイ',cashSettlement:true,items:itemList};
const originalPurchase={id:'example-purchase',date:'2026-11-12',dateBasis:'購入日',site:'メルカリ',memo:'仮の商品',kind:'expense',amount:1300,status:'差額未確認',sources:['原本'],links:['entry:example-cash-id']};
const correctionBase={...walletBase,entries:[originalCash],purchaseRecords:[originalPurchase],dataRevision:198};
const correctionPacket={schema:'neko-money-delta-v1',batchId:'correction-example',rows:[
 {type:'cash-description-correction',id:'cash-note',targetIds:[originalCash.id],expected:Object.fromEntries(Object.entries(originalCash).filter(([k])=>k!=='id')),corrected:{memo:'仮の商品・手数料',items:[itemList[0],{...itemList[1],name:'手数料'}]}},
 {type:'purchase-status-correction',id:'purchase-note',targetIds:[originalPurchase.id],expected:Object.fromEntries(Object.entries(originalPurchase).filter(([k])=>!['id','sources','links'].includes(k))),corrected:{status:'手数料照合済み',sources:['公式料金表']}}
]};
const corrected=api.prepare(correctionBase,correctionPacket);c.correctionBase=correctionBase;c.corrected=corrected.next;
assert.equal(corrected.changes,2);assert.equal(run('valid(corrected)'),true);
assert.equal(corrected.next.entries.length,1);assert.equal(corrected.next.purchaseRecords.length,1);
assert.equal(corrected.next.entries[0].amount,1300);assert.equal(corrected.next.entries[0].items[1].name,'手数料');
assert.deepEqual(corrected.next.purchaseRecords[0].links,originalPurchase.links);
assert.equal(corrected.next.purchaseRecords[0].sources.length,2);
assert.equal(run("accounting(corrected,'2026-11').asset"),run("accounting(correctionBase,'2026-11').asset"));
assert.equal(run("statementData(corrected,'2026-11').expense"),run("statementData(correctionBase,'2026-11').expense"));
assert.equal(api.prepare(corrected.next,correctionPacket).changes,0);
assert.equal(api.prepare(corrected.next,{...correctionPacket,batchId:'repeat-with-other-id'}).changes,0);
assert.throws(()=>api.prepare({...correctionBase,entries:[]},correctionPacket),/一意/);
assert.throws(()=>api.prepare({...correctionBase,entries:[{...originalCash,memo:'既に別内容に編集済み'}]},correctionPacket),/一致しません/);
assert.throws(()=>api.prepare(correctionBase,{...correctionPacket,rows:[{...correctionPacket.rows[0],corrected:{memo:'変更',items:[itemList[0],{...itemList[1],amount:300}]}}]}),/金額や勘定科目/);
assert.equal(correctionBase.entries[0].items[1].name,'差額未確認');
console.log('PASS: atomic description correction only, preserved values and links, old-snapshot validation and idempotence');

// Image-derived COD breakdown correction: split a verified existing cash total only.
const codOriginal={id:'cod-cash',date:'2026-11-20',kind:'expense',category:'趣味',memo:'商品一式',amount:5330,store:'例示店'};
const codPurchase={...originalPurchase,id:'cod-purchase',date:'2026-11-20',site:'例示店',amount:5330,links:['entry:cod-cash']};
const codBase={...correctionBase,entries:[codOriginal],purchaseRecords:[codPurchase]};
const codRow={id:'cod-fee',type:'cash-cod-breakdown-correction',targetId:codOriginal.id,expected:codOriginal,corrected:{memo:'模型・送料・代引き手数料',items:[{name:'模型',amount:4500},{name:'送料【佐川急便】',amount:500},{name:'代引き手数料',amount:330}]},evidence:['手書きノート','注文明細書画像']};
const codPacket={schema:api.schema,batchId:'cod-image-example',rows:[codRow,{id:'cod-reference',type:'purchase-detail-correction',targetId:codPurchase.id,expected:codPurchase,corrected:{memo:'模型・送料【佐川急便】・代引き手数料',status:'画像照合済み'},evidence:['注文明細書画像']}]};
const codPlan=api.prepare(codBase,codPacket);c.codBase=codBase;c.codPlan=codPlan.next;
assert.equal(codPlan.changes,2);
assert.equal(codPlan.next.entries.length,1);assert.equal(codPlan.next.entries[0].amount,5330);
assert.equal(codPlan.next.entries[0].items[2].amount,330);assert.equal(codOriginal.items,undefined);
assert.equal(codPlan.next.entries[0].importHistory[0].type,'cod-fee-image');
assert.deepEqual(codPlan.next.purchaseRecords[0].links,codPurchase.links);
assert.equal(run('valid(codPlan)'),true);
assert.equal(run("statementData(codPlan,'2026-11').expense"),run("statementData(codBase,'2026-11').expense"));
assert.equal(run("accounting(codPlan,'2026-11').asset"),run("accounting(codBase,'2026-11').asset"));
assert.match(run("JSON.stringify(statementData(codPlan,'2026-11').books)"),/代引き手数料/);
assert.equal(api.prepare(codPlan.next,codPacket).changes,0);
assert.throws(()=>api.prepare(codBase,{...codPacket,rows:[{...codRow,corrected:{...codRow.corrected,items:[{name:'代引き手数料',amount:330}]}}]}),/総額/);
assert.throws(()=>api.prepare({...codBase,entries:[{...codOriginal,memo:'既に訂正済み'}]},codPacket),/一致しません/);
assert.throws(()=>api.prepare(codBase,{...codPacket,rows:[{...codRow,evidence:[]}]}),/根拠/);
assert.throws(()=>api.prepare(codBase,{...codPacket,rows:[{...codRow,corrected:{...codRow.corrected,items:codRow.corrected.items.map((x,i)=>i===2?{...x,category:'その他'}:x)}}]}),/勘定科目/);
console.log('PASS: image-confirmed itemized COD fee, original total/movement/category preserved, purchase links & sources, PDF and atomic replay');

// Ver.1.0.57: adopted local artwork; all visual changes preserve persisted accounting.
const manifest53=require('../app/src/main/assets/logos/manifest.json');
assert.equal(Object.keys(manifest53).length,36);
assert.equal(manifest53['メルカリ'],'mercari');
assert.equal(manifest53['メルペイ'],'merpay');
assert.deepEqual(Object.keys(manifest53).sort(),Array.from(run('Object.keys(builtinLogoFiles)')).sort());
for(const [name,slug] of Object.entries(manifest53)){
 const asset=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/logos',slug+'.webp'));
 assert.equal(asset.subarray(0,4).toString(),'RIFF');assert.equal(asset.subarray(8,12).toString(),'WEBP');
 c.name53=name;
 const retail=run('Object.hasOwn(retailerLogoFiles,name53)');
 const tag=retail?run('merchantPlate(name53)'):run('payTag(name53)');
 const img=tag.querySelector('img');assert(img,'missing image '+name);assert.equal(img.src,'logos/'+(name==='ホビーセンターカトー'?'katoonline':slug)+'.webp');
 if(!retail){assert.equal(tag.textContent,name+(run('onlineMerchants.has(name53)')?'【オンライン】':''));assert.equal(tag['data-logo'],'true')}
}
assert.equal(run("merchantPlate('ホビーセンターカトー オンライン').querySelector('img').src"),'logos/katoonline.webp');
assert.equal(run("merchantPlate('ホビーセンターカトー オンライン').textContent"),'【オンライン】');
assert.equal(run("payTag('Amazon（未確認）').textContent"),'Amazon【オンライン】（要確認）');
assert.equal(run("ledgerServiceCell('ゆうちょ銀行（社協管理）').querySelector('img').src"),'logos/yucho.webp');
store.set('aurelia_authorized_logos_v1',JSON.stringify({'PayPay':'data:image/png;base64,AAAA'}));
assert.equal(run("payTag('PayPay').querySelector('img').src"),'data:image/png;base64,AAAA');
store.delete('aurelia_authorized_logos_v1');
run("state={...state,dataRevision:199}");const before53=run('JSON.stringify(state)');const saved53=store.get('neko_money_master_v1');
for(const tab of ['home','ledger','summary','bank','accounts','paidy','purchases','report','settings'])run('switchTab('+JSON.stringify(tab)+')');
assert.equal(run('dataP(state)'),'P199');assert.equal(run('JSON.stringify(state)'),before53);assert.equal(store.get('neko_money_master_v1'),saved53);
assert.match(brandsNative,/loadBuiltInLogos\(assets\);loadLogos\(/);
assert.match(brandsNative,/logos\/manifest\.json/);
assert.equal(run("merchantPlate('Yahoo!ショッピング').querySelector('img').src"),'logos/yahoo.webp');
assert.equal(run("purchaseBadge('Yahoo！フリマ').querySelector('img').src"),'logos/yahooflea.webp');
assert.equal(run("merchantPlate('セブン-イレブン 南海天下茶屋駅').textContent"),'【南海天下茶屋駅店】');
assert.equal(run("merchantPlate('セブン-イレブン 南海天下茶屋駅').querySelector('img').src"),'logos/seveneleven.webp');
assert.equal(run("merchantPlate('駿河屋').querySelector('img').src"),'logos/surugaya.webp');
assert.equal(run("merchantPlate('駿河屋').textContent"),'【駿河屋】');
assert.equal(run("merchantPlate('BOOKOFF オンライン').querySelector('img').src"),'logos/bookoff.webp');
assert.equal(run("merchantPlate('BOOKOFF オンライン').textContent"),'【オンライン】');
assert.equal(run("merchantPlate('ブックオフオンライン').querySelector('img').src"),'logos/bookoff.webp');
assert.equal(run("merchantPlate('エヴァンゲリオンストア').querySelector('img').src"),'logos/evangelion.webp');
assert.equal(run("purchaseBadge('Joshin Web').querySelector('img').src"),'logos/joshin.webp');
assert.equal(run("merchantPlate('東豊精工Yahoo!ショップ').textContent"),'【オンライン】');
assert.equal(run("merchantPlate('未登録店舗').querySelector('img')"),null);
assert.equal(run("merchantPlate('未登録店舗').textContent"),'未登録店舗');
assert.match(fs.readFileSync(path.join(__dirname,'../app/src/main/java/jp/neko/moneyocr/LogoBranchStyle.java'),'utf8'),/BOOK\[ 　-\]\*OFF/);
assert.equal(run("merchantCell('ABC MARTオンラインストア').querySelector('img').src"),'logos/abcmart.webp');
assert.equal(run("merchantCell('マクドナルド 北野田駅東口店').textContent"),'【北野田駅東口店】');
assert.match(brandsNative,/storeBadgeAt\(c,name,branch,x\+CELL_PAD/);
assert.match(brandsNative,/Bitmap im=logos.get\(value\)/);
console.log('PASS: Ver.1.0.57 all 36 shared WebP marks, storefront aliases and branches, user overrides, unadopted shops unchanged, native manifest and drawing path, unchanged P199 and data');

// Uniform main logo display, centered multi-line store group, unchanged data.
assert.match(html,/--ledger-logo-width:128px;--ledger-logo-height:32px/);
assert.match(html,/\.merchant-plate \.merchant-image\[data-builtin\],\.pay-tag\[data-logo\] \.merchant-image\[data-builtin\]\{object-fit:fill\}/);
assert.match(html,/\.merchant-plate\{display:flex;width:max-content;max-width:none;margin:0 auto;flex-direction:column;align-items:center;justify-content:center;text-align:center/);
assert.match(html,/\.ledger-table td\.merchant-cell,[^}]*text-align:center!important;vertical-align:middle!important/);
assert.equal(run("merchantPlate('ホビーセンターカトー オンライン').querySelector('img')")['data-builtin'],'true');
assert.equal(run("merchantPlate('ホビーセンターカトー オンライン').textContent"),'【オンライン】');
assert.match(brandsNative,/LOGO_WIDTH=PdfBadgeLayout.TABLE_WIDTH/);
assert.match(brandsNative,/new PdfBadgeLayout\(w,!branch.isEmpty\(\),detail\)/);
assert.match(brandsNative,/storeBadgeAt\(c,value,retailerBranch\(value,value\)/);
assert.match(brandsNative,/float cursor=y\+\(height-cellContentHeight\(/);
assert.match(brandsNative,/l.add\(b.name\);l.addAll\(wrap\(suffix.trim\(\),width,BOOK_SIZE\)\)/);
// 1.0.98: fixed centered captions, online/physical distinction and shared revised palette.
for(const [merchant,expected] of [['KATO','【オンライン】'],['KATO【オンライン】','【オンライン】'],['Google Play','【オンライン】'],['モノタロウ','【オンライン】'],['Yahoo!ショッピング','【オンライン】'],['Yahoo！フリマ','【オンライン】'],['マクドナルド【北野田駅東口店】','【北野田駅東口店】'],['マクドナルド','【マクドナルド】'],['ABC-MART オンラインストア','【オンライン】'],['東豊精工Yahoo!ショップ','【オンライン】']]){
 c.merchant98=merchant;const badge=run('merchantPlate(merchant98)');assert.equal(badge.textContent,expected,merchant);assert.equal(badge.children[0].className,'store-badge');
}
assert.equal(run("merchantPlate('モノタロウ').querySelector('img')")['data-palette'],'monotaro-cream');
assert.equal(run("merchantPlate('Yahoo!ショッピング').querySelector('img')")['data-palette'],'yahoo-red');
assert.equal(run("merchantPlate('Yahoo!フリマ').querySelector('img')")['data-palette'],'yahoo-red');
assert.equal(run("storeColors['モノタロウ'][1]"),'#fff2c7');
assert.equal(run("storeColors['Yahoo!フリマ'][0]"),'#c90823');
assert.equal(run("payTag('PayPay').textContent"),'PayPay');
assert.equal(run("merchantPlate('マクドナルド 非常に長い店舗名称の表示試験東口特別店舗').children[0].children[1].style.transform").startsWith('scaleX('),true);
assert.match(brandsNative,/storeBadgeAt\(c,name,branch,x\+CELL_PAD/);
assert.match(brandsNative,/LogoArtwork.foreground/);
assert.match(brandsNative,/flatArtwork\(bitmap,slug,LogoBranchStyle.colors/);
console.log('PASS: uniform 4:1 logo treatment, centered badge/branch in cells, PDF fixed rectangle and non-clipping suffix flow');
// Bank CSV/PDF registration uses the actual shared accounting, cash and report state.
c.B61=require('../app/src/main/assets/ledger-bank-import.js');
c.bankImportBase={version:1,opening:1000,entries:[],bankAccounts:[{id:'a',name:'ゆうちょ銀行',opening:10000,manager:'自己管理'}],bankEntries:[],dataRevision:199};
c.bankImportBatch=c.B61.combine([{source:'yucho',rows:[{date:'2026-12-01',kind:'income',amount:1000,balance:11000,memo:'給与'},{date:'2026-12-02',kind:'expense',amount:500,balance:10500,memo:'ATM'}]}]);
run("commit(bankImportBase,true);switchTab('data')");
const register61=run("(()=>{const r=bankImportBatch.rows,c={[r[0].key]:{action:'add',category:'給与'},[r[1].key]:{action:'add',category:'現金振替'}};return B61.prepareRegistration(bankImportBatch,state,'a',c,{income:['給与'],expense:['現金振替']},()=>crypto.randomUUID())})()");
assert.equal(run('dataRevision(state)'),199);
c.register61=register61;assert.equal(run('commit(register61.next,false,true)'),true);
assert.equal(run('dataRevision(state)'),200);assert.equal(run("bankBalances(state,'2026-12-31').get('a')"),10500);
assert.equal(run("cashBalance(state,undefined,undefined,'2026-12-31')"),1500);
assert.equal(run("accounting(state,'2026-12').totals.income.get('給与')"),1000);
assert.equal(run("accounting(state,'2026-12').totals.expense.get('現金振替')"),undefined);
assert.equal(run("statementData(state,'2026-12').income"),1000);
assert.equal(run("statementData(state,'2026-12').expense"),0);
assert.equal(run("B61.candidates(bankImportBatch,state,'a').filter(x=>x.canAdd).length"),0);
console.log('PASS: bank statement registration updates bank, cash transfers, general ledger, monthly report and one P revision; repeated file cannot add rows');
c.bulk63base={version:1,opening:0,entries:[],bankAccounts:[{id:'a',name:'ゆうちょ銀行',opening:0,manager:'自己管理'},{id:'r',name:'りそな銀行',opening:0,manager:'社協管理'}],bankEntries:[],dataRevision:199};
c.bulk63batch=c.B61.combine([{source:'yucho',rows:[{date:'2026-12-01',kind:'income',amount:1000,balance:11000,memo:'不明入金'},{date:'2026-12-02',kind:'expense',amount:500,balance:10500,memo:'不明支払'}]}]);
run('commit(bulk63base,true);switchTab("data")');
assert.equal(run('commit(B61.prepareBulk(bulk63batch,state,"a",activeCats(),()=>crypto.randomUUID()).next,false,true)'),true);
assert.equal(run('dataRevision(state)'),200);
assert.equal(run('bankBalances(state,"2026-12-19").get("a")'),10500);
assert.equal(run('assetBalance()'),10500);
assert.equal(run('cashBalance()'),0);
assert.equal(run('managedAssets(state,"2026-12-19",false).get("自己管理")'),10500);
assert.equal(run('accounting(state,"2026-12").totals.income.get("その他")'),1000);
assert.equal(run('accounting(state,"2026-12").totals.expense.get("その他")'),500);
assert.equal(run('statementData(state,"2026-12").income'),1000);
assert.equal(run('statementData(state,"2026-12").expense'),500);
assert.equal(run('B61.prepareBulk(bulk63batch,state,"a",activeCats(),()=>crypto.randomUUID()).changes'),0);
run('switchTab("bank");bankSelected="a";bankMonth="2026-12";renderBank()');
assert(nodes.get('bank').querySelectorAll('tr').some(r=>r['aria-label']==='取引を編集'));
assert.equal(run('commit({...state,bankEntries:state.bankEntries.map(e=>e.kind==="expense"?{...e,category:"現金振替",bankImportUnclassified:false}:e)})'),true);
assert.equal(run('cashBalance()'),500);
assert.equal(run('assetBalance()'),11000);
assert.equal(run('statementData(state,"2026-12").expense'),0);
assert.equal(run('dataRevision(state)'),200);
assert.equal(run('bankBalances(state,"2026-12-19").get("a")'),10500);
assert(run('statementData(state,"2026-12").books.some(b=>b.title.includes("ゆうちょ")&&b.note.includes("10,500"))'));
console.log('PASS: originally zero bank opening, bulk other income/expense, Home and managed assets, cash transfer correction, reports, immutable source balance, replay and P preservation');
// Exercise the actual bank editor's selection and save callback (also runs without Chrome).
run('commit(B61.prepareBulk(bulk63batch,bulk63base,"a",activeCats(),()=>crypto.randomUUID()).next,true);switchTab("bank");bankSelected="a";bankMonth="2026-12";renderBank()');
const facts64=run('JSON.stringify(state.bankEntries.map(e=>[e.id,e.date,e.kind,e.amount,e.accountId,e.passbookBalance,e.documentEvidence]))'),accounts64=run('JSON.stringify(state.bankAccounts)'),revision64=run('dataRevision(state)');
const edit64=kind=>{run('editBankEntry(state.bankAccounts[0],state.bankEntries.find(e=>e.kind==='+JSON.stringify(kind)+'))');return doc.body.querySelectorAll('dialog').filter(d=>d.open).at(-1)};
const save64=d=>{for(const i of d.querySelectorAll('input'))i.value=String(i.value);d.querySelectorAll('button').find(b=>b.textContent==='保存').onclick()};
const choose64=(kind,category)=>{const d=edit64(kind),sel=d.querySelectorAll('select')[2];assert(sel.options.some(o=>o.value===category),'category selectable');sel.value=category;save64(d)};
let d64=edit64('income');assert.equal(d64.querySelectorAll('select')[2].value,'その他（要確認）');
d64.querySelectorAll('input').find(i=>i.type==='text').value='入金の内訳のみ変更';save64(d64);
assert.equal(run('state.bankEntries.find(e=>e.kind==="income").bankImportUnclassified'),true);
assert.equal(run('generalLedgerRows(accounting(state,"2026-12").rows).filter(r=>r.values[0]==="その他（要確認）").length'),2);
choose64('income','その他');assert.equal(run('isPendingBankCategory(state.bankEntries.find(e=>e.kind==="income"))'),false);
choose64('income','給与');choose64('expense','食料品');
for(const period of ['2026-12','2026']){
 const totals64=run('accounting(state,'+JSON.stringify(period)+').totals');
 assert.equal(totals64.income.get('給与'),1000);assert.equal(totals64.income.get('その他'),undefined);
 assert.equal(totals64.expense.get('食料品'),500);assert.equal(totals64.expense.get('その他'),undefined);
}
assert.equal(run('statementData(state,"2026-12").net'),500);
assert.equal(run('statementData(state,"2026-12").expenseRows.some(r=>r.name==="食料品")'),true);
assert.equal(run('JSON.stringify(state.bankEntries.map(e=>[e.id,e.date,e.kind,e.amount,e.accountId,e.passbookBalance,e.documentEvidence]))'),facts64);
assert.equal(run('JSON.stringify(state.bankAccounts)'),accounts64);
assert.equal(run('dataRevision(state)'),revision64);
assert.equal(run('B61.prepareBulk(bulk63batch,state,"a",activeCats(),()=>crypto.randomUUID()).changes'),0);
assert.equal(run('accounting({...state,bankEntries:state.bankEntries.map(e=>({...e,category:e.kind==="income"?"その他（未確認）":"未分類（要確認）"}))},"2026").totals.expense.get("その他")'),500);
choose64('expense','現金振替');assert.equal(run('statementData(state,"2026-12").expense'),0);assert.equal(run('cashBalance()'),500);
choose64('income','ポイント還元');assert.equal(run('statementData(state,"2026-12").income'),0);
assert.equal(run('JSON.stringify(state.bankEntries.map(e=>[e.id,e.date,e.kind,e.amount,e.accountId,e.passbookBalance,e.documentEvidence]))'),facts64);
assert.equal(run('bankBalances(state,"2026-12-31").get("a")'),10500);
assert.equal(run('dataRevision(state)'),revision64);
const saved64=JSON.parse(store.get('neko_money_master_v1'));assert.equal(saved64.bankEntries.find(e=>e.kind==='income').category,'ポイント還元');
console.log('PASS: Ver.1.0.64 real editor pending status, explicit Other, formal income and expense, monthly/annual/PDF, legacy labels, transfers/rewards, persisted records and unchanged source evidence/balances/P');

// Ver.1.0.66: a visible notification becomes a reference row automatically,
// a complete PayPay receipt alters accounting only once, P and cash stay unchanged.
(async()=>{
 const crypto=require('node:crypto'),hash=v=>crypto.createHash('sha256').update(v).digest('hex');
 const receipt={details:{date:'2026-12-19',dateBasis:'注文日',productName:'鉄道模型 Nゲージ',merchant:'ホビーセンターカトー オンライン'},id:hash('ui-notice-1'),service:'Amazon',origin:'Gmail（領収・注文通知のみ）',event:'注文',amount:1234,receivedAt:Date.parse('2026-12-20T15:00:00+09:00')};
 const proof={id:hash('ui-notice-2'),service:'PayPay',origin:'PayPay',event:'支払い',amount:321,receivedAt:Date.parse('2026-12-20T15:11:00+09:00'),proof:{id:hash('paypay:TEST123456'),date:'2026-12-20',time:'15:10:00',merchant:'テスト店',method:'PayPay残高'}};
 c.receipts=[receipt,proof];c.acked=[];
 run('state={version:1,opening:1000,entries:[],dataRevision:201}; recoveryRequired=false; switchTab("home"); window.ledgerFiles={available:()=>true,receiptPoll:async()=>({allowed:true,connected:true,rows:receipts,full:false}),receiptAck:async ids=>acked.push(...ids)};');
 await run('syncReceipts()');
 assert.equal(run('state.notificationRecords.length'),2);assert.equal(run('state.paypayTransactions.length'),1);
 assert.equal(run('dataP(state)'), 'P201');assert.equal(run('cashBalance()'),1000);assert.equal(c.acked.length,2);
 assert.equal(run('electronicRows(state,"2026-12","Amazon").payments'),0);
 assert.match(run('electronicRows(state,"2026-12","Amazon").rows[0].memo'),/趣味（自動判定）/);
 assert.equal(run('electronicRows(state,"2026-12","Amazon").rows[0].date'),'2026-12-19');
 assert.equal(run('purchaseHistoryBook(state,"2026-12").rows.filter(r=>r.values[2].includes("通知参考")).length'),1);
 assert.equal(run('statementData(state,"2026-12").expense'),321);
 assert.equal(run('LedgerNotifications.reconcile(state).matched.size'),1);
 assert.match(run('$("autoReceiptStatus").textContent'),/照合済 1件/);
 await run('syncReceipts()');assert.equal(run('state.paypayTransactions.length'),1);assert.equal(run('state.notificationRecords.length'),2);
 c.receipts=[{...receipt,id:hash('ui-notice-3')}];c.acked.length=0;
 const before=run('JSON.stringify(state)');
 run('recoveryRequired=true');
 await run('syncReceipts()');assert.equal(c.acked.length,0);assert.equal(run('JSON.stringify(state)'),before);
 run('recoveryRequired=false');
 const gp={id:hash('wallet-test'),service:'Google Play',origin:'Google Play',event:'支払い',amount:500,receivedAt:Date.parse('2026-12-20T15:11:00+09:00'),details:{productName:'電子書籍'},proof:{id:hash('wallet:Google Play:TEST123'),date:'2026-12-20',time:'15:10:00',merchant:'テスト店',method:'Google Play残高',afterBalance:1500}};
 c.gp=gp;
 run('state={version:1,opening:2000,entries:[],bankAccounts:[],bankEntries:[],dataRevision:201}; commit(LedgerNotifications.plan(state,[gp]).next,false,false)');
 assert.equal(run('state.entries.length'),0);
 assert.equal(run('cashBalance(state)'),2000);
 assert.equal(run('walletData(state,"2026-12-31").balances.get("Google Play")'),1500);
 assert.equal(run('accounting(state,"2026-12").asset'),3500);
 assert.equal(run('accounting(state,"2026-12").totals.expense.get("書籍")'),500);
 assert.equal(run('electronicRows(state,"2026-12","Google Play").payments'),500);
 assert.equal(run('statementData(state,"2026-12").expense'),500);
 assert.equal(run('statementData(state,"2026-12").books.find(b=>b.title==="電子決済帳 — Google Play").rows.filter(r=>r.values.includes("通知確認・自動記帳")).length'),1);
 assert.equal(run('purchaseHistoryBook(state,"2026-12").rows.filter(r=>r.values[2].includes("電子書籍")).length'),1);
 assert.equal(run('dataP(state)'),'P201');
 assert.equal(run('valid(JSON.parse(JSON.stringify(state)))'),true);
 assert.equal(run('LedgerNotifications.plan(state,[gp]).added'),0);
 const au={...gp,id:hash('au-ui'),service:'au PAY',origin:'au PAY',details:{productName:'コーラ'},proof:{...gp.proof,id:hash('au-ui-proof'),method:'au PAY残高'}};
 const kato={...receipt,id:hash('kato-ui'),service:'ホビーセンターカトー（オンライン）',details:{...receipt.details,purchaseHash:hash('kato-order-ui')}};
 c.newReceipts=[au,kato,{...kato,id:hash('kato-second-channel'),origin:'Yahoo!メール（領収・注文通知のみ）'}];
 run('state={version:1,opening:2000,entries:[],bankAccounts:[],bankEntries:[],dataRevision:201}; commit(LedgerNotifications.plan(state,newReceipts).next,false,false)');
 assert.equal(run('statementData(state,"2026-12").expense'),500);
 assert.equal(run('walletData(state,"2026-12-31").balances.get("au PAY")'),1500);
 assert.equal(run('cashBalance(state)'),2000);
 assert.equal(run('electronicRows(state,"2026-12","au PAY").payments'),500);
 assert(!run("electronicServiceOptions(state).includes('au PAY')"));
 assert(run("legacyElectronicServices(state).includes('au PAY')"));
 assert(run('statementData(state,"2026-12").books.some(b=>b.title==="電子決済帳 — au PAY")'));
 assert.equal(run('purchaseHistoryBook(state,"2026-12").rows.filter(r=>r.values[1]==="ホビーセンターカトー（オンライン）").length'),1);
 assert.equal(run('electronicServiceOptions(state).includes("ホビーセンターカトー（オンライン）")'),false);
 assert.equal(run('valid(JSON.parse(JSON.stringify(state)))'),true);
 assert.equal(run('dataP(state)'),'P201');
 // Stage 7: idle polling does not re-reconcile unchanged state; no writes
 // or acknowledgments after permission revoked or during a backup/restore.
 c.receipts=[];c.acked=[];let reconciles=0;
 const originalReconcile=c.LedgerNotifications.reconcile;
 c.LedgerNotifications.reconcile=(s)=>{reconciles++;return originalReconcile(s)};
 await run('syncReceipts()');const initialCount=reconciles;
 await run('syncReceipts()');await run('syncReceipts()');assert.equal(reconciles,initialCount);
 c.receipts=[{...kato,id:hash('revoked-notice')}];
 run('window.ledgerFiles.receiptPoll=async()=>({allowed:false,connected:false,rows:receipts,full:false})');
 await run('syncReceipts()');assert.equal(c.acked.length,0);assert.equal(run('state.notificationRecords.length'),3);
 run('window.ledgerFiles.receiptPoll=async()=>({allowed:true,connected:true,rows:receipts,full:false});nativeBackupBusy=true');
 await run('syncReceipts()');assert.equal(c.acked.length,0);assert.equal(run('state.notificationRecords.length'),3);
 run('nativeBackupBusy=false');await run('syncReceipts()');assert.equal(c.acked.length,1);assert.equal(run('state.notificationRecords.length'),4);
 c.LedgerNotifications.reconcile=originalReconcile;
 assert.equal(run('shippingMemo("送料")'),'送料【配送業者】（未確認）');
 assert.equal(run('shippingMemo("送料【佐川急便】")'),'送料【佐川急便】');
 assert.equal(run('ledgerDetailLayout("送料【配送業者】（未確認）")'),'送料【配送業者】（未確認）');
 assert.equal(run('ledgerDetailLayout("送料【ヤマト運輸】（未確認）")'),'送料【ヤマト運輸】（未確認）');
 assert.equal(run('shippingMemo("送料無料")'),'送料無料');
 assert.equal(run('ledgerItemGroups({category:"趣味",amount:1500,items:[{name:"模型",amount:1000},{name:"送料",amount:500}]}).flatMap(g=>g.items).reduce((n,x)=>n+x.amount,0)'),1500);
 // Regression: cross-channel conflicts surface in purchase/payment books and
 // the report projection without any alteration of authoritative accounting.
 const v85Hash=hash('paypay:synthetic-projection-conflict');
 const v85Base={version:1,opening:2000,entries:[],bankAccounts:[],bankEntries:[],dataRevision:201,paypayTransactions:[{...ppRow,id:v85Hash}]};
 const v85Mail={id:hash('projection-mail-85'),service:'PayPay',origin:'Gmail API（取引メール）',event:'支払い',amount:800,receivedAt:Date.parse('2026-12-04T10:18:00+09:00'),details:{paypayHash:v85Hash}};
 const v85Device={...v85Mail,id:hash('projection-device-85'),origin:'PayPay',amount:900,details:{paypayHash:v85Hash,sourcePackage:'jp.ne.paypay.android.app'}};
 c.v85Base=v85Base;c.v85Refs=[v85Mail,v85Device];
 run('state=v85Base; commit(LedgerNotifications.plan(state,v85Refs).next,false,false)');
 assert.equal(run('valid(JSON.parse(JSON.stringify(state)))'),true);
 assert.equal(run('dataP(state)'),'P201');
 for(const period of ['2026-12','2026']){
  c.v85Period=period;
  assert.equal(run('accounting(state,v85Period).rows.length'),1);
  assert.equal(run('accounting(state,v85Period).rows[0].amount'),800);
  assert.equal(run('accounting(state,v85Period).totals.expense.get("その他")'),800);
  assert.equal(run('generalLedgerRows(accounting(state,v85Period).rows)[0].values[0]'),'その他（要確認）');
  assert.match(run('generalLedgerRows(accounting(state,v85Period).rows)[0].values[3]'),/その他（要確認）/);
 }
 assert.equal(run('cashBalance(state)'),run('cashBalance(v85Base)'));
 assert.equal(run('electronicRows(state,"2026-12","PayPay").payments'),800);
 assert.equal(run('electronicRows(state,"2026-12","PayPay").rows.filter(r=>r.notificationReference&&r.status.includes("相違")).length'),2);
 assert.equal(run('purchaseHistoryBook(state,"2026-12").rows.filter(r=>r.values[2].includes("相違・重複候補")).length'),2);
 assert.equal(run('statementData(state,"2026-12").expense'),run('statementData(v85Base,"2026-12").expense'));
 assert.equal(run('statementData(state,"2026-12").books.find(b=>b.title==="購入履歴（参考）").rows.filter(r=>r.values[2].includes("相違・重複候補")).length'),2);
 assert.equal(run('electronicRows(state,"2026-12","PayPay").rows.filter(r=>!r.notificationReference&&r.status==="その他（要確認）").length'),1);
 assert.equal(run('purchaseHistoryBook(state,"2026-12").rows.filter(r=>r.values[2].includes("その他（要確認）")).length'),1);
 assert.equal(run('statementData(state,"2026-12").expenseRows.find(r=>r.name==="その他").amount'),800);
 assert.equal(run('statementData(state,"2026-12").books.some(b=>b.rows.some(r=>r.values.some(v=>v.includes("未確認"))))'),false);
 const ref=run('generalLedgerRows(accounting(state,"2026-12").rows)[0].editRef');
 c.reviewRef=ref;run('openLedgerRef(reviewRef)');
 const dialog=doc.body.querySelectorAll('dialog').filter(d=>d.open).at(-1);
 assert.equal(dialog.querySelectorAll('select')[0].value,'');
 dialog.querySelectorAll('select')[0].value='日用品';
 dialog.querySelectorAll('button').find(b=>b.textContent==='保存').onclick();
 assert.equal(run('accounting(state,"2026-12").totals.expense.get("日用品")'),800);
 assert.equal(run('accounting(state,"2026-12").totals.expense.get("その他")'),undefined);
 assert.equal(run('state.paypayTransactions[0].out'),800);
 assert.equal(run('valid(JSON.parse(JSON.stringify(state)))'),true);
 assert.equal(run('dataP(state)'),'P201');
 assert.equal(run('state.notificationRecords.length'),2);
 c.newConflict={...v85Device,id:hash('projection-new-conflict'),amount:1000};
 run('commit(LedgerNotifications.plan(state,[newConflict]).next,false,false)');
 assert.equal(run('accounting(state,"2026-12").totals.expense.get("その他")'),800);
 assert.equal(run('statementData(state,"2026-12").expense'),800);
 console.log('PASS: explicit cross-channel conflict in payment/purchase/PDF, one provisional posting, tap-to-review, new evidence reopens, unchanged authoritative value and valid backup');
 // Direct official PayPay CSV uses the exact same parser/IDs as offline delta import.
 const csvTool=require('../app/src/main/assets/ledger-import.js');
 const csvHeader='取引日,出金金額（円）,入金金額（円）,取引内容,取引先,取引方法,取引番号,利用者';
 const csvPayment='2026/12/20 09:00:00,800,-,支払い,仮店舗,PayPay残高,synthetic-csv-transaction,synthetic-private-user';
 const csvReward='2026/12/20 09:00:01,-,8,"ポイント、残高の獲得",仮店舗,PayPayポイント,synthetic-csv-transaction,synthetic-private-user';
 const csvFile=line=>({kind:'csv',data:Buffer.from(csvHeader+'\n'+line).toString('base64')});
 const csvPacket=await csvTool.packet(csvTool.combineCsv([csvHeader+'\n'+csvPayment,csvHeader+'\n'+csvReward]),c.crypto);
 const csvPayId=csvPacket.rows.find(r=>r.record.type==='支払い').id;
 const csvNotice={id:hash('csv-notification-conflict'),service:'PayPay',origin:'PayPay',event:'支払い',amount:799,receivedAt:Date.parse('2026-12-20T09:00:01+09:00'),details:{paypayHash:csvPayId,sourcePackage:'jp.ne.paypay.android.app'}};
 c.csvBase={version:1,opening:2000,entries:[],bankAccounts:[],bankEntries:[],dataRevision:201};
 c.csvNotice=csvNotice;c.LedgerImport=csvTool;
 run('commit(LedgerNotifications.plan(csvBase,[csvNotice]).next,true,false);switchTab("data");$("statementSource").value="paypay"');
 const csvBefore=run('JSON.stringify(state)');
 c.window.ledgerFiles.statement=async kind=>{assert.equal(kind,'csv');return [csvFile(csvPayment),csvFile(csvReward),csvFile(csvPayment)]};
 await run('chooseStatement("csv")');
 assert.match(nodes.get('statementPreview').textContent,/取引番号照合後 2件/);
 assert.equal(run('JSON.stringify(state)'),csvBefore);
 const applyCSV=()=>nodes.get('deltaPreview').querySelectorAll('button').find(b=>b.textContent==='確認した明細を登録');
 assert(applyCSV());applyCSV().onclick();
 assert.equal(run('dataP(state)'),'P202');
 assert.equal(run('state.paypayTransactions.length'),2);
 assert.equal(run('state.paypayTransactions.filter(r=>r.type==="支払い")[0].id'),csvPayId);
 assert.equal(run('accounting(state,"2026-12").totals.expense.get("その他")'),800);
 assert.equal(run('statementData(state,"2026-12").expense'),800);
 assert.equal(run('cashBalance()'),2000);
 assert.equal(run('state.notificationRecords.length'),1);
 assert(!run('JSON.stringify(state)').includes('synthetic-csv-transaction'));
 assert(!run('JSON.stringify(state)').includes('synthetic-private-user'));
 const csvSaved=run('JSON.stringify(state)');
 await run('chooseStatement("csv")');assert(!applyCSV());assert.equal(run('JSON.stringify(state)'),csvSaved);
 c.window.ledgerFiles.statement=async()=>csvFile(csvPayment.replace(',800,',',900,'));
 await run('chooseStatement("csv")');assert(!applyCSV());assert.match(nodes.get('deltaPreview').textContent,/異なります/);assert.equal(run('JSON.stringify(state)'),csvSaved);
 c.window.ledgerFiles.statement=async()=>[csvFile(csvPayment),{kind:'csv',data:Buffer.from('日付,金額\n2026/12/20,500').toString('base64')}];
 await run('chooseStatement("csv")');assert(!applyCSV());assert.match(nodes.get('statementPreview').textContent,/見出し/);assert.equal(run('JSON.stringify(state)'),csvSaved);
 // Invalid type and stale picker selection never stage a transaction.
 await run('chooseStatement("pdf")');assert.match(nodes.get('statementPreview').textContent,/公式取引CSV/);assert(!applyCSV());
 let finishPicker;c.window.ledgerFiles.statement=()=>new Promise(resolve=>finishPicker=resolve);
 const stillPicking=run('chooseStatement("csv")');run('switchTab("home")');finishPicker(csvFile(csvPayment));await stillPicking;
 assert.equal(nodes.get('statementPreview').textContent,'');assert(!applyCSV());assert.equal(run('JSON.stringify(state)'),csvSaved);
 // A state change during asynchronous hashing must invalidate the preview.
 run('switchTab("data");$("statementSource").value="paypay"');
 c.window.ledgerFiles.statement=async()=>csvFile(csvPayment);
 let finishHash;c.LedgerImport={...csvTool,packet:()=>new Promise(resolve=>finishHash=resolve)};
 const hashing=run('chooseStatement("csv")');await new Promise(setImmediate);
 assert(finishHash);run('commit({...state,opening:2500})');finishHash(csvPacket);await hashing;
 assert.match(nodes.get('statementPreview').textContent,/帳簿が変更/);assert(!applyCSV());assert.equal(run('state.opening'),2500);assert.equal(run('dataP(state)'),'P202');
 c.LedgerImport=csvTool;
 console.log('PASS: direct PayPay CSV, multi-file payment/reward overlap, exact-ID notice conflict, explicit save, all-ledger projection, preserved cash, replay/conflicting/invalid CSV refusal, stale-picker/hash protection');
 // Exact-ID matched notifications fill in only missing product information
 // as a projection, except when source evidence conflicts or user has edited.
 const cleanPay=csvPacket.rows.find(r=>r.record.type==='支払い').record;
 const productRef={id:hash('supplement-verified-reference'),service:'PayPay',origin:'Gmail API（取引メール）',event:'支払い',amount:800,receivedAt:Date.parse('2026-12-20T09:00:02+09:00'),details:{paypayHash:cleanPay.id,date:cleanPay.date,dateBasis:'取引日',merchant:cleanPay.merchant,productName:'弁当',time:cleanPay.time,method:'PayPay残高'}};
 c.cleanPayBase={...c.csvBase,paypayTransactions:[cleanPay]};c.productRef=productRef;
 run('commit(LedgerNotifications.plan(cleanPayBase,[productRef]).next,true,false)');
 const supplementBefore=run('JSON.stringify(state)');
 assert.equal(run('LedgerNotifications.paypayEvidence(state).supplements.get(state.paypayTransactions[0].id).productName'),'弁当');
 assert.equal(run('state.paypayTransactions[0].productName'),undefined);
 assert.equal(run('accounting(state,"2026-12").totals.expense.get("食料品")'),800);
 assert.match(run('generalLedgerRows(accounting(state,"2026-12").rows)[0].values[3]'),/弁当/);
 assert.match(run('electronicRows(state,"2026-12","PayPay").rows[0].memo'),/弁当/);
 assert.match(run('purchaseHistoryBook(state,"2026-12").rows[0].values[2]'),/弁当/);
 assert.match(run('purchaseHistoryDisplay({site:"仮店舗",memo:"商品名未確認",links:["paypay:"+state.paypayTransactions[0].id]},state).memo'),/弁当/);
 assert.match(run('purchaseHistoryDisplay({site:"仮店舗",memo:"手動の購入メモ",links:["paypay:"+state.paypayTransactions[0].id]},state).memo'),/手動の購入メモ/);
 assert.match(run('statementData(state,"2026-12").books.find(b=>b.title==="総勘定元帳").rows[0].values[3]'),/弁当/);
 assert.equal(run('statementData(state,"2026-12").expense'),800);
 assert.equal(run('JSON.stringify(state)'),supplementBefore);
 // Amount/date resemblance without explicit ID cannot supplement.
 c.noId={...productRef,id:hash('supplement-unidentified'),details:{...productRef.details}};delete c.noId.details.paypayHash;
 assert.equal(run('LedgerNotifications.paypayEvidence(LedgerNotifications.plan(cleanPayBase,[noId]).next).supplements.size'),0);
 // A known product name cannot be overwritten by a different reference.
 c.manualPayBase={...c.cleanPayBase,paypayTransactions:[{...cleanPay,productName:'手動の品名'}]};
 assert.equal(run('LedgerNotifications.paypayEvidence(LedgerNotifications.plan(manualPayBase,[productRef]).next).supplements.size'),0);
 assert.equal(run('accounting(LedgerNotifications.plan(manualPayBase,[productRef]).next,"2026-12").totals.expense.get("その他")'),800);
 // Cell editing of ordinary transactions now also offers explicit category.
 run('openLedgerRef("paypay:"+state.paypayTransactions[0].id)');
 let supplementDialog=doc.body.querySelectorAll('dialog').filter(x=>x.open).at(-1);
 assert.equal(supplementDialog.querySelectorAll('input').find(x=>x.type==='text').value,'弁当');
 supplementDialog.querySelectorAll('select')[0].value='日用品';
 supplementDialog.querySelectorAll('button').find(b=>b.textContent==='保存').onclick();
 assert.equal(run('state.paypayTransactions[0].review.category'),'日用品');
 assert.equal(run('state.paypayTransactions[0].review.evidence.length'),0);
 assert.equal(run('state.paypayTransactions[0].productName'),'弁当');
 assert.equal(run('accounting(state,"2026-12").totals.expense.get("日用品")'),800);
 assert.equal(run('state.paypayTransactions[0].out'),800);
 assert.equal(run('dataP(state)'),'P201');
 // New conflicting evidence overrides the automatic inference, not the
 // original financial facts; an open stale editor cannot approve new evidence.
 run('openLedgerRef("paypay:"+state.paypayTransactions[0].id)');
 supplementDialog=doc.body.querySelectorAll('dialog').filter(x=>x.open).at(-1);
 c.changedProduct={...productRef,id:hash('supplement-disagreement'),details:{...productRef.details,productName:'洗剤'}};
 run('commit(LedgerNotifications.plan(state,[changedProduct]).next,false,false)');
 assert.equal(run('LedgerNotifications.paypayEvidence(state).supplements.size'),0);
 assert.equal(run('accounting(state,"2026-12").totals.expense.get("その他")'),800);
 supplementDialog.querySelectorAll('select')[0].value='食料品';
 supplementDialog.querySelectorAll('button').find(b=>b.textContent==='保存').onclick();
 assert.equal(run('state.paypayTransactions[0].review.category'),'日用品');
 assert.equal(run('accounting(state,"2026-12").totals.expense.get("その他")'),800);
 assert.equal(run('valid(JSON.parse(JSON.stringify(state)))'),true);
 assert.equal(run('state.paypayTransactions[0].out'),800);
 console.log('PASS: exact-ID nonconflicting product/category supplement in all projections, no-ID refusal, manual authority, stale editor protection and new conflict review');
 // Independent Gmail API and Yahoo notification confirmation, using synthetic rows.
 run('commit(cleanPayBase,true,false);switchTab("data")');
 c.gmailQueue=[productRef];c.gmailAcked=[];c.yahooQueue=[];c.yahooAcked=[];
 const gmailSnapshot=()=>({enabled:true,linked:true,scheduled:true,status:'ready',lastSuccess:productRef.receivedAt,lastAttempt:productRef.receivedAt,diagnostic:'検索完了',scanned:1,matched:1,saved:1,bodyRead:1,rows:c.gmailQueue.slice()});
 const saveAck=(queue,ack,ids)=>{const persisted=JSON.parse(store.get('neko_money_master_v1'));for(const id of ids)assert(persisted.notificationRecords.some(r=>r.id===id));ack.push(...ids);return queue.filter(r=>!ids.includes(r.id))};
 c.window.ledgerFiles={available:()=>true,gmailStatus:async()=>gmailSnapshot(),
   gmailAck:async ids=>{c.gmailQueue=saveAck(c.gmailQueue,c.gmailAcked,ids)},
   receiptPoll:async()=>({allowed:false,connected:false,rows:c.yahooQueue.slice(),full:false}),
   receiptAck:async ids=>{c.yahooQueue=saveAck(c.yahooQueue,c.yahooAcked,ids)}};
 const firstStage=await run('syncReceipts()');assert.equal(firstStage[0].code,'off');assert.equal(firstStage[1].code,'ok');
 assert.deepEqual(c.gmailAcked,[productRef.id]);assert.equal(c.gmailQueue.length,0);
 assert.equal(run('state.notificationRecords.length'),1);
 assert.equal(run('accounting(state,"2026-12").totals.expense.get("食料品")'),800);
 assert.equal(run('statementData(state,"2026-12").expense'),800);
 assert.equal(run('cashBalance()'),2000);assert.equal(run('dataP(state)'),'P201');
 assert.match(nodes.get('gmailConnectionStatus').textContent,/定期取得 予約済み/);
 assert.equal(nodes.get('gmailAuthComplete').hidden,false);
 c.authFixture=gmailSnapshot();
 for(const failure of [{enabled:false},{linked:false},{lastSuccess:0},{status:'syncing'},{status:'cancelled'},{status:'api_error'},{status:'storage_error'},{status:'retry'}]){
   c.authFailure=failure;run('renderGmailAuth({...authFixture,...authFailure})');
   assert.equal(nodes.get('gmailAuthComplete').hidden,true,JSON.stringify(failure));
 }
 for(const failure of [{enabled:false,linked:false,status:'reauth'},{status:'account_mismatch'}]){
   c.authFailure=failure;run('renderGmailAuth({...authFixture,...authFailure})');
   const badge=nodes.get('gmailAuthComplete');assert.equal(badge.hidden,false);assert.equal(badge.textContent,'認証失敗');assert(badge.classList.contains('auth-failure'));
 }
 run('renderGmailAuth(authFixture)');assert.equal(nodes.get('gmailAuthComplete').hidden,false);assert.equal(nodes.get('gmailAuthComplete').textContent,'認証完了！');assert(!nodes.get('gmailAuthComplete').classList.contains('auth-failure'));

 assert.match(nodes.get('gmailDiagnostic').textContent,/台帳保存済み 1件.*受信キュー 0件/);
 assert.match(nodes.get('yahooMailStatus').textContent,/未許可/);
 // The ledger must save before acknowledgement, even during a storage failure.
 const second={...productRef,id:hash('gmail-save-retry')};c.gmailQueue=[second];
 const priorSaved=store.get('neko_money_master_v1'),write=c.localStorage.setItem;
 c.localStorage.setItem=()=>{throw Error('synthetic storage error')};
 const failStage=await run('syncReceipts()');assert.equal(failStage[1].code,'error');assert.equal(store.get('neko_money_master_v1'),priorSaved);
 assert.equal(c.gmailAcked.length,1);assert.equal(c.gmailQueue.length,1);
 assert.match(nodes.get('gmailDiagnostic').textContent,/保存に失敗/);
 c.localStorage.setItem=write;
 // An acknowledgement error after a successful save must not duplicate a receipt.
 const ackGmail=c.window.ledgerFiles.gmailAck;
 c.window.ledgerFiles.gmailAck=async()=>{throw Error('synthetic ack failure')};
 const ackStage=await run('syncReceipts()');assert.equal(ackStage[1].code,'held');assert.equal(run('state.notificationRecords.length'),2);
 assert.equal(c.gmailQueue.length,1);assert.match(nodes.get('gmailDiagnostic').textContent,/再試行/);
 c.window.ledgerFiles.gmailAck=ackGmail;
 await run('syncReceipts()');assert.equal(run('state.notificationRecords.length'),2);
 assert.equal(c.gmailQueue.length,0);assert.equal(c.gmailAcked.length,2);
 // A status response delivered after explicit stop/re-auth is discarded.
 const stale={...productRef,id:hash('gmail-stale')};c.gmailQueue=[stale];
 let finishStatus;c.window.ledgerFiles.gmailStatus=()=>new Promise(resolve=>finishStatus=resolve);
 const staleSync=run('syncGmail()');run('gmailControlEpoch++');finishStatus(gmailSnapshot());assert.equal((await staleSync).code,'held');
 assert.equal(run('state.notificationRecords.length'),2);assert.equal(c.gmailAcked.length,2);
 c.window.ledgerFiles.gmailStatus=async()=>({...gmailSnapshot(),enabled:false,status:'off',scheduled:false});
 await run('syncReceipts()');assert.equal(c.gmailQueue.length,1);assert.equal(c.gmailAcked.length,2);
 // Disallow a misrouted native queue row and its shared ID without blocking valid mail.
 const validThird={...productRef,id:hash('gmail-valid-third')};
 const yahoo={...productRef,id:stale.id,origin:'Yahoo!メール（領収・注文通知のみ）',details:{...productRef.details,sourcePackage:'jp.co.yahoo.android.ymail'}};
 c.gmailQueue=[stale,yahoo,validThird];c.window.ledgerFiles.gmailStatus=async()=>gmailSnapshot();
 await run('syncReceipts()');assert.equal(run('state.notificationRecords.length'),3);
 assert.deepEqual(c.gmailAcked,[productRef.id,second.id,validThird.id]);assert.equal(c.gmailQueue.length,2);
 assert.match(nodes.get('gmailDiagnostic').textContent,/異なる取得元/);
 // Yahoo notices continue independently when Gmail is disconnected or unavailable.
 c.yahooQueue=[{...yahoo,id:hash('yahoo-notice')}];c.window.ledgerFiles.gmailStatus=async()=>{throw Error('synthetic API unavailable')};
 c.window.ledgerFiles.receiptPoll=async()=>({allowed:true,connected:true,rows:c.yahooQueue.slice(),full:false});
 const independent=await run('syncReceipts()');assert.equal(independent[0].code,'ok');assert.equal(independent[1].code,'error');assert.equal(nodes.get('gmailAuthComplete').hidden,true);assert.equal(run('state.notificationRecords.length'),4);
 assert.equal(run('mailReceiptCounts(state).gmail'),3);assert.equal(run('mailReceiptCounts(state).yahoo'),1);
 assert.match(nodes.get('yahooMailStatus').textContent,/許可済み・接続中.*台帳保存済み 1件.*未反映 0件/);
 assert.equal(c.yahooAcked.length,1);assert.equal(c.yahooQueue.length,0);
 assert.equal(run('statementData(state,"2026-12").expense'),800);
 assert.equal(run('cashBalance()'),2000);assert.equal(run('dataP(state)'),'P201');
 // A stalled Gmail status must not delay an independently durable notification.
 const earlyNotice={...yahoo,id:hash('yahoo-before-gmail')};c.yahooQueue=[earlyNotice];
 let finishMail,noticeSaved;
 c.gmailQueue=[];c.window.ledgerFiles.gmailStatus=()=>new Promise(resolve=>finishMail=resolve);
 const earlyAck=c.window.ledgerFiles.receiptAck;
 const noticeComplete=new Promise(resolve=>noticeSaved=resolve);
 c.window.ledgerFiles.receiptAck=async ids=>{await earlyAck(ids);noticeSaved()};
 const pendingBoth=run('syncReceipts()');
 await noticeComplete;
 assert.equal(c.yahooQueue.length,0);assert.equal(run('state.notificationRecords.length'),5);
 assert.equal(run('receiptSyncRunning'),true);
 finishMail(gmailSnapshot());await pendingBoth;
 assert.equal(run('receiptSyncRunning'),false);
 c.window.ledgerFiles.receiptAck=earlyAck;
 // Auto-delta integration: real commit, all projections, replay and guard.
 c.LedgerAutoDelta=require('../app/src/main/assets/ledger-auto-delta.js');
 c.autoStream='c'.repeat(32);
 run("switchTab('home');$('deltaPreview').replaceChildren();$('statementPreview').replaceChildren();autoDeltaLinked=true;autoDeltaStream=autoStream");
 const beforeAuto=run('dataRevision(state)'),beforeCash=run('cashBalance()'),beforeExpense=run('statementData(state,"2026-12").expense');
 const autoCash={id:'newcash',type:'cash',date:'2026-12-21',kind:'expense',category:'日用品',memo:'自動反映テスト',amount:1777};
 const autoPacket={schema:c.LedgerAutoDelta.SCHEMA,kind:'delta',streamId:c.autoStream,revision:1,baseRevision:beforeAuto,baseHash:await c.LedgerAutoDelta.digest(run('state'),require('node:crypto').webcrypto),packet:{schema:'neko-money-delta-v1',batchId:'autotest',rows:[autoCash]},evidence:[{id:autoCash.id,eventHash:hash('auto-cash'),status:'settled',funding:'cash',category:'review',channels:['receipt','handwritten-note']}]};
 const autoResponse={linked:true,streamId:c.autoStream,raw:JSON.stringify(autoPacket)};
 const readAuto=async()=>autoResponse;
 let reads135=0;
 c.window.ledgerFiles.autoDeltaRead=async()=>{reads135++;return readAuto()};
 const pre135=run('JSON.stringify(state)'),disk135=store.get(run('KEY'));
 // Restoring the exact same old state can retain an eligible pending packet.
 // Neither UI polling nor the in-flight result may commit while the restore hold exists.
 store.set('ledger_auto_backup_restore_hold','1');
 assert.equal((await run('pollAutoDelta()')).code,'held');
 assert.equal(reads135,0);
 assert.match(nodes.get('autoDeltaStatus').textContent,/復元後/);
 assert.equal(run('JSON.stringify(state)'),pre135);
 store.delete('ledger_auto_backup_restore_hold'); // Simulate successful read-only revalidation (tested separately).
 let release135;
 c.window.ledgerFiles.autoDeltaRead=()=>new Promise(resolve=>release135=resolve);
 const inFlight135=run('pollAutoDelta()');
 store.set('ledger_auto_backup_restore_hold','1');
 release135(autoResponse);
 assert.equal((await inFlight135).code,'held');
 assert.equal(store.get(run('KEY')),disk135);assert.equal(run('JSON.stringify(state)'),pre135);
 store.delete('ledger_auto_backup_restore_hold');
 // A real commit with a simulated localStorage write failure must not register
 // rows, receipt history or P; repeat the same verified packet after recovery.
 c.window.ledgerFiles.autoDeltaRead=readAuto;
 const put135=c.localStorage.setItem;
 c.localStorage.setItem=(key,value)=>{if(key===run('KEY'))throw Error('synthetic quota failure');put135(key,value)};
 try{
  assert.equal((await run('pollAutoDelta()')).code,'error');
  assert.equal(run('JSON.stringify(state)'),pre135);assert.equal(store.get(run('KEY')),disk135);
  assert.equal(run('autoDeltaBusy'),false);
 }finally{c.localStorage.setItem=put135}
 // A manual local edit during an asynchronous read invalidates its snapshot.
 c.window.ledgerFiles.autoDeltaRead=()=>new Promise(resolve=>release135=resolve);
 const raced135=run('pollAutoDelta()'),opening135=run('state.opening');
 assert.equal(run('commit({...state,opening:state.opening+1})'),true);
 release135(autoResponse);assert.equal((await raced135).code,'held');
 assert.equal(run('state.opening'),opening135+1);assert.equal(run('dataRevision(state)'),beforeAuto);
 run('commit({...state,opening:state.opening-1})');assert.equal(run('JSON.stringify(state)'),pre135);
 c.window.ledgerFiles.autoDeltaRead=readAuto;
 const appliedStage=await run('pollAutoDelta()');assert.equal(appliedStage.code,'ok');
 assert.match(nodes.get('autoDeltaStatus').textContent,/自動反映完了/);
 assert.equal(run('dataRevision(state)'),beforeAuto+1);assert.equal(run('cashBalance()'),beforeCash-1777);
 assert.equal(run('statementData(state,"2026-12").expense'),beforeExpense+1777);
 assert.equal(run('accounting(state,"2026-12").rows.some(x=>x.amount===1777&&x.category==="その他")'),true);
 assert.match(run('accountingMemo(state.entries.find(x=>x.id==="delta:autotest:newcash"))'),/その他（要確認）/);
 assert.equal(JSON.parse(store.get('neko_money_master_v1')).autoDeltaHistory.revision,1);
 // Restart from the actual persisted state, then replay the same remote bytes.
 run('state=chronologicalState(JSON.parse(localStorage.getItem(KEY)));render()');
 await run('pollAutoDelta()');assert.match(nodes.get('autoDeltaStatus').textContent,/反映済み/);assert.equal(run('dataRevision(state)'),beforeAuto+1);
 assert.equal(run('cashBalance()'),beforeCash-1777);
 console.log('PASS: v135 restore hold before and during a read, local save failure rollback, manual edit race, retry, persisted restart and replay');
 // v161: actual foreground polling shows a hold (rather than success) for
 // incomplete acknowledgement or a stale seed, and never writes the ledger.
 const good161=run('JSON.stringify(state)'),saved161=store.get(run('KEY'));c.good161=good161;
 run('state={...state,autoDeltaHistory:{...state.autoDeltaHistory,receipts:{}}}');
 const broken161=run('JSON.stringify(state)');store.set(run('KEY'),broken161);
 const hold161=await run('pollAutoDelta()');assert.equal(hold161.code,'held');
 assert.match(nodes.get('autoDeltaStatus').textContent,/要確認.*受領記録/);
 assert.equal(run('JSON.stringify(state)'),broken161);assert.equal(store.get(run('KEY')),broken161);
 store.set(run('KEY'),saved161);run('state=JSON.parse(good161)');
 c.window.ledgerFiles.autoDeltaRead=async()=>({linked:true,streamId:c.autoStream,raw:JSON.stringify({schema:c.LedgerAutoDelta.SCHEMA,kind:'connection',streamId:c.autoStream,revision:0})});
 assert.equal((await run('pollAutoDelta()')).code,'held');assert.match(nodes.get('autoDeltaStatus').textContent,/要確認.*初期接続ファイル/);
 assert.equal(run('JSON.stringify(state)'),good161);assert.equal(store.get(run('KEY')),saved161);
 c.window.ledgerFiles.autoDeltaRead=readAuto;
 assert.equal((await run('pollAutoDelta()')).code,'ok');assert.match(nodes.get('autoDeltaStatus').textContent,/反映済み/);
 assert.equal(run('JSON.stringify(state)'),good161);assert.equal(store.get(run('KEY')),saved161);
 console.log('PASS v161: foreground receipt mismatch and reset held, exact replay succeeds, no write or revision increment');

 run("statementReviewPending=true");assert.equal(run('!!autoDeltaBlocked()'),true);
 run("statementReviewPending=false;deltaReviewPending=true");assert.equal(run('!!autoDeltaBlocked()'),true);
 run("deltaReviewPending=false;$('statementPreview').replaceChildren(el('p','完了'));$('deltaPreview').replaceChildren(el('p','反映済み'))");assert.equal(run('!!autoDeltaBlocked()'),false);
 assert.ok(nodes.get('autoDeltaLastCheck').textContent.includes('最終確認'));
 // v99: durable official order references, without any financial posting.
 c.LedgerExportImport=require('../app/src/main/assets/ledger-export-import.js');
 c.LedgerServiceReconcile=require('../app/src/main/assets/ledger-service-reconcile.js');
 c.LedgerProjectionAudit=require('../app/src/main/assets/ledger-projection-audit.js');
 c.referenceResult=await c.LedgerExportImport.google([JSON.stringify([{orderHistory:{orderId:'GPA.1111-2222-3333-44444',creationTime:'2026-12-20T01:00:00Z',lineItem:[{doc:{title:'テスト注文'},quantity:'1'}],totalPrice:'¥777',refundAmount:'¥0'}}])],require('node:crypto').webcrypto);
 run("switchTab('data');clearStatementPreview();clearDeltaPreview();");
 const originalEntries=run('JSON.stringify(state.entries)'),originalCash=run('cashBalance()'),originalP=run('dataRevision(state)');
 c.atob=atob;c.TextDecoder=TextDecoder;
 const zipJson=Buffer.from(JSON.stringify([{orderHistory:{orderId:'GPA.1111-2222-3333-44444',creationTime:'2026-12-20T01:00:00Z',lineItem:[{doc:{title:'テスト注文'},quantity:'1'}],totalPrice:'¥777',refundAmount:'¥0'}}])).toString('base64');
 c.window.ledgerFiles.statement=async kind=>{assert.equal(kind,'googlezip');return [{kind:'googlezip',jsons:[zipJson]}]};
 run("$('statementSource').value='googleplay'");
 await run("chooseStatement('googlezip')");
 const refButton=nodes.get('statementPreview').children.find(x=>x.tagName==='BUTTON'&&x.textContent==='照合用明細を保存');assert(refButton);
 refButton.onclick();
 assert.equal(run('state.officialExportReferences.length'),1);
 assert.equal(JSON.parse(store.get('neko_money_master_v1')).officialExportReferences.length,1);
 assert.equal(run('JSON.stringify(state.entries)'),originalEntries);assert.equal(run('cashBalance()'),originalCash);assert.equal(run('dataRevision(state)'),originalP);
 assert.equal(run('valid(state)'),true);assert.equal(run('valid({...state,officialExportReferences:[{rawOrderId:"unsafe"}]})'),false);
 assert.equal(refButton.disabled,true);
 run("clearStatementPreview();previewExportStatement(referenceResult,$('statementPreview'),statementToken)");
 const duplicateButton=nodes.get('statementPreview').children.find(x=>x.tagName==='BUTTON');duplicateButton.onclick();
 assert.equal(run('state.officialExportReferences.length'),1);
 assert.match(nodes.get('statementPreview').textContent,/重複追加なし/);
 run("clearStatementPreview();");
 assert.equal(run('state.officialExportReferences.length'),1);
 const purchaseVisible=run('purchaseHistoryBook(state,"2026-12")');
 assert(purchaseVisible.rows.some(r=>r.values[2].includes('公式明細参考・集計外')&&r.values.slice(3).every(v=>v==='')));
 const withoutRefs=run('purchaseHistoryBook({...state,officialExportReferences:[]},"2026-12")');
 assert.equal(JSON.stringify(purchaseVisible.rows.at(-1)),JSON.stringify(withoutRefs.rows.at(-1)));
 assert.equal(run('cashBalance()'),originalCash);assert.equal(run('JSON.stringify(state.entries)'),originalEntries);
 // v131: selected-bank official preview and bank coverage are reference-only.
 c.LedgerBankImport=c.B61;
 c.bank131={version:1,opening:0,entries:[],bankEntries:[],bankAccounts:[{id:'r131',name:'りそな銀行（自己管理）',opening:0},{id:'other131',name:'埼玉りそな銀行',opening:0},{id:'y131',name:'ゆうちょ銀行',opening:0}],notificationRecords:[{id:'f'.repeat(64),service:'りそなグループ',origin:'りそなグループアプリ',event:'出金',amount:500,receivedAt:Date.parse('2026-12-20T12:00:00+09:00'),disposition:'reference',details:{sourcePackage:'jp.co.resona_gr.ss.SmartApp',date:'2026-12-20',dateBasis:'取引日'}}]};
 c.file131=[{source:'resona',first:'2026-12-20',last:'2026-12-20',opening:1500,closing:1000,rows:[{date:'2026-12-20',kind:'expense',amount:500,balance:1000,memo:'試験明細'}]}];
 const stable131=run('JSON.stringify(state)');
 const result131=run(`(()=>{const old=state;try{state=bank131;const before=JSON.stringify(state);previewBankStatement(file131);
  const box=$('statementPreview'),account=box.querySelectorAll('select')[0],text=box.textContent;
  const panel=bankNoticePanel(state).textContent;
  return {text,panel,values:account.options.map(o=>o.value),unchanged:before===JSON.stringify(state)};
 }finally{state=old;clearStatementPreview()}})()`);
 assert.match(result131.text,/選択した原本内：候補 1件/);
 assert.match(result131.panel,/りそな銀行.*未照合 1件/);
 assert.deepEqual(JSON.parse(JSON.stringify(result131.values)),['','r131']);
 assert(result131.unchanged);assert.equal(run('JSON.stringify(state)'),stable131);
 console.log('PASS: bank statement preview notification audit, exact bank selection, missing-bank alert, unchanged ledger');
 // v102: unified link review reports actual independent outcomes, and return review cannot reopen ChatGPT.
 c.window.ledgerFiles.gmailStatus=async()=>({...gmailSnapshot(),enabled:false,status:'off',rows:[]});
 c.window.ledgerFiles.receiptPoll=async()=>({allowed:false,connected:false,rows:[],full:false});
 c.window.ledgerFiles.autoDeltaStatus=async()=>({linked:false,streamId:''});
 let handoffs=0;
 c.window.ledgerFiles.chatHandoff=async url=>{assert.equal(url,'https://chatgpt.com/c/11111111-2222-3333-4444-555555555555');handoffs++;return 'target_clipboard'};
 const stable102=run('JSON.stringify(state)');
 run("switchTab('data');$('chatTargetUrl').value='https://chatgpt.com/c/11111111-2222-3333-4444-555555555555';");
 await nodes.get('chatHandoff').onclick();assert.equal(handoffs,1);
 const channel=nodes.get('chatChannelStatus').textContent;
 assert.match(channel,/連携前の確認.*通知：通知アクセス未許可.*Gmail：未連携・停止.*自動反映：未接続.*公式サイトの取得・照合完了は別途確認/);
 assert.equal(run('chatReturnPending'),true);
 await run('reviewChatReturn()');assert.equal(run('chatReturnPending'),true);
 run('chatReturnSeen=true;nativeBackupBusy=true');await run('reviewChatReturn()');assert.equal(run('chatReturnPending'),true);
 run('nativeBackupBusy=false');await run('reviewChatReturn()');assert.equal(run('chatReturnPending'),false);
 assert.match(nodes.get('chatChannelStatus').textContent,/チャットから戻った後の確認/);
 await run('reviewChatReturn()');assert.equal(handoffs,1);assert.equal(run('JSON.stringify(state)'),stable102);
 console.log('PASS: unified link review, off/held/error/ok independently, one-shot safe return, no duplicate handoff or finance change');

 // v103: automatic review on ANY page, delta before inbox to protect exact backup
 // basis; one save/ack per row, no competing review and no chat handoff.
 const sequence=[],freshNotice={...yahoo,id:hash('v103-notice')};
 const before103=run('JSON.stringify(state)'),rev103=run('dataRevision(state)'),cash103=run('cashBalance()');
 const packet103={schema:c.LedgerAutoDelta.SCHEMA,kind:'delta',streamId:c.autoStream,revision:2,baseRevision:rev103,baseHash:await c.LedgerAutoDelta.digest(run('state'),require('node:crypto').webcrypto),packet:{schema:'neko-money-delta-v1',batchId:'v103_auto',rows:[{...autoCash,id:'newcash103',amount:123,date:'2026-12-22'}]},evidence:[{id:'newcash103',eventHash:hash('auto-cash103'),status:'settled',funding:'cash',category:'review',channels:['receipt','handwritten-note']}]};
 c.yahooQueue=[freshNotice];c.window.ledgerFiles.autoDeltaStatus=async()=>{sequence.push('status');return {linked:true,streamId:c.autoStream}};
 c.window.ledgerFiles.autoDeltaRead=async()=>{sequence.push('delta');return {linked:true,streamId:c.autoStream,raw:JSON.stringify(packet103)}};
 c.window.ledgerFiles.receiptPoll=async()=>{sequence.push('notification');return {allowed:true,connected:true,rows:c.yahooQueue.slice(),full:false}};
 c.window.ledgerFiles.receiptAck=async ids=>{sequence.push('ack');c.yahooQueue=saveAck(c.yahooQueue,c.yahooAcked,ids)};
 c.window.ledgerFiles.gmailStatus=async()=>{sequence.push('gmail');return {...gmailSnapshot(),rows:[]}};
 run('switchTab("home");automaticDeltaAt=0;automaticReviewDue=0');
 assert.equal(await run('automaticReviewTick(true)'),true);
 assert(sequence.indexOf('delta')<sequence.indexOf('notification'));
 assert(sequence.indexOf('delta')<sequence.indexOf('gmail'));
 assert.equal(run('dataRevision(state)'),rev103+1);assert.equal(run('cashBalance()'),cash103-123);
 assert.equal(run('state.autoDeltaHistory.revision'),2);assert.equal(c.yahooQueue.length,0);
 assert.match(nodes.get('automaticReviewStatus').textContent,/自動連携.*新規 1件.*最終取得.*1件反映.*帳簿内形式：確認済み/);
 assert.match(nodes.get('serviceCoverage').textContent,/0件＝履歴なしとは限らない/);assert.match(nodes.get('serviceCoverage').textContent,/Google Play.*公式注文参照 1件/);assert.match(nodes.get('serviceCoverage').textContent,/全取得経路の横断照合（要確認/);assert.match(nodes.get('serviceCoverage').textContent,/同額だけでは重複と確定しません/);
 assert.equal(handoffs,1);const after103=run('JSON.stringify(state)');
 assert.equal(await run('automaticReviewTick(true)'),true);
 assert.equal(run('JSON.stringify(state)'),after103);assert.equal(handoffs,1);
 run('statementReviewPending=true');const calls103=sequence.length;
 assert.equal(await run('automaticReviewTick(true)'),false);assert.equal(sequence.length,calls103);
 run('statementReviewPending=false;document.hidden=true');
 assert.equal(await run('automaticReviewTick(true)'),false);assert.equal(sequence.length,calls103);
 run('document.hidden=false');
 // Delayed read cannot cause a second cycle, even on an arrival wake-up.
 let release103,entered103;const e103=new Promise(resolve=>entered103=resolve);
 c.window.ledgerFiles.autoDeltaRead=()=>new Promise(resolve=>{release103=resolve;entered103()});
 const active103=run('automaticReviewTick(true)');await e103;
 assert.equal(await run('automaticReviewTick(true)'),false);
 release103({linked:true,streamId:c.autoStream,raw:JSON.stringify(packet103)});await active103;
 assert.equal(run('JSON.stringify(state)'),after103);assert.equal(handoffs,1);assert.notEqual(after103,before103);
 // Background observations are metadata only; a delayed status reply
 // after stop must not restore the previous file binding.
 const before133=run('JSON.stringify(state)');
 c.probe133={linked:true,streamId:c.autoStream,backgroundScheduled:true,backgroundAttempt:Date.now(),backgroundRead:Date.now(),backgroundRevision:3,backgroundResult:'new_candidate'};
 run('autoDeltaLinkStatus(probe133)');
 assert.match(nodes.get('autoDeltaBackground').textContent,/新しい差分候補.*読取番号 3.*帳簿反映は別途検証/);
 let staleStatus133;
 c.window.ledgerFiles.autoDeltaStatus=()=>new Promise(resolve=>{staleStatus133=resolve});
 const delayed133=run('refreshAutoDelta()');
 run('autoDeltaEpoch++;autoDeltaLinkStatus({linked:false,streamId:""})');
 staleStatus133(c.probe133);await delayed133;
 assert.equal(run('autoDeltaLinked'),false);
 assert.match(nodes.get('autoDeltaBackground').textContent,/停止/);
 assert.equal(run('JSON.stringify(state)'),before133);
 console.log('PASS: background header status is read-only, stale status after stop ignored');
 console.log('PASS: unified foreground cycle delta first, independent queue acknowledgement, all-page projection audit, replay, edit/hidden/busy guards, no automatic chat launch');

 console.log('PASS: persisted official export reference UI, duplicate prevention, old data and balance preserved');
 console.log('PASS: automatic delta actual atomic commit, cash/accounting/report projection, review memo, durable checkpoint and replay');
 console.log('PASS: Gmail and Yahoo independent queues, before-ack persistence, failure/replay, stop epoch, malformed origin isolation, no duplicate financial posting');
 console.log('PASS: stage 7 idle cache, no ack when consent revoked, backup/restore exclusion, recovery');
 console.log('PASS: stage 6-D au PAY totals and wallet, order-only KATO purchase logo row, duplicate notice, backup and P');
 console.log('PASS: stage 5 Home/assets, service ledger, category, general ledger, purchase, PDF, backup and P consistency; cash untouched');
 console.log('PASS: automatic ledger sync, reference-only purchase, payment/PDF, before-ack persistence, replay and P/cash preservation');
})().catch(e=>{console.error(e);process.exitCode=1});

// 1.0.101: target opens the original conversation; URL never changes accounting.
const target101="https://chatgpt.com/c/11111111-2222-3333-4444-555555555555";
c.target101=target101;
assert.equal(run("normalizeChatTarget(target101+'/?x=1#fragment')"),target101);
assert.equal(run("normalizeChatTarget('https://chatgpt.com/share/11111111-2222-3333-4444-555555555555')"),null);
assert.equal(run("normalizeChatTarget('https://chatgpt.com.evil.test/c/11111111-2222-3333-4444-555555555555')"),null);
assert.equal(run("normalizeChatTarget('')"),'');
console.log("PASS: safe original conversation URL normalization");

// Ver.1.0.104: unified navigation, range aggregation, plan-only reporting,
// exact category rules and preservation of verified records.
const prior104=run('state');
run(`state={version:1,opening:1000,entries:[
{id:'o',date:'2026-10-03',kind:'expense',category:'食料品',memo:'食料品',amount:100},
{id:'n',date:'2026-11-04',kind:'income',category:'給与',memo:'給与',amount:2000},
{id:'d',date:'2026-12-05',kind:'expense',category:'日用品',memo:'日用品',amount:300}],
bankAccounts:[{id:'a',name:'銀行',opening:5000}],bankEntries:[
{id:'k',accountId:'a',date:'2026-10-05',kind:'expense',category:'その他',bankImportUnclassified:true,memo:'KDDI',amount:500},
{id:'g',accountId:'a',date:'2026-11-06',kind:'expense',category:'その他',bankImportUnclassified:true,memo:'オオサカガス',amount:600},
{id:'s',accountId:'a',date:'2026-12-07',kind:'expense',category:'その他',bankImportUnclassified:true,memo:'APソフトバンク',amount:700},
{id:'confirmed',accountId:'a',date:'2026-12-08',kind:'expense',category:'日用品',memo:'KDDI',amount:800},
{id:'ambiguous',accountId:'a',date:'2026-12-09',kind:'expense',category:'その他',bankImportUnclassified:true,memo:'KDDI不明',amount:900}],
supportPlans:[{date:'2026-11-15',life:7000,hair:1000,total:8000}]}`);
assert(run('valid(state)'));
assert.equal(run('pageIds[pageIds.indexOf("paidy")-1]'),'daily');
assert.equal(run('pageIds.join(",")'),'home,categories,cashManagement,bank,daily,paidy,data,settings');
assert(!run('pageIds.includes("ledger")||pageIds.includes("summary")||pageIds.includes("report")||pageIds.includes("accounts")'));
const range=run("statementRange(state,'2026-10','2026-12')");
assert.deepEqual(require("../app/src/main/assets/ledger-projection-audit.js").inspectCompact(range).failures,[]);
// v159: actual projected reports, not a hand-transcribed report fixture.
const audit159=require('../app/src/main/assets/ledger-projection-audit.js');
const tamper159=(mutate,match)=>{const b=JSON.parse(JSON.stringify(range));mutate(b);assert(audit159.inspectCompact(b).failures.some(x=>x.includes(match)),match)};
tamper159(r=>{const a=r.monthlyComparison[0],b=r.monthlyComparison[2];[a.expense,b.expense]=[b.expense,a.expense];a.net=a.income-a.expense;b.net=b.income-b.expense},'月別実績と取引明細の差異');
tamper159(r=>{r.spending[0].name='誤った科目'},'支出グラフの科目別内訳の差異');
tamper159(r=>{const a=r.spending[0],b=r.spending[1];a.amount--;b.amount++},'支出グラフの科目別内訳の差異');
tamper159(r=>{r.books.find(b=>b.title==='現金出納帳').rows[0].values[0]='1月1日'},'取引日と表示日付の差異');
tamper159(r=>{const row=r.books.find(b=>b.title==='現金出納帳').rows[0];row.date='2026-09-30';row.values[0]='9月30日'},'対象月外の取引');
const rangeSnapshot159=JSON.stringify(range);audit159.inspectCompact(range);assert.equal(JSON.stringify(range),rangeSnapshot159);
const pie159=run(`(()=>{const pack={version:1,opening:0,entries:Array.from({length:8},(_,i)=>({id:'pie159_'+i,date:'2026-12-01',kind:'expense',category:'科目'+i,memo:'合成'+i,amount:(i+1)*100})),bankEntries:[],bankAccounts:[]};return statementRange(pack,'2026-12','2026-12')})()`);
assert.equal(pie159.spending.length,6);assert.equal(pie159.spending.at(-1).name,'その他の勘定科目');assert.equal(pie159.spending.at(-1).amount,600);
assert.deepEqual(audit159.inspectCompact(pie159).failures,[]);
const pieWrong159=JSON.parse(JSON.stringify(pie159));pieWrong159.spending[0].amount++;pieWrong159.spending.at(-1).amount--;assert(audit159.inspectCompact(pieWrong159).failures.some(x=>x.includes('支出グラフの科目別内訳の差異')));
console.log('PASS: v159 actual monthly allocations, date labels, six-slice grouping, tamper checks, no mutation');

assert.equal(range.income,2000);assert.equal(range.expense,3900);assert.equal(range.net,-1900);
assert.equal(JSON.stringify(range.books.map(b=>b.title)),JSON.stringify(['預金残高','預金出納帳','勘定科目別入出金帳','現金出納帳','電子決済帳']));
assert.equal(range.plan.total,8000);assert.equal(range.plan.count,1);assert.equal(range.monthlyComparison.length,3);assert.equal(range.monthlyComparison[1].life,7000);assert.equal(range.monthlyComparison[0].count,0);assert.equal(range.monthlyComparison.reduce((n,m)=>n+m.net,0),range.net);
assert.throws(()=>run("statementRange(state,'2026-01','2027-01')"),/12か月/);
assert.throws(()=>run("statementRange(state,'2026-12','2026-10')"),/開始年月/);
const exact113=run("statementRange(state,'2026-12-07','2026-12-08')");
assert.equal(exact113.income,0);assert.equal(exact113.expense,1500);assert.equal(exact113.plan.count,0);
assert.equal(exact113.period,'2026年12月7日 ～ 2026年12月8日');
assert.deepEqual(JSON.parse(JSON.stringify(exact113.books[1].rows.slice(0,-2).map(r=>r.date))),['2026-12-07','2026-12-08']);
assert.deepEqual(require("../app/src/main/assets/ledger-projection-audit.js").inspectCompact(exact113).failures,[]);
const dynamic113=run(`(()=>{const p=supportFromItems({date:'2026-12-08',actualCashNet:0},[{category:'生活費',amount:14000},{category:'交通費',amount:1000},{category:'日用品',amount:200}]);const pack={...state,supportPlans:[p]};if(!valid(pack))throw Error('invalid flexible support');return statementRange(pack,'2026-12-07','2026-12-08')})()`);
assert.equal(dynamic113.plan.total,15200);assert.equal(dynamic113.plan.actual,0);assert.equal(dynamic113.plan.actualCount,1);
assert.deepEqual(require("../app/src/main/assets/ledger-projection-audit.js").inspectCompact(dynamic113).failures,[]);
assert.equal(dynamic113.expense,1500);

// v160: equal amounts in distinct support categories must not hide a lost
// category, nor may the aggregate disagree with the derived cash period.
const support160=run(`(()=>{const pack={version:1,opening:10000,entries:[
 {id:'cash160',date:'2026-12-08',kind:'expense',category:'食料品',memo:'合成支出',amount:300},
 {id:'income160',date:'2026-12-08',kind:'income',category:'給与',memo:'合成収入',amount:100},
 {id:'online160',date:'2026-12-08',kind:'expense',category:'食料品',memo:'電子決済',amount:900,payment:'PayPay'}
 ],bankAccounts:[],bankEntries:[],supportPlans:[supportFromItems({date:'2026-12-08',endDate:'2026-12-21'},[{category:'生活費',amount:14000},{category:'交通費',amount:500},{category:'日用品',amount:500}])]};
 const snapshot=JSON.stringify(pack),report=statementRange(pack,'2026-12-08','2026-12-10');if(JSON.stringify(pack)!==snapshot)throw Error('state mutated');return report})()`);
assert.deepEqual(audit159.inspectCompact(support160).failures,[]);
assert.equal(support160.plan.actual,-200);
const supportTamper160=(edit,message)=>{const report=JSON.parse(JSON.stringify(support160));edit(report);assert(audit159.inspectCompact(report).failures.some(x=>x.includes(message)),message)};
supportTamper160(r=>r.plan.items[2].category=r.plan.items[1].category,'支援予定の科目別内訳の差異');
supportTamper160(r=>{r.plan.rows[0].actualCashNet=-300;r.plan.actual=-300;r.monthlyComparison[0].actual=-300},'支援期間と実際の収支の差異');
supportTamper160(r=>{delete r.plan.rows[0].actualCashNet;r.plan.actual=0;r.plan.actualCount=0;r.monthlyComparison[0].actual=0;r.monthlyComparison[0].actualCount=0},'支援期間と実際の収支の差異');
supportTamper160(r=>r.plan.rows[0].supportPeriod.income=101,'支援期間と実際の収支の差異');
supportTamper160(r=>delete r.plan.rows[0].supportPeriod,'支援期間の形式');
supportTamper160(r=>r.plan.rows[0].supportPeriod.through='2026-12-11','支援期間の対象日付');
supportTamper160(r=>r.plan.rows[0].supportPeriod.days=5,'支援期間の日数');
supportTamper160(r=>delete r.plan.actualCount,'支援期間の形式');
const oldSupport160=JSON.parse(JSON.stringify(support160));delete oldSupport160.supportPeriodVersion;delete oldSupport160.plan.rows[0].supportPeriod;assert.deepEqual(audit159.inspectCompact(oldSupport160).failures,[]);
const supportSnapshot160=JSON.stringify(support160);audit159.inspectCompact(support160);assert.equal(JSON.stringify(support160),supportSnapshot160);
console.log('PASS: v160 support item identity, derived cash period, date cutoff, electronic exclusion, missing actual detection, no mutation');

// v114: signed ratio uses registered actual / configured living costs, never guesses a missing actual.
assert.equal(run("supportRatioText({life:14000,actual:11200,actualCount:1})"),'0.0%');
assert.equal(run("supportRatioText({life:14000,actual:-11200,actualCount:1})"),'80.0%');
assert.equal(run("supportRatioText({life:14000,actual:0,actualCount:1})"),'0.0%');
assert.equal(run("supportRatioText({life:14000,actual:0,actualCount:0})"),'未登録');
assert.equal(run("supportRatioText({life:0,actual:500,actualCount:1})"),'算出不可');
assert.equal(run("supportRatioText({life:14000,actual:-21000,actualCount:1})"),'+150.0%');

const split113=run(`(()=>{const p=supportFromItems({date:'2026-12-08'},[{category:'生活費',amount:14000},{category:'交通費',amount:1000},{category:'新規科目',amount:200}]);const pack={...state,entries:[],bankAccounts:[{id:'b',name:'テスト口座',manager:'社協管理',opening:20000}],bankEntries:[{id:'withdraw113',accountId:'b',date:p.date,kind:'expense',category:'その他',memo:'出金',amount:p.total}],supportPlans:[p]};const next=supportBankConfirm(p,pack,'withdraw113');if(!next||!valid(next))throw Error('new split failed');return {parts:next.bankEntries,restored:undoBankReconcile(next,'withdraw113').bankEntries,source:pack.bankEntries}})()`);
assert.equal(split113.parts.length,3);assert.equal(split113.parts.reduce((n,r)=>n+r.amount,0),15200);
assert.equal(split113.parts[0].category,'現金振替');assert.equal(split113.parts[1].category,'交通費');assert.equal(split113.parts[2].bankImportUnclassified,true);
assert.equal(JSON.stringify(split113.restored),JSON.stringify(split113.source));


run("$('month').value='2026-12';dailyMode='year';switchTab('daily')");
assert.match(nodes.get('entries').textContent,/2026 現金出納帳/);assert.equal(nodes.get('entries').querySelectorAll('table').length,1);
run("categoryPeriod={mode:'year',month:'2026-12',year:'2026'};switchTab('categories')");assert.match(nodes.get('summary').textContent,/2026 勘定科目別入出金/);run("switchTab('bank')");assert.match(nodes.get('managedAssetsHost').textContent,/自己管理資産/);assert(!nodes.get('bank').textContent.includes('管理主体別資産'));
run("dailyMode='month';renderDaily();reportMonth='2026-10';reportEndMonth='2026-12';switchTab('settings')");
assert.match(nodes.get('report').textContent,/2026年10月1日 ～ 2026年12月31日/);
assert.match(nodes.get('report').textContent,/支援予定/);assert.match(nodes.get('report').textContent,/実際の収支/);assert.match(nodes.get('report').textContent,/設定生活費/);assert.match(nodes.get('report').textContent,/未登録/);
assert.match(nodes.get('report').textContent,/PDF保存/);
assert(nodes.get('report').querySelectorAll('button').some(x=>x.textContent==='支援日・生活費を登録'));
assert(nodes.get('report').querySelectorAll('button').some(x=>x.textContent==='登録済み支援予定'));
const supportState111=run('JSON.stringify(state)');
nodes.get('report').querySelectorAll('button').find(x=>x.textContent==='支援日・生活費を登録').onclick();
const supportDialog111=doc.body.children.at(-1), supportInputs111=supportDialog111.querySelectorAll('input');
assert(supportDialog111.open);assert.equal(supportInputs111.length,7);
supportInputs111[0].value='2026-12-20';supportInputs111[1].value='2027-01-02';supportInputs111[3].value='6000';supportInputs111[5].value='1000';supportInputs111[5].oninput();
assert.equal(supportInputs111[6].value,'7000');
supportDialog111.querySelectorAll('button').find(x=>x.textContent==='支援予定を保存').onclick();
assert.equal(run("state.supportPlans.find(p=>p.date==='2026-12-20').total"),7000);
const supportAfter111=JSON.parse(run('JSON.stringify(state)')),supportBefore111=JSON.parse(supportState111);
assert.deepEqual(supportAfter111.entries,supportBefore111.entries);assert.deepEqual(supportAfter111.bankEntries,supportBefore111.bankEntries);
assert.equal(run("statementRange(state,'2026-10','2026-12').net"),range.net);
c.supportBefore111=supportBefore111;run("state=supportBefore111;localStorage.setItem(KEY,JSON.stringify(state));switchTab('settings')");

// Ver.1.0.112: cash book remains in Daily Transactions; Payments includes
// electronic ledger and purchase references without posting the order amount.
const snapshot112=run('JSON.stringify(state)');
run(`state={...state,entries:[{id:'cash112',date:'2026-12-04',kind:'expense',category:'食料品',memo:'テスト食品',store:'仮店舗',amount:700}],orders:[{id:'123-0000000-0000112',date:'2026-12-05',amount:900,summary:'別の注文',installments:1,sources:['amazon'],schedule:[]}],purchaseRecords:[],paypayTransactions:[],notificationRecords:[],officialExportReferences:undefined};$('month').value='2026-12';dailyMode='month';switchTab('daily')`);
const daily112=nodes.get('entries');assert.equal(daily112.querySelectorAll('table').length,1);
assert(!daily112.textContent.includes("別の注文"));assert(!daily112.textContent.includes("¥900"));
assert.equal(daily112.querySelectorAll('tr').filter(r=>r.textContent.includes('テスト食品')).length,1);
assert.match(daily112.textContent,/入出金合計¥0¥700/);
run("paymentSelection='PayPay';switchTab('paidy')");const purchases112=nodes.get('paidy').querySelectorAll('details').find(x=>x.id==='paymentPurchaseHistory');assert(purchases112);purchases112.open=true;purchases112.ontoggle();assert.match(purchases112.textContent,/別の注文/);assert.match(purchases112.textContent,/¥900/);assert.match(purchases112.textContent,/収支には加算しません/);assert.equal(nodes.get('paidy').querySelectorAll('table').filter(t=>t.className==='ledger-table pay-table').length,1);
run("reportMonth=reportEndMonth='2026-12';switchTab('settings')");
const form112=nodes.get('report').querySelectorAll('input');const byId112=id=>form112.find(x=>x.id===id);
byId112('supportInlineDate').value='2026-12-22';byId112('supportInlineDate').onchange();
byId112('supportInlineEnd').value='2027-01-11';byId112('supportInlineEnd').onchange();
byId112('supportInlineLife').value='21000';
assert.equal(nodes.get('report').querySelectorAll('output').find(x=>x.id==='supportInlineActual').textContent,'未登録');
const beforeInline112=run("JSON.stringify([state.entries,state.bankEntries])");const netInline112=run("statementRange(state,'2026-12','2026-12').net");
nodes.get('report').querySelectorAll('button').find(b=>b.id==='supportInlineRegister').onclick();
assert.equal(run("state.supportPlans.find(p=>p.date==='2026-12-22').actualCashNet"),undefined);
assert.equal(run("supportCashPeriods(state,'2026-12-22').get('2026-12-22').actual"),0);
assert.equal(run("state.supportPlans.find(p=>p.date==='2026-12-22').life"),21000);
assert.equal(run("JSON.stringify([state.entries,state.bankEntries])"),beforeInline112);
assert.equal(run("statementRange(state,'2026-12','2026-12').net"),netInline112);
assert(run("valid(state)"));c.snapshot112=snapshot112;run("state=JSON.parse(snapshot112);localStorage.setItem(KEY,snapshot112);switchTab('settings')");
console.log('PASS: v112 cash book in Daily, payment ledger and reference history in Payments, automatic support input and no financial mutation');
// Ver.1.0.122: calendar days including weekends; period boundaries do not overlap.
const support122=run(`(()=>{
 const entry=(id,date,kind,amount,other={})=>({id,date,kind,amount,category:'日用品',memo:id,...other});
 const plans=[{date:'2026-12-09',life:14000,hair:0,total:14000,actualCashNet:99999},{date:'2026-12-23',life:21000,hair:0,total:21000},{date:'2027-01-13',life:14000,hair:0,total:14000}];
 const pack={...state,entries:[entry('before','2026-12-08','expense',999),entry('start','2026-12-09','expense',200),entry('weekend','2026-12-12','expense',300),entry('income','2026-12-13','income',100),entry('end','2026-12-22','expense',400),entry('next','2026-12-23','expense',500),entry('cross','2027-01-01','expense',600),entry('last','2027-01-12','expense',700),entry('future','2027-01-13','expense',800),entry('electronic','2026-12-10','expense',999,{payment:'PayPay'}),entry('repay','2026-12-11','expense',999,{payment:'Paidy',cashSettlement:true}),entry('transfer','2026-12-14','income',14000,{category:'現金振替'})],bankAccounts:[],bankEntries:[],orders:[],paypayTransactions:[],purchaseRecords:[],supportPlans:plans};
 const snapshot=JSON.stringify(pack),periods=supportCashPeriods(pack,'2027-01-12'),partial=supportCashPeriods(pack,'2026-12-12'),future=supportCashPeriods(pack,'2026-12-07');
 if(JSON.stringify(pack)!==snapshot)throw Error('support derivation modified state');
 const removed=supportCashPeriods({...pack,supportPlans:plans.filter(p=>p.date!=='2026-12-23')},'2027-01-12');
 return {first:periods.get(plans[0].date),second:periods.get(plans[1].date),third:periods.get(plans[2].date),partial:partial.get(plans[0].date),future:future.get(plans[0].date),merged:removed.get(plans[0].date)};
})()`);
assert.equal(support122.first.days,14);assert.equal(support122.first.end,'2026-12-22');assert.equal(support122.first.actual,-800);
assert.equal(support122.second.days,21);assert.equal(support122.second.end,'2027-01-12');assert.equal(support122.second.actual,-1800);
assert.equal(support122.third.actual,undefined);assert.equal(support122.partial.actual,-500);assert.equal(support122.partial.through,'2026-12-12');assert.equal(support122.future.actual,undefined);assert.equal(support122.merged.actual,-2600);
const snapshot122=run('JSON.stringify(state)');
run(`state={...state,entries:[{id:'cash122',date:'2026-12-09',kind:'expense',category:'日用品',memo:'テスト',amount:600}],supportPlans:[{date:'2026-12-09',life:14000,hair:0,total:14000,actualCashNet:99999},{date:'2026-12-23',life:14000,hair:0,total:14000}],bankAccounts:[{id:'support122',name:'社協',manager:'社協管理',opening:50000}],bankEntries:[{id:'source122',accountId:'support122',date:'2026-12-09',kind:'expense',category:'その他',memo:'出金',amount:14000}],orders:[]};state=supportBankConfirm(state.supportPlans[0],state,'source122');reportMonth=reportEndMonth='2026-12';supportEditorDate='2026-12-09';switchTab('settings')`);
const preserved122=run('JSON.stringify([state.entries,state.bankEntries])');
assert.equal(run("supportCashPeriods(state,'2026-12-22').get('2026-12-09').actual"),-600);
assert.equal(nodes.get('report').querySelectorAll('output').find(x=>x.id==='supportInlineActual').textContent,'▲¥600');
nodes.get('report').querySelectorAll('button').find(b=>b.id==='supportInlineClearActual').onclick();
assert.equal(run('state.supportPlans[0].actualCashNet'),undefined);
assert.equal(run('JSON.stringify([state.entries,state.bankEntries])'),preserved122);
nodes.get('report').querySelectorAll('button').find(b=>b.id==='supportInlineDelete').onclick();
assert.equal(run("state.supportPlans.some(x=>x.date==='2026-12-09')"),false);
assert.equal(run('JSON.stringify([state.entries,state.bankEntries])'),preserved122);
assert(run('valid(state)'));c.snapshot122=snapshot122;run("state=JSON.parse(snapshot122);localStorage.setItem(KEY,snapshot122);switchTab('settings')");
console.log('PASS: v122 support 14/21 calendar days, cross-month boundaries, cash-only derived net, future/partial periods, manual value deletion and reconciled-plan deletion without ledger mutation');
// Explicit support periods survive subsequent registrations and deletion.
const v123=run(`(()=>{const a={date:'2026-12-09',endDate:'2026-12-22',life:14000,hair:0,total:14000},b={date:'2026-12-23',endDate:'2027-01-12',life:21000,hair:0,total:21000},c={date:'2027-01-15',endDate:'2027-01-28',life:14000,hair:0,total:14000};
 const exp=(id,date,amount)=>({id,date,kind:'expense',category:'日用品',memo:id,amount});
 const pack={...state,supportPlans:[a,b,c],entries:[exp('a','2026-12-09',30033),exp('b','2027-01-12',11200),exp('gap','2027-01-13',999),exp('c','2027-01-15',100)],bankEntries:[],bankAccounts:[],orders:[],paypayTransactions:[],purchaseRecords:[]};
 const snap=JSON.stringify(pack),first=supportSelectedProjection(pack,a.date,'2027-01-28'),second=supportSelectedProjection(pack,b.date,'2027-01-28'),third=supportSelectedProjection(pack,c.date,'2027-01-28');
 const removed=supportSelectedProjection({...pack,supportPlans:[a,c]},a.date,'2027-01-28');
 if(snap!==JSON.stringify(pack))throw Error('state mutated');
 return {first,second,third,removed,valid:valid(pack),overlap:supportPlanChange([a,b],{...b,date:'2026-12-22'}).kind,bad:validSupportPlan({...a,endDate:'2026-12-08'}),over:supportRatio(first),within:supportRatio(second),equal:supportRatio({life:14000,actual:-14000,actualCount:1})};
})()`);
assert.equal(v123.first.days,14);assert.equal(v123.second.days,21);assert.equal(v123.first.actual,-30033);assert.equal(v123.second.actual,-11200);assert.equal(v123.third.actual,-100);assert.equal(v123.removed.actual,-30033);assert(v123.valid);assert.equal(v123.overlap,'overlap');assert.equal(v123.bad,false);
assert.equal(v123.over.label,'収支割合（予算超過）');assert.equal(v123.over.text,'+214.5%');assert.equal(v123.over.within,false);assert.equal(v123.within.label,'収支割合');assert.equal(v123.within.text,'53.3%');assert.equal(v123.within.within,true);assert.equal(v123.equal.text,'100.0%');
console.log('PASS: v124 explicit inclusive range, selection, no gap counting, overlap prevention, percentage policy and preserved ledger');

assert.match(html,/id="categoryChat"/);assert.match(html,/id="saveCategoryChatTarget"/);
assert.match(html,/grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
assert.match(html,/border:5px solid #155b32/);assert.match(html,/font-weight:1000;-webkit-text-stroke:0.65px currentColor/);
assert.equal(run("statementSlices(Array.from({length:9},(_,i)=>({name:'科目'+i,amount:i+1})),6).length"),6);
assert.equal(run("statementSlices(Array.from({length:9},(_,i)=>({name:'科目'+i,amount:i+1})),6).reduce((n,x)=>n+x.amount,0)"),45);
assert.equal(run("statementSlices(Array.from({length:6},(_,i)=>({name:'科目'+i,amount:1})),6).at(-1).name"),'科目5');
const cls=run('categorizeRegistered(state)');assert.equal(cls.count,4);
assert.equal(cls.next.bankEntries[0].category,'通信費（携帯代）');
assert.equal(cls.next.bankEntries[1].category,'水道光熱費');
assert.equal(cls.next.bankEntries[2].category,'通信費（WiFi代）');
assert.equal(cls.next.bankEntries[3].category,'日用品');assert.equal(cls.next.bankEntries[4].category,'通信費（携帯代）');
assert.equal(JSON.stringify(cls.next.bankEntries.map(x=>[x.id,x.date,x.amount,x.accountId])),run('JSON.stringify(state.bankEntries.map(x=>[x.id,x.date,x.amount,x.accountId]))'));
assert.equal(run('state.bankEntries[0].category'),'その他');
assert.equal(run("ruleCategory(state,'expense',['口座振替　ＫＤＤＩ料金'])"),'通信費（携帯代）');
assert.equal(run("ruleCategory({...state,categoryRules:[{kind:'expense',match:'KDDI',category:'通信費（携帯代）'},{kind:'expense',match:'料金',category:'水道光熱費'}]},'expense',['KDDI料金'])"),null);
const numeric105=v=>v?Number(v.replace(/[^0-9]/g,'')):0;
const reportRows105=range.books.slice(1).flatMap(b=>b.rows.filter(r=>r.kind==='income'||r.kind==='expense'));
assert.equal(reportRows105.reduce((n,r)=>n+numeric105(r.values[4]),0),range.income);
assert.equal(range.books.slice(1).flatMap(b=>b.rows.filter(r=>r.kind==='expense')).reduce((n,r)=>n+numeric105(r.values[5]),0),range.expense);
assert.equal(range.books[1].rows.filter(r=>r.kind==='expense').reduce((n,r)=>n+numeric105(r.values[5]),0),3500);
c.renamed105=cls.next;const rename105=run("replaceCategory(renamed105,'expense','通信費（携帯代）','携帯電話通信費')");
assert.equal(rename105.bankEntries[0].category,'携帯電話通信費');
assert.equal(rename105.bankEntries[0].memo,'KDDI');
assert.equal(rename105.categoryRules.find(r=>r.match==='KDDI').category,'携帯電話通信費');

c.categorized104=cls.next;assert(run('valid(categorized104)'));
assert.equal(run("statementRange(categorized104,'2026-10','2026-12').expense"),range.expense);
const suggestion=JSON.stringify({schema:'aurelia-ledger-categories-v1',categories:{expense:['書籍'],income:[]},rules:[{kind:'expense',match:'本屋',category:'書籍'}]});c.proposal104=suggestion;
assert(run('valid(mergeCategoryProposal(state,proposal104).next)'));
c.bad104=JSON.stringify({schema:'aurelia-ledger-categories-v1',rules:[{kind:'expense',match:'KDDI',category:'趣味'}]});
assert.throws(()=>run('mergeCategoryProposal(state,bad104)'),/相違/);
run("switchTab('categories')");assert.match(nodes.get('categoryRulesHost').textContent,/KDDI/);
// Logo association metadata is independent of accounting, supports multiple brands,
 // survives JSON round trips, follows category renames, and is removed on deletion.
 c.logoBase=cls.next;
 const logo106=run("withCategoryLogos(logoBase,'expense','日用品',['モノタロウ','Amazon'])");
 c.logo106=logo106;
 assert(run("valid(JSON.parse(JSON.stringify(logo106)))"));
 assert.equal(run("JSON.stringify(categoryLogoBrands(logo106,'expense','日用品'))"),'["モノタロウ","Amazon"]');
 assert.equal(run("JSON.stringify(categoryLogoBrands(logo106,'income','日用品'))"),'[]');
 assert.equal(run("JSON.stringify(categoryLogoBrands(logo106,'expense','KATO'))"),'["ホビーセンターカトー"]');
 assert.equal(run("JSON.stringify(categoryLogoBrands(withCategoryLogos(logo106,'expense','KATO',[]),'expense','KATO'))"),'[]');
 assert.equal(run("JSON.stringify(logo106.bankEntries)"),run("JSON.stringify(logoBase.bankEntries)"));
 assert.equal(run("JSON.stringify(logo106.categoryRules)"),run("JSON.stringify(logoBase.categoryRules)"));
 assert.equal(run("statementRange(logo106,'2026-10','2026-12').expense"),range.expense);
 assert.equal(run("JSON.stringify(categoryLogoBrands(replaceCategory(logo106,'expense','日用品','生活用品'),'expense','生活用品'))"),'["モノタロウ","Amazon"]');
 assert.equal(run("JSON.stringify(categoryLogoBrands(replaceCategory(logo106,'expense','日用品','その他',true),'expense','日用品'))"),'[]');
 assert(!run("validCategoryLogos([{kind:'expense',category:'日用品',brands:['Amazon','Amazon']}])"));
 assert(!run("validCategoryLogos([{kind:'expense',category:'日用品',brands:['Amazon']},{kind:'expense',category:'日用品',brands:['PayPay']}])"));
 assert.throws(()=>run("withCategoryLogos(logo106,'expense','日用品',['unknown logo'])"),/不正/);
 run("state=logo106;switchTab('categories')");assert(nodes.get('catManager').querySelectorAll('img').some(x=>x.alt==='Amazon'));
 // Category logo identity is independent of the account, expense category and source transaction.
 c.logo116=run("withCategoryLogos({...logo106,entries:[...logo106.entries,{id:'logo116-cash',date:'2026-12-20',kind:'expense',category:'日用品',memo:'工具',store:'モノタロウ',amount:123}]},'expense','日用品',['モノタロウ','Amazon','ホビーセンターカトー'])");
 assert.equal(run("categoryLogoFor(logo116,'expense','日用品','entry:logo116-cash','工具','モノタロウ')"),'モノタロウ');
 assert.equal(run("categoryLogoFor(logo116,'expense','日用品','entry:other','無関係','')"),'');
 assert.equal(run("categoryLogoFor(logo116,'expense','日用品','entry:other','KATO 車両','')"),'ホビーセンターカトー');
 c.selected116=run("withLogoSelection(logo116,'entry:logo116-cash','expense','日用品','Amazon')");
 assert(run("valid(JSON.parse(JSON.stringify(selected116)))"));
 assert.equal(run("JSON.stringify(selected116.entries)"),run("JSON.stringify(logo116.entries)"));
 assert.equal(run("statementRange(selected116,'2026-12-01','2026-12-31').expense"),run("statementRange(logo116,'2026-12-01','2026-12-31').expense"));
 assert.equal(run("statementRange(selected116,'2026-12-01','2026-12-31').books.find(b=>b.title==='現金出納帳').rows.find(r=>r.editRef==='entry:logo116-cash').categoryLogo"),'Amazon');
 assert.equal(run("categoryLogoFor(withLogoSelection(selected116,'entry:logo116-cash','expense','日用品',''),'expense','日用品','entry:logo116-cash','工具','モノタロウ')"),'');
 assert.equal(run("categoryLogoFor(withLogoSelection(selected116,'entry:logo116-cash','expense','日用品',null),'expense','日用品','entry:logo116-cash','工具','モノタロウ')"),'モノタロウ');
 assert.equal(run("categoryLogoFor(replaceCategory(selected116,'expense','日用品','生活用品'),'expense','生活用品','entry:logo116-cash')"),'Amazon');
 assert.equal(run("categoryLogoFor(withCategoryLogos(selected116,'expense','日用品',['モノタロウ']),'expense','日用品','entry:logo116-cash')"),'');
 // All configured income and expense categories can choose a logo even if none was associated.
 assert(run("activeCats().income.every(c=>categoryLogoEnabled('income',c))"));
 assert(run("activeCats().expense.every(c=>categoryLogoEnabled('expense',c))"));
 for(const [kind,category] of [['expense','書籍'],['income','給与']]){
  c.newLogo118=run("withLogoSelection(logo116,'entry:logo118',"+JSON.stringify(kind)+","+JSON.stringify(category)+",'Amazon')");
  assert(run("valid(JSON.parse(JSON.stringify(newLogo118)))"));
  assert.equal(run("categoryLogoFor(newLogo118,"+JSON.stringify(kind)+","+JSON.stringify(category)+",'entry:logo118')"),'Amazon');
  assert(run("categoryLogoBrands(newLogo118,"+JSON.stringify(kind)+","+JSON.stringify(category)+").includes('Amazon')"));
  assert.equal(run("JSON.stringify(newLogo118.entries)"),run("JSON.stringify(logo116.entries)"));
  assert.equal(run("statementRange(newLogo118,'2026-12-01','2026-12-31').expense"),run("statementRange(logo116,'2026-12-01','2026-12-31').expense"));
 }
 assert(!run("categoryLogoEnabled('expense','その他（要確認）')"));
 assert(!run("validCategoryLogoSelections([selected116.categoryLogoSelections[0],selected116.categoryLogoSelections[0]])"));
 console.log('PASS: transaction logo selection, no-logo/automatic, report rows, preserved amounts and JSON compatibility');
 console.log('PASS: category brand display, multi-association, rename, unassign, data integrity and old-state compatibility');
c.prior104=prior104;run('state=prior104');
console.log('PASS: eight-page layout, annual category period, compact three-month report, separate planned support, partial-match rules and immutable transaction facts');
// v115: formatted transaction books reuse the same presentation rules and preserve totals.
assert.equal(range.books[0].title,'預金残高');
assert.equal(range.books[1].title,'預金出納帳');
assert.equal(range.books[2].title,'勘定科目別入出金帳');
assert.equal(range.books[2].rows.at(-2).values[1],'¥2,000');
assert.equal(range.books[2].rows.at(-2).values[2],'¥3,900');
const categoryAudit=require('../app/src/main/assets/ledger-projection-audit.js');
const missingCategory=JSON.parse(JSON.stringify(range));missingCategory.books.splice(2,1);assert(categoryAudit.inspectCompact(missingCategory).failures.some(x=>x.includes('勘定科目別入出金帳')));
const corruptCategory=JSON.parse(JSON.stringify(range));corruptCategory.books[2].rows.find(r=>r.kind==='category').values[1]='¥999,999';assert(categoryAudit.inspectCompact(corruptCategory).failures.some(x=>x.includes('勘定科目別入出金帳')));
assert.equal(run("generalLedgerPdfMemo(katoRaw)"),katoExpected);
assert.equal(run("generalLedgerPdfMemo('鉄道部品【ホビーセンターカトー オンライン】')"),'鉄道部品\n【ホビーセンターカトー オンライン】');
assert.equal(run("generalLedgerPdfMemo(generalLedgerPdfMemo(katoRaw))"),katoExpected);
console.log('PASS: 1.0.115 deposit balance/ledger adjacency and idempotent part/retailer details');

// Ver.1.0.119 caption metadata and scope, without changing money or source strings.
const beforeCaption=run('JSON.stringify(state)');
run("state=withLogoCaption(state,'Google Play','オンライン',null,'ネット注文')");
assert.equal(run("merchantPlate('Google Play').textContent"),'【ネット注文】');
run("state=withLogoCaption(state,'Google Play','オンライン',{ref:'entry:sample',slot:'口座'},'個別の補足')");
assert.equal(run("withBadgeContext('entry:sample','口座',()=>payTag('Google Play')).querySelector('img').src"),'logos/googleplay.webp');
assert.match(run("withBadgeContext('entry:sample','口座',()=>payTag('Google Play')).textContent"),/【個別の補足】/);
assert.match(run("withBadgeContext('entry:sample','category:Google Play',()=>categoryLogoPlates(['Google Play'])).textContent"),/【ネット注文】/);
assert.equal(run('valid(state)'),true);
assert.equal(run("validLogoCaptions([...state.logoCaptions,state.logoCaptions[0]])"),false);
assert.throws(()=>run("withLogoCaption(state,'Google Play','オンライン',null,'【不正】')"));
assert.equal(run("(()=>{const {logoCaptions,...rest}=state;return JSON.stringify(rest)})()"),beforeCaption);
run("state=withLogoCaption(state,'Google Play','オンライン',{ref:'entry:sample',slot:'口座'},null)");
assert.match(run("withBadgeContext('entry:sample','口座',()=>payTag('Google Play')).textContent"),/【ネット注文】/);
run("state=withLogoCaption(state,'Google Play','オンライン',null,null)");
assert.equal(run("merchantPlate('Google Play').textContent"),'【オンライン】');
console.log('PASS: editable shared and per-cell captions, reset, validation, no transaction mutation');

// v127: one reporting scope across app and PDF; raw bank data is not changed.
const scope127=run(`(()=>{
 const pack={version:1,opening:5000,entries:[
  {id:'c127',date:'2026-11-30',kind:'expense',category:'食料品',memo:'食料品',amount:120},
  {id:'e127',date:'2026-12-01',kind:'expense',category:'日用品',memo:'商品',payment:'Google Play',walletMode:'balance-payment',amount:230},
  {id:'o127',date:'2026-12-02',kind:'expense',category:'日用品',memo:'期間外',amount:25}],
  bankAccounts:[{id:'b127',name:'試験銀行',opening:10000}],
  bankEntries:[{id:'w127',accountId:'b127',date:'2026-11-30',kind:'expense',category:'その他',memo:'銀行出金',amount:900},
  {id:'i127',accountId:'b127',date:'2026-12-01',kind:'income',category:'給与',memo:'入金',amount:4000},
  {id:'f127',accountId:'b127',date:'2026-12-01',kind:'expense',category:'その他',memo:'手数料',amount:110}],
  orders:[],paypayTransactions:[],purchaseRecords:[],supportPlans:[]};
 const prior=JSON.stringify(pack),balance=bankBalances(pack,'2026-12-01').get('b127'),report=statementRange(pack,'2026-11-30','2026-12-01');
 const monthly=statementData(pack,'2026-12'),totals=summaryFlowTotals(accounting(pack,'2026-12')),categories=categoryFlowRows(pack,'2026-12');
 return {report,monthly:monthly.expense,home:Array.from(totals.expense.values()).reduce((n,v)=>n+v,0),categories:categories.filter(r=>!r.transfer).reduce((n,r)=>n+r.expense,0),balance,unchanged:prior===JSON.stringify(pack)};
})()`);
assert.equal(scope127.report.expenseScope,'self-managed');
assert.equal(scope127.report.income,4000);
assert.equal(scope127.report.expense,1360);
assert.equal(scope127.report.net,2640);
assert.deepEqual(JSON.parse(JSON.stringify(scope127.report.monthlyComparison.map(r=>r.expense))),[1020,340]);
assert.equal(scope127.report.books[1].rows.at(-2).values[5],'¥1,010');
assert.equal(scope127.report.books[3].rows.at(-2).values[5],'¥120');
assert.equal(scope127.report.books[4].rows.at(-2).values[5],'¥230');
assert.equal(scope127.balance,12990);
assert.equal(scope127.monthly,365);assert.equal(scope127.home,365);assert.equal(scope127.categories,365);assert(scope127.unchanged);
const scopeAudit127=require('../app/src/main/assets/ledger-projection-audit.js');
assert.deepEqual(scopeAudit127.inspectCompact(scope127.report).failures,[]);
const tampered127=JSON.parse(JSON.stringify(scope127.report));tampered127.books[1].rows.at(-2).values[5]='¥0';
assert(scopeAudit127.inspectCompact(tampered127).failures.length>0);
const legacy127=JSON.parse(JSON.stringify(scope127.report));delete legacy127.expenseScope;assert.deepEqual(scopeAudit127.inspectCompact(legacy127).failures,[]);
console.log('PASS: v127 cash + electronic total, raw bank income and separate expense/balance, date boundaries, app/PDF/category agreement, audit, no state mutation');

// Confirmed transfers and point accrual are not income; realized cash redemption is.
const transfers127=run(`(()=>{
 const pack={version:1,opening:5000,entries:[
 {id:'charge127',date:'2026-12-01',kind:'expense',category:'口座間振替',memo:'チャージ',payment:'Google Play',walletMode:'cash-charge',amount:500},
 {id:'reward127',date:'2026-12-01',kind:'income',category:'ポイント還元',memo:'ポイント獲得',amount:30},
 {id:'gift127',date:'2026-12-01',kind:'income',category:'その他',memo:'外部からの収入',amount:70}],
 bankAccounts:[{id:'one127',name:'試験口座A',opening:2000},{id:'two127',name:'試験口座B',opening:3000}],bankEntries:[
 {id:'cash127',accountId:'one127',date:'2026-12-01',kind:'expense',category:'現金振替',memo:'現金引き出し',amount:200},
 {id:'from127',accountId:'one127',date:'2026-12-01',kind:'expense',category:'口座間振替',memo:'資金移動',transferId:'pair127',amount:100},
 {id:'to127',accountId:'two127',date:'2026-12-01',kind:'income',category:'口座間振替',memo:'資金移動',transferId:'pair127',amount:100},
 {id:'redeem127',accountId:'one127',date:'2026-12-01',kind:'income',category:'その他',bankImportUnclassified:true,memo:'振込　ﾎﾟｲﾝﾄ ｺｳｶﾝ',amount:80},
 {id:'salary127',accountId:'two127',date:'2026-12-01',kind:'income',category:'給与',memo:'外部収入',amount:300}],
 orders:[],purchaseRecords:[],supportPlans:[],paypayTransactions:[{...charge,id:'f'.repeat(64),date:'2026-12-01'}]};
 const prior=JSON.stringify(pack),report=statementRange(pack,'2026-12','2026-12'),a=accounting(pack,'2026-12'),monthly=statementData(pack,'2026-12');
 return {report,monthly:monthly.income,rows:a.rows,rawIncome:bankPeriod(pack.bankAccounts[0],pack.bankEntries.filter(e=>e.accountId==='one127'),'2026-12').income,unchanged:JSON.stringify(pack)===prior};
})()`);
assert.equal(transfers127.report.income,450);assert.equal(transfers127.report.expense,0);
assert.equal(transfers127.monthly,450);assert.equal(transfers127.rawIncome,80);
assert.equal(transfers127.report.incomeRows.find(r=>r.name==='ポイント現金交換').amount,80);
assert(transfers127.rows.some(r=>r.transfer));assert(transfers127.rows.some(r=>r.flowExcluded));assert(transfers127.unchanged);
assert.deepEqual(scopeAudit127.inspectCompact(transfers127.report).failures,[]);
const category138=transfers127.report.books[2];
assert.equal(category138.title,'勘定科目別入出金帳');
assert.equal(category138.rows.at(-2).values[1],'¥450');
assert.equal(category138.rows.at(-2).values[2],'¥0');
assert(category138.rows.some(r=>r.kind==='reward'&&r.excluded&&r.values[0].includes('収支対象外')&&r.values[1]!=='¥0'));
const wrongOrder138=JSON.parse(JSON.stringify(transfers127.report));[wrongOrder138.books[1],wrongOrder138.books[2]]=[wrongOrder138.books[2],wrongOrder138.books[1]];assert(scopeAudit127.inspectCompact(wrongOrder138).failures.some(x=>x.includes('預金出納帳の直後')));
const wrongNet138=JSON.parse(JSON.stringify(transfers127.report));wrongNet138.books[2].rows.at(-1).values[1]='¥451';assert(scopeAudit127.inspectCompact(wrongNet138).failures.some(x=>x.includes('勘定科目別入出金帳')));

console.log('PASS: v127 internal bank/cash/wallet movements and accrual excluded, realized point redemption included once, bank/cash registers preserved');

// Ver.1.0.139: archived account preservation, one-time cash receipts and personal flows.
const personal139=run(`(()=>{
 const p={version:1,opening:1000,entries:[{id:'spend',date:'2026-12-04',kind:'expense',category:'食料品',memo:'食品',amount:200}],
  bankAccounts:[{id:'r',name:'りそな銀行',opening:10000,manager:'自己管理'},{id:'y',name:'ゆうちょ銀行',opening:20000,manager:'社協管理'}],
  bankEntries:[{id:'y-in',accountId:'y',date:'2026-12-01',kind:'income',category:'給与',memo:'外部資金',amount:3000},{id:'y-cash',accountId:'y',date:'2026-12-02',kind:'expense',category:'現金振替',memo:'受取原本',amount:500},
   {id:'r-draw',accountId:'r',date:'2026-12-03',kind:'expense',category:'現金振替',memo:'ATM',amount:1000},{id:'r-fee',accountId:'r',date:'2026-12-03',kind:'expense',category:'手数料',memo:'ATM手数料',amount:100},
   {id:'r-move',accountId:'r',date:'2026-12-04',kind:'expense',category:'口座間振替',memo:'振替',amount:2000,transferId:'outside'},
   {id:'y-move',accountId:'y',date:'2026-12-04',kind:'income',category:'口座間振替',memo:'振替',amount:2000,transferId:'outside'}],
  orders:[],supportPlans:[],dataRevision:203};
 const raw=JSON.stringify(p),scope=personalScope(p),report=statementRange(p,'2026-12','2026-12'),cash=cashBalance(p,null,null,'2026-12-31');
 const duplicate={...p,entries:[...p.entries,{id:'receipt',date:'2026-12-02',kind:'income',category:SOCIAL_RECEIPT,memo:'現金受取',amount:500}]};
 return {receipts:legacySocialReceipts(p).length,dupe:legacySocialReceipts(duplicate).length,dupeCash:cashBalance(duplicate,null,null,'2026-12-31'),cash,
  assets:accounting(p,'2026-12').assets,report,unchanged:JSON.stringify(p)===raw,revision:dataRevision(p),bank:scope.bankEntries.length,accounts:scope.bankAccounts.length,clearing:transferClearing(p,'2026-12-31'),
  archiveBlock:archiveChanged(p,{...p,bankEntries:p.bankEntries.filter(e=>e.id!=='y-cash')}),
  countOK:validCashCount({date:'2026-12-31',amount:2300,book:2300,checkedAt:1}),countBad:validCashCount({date:'2026-12-31',amount:-1,book:2300,checkedAt:1})}
})()`);
assert.equal(personal139.receipts,1);assert.equal(personal139.dupe,0);assert.equal(personal139.cash,2300);assert.equal(personal139.dupeCash,2300);
assert.equal(personal139.bank,3);assert.equal(personal139.accounts,1);assert.equal(personal139.clearing,0);
assert.equal(personal139.report.income,500);assert.equal(personal139.report.expense,300);assert.equal(personal139.report.net,200);
assert(!JSON.stringify(personal139.report).includes('ゆうちょ銀行'));assert(!JSON.stringify(personal139.report).includes('外部資金'));assert(JSON.stringify(personal139.report).includes('社協への資金移動'));
assert.deepEqual(require('../app/src/main/assets/ledger-projection-audit.js').inspectCompact(personal139.report).failures,[]);
assert(personal139.archiveBlock&&personal139.unchanged&&personal139.countOK&&!personal139.countBad);assert.equal(personal139.revision,203);
console.log('PASS: personal scope, archive immutable, receipt counted once, actual cash, boundary transfer, personal expenses and PDF totals');

// v142: text account/category, artwork in the detail only; actual count is a reference.
{
 const before=run("JSON.stringify(selected116)");
 const detail=run("statementRange(selected116,'2026-12-01','2026-12-31').books.find(b=>b.title==='現金出納帳').rows.find(r=>r.editRef==='entry:logo116-cash')");
 assert.equal(detail.values[1],'現金');assert.equal(detail.values[2],'日用品');assert.equal(detail.detailLogo,'Amazon');assert.match(detail.detailText,/^（工具/);
 const cell=run("ledgerDetailCell('工具','book-memo',{detailLogo:'Amazon',detailLogoBranch:'オンライン'})");
 assert.equal(cell.children[0].className,'ledger-detail-artwork');assert.equal(cell.children[0].children[0].querySelectorAll('img')[0].alt,'Amazon');assert.equal(cell.children[0].children[1].textContent,'（工具）');
 const cat=run("categoryEntryCell('日用品','category-cell','Amazon','entry:logo116-cash','expense')");
 assert.equal(cat.textContent,'日用品');assert(!cat.querySelectorAll('img').length);
 assert.equal(run("JSON.stringify(selected116)"),before);
 const cash=run("cashBalanceComponents(selected116,'2026-12-31')");assert.equal(cash.balance,run("cashBalance(selected116,null,null,'2026-12-31')"));
 const er=run("statementData(gpRaw,'2026-12').books.find(b=>b.title==='電子決済帳 — Google Play').rows[0]");
 assert.equal(er.values[1],'電子決済');assert.equal(er.sourceAccount,'Google Play');assert.equal(er.detailLogo,'Google Play');
}
console.log('PASS: v142 text account and category, left detail logo and product, electronic account label, preserved data, cash components');

// v142: category history from the archived bank is excluded from the management list.
{
 const fixture=run("({...old,bankAccounts:[{id:'arch',name:'ゆうちょ銀行',manager:'社協管理',opening:0}],bankEntries:[{id:'arch-1',accountId:'arch',kind:'expense',date:'2026-11-01',category:'保管専用科目',memo:'保管',amount:100}],categories:{income:['その他'],expense:['その他','保管専用科目']}})");
 c.archiveCategory142=fixture;
 const next=run("replaceCategory(archiveCategory142,'expense','保管専用科目','その他',true)");
 c.archiveCategoryNext142=next;
 assert.equal(run("managedCategoryNames(archiveCategoryNext142).expense.has('保管専用科目')"),false);
 assert.equal(next.bankEntries[0].category,'保管専用科目');
 assert.equal(run("categoryProtected('現金振替')"),true);
 assert.equal(run("categoryProtected('生活費（社協）')"),true);
}
console.log('PASS: v142 deleted category does not reappear from archived records; system categories protected');

// v143: independent row artwork, product-only display, category-only changes.
{
 const ref='entry:logo116-cash';
 c.art143=run("withLedgerCellLogo(withLedgerCellLogo(selected116,'entry:logo116-cash',accountLogoSlot('現金'),'PayPay'),'entry:logo116-cash','detail','モノタロウ')");
 assert(run("valid(JSON.parse(JSON.stringify(art143)))"));
 assert.equal(run("JSON.stringify(art143.entries)"),run("JSON.stringify(selected116.entries)"));
 const r=run("statementRange(art143,'2026-12-01','2026-12-31').books.find(b=>b.title==='現金出納帳').rows.find(r=>r.editRef==='entry:logo116-cash')");
 assert.equal(r.accountLogo,'PayPay');assert.equal(r.detailLogo,'モノタロウ');assert.equal(r.values[1],'現金');assert.equal(r.values[2],'日用品');
 assert.equal(run("detailProductText('工具（モノタロウ） OSG A-12【モノタロウ】','モノタロウ','オンライン')"),'（工具 OSG A-12）');
 assert.equal(run("detailProductText('鉄道模型【Nゲージ／6個入 ／ セブンイレブン南海天下茶屋駅店】','セブンイレブン','南海天下茶屋駅店')"),'（鉄道模型\n【Nゲージ／6個入】）');
 assert.deepEqual(Array.from(run("categoryTextParts('その他（要確認）')")),['その他']);
 assert.equal(run("ledgerCellLogoSelection(withLedgerCellLogo(art143,'entry:logo116-cash','detail',''),'entry:logo116-cash','detail')"),'');
 c.changed143=run("withLedgerCategory(art143,categoryEditSource(art143,'entry:logo116-cash','expense','日用品'),'その他')");
 const prior=run("art143.entries.find(e=>e.id==='logo116-cash')"),next=run("changed143.entries.find(e=>e.id==='logo116-cash')");
 assert.equal(next.category,'その他');assert.equal(JSON.stringify({...next,category:prior.category}),JSON.stringify(prior));
 assert.equal(run("JSON.stringify(changed143.ledgerCellLogos)"),run("JSON.stringify(art143.ledgerCellLogos)"));
 assert.equal(run("statementRange(changed143,'2026-12-01','2026-12-31').expense"),run("statementRange(art143,'2026-12-01','2026-12-31').expense"));
 assert(run("categoryEditSource(archiveCategory142,'bank:arch-1','expense','保管専用科目')===null"));
 assert.equal(run("dataP(art143)"),run("dataP(selected116)"));
}
console.log('PASS: v143 independent account/detail artwork, merchant removal only, unbroken category suffix, row category edit, original amounts/account/P intact');

// v144: global logo defaults do not override individual selection; shipment is independent.
{
 c.v144=run("withLedgerLogoDefault(logo116,logoIdentity('モノタロウ'),'PayPay')");
 assert.equal(run("detailLogoProjection(v144,'expense','日用品','entry:logo116-cash','工具','モノタロウ').detailLogo"),'PayPay');
 assert.equal(run("detailLogoProjection(withLedgerLogoDefault(selected116,logoIdentity('モノタロウ'),'PayPay'),'expense','日用品','entry:logo116-cash','工具','モノタロウ').detailLogo"),'Amazon');
 c.v144bank=run("withLedgerLogoDefault(v144,logoIdentity('りそな銀行'),'りそな銀行')");
 assert.equal(run("accountLogoProjection(v144bank,'bank:a','りそな銀行').accountLogo"),'りそな銀行');
 assert.equal(run("accountLogoProjection(withLedgerCellLogo(v144bank,'bank:a',accountLogoSlot('りそな銀行'),''),'bank:a','りそな銀行').accountLogo"),undefined);
 assert.equal(run("shippingMemo(shippingMemo('送料【配送業者】（要確認）'))"),'送料【配送業者】（未確認）');
 const ship=run("detailLogoProjection(v144,'expense','日用品','entry:logo116-cash','送料【配送業者】（要確認）','モノタロウ')");
 assert.equal(ship.detailCellSlot,'detail:cell:i0');assert.equal(ship.detailLogo,undefined);
 assert.equal(run("detailLogoProjection(v144,'expense','日用品','entry:logo116-cash','送料【佐川急便】','モノタロウ').detailLogo"),'佐川急便');
 assert.equal(run("bankDisplayMemo({accountId:'a',kind:'expense',category:'現金振替',memo:'カード セブン-123456'})"),'出金（ATM）');
 assert.equal(run("bankDisplayMemo({accountId:'a',kind:'expense',category:'その他',memo:'カード 買物'})"),'カード 買物');
 assert.equal(run("bankDisplayMemo({accountId:'a',kind:'income',category:'現金振替',memo:'カード 阿倍野橋'})"),'入金（ATM）');
 assert.equal(run("bankDisplayMemo({accountId:'a',kind:'income',transfer:true,category:'現金振替',memo:'カード 阿倍野橋'})"),'出金（ATM）');
 c.text144=run("withLedgerTextOverride(v144,'entry:logo116-cash',detailTextKey('工具【モノタロウ】'),'精密工具')");
 assert.equal(run("detailTextOverride(text144,'entry:logo116-cash','工具【モノタロウ】')"),'精密工具');
 assert.equal(run("JSON.stringify(text144.entries)"),run("JSON.stringify(logo116.entries)"));
 assert(run("valid(JSON.parse(JSON.stringify(text144)))"));
 c.cat144=run("withLedgerCategory(logo116,categoryEditSource(logo116,'entry:logo116-cash','expense','日用品'),'新規検証科目')");
 assert(run("cat144.categories.expense.includes('新規検証科目')"));
 assert.equal(run("cat144.entries.find(e=>e.id==='logo116-cash').category"),'新規検証科目');
 c.label144=run("withLedgerTextOverride(logo116,'entry:logo116-cash','category','分類変更')");
 assert.equal(run("statementRange(label144,'2026-12-01','2026-12-31').expense"),run("statementRange(logo116,'2026-12-01','2026-12-31').expense"));
 assert(run("statementRange(label144,'2026-12-01','2026-12-31').expenseRows.some(x=>x.name==='分類変更'&&x.amount===123)"));
 assert.equal(run("ledgerCategoryLabel(label144,'entry:logo116-cash','現金振替')"),'現金振替');
}
console.log('PASS: v144 global logo priority, separate shipping, ATM normalization, text overrides, new category typing, accepted-flow categorization and preserved originals');
// v145: real flows with reserved reporting names never change posting eligibility.
{
 c.v145=run("withLedgerCategoryChoice(logo116,'entry:logo116-cash','expense','日用品','口座間振替')");
 assert(run("valid(JSON.parse(JSON.stringify(v145)))"));
 assert.equal(run("JSON.stringify(v145.entries)"),run("JSON.stringify(logo116.entries)"));
 assert.equal(run("statementRange(v145,'2026-12-01','2026-12-31').expense"),run("statementRange(logo116,'2026-12-01','2026-12-31').expense"));
 assert(run("statementRange(v145,'2026-12-01','2026-12-31').expenseRows.some(x=>x.name==='口座間振替'&&x.amount===123)"));
 assert(run("categoryFlowRows(v145,'2026-12').some(x=>x.category==='口座間振替'&&!x.transfer&&x.expense===123)"));
 assert(run("categoryFlowRows(v145,'2026-12').some(x=>x.category==='口座間振替'&&x.transfer)"));
 c.v145logo=run("withLedgerLogoDefault(v145,'category-summary:口座間振替','PayPay')");
 assert.equal(run("summaryCategoryLogo(v145logo,'口座間振替')"),'PayPay');
 assert(run("statementRange(v145logo,'2026-12-01','2026-12-31').books.find(b=>b.title==='勘定科目別入出金帳').rows.some(r=>r.summaryCategory==='口座間振替'&&r.summaryCategoryLogo==='PayPay')"));
 assert.equal(run("ledgerLogoDefault(v145logo,logoIdentity('口座間振替'))"),undefined);
 assert.equal(run("JSON.stringify(splitLedgerProductLines('品物A ／ 品物B【店舗】'))"),JSON.stringify(['品物A【店舗】','品物B【店舗】']));
 assert.equal(run("JSON.stringify(splitLedgerProductLines('セット（A／B）／ C【店舗】'))"),JSON.stringify(['セット（A／B）【店舗】','C【店舗】']));
 assert.equal(run("JSON.stringify(splitLedgerProductLines('型番 A/123【店舗】'))"),JSON.stringify(['型番 A/123【店舗】']));
 assert.equal(run("projectedConvenienceATM({accountId:'a',kind:'expense',category:'その他',memo:'カード ローソン-1234'}).category"),'現金振替');
 assert.equal(run("projectedConvenienceATM({accountId:'a',kind:'expense',category:'その他',memo:'カード セブン-1234',transferId:'link'}).category"),'その他');
 assert.equal(run("projectedConvenienceATM({accountId:'a',kind:'expense',category:'その他',memo:'カード 買物'}).category"),'その他');
 assert(categoryTestLayout());
 function categoryTestLayout(){return html.includes('flex-wrap:nowrap!important')&&html.includes('font-synthesis:none')}
}
console.log('PASS: v145 reserved actual-flow labels, independent summary logo, product segmentation, conservative ATM classification');
// v146: confirmed identities share presentation, not accounting originals.
{
 c.v146=run(`(()=>{const e={id:'link-e146',date:'2026-11-20',kind:'expense',category:'趣味',memo:'模型品番A',store:'ホビーセンターカトー',payment:'Google Play',amount:321},b={id:'link-b146',accountId:'a146',date:e.date,kind:'expense',category:'趣味',memo:'出金(Google Play代)',amount:e.amount};b.purchaseLink={id:e.id,signature:purchaseSignature(e),bankSignature:purchaseSignature(b)};return {...logo116,entries:[...logo116.entries,e,{...e,id:'unrelated-e146',date:'2026-12-20'}],bankAccounts:[...(logo116.bankAccounts||[]),{id:'a146',name:'りそな銀行',opening:0}],bankEntries:[...(logo116.bankEntries||[]),b]}})()`);
 assert.deepEqual(Array.from(run("ledgerLinkedRefs(v146,'entry:link-e146')")),['entry:link-e146','bank:link-b146']);
 c.v146edited=run("withLedgerCategoryChoice(v146,'entry:link-e146','expense','趣味','書籍')");
 assert.equal(run("ledgerCategoryLabel(v146edited,'bank:link-b146','趣味')"),'書籍');
 assert.equal(run("ledgerCategoryLabel(v146edited,'entry:unrelated-e146','趣味')"),'趣味');
 assert.equal(run('JSON.stringify(v146edited.entries)'),run('JSON.stringify(v146.entries)'));
 assert.equal(run('JSON.stringify(v146edited.bankEntries)'),run('JSON.stringify(v146.bankEntries)'));
 assert.equal(run("confirmedPurchasesUncached(v146edited).get('link-b146')"),'link-e146');
 c.v146learn=run("withDetailTextChoice(v146edited,'entry:link-e146','模型品番A','模型A（正式品名）',true)");
 assert.equal(run("detailTextOverride(v146learn,'entry:unrelated-e146','模型品番A')"),'模型A（正式品名）');
 assert.equal(run("detailTextOverride(v146learn,'bank:link-b146','模型品番A')"),'模型A（正式品名）');
 assert.equal(run("detailTextOverride(v146learn,'bank:link-b146','出金(Google Play代)')"),'模型A（正式品名）');
 assert.equal(run("detailTextOverride(v146learn,'bank:link-b146','送料【配送業者】（要確認）')"),undefined);
 c.v146one=run("withDetailTextChoice(v146learn,'entry:unrelated-e146','模型品番A','個別品名',false)");
 assert.equal(run("detailTextOverride(v146one,'entry:unrelated-e146','模型品番A')"),'個別品名');
 assert.equal(run("detailTextOverride(v146one,'entry:link-e146','模型品番A')"),'模型A（正式品名）');
 assert.equal(run("detailLearningKey('送料【配送業者】（要確認）')"),'');
 assert(run('validLedgerTextDefaults(v146learn.ledgerTextDefaults)'));
 c.v146logo=run("withLedgerCellLogo(v146learn,'entry:link-e146','detail:00000123','Amazon')");
 assert.equal(run("ledgerCellLogoSelection(v146logo,'bank:link-b146','detail:00000123')"),'Amazon');
 assert.equal(run("ledgerCellLogoSelection(v146logo,'entry:unrelated-e146','detail:00000123')"),undefined);
 c.v146sharedLogo=run("withLedgerCellLogo(v146learn,'entry:link-e146',linkedDetailLogoSlot(),'Amazon')");
 assert.equal(run("detailLogoProjection(v146sharedLogo,'expense','趣味','bank:link-b146','出金(Google Play代)').detailLogo"),'Amazon');
 const g=run("ledgerItemGroups({kind:'expense',category:'趣味',amount:1700,items:[{name:'模型（送料等込み・内訳未確認）',amount:1700}]})")[0];
 assert.equal(g.items.length,2);assert.equal(g.items[0].amount,1700);assert(g.items[0].provisional);assert.equal(g.items[1].amount,null);
 assert.equal(run("splitDetailShipping('模型（送料等込み・内訳未確認）【ホビーセンターカトー】').length"),2);
 for(const name of ['カード 阿部野橋','カード 阿倍野橋','カード セブン-001','カード LANS-123']){
  c.atm146={accountId:'a146',category:'その他',kind:'expense',memo:name,amount:1000};
  assert.equal(run('bankDisplayMemo(atm146)'),'出金（ATM）');
  assert.equal(run('projectedConvenienceATM(atm146).category'),'現金振替');
 }
 assert.equal(run("ledgerTransferGreen(v145,'entry:logo116-cash','日用品')"),true);
 assert.equal(run("ledgerShownText('その他（要確認） 手数料')"),'その他 手数料');
}
console.log('PASS: v146 exact confirmed links, cross-month learning, individual priority, no amount/source edits, unknown shipping and ATM aliases');
// v147: product-specific expense rows, category defaults and evidence-only amount recovery.
{
 c.row147={id:'items147',date:'2026-12-20',kind:'expense',category:'食料品',memo:'ファンタ ／ マッチ 500ml ／ 菓子 ／ レジ袋',store:'店舗',amount:753,items:[{name:'ファンタ ホワイトグレープ',amount:172,category:'食料品'},{name:'マッチ 500ml',amount:183,category:'食料品'},{name:'チョコチップスコーン',amount:246,category:'食料品'},{name:'スティックパン',amount:149,category:'食料品'},{name:'レジ袋L',amount:3,category:'食料品'}]};
 c.state147=run("({...logo116,entries:[row147]})");
 const itemRows=run('ledgerProductRows(row147,state147)');assert.deepEqual(Array.from(itemRows.map(r=>r.amount)),[172,183,246,149,3]);assert.deepEqual(Array.from(itemRows.map(r=>r.category)),['ジュース','ジュース','食料品','食料品','その他']);
 assert(itemRows[0].memo.includes('ファンタ'));
 const monthly=run("statementData(state147,'2026-12').books.find(b=>b.title==='現金出納帳')");
 assert.deepEqual(Array.from(monthly.rows.slice(0,5).map(r=>r.values[5])),['¥172','¥183','¥246','¥149','¥3']);
 const range=run("statementRange(state147,'2026-12','2026-12')");
 assert(range.expenseRows.some(r=>r.name==='ジュース'&&r.amount===355));assert(range.expenseRows.some(r=>r.name==='その他'&&r.amount===3));
 const gen=run('generalLedgerRows([row147],state147)');assert.deepEqual(Array.from(gen.map(r=>r.values[5])),['¥172','¥183','¥246','¥149','¥3']);
 assert.equal(run("productDefaultCategory('綾鷹グリーンティーショコララテ')"),'ジュース');
 assert.equal(run("productDefaultCategory('レジ袋L')"),'その他');
 assert.equal(run("productDefaultCategory('ファンタジー模型')"),'');
 c.unknown147=run("({...row147,items:[{name:'品物A ／ 品物B',amount:753}]})");
 const unknown=run('ledgerProductRows(unknown147,state147)');assert.equal(unknown.length,2);assert.deepEqual(Array.from(unknown.map(r=>r.amount)),[753,null]);assert(unknown[0].provisional&&unknown[1].displayOnly);
 c.partial147=run("({...row147,items:[{name:'品物A',amount:100},{name:'品物B',amount:null}]})");
 assert.deepEqual(Array.from(run('ledgerProductRows(partial147,state147)').map(r=>r.amount)),[100,653]);
 c.old147=run("({...state147,entries:[{...row147,items:undefined}]})");
 c.recovered147=run("itemEvidencePlan(old147,{entries:[row147]})");assert.equal(run('recovered147.count'),1);assert.equal(run('JSON.stringify(recovered147.next.entries[0].items)'),run('JSON.stringify(row147.items)'));
 assert.equal(run('recovered147.next.entries[0].amount'),753);
 assert.equal(run('itemEvidencePlan(recovered147.next,{entries:[row147]}).count'),0);
 assert.equal(run("itemEvidencePlan(old147,{entries:[{...row147,memo:'違う商品'}]}).count"),0);
 assert.equal(run("itemEvidencePlan(old147,{entries:[row147,row147]}).count"),0);
 c.manual147=run("withLedgerTextOverride(state147,'entry:items147',itemCategoryKey(row147.items[0],0),'その他')");
 const selected=run('ledgerProductRows(row147,manual147)');assert.equal(selected.find(r=>r.name.includes('ファンタ')).category,'その他');assert.equal(selected.find(r=>r.name.includes('マッチ')).category,'ジュース');
 const source=run("JSON.stringify(state147.entries)");assert.equal(source,run("JSON.stringify([row147])"));
}
console.log('PASS: v147 exact item amounts, separate unknown total, approved product categories, individual category override, exact-match amount evidence recovery');

// v149: backup-compatible provisional allocation; line-specific edits preserve transaction total.
{
 c.kato149={id:'restore149',date:'2026-12-19',kind:'expense',category:'趣味',memo:'模型（送料等込み・内訳未確認）',store:'ホビーセンターカトー',amount:2900,items:[{name:'模型（送料等込み・内訳未確認）',amount:2900}]};
 c.s149=run('({...state147,entries:[kato149]})');c.restored149=run('JSON.parse(JSON.stringify(s149))');
 const before=run('JSON.stringify(restored149)');
 const projection=run('ledgerProductRows(restored149.entries[0],restored149)');
 assert.deepEqual(Array.from(projection.map(x=>x.amount)),[2900,null]);assert(projection[0].provisional&&projection[0].confirmedAmount===null&&projection[1].displayOnly);
 assert.equal(run('JSON.stringify(restored149)'),before);
 c.r149=projection[1];
 c.new149=run("updateProductRow(restored149,'entry:restore149',r149,{name:'送料【ヤマト運輸】',category:'趣味',amount:700})");
 assert.equal(run('new149.entries[0].amount'),2900);
 assert.deepEqual(Array.from(run('new149.entries[0].items.map(x=>x.amount)')),[2200,700]);
 assert.equal(run('new149.entries[0].memo'),c.kato149.memo);
 assert.equal(run('JSON.stringify(restored149)'),before);
 assert.equal(run("statementRange(restored149,'2026-12','2026-12').expense"),run("statementRange({...restored149,entries:[]},'2026-12','2026-12').expense")+2900);
 assert.equal(run("statementRange(new149,'2026-12','2026-12').expense"),run("statementRange(restored149,'2026-12','2026-12').expense"));
 const book=run("statementRange(restored149,'2026-12','2026-12').books.find(b=>b.title==='現金出納帳')");
 const rows=book.rows.filter(x=>x.editRef==='entry:restore149');assert.equal(rows.length,2);
 assert.deepEqual(Array.from(rows.map(r=>r.values[5])),['¥2,900','']);
 assert(!rows[1].detailDisplay.includes('要確認'));
 assert.throws(()=>run("updateProductRow(restored149,'entry:restore149',r149,{name:'送料',category:'趣味',amount:3000})"),/金額/);
 c.changed149=run("updateProductRow(new149,'entry:restore149',ledgerProductRows(new149.entries[0],new149)[0],{name:'模型A',category:'日用品',amount:2100})");
 assert.deepEqual(Array.from(run('changed149.entries[0].items.map(x=>x.amount)')),[2100,800]);
 assert.deepEqual(Array.from(run('ledgerProductRows(changed149.entries[0],changed149).map(x=>x.category)')),['日用品','趣味']);
 assert(run('valid(JSON.parse(JSON.stringify(changed149)))'));
 assert.equal(run("itemEvidencePlan(changed149,{entries:new149.entries},true).count"),0);
 c.partial149=run("({...restored149,entries:[{...kato149,items:[{name:'商品A',amount:100},{name:'商品B',amount:null},{name:'送料',amount:null}]}]})");
 assert.deepEqual(Array.from(run('ledgerProductRows(partial149.entries[0],partial149).map(x=>x.amount)')),[100,2800,null]);
 c.nameOnly149=run("updateProductRow(partial149,'entry:restore149',ledgerProductRows(partial149.entries[0],partial149)[1],{name:'商品B改',category:'趣味',amount:null})");
 assert.deepEqual(Array.from(run('nameOnly149.entries[0].items.map(x=>x.amount)')),[100,null,null]);
}
console.log('PASS: v149 restored inclusive KATO-shaped payment, two projected rows, blank shipping, independent edit, preserved 2900 total and original memo, no auto overwrite');
// v150/v151: account identity and full date, not per-row artwork; preserve original data.
c.a150={version:1,opening:10000,entries:[{id:'one',date:'2026-12-19',kind:'expense',category:'食料品',memo:'A',amount:100},{id:'two',date:'2026-12-19',kind:'expense',category:'趣味',memo:'B',amount:200},{id:'three',date:'2026-12-20',kind:'expense',category:'趣味',memo:'C',amount:300}],ledgerCellLogos:[{ref:'entry:one',slot:'account:現金',brand:'PayPay'},{ref:'entry:two',slot:'account:現金',brand:'Amazon'}],categoryLogoSelections:[{ref:'entry:one',kind:'expense',category:'食料品',brand:'Amazon'}],ledgerLogoDefaults:[{key:'category-summary:趣味',brand:'PayPay'}]};
assert.equal(run('valid(a150)'),true);
const snap150=JSON.stringify(c.a150);
const g150=run("statementRange(a150,'2026-12','2026-12').books.find(b=>b.title==='現金出納帳').rows.filter(r=>r.editRef)");
assert.equal(g150.length,3);
assert.notEqual(g150[0].accountGroup,g150[1].accountGroup);assert.notEqual(g150[1].accountGroup,g150[2].accountGroup);assert.equal(g150[0].accountLogo,'PayPay');assert.equal(g150[1].accountLogo,'Amazon');assert.equal(g150[0].selectedCategoryLogo,'Amazon');
assert.equal(g150[0].values[5],'¥100');assert.equal(g150[1].values[5],'¥200');
assert.equal(JSON.stringify(c.a150),snap150);
c.recovery150={schema:'aurelia-missing-entry-backup-v1',entries:[{id:'lost',date:'2026-12-19',kind:'expense',category:'趣味',memo:'模型（送料等込み・内訳未確認）',amount:2900,items:[{name:'模型（送料等込み・内訳未確認）',amount:2900}]}]};
assert.equal(run('missingEntryRestorePlan(a150,recovery150).rows.length'),1);
assert.equal(run('missingEntryRestorePlan(missingEntryRestorePlan(a150,recovery150).next,recovery150).rows.length'),0);
assert.equal(run("missingEntryRestorePlan({...a150,entries:[...a150.entries,{...recovery150.entries[0],id:'possible-duplicate'}]},recovery150).held.length"),1);
const restored150=run("retainCurrentLogoSettings(a150,{...a150,ledgerCellLogos:[],categoryLogoSelections:[],ledgerLogoDefaults:[]})");
assert.deepEqual(JSON.parse(JSON.stringify(restored150.ledgerCellLogos)),c.a150.ledgerCellLogos);assert.deepEqual(JSON.parse(JSON.stringify(restored150.categoryLogoSelections)),c.a150.categoryLogoSelections);assert.deepEqual(JSON.parse(JSON.stringify(restored150.ledgerLogoDefaults)),c.a150.ledgerLogoDefaults);
console.log('PASS: v150 same day/account group separates distinct logos, category artwork and independent amounts; exact-ID safe recovery, ambiguous hold and current logo preservation');

// v151: display-only three-color grouping, plus category grouping nested inside each account/color run.
c.r151=[
 {date:'2026-12-21',kind:'expense',values:['12月21日','現金','食料品','A','','¥101']},
 {date:'2026-12-21',kind:'expense',values:['12月21日','現金','食料品','B','','¥102']},
 {date:'2026-12-21',kind:'expense',values:['12月21日','現金','趣味','C','','¥103']},
 {date:'2026-12-21',kind:'income',values:['12月21日','現金','趣味','D','¥201','']},
 {date:'2026-12-21',kind:'income',values:['12月21日','現金','趣味','E','¥202','']},
 {date:'2026-12-21',kind:'expense',green:true,values:['12月21日','現金','口座間振替','F','','¥300']},
 {date:'2026-12-21',kind:'income',excluded:true,values:['12月21日','現金','口座間振替','G','¥300','']},
 {date:'2026-12-21',kind:'reward',values:['12月21日','現金','ポイント還元','H','¥5','']},
 {date:'2026-12-21',kind:'expense',values:['12月21日','現金','食料品','I','','¥104']},
 {date:'2026-12-22',kind:'expense',values:['12月22日','現金','食料品','J','','¥105']}
];
const snapshot151=JSON.stringify(c.r151);
const result151=run("dayAccountGroupRows(a150,['日付','口座','勘定科目','内訳','入金','出金'],r151)");
assert.equal(result151.map(r=>r.accountGroupColor).join(','),'red,red,red,blue,blue,green,green,green,red,red');
assert.equal(result151.map(r=>r.accountGroup).join(','),'account-day-1,account-day-1,account-day-1,account-day-2,account-day-2,account-day-3,account-day-3,account-day-3,account-day-4,account-day-5');
assert.equal(result151.map(r=>r.dayCategoryGroup).join(','),'category-day-1,category-day-1,category-day-2,category-day-3,category-day-3,category-day-4,category-day-4,category-day-5,category-day-6,category-day-7');
assert.equal(JSON.stringify(c.r151),snapshot151);
assert.equal(JSON.stringify(result151.map(r=>r.values)),JSON.stringify(c.r151.map(r=>r.values)));
c.g151=result151;
assert.equal(run("ledgerGroupSpan(g151,0,'accountGroup')"),3);
assert.equal(run("ledgerGroupSpan(g151,3,'accountGroup')"),2);
assert.equal(run("ledgerGroupSpan(g151,5,'accountGroup')"),3);
assert.equal(run("ledgerGroupSpan(g151,0,'dayCategoryGroup')"),2);
assert.equal(run("ledgerGroupSpan(g151,5,'dayCategoryGroup')"),2);
assert.match(brandsNative,/dayCategoryGroup/);
console.log('PASS: v151 same day/account and category groups separated by red expense, blue income and green actual; green takes precedence, original entries and amounts unchanged');

// v155: selectively rescue independent cash entries from an ordinary full backup.
// Everything except chosen IDs and their personal display settings stays current.
{
 const x=(id,amount,extras={})=>({id,date:'2026-12-09',kind:'expense',amount,category:'趣味',memo:id,...extras});
 const cur={version:1,opening:12000,dataRevision:205,entries:[x('edited',101,{memo:'手動編集済み'}),x('duplicate',102)],
  categoryRules:[{kind:'expense',match:'一致する摘要',category:'趣味'}],
  ledgerCellLogos:[{ref:'entry:edited',slot:'detail',brand:'PayPay'},{ref:'entry:lost',slot:'detail',brand:'Paidy'}],
  ledgerTextOverrides:[{ref:'entry:edited',key:'memo:edited',text:'現在の文字'}],bankAccounts:[{id:'b',name:'検証銀行',opening:0}],bankEntries:[{id:'b1',accountId:'b',date:'2026-12-10',kind:'expense',amount:103,category:'その他',memo:'確認用'}]};
 const full={version:1,opening:5,dataRevision:194,entries:[
  x('edited',100),x('same-amount',102),x('bank-ambiguous',103),x('lost',104,{items:[{name:'模型',amount:104},{name:'送料',amount:null}]}),
  x('second',105,{category:'その他（要確認）',memo:'一致する摘要'}),x('wallet',106,{payment:'PayPay'}),x('transfer',107,{category:'現金振替'}),x('support',108,{category:'生活費（社協）',kind:'income'}),
  x('group-a',109),x('group-b',109),x('linked',110),x('not-selected',111),
  x('evidence',112),x('other-source',113),x('juice',114,{juiceOriginal:164})
 ],paidyLinks:{'2026-12':{entryId:'linked',signature:'test'}},
  bankAccounts:[{id:'bb',name:'別の検証銀行',opening:0}],bankEntries:[{id:'other',accountId:'bb',date:'2026-12-08',kind:'expense',amount:113,category:'その他',memo:'確認用'}],
  notificationRecords:[{id:'a'.repeat(64),service:'PayPay',origin:'PayPay',event:'支払い',amount:112,receivedAt:Date.parse('2026-12-09T12:00:00Z'),disposition:'reference'}],
  ledgerCellLogos:[{ref:'entry:lost',slot:'detail',brand:'KATO'},{ref:'entry:second',slot:'detail',brand:'KATO'},{ref:'entry:edited',slot:'detail',brand:'KATO'},{ref:'entry:not-selected',slot:'detail',brand:'KATO'}],
  ledgerTextOverrides:[{ref:'entry:second',key:'memo:second',text:'復元する文字'}],ledgerLogoDefaults:[{key:'test',brand:'KATO'}]};
 const b=bootStored141(JSON.stringify(cur));
 b.exec('var full155='+JSON.stringify(full));
 assert(b.exec('valid(state)'));
 assert(b.exec('valid(full155)'), 'full backup fixture must validate');
 const before=b.exec('JSON.stringify(state)');
 const plan=b.exec('missingEntryRestorePlan(state,full155)');
 assert.deepEqual(Array.from(plan.rows,e=>e.id),['lost','second','not-selected']);
 assert.equal(plan.registered,1);assert.equal(plan.changed,1);assert.equal(plan.held.length,11);
 assert.equal(b.exec('JSON.stringify(state)'),before);
 assert.throws(()=>b.exec("missingEntryRestorePlan(state,{version:1,opening:0,entries:[{id:'bad'}]})"),/バックアップ/);
 // Display is read only and all boxes start unselected.
 b.exec('showMissingEntryBackup(full155)');
 const dialog=b.exec('document.body.children.at(-1)'),checkboxes=dialog.querySelectorAll('input'),apply=dialog.querySelectorAll('button').find(x=>x.textContent==='選択した取引を復元');
 assert.equal(checkboxes.length,3);assert(checkboxes.every(x=>!x.checked));
 apply.onclick();assert.equal(b.exec('JSON.stringify(state)'),before);
 b.exec('confirm=()=>true');checkboxes[0].checked=true;checkboxes[1].checked=true;
 apply.onclick();
 const saved155=JSON.parse(b.exec('JSON.stringify(state)'));
 assert.equal(saved155.dataRevision,206);assert.equal(saved155.opening,cur.opening);
 assert.deepEqual(saved155.entries.filter(e=>cur.entries.some(x=>x.id===e.id)),cur.entries);
 assert.deepEqual(saved155.entries.find(e=>e.id==='lost'),full.entries.find(e=>e.id==='lost'));
 assert.deepEqual(saved155.entries.find(e=>e.id==='second'),full.entries.find(e=>e.id==='second'));
 assert.equal(saved155.entries.length,4);assert.deepEqual(saved155.bankEntries,cur.bankEntries);
 assert.deepEqual(saved155.ledgerCellLogos,[...cur.ledgerCellLogos,full.ledgerCellLogos[1]]);
 assert.deepEqual(saved155.ledgerTextOverrides,[...cur.ledgerTextOverrides,full.ledgerTextOverrides[0]]);
 assert.equal(saved155.ledgerLogoDefaults,undefined);assert.equal(saved155.paidyLinks,undefined);
 assert.deepEqual(saved155.categoryRules,cur.categoryRules);
 const replay=b.exec('missingEntryRestorePlan(state,full155)');assert.deepEqual(Array.from(replay.rows,e=>e.id),['not-selected']);
 // Starting another action or changing the ledger while the preview is open blocks the save.
 b.exec('showMissingEntryBackup(full155)');
 const stale=b.exec('document.body.children.at(-1)');stale.querySelectorAll('input')[0].checked=true;
 b.exec('commit({...state,opening:9999})');
 stale.querySelectorAll('button').find(x=>x.textContent==='選択した取引を復元').onclick();
 assert.equal(b.exec('state.entries.length'),4);assert.equal(b.exec('dataRevision(state)'),206);
 assert.equal(b.exec("state.entries.some(e=>e.id==='not-selected')"),false);
 // Cancel and simulated storage failure keep the existing state and revision.
 b.exec('showMissingEntryBackup(full155)');
 const failed=b.exec('document.body.children.at(-1)');failed.querySelectorAll('input')[0].checked=true;
 const save=failed.querySelectorAll('button').find(x=>x.textContent==='選択した取引を復元');
 b.exec('confirm=()=>false');save.onclick();assert.equal(b.exec('dataRevision(state)'),206);
 b.exec("confirm=()=>true;localStorage.setItem=()=>{throw Error('quota')}");save.onclick();
 assert.equal(b.exec('state.entries.length'),4);assert.equal(b.exec('dataRevision(state)'),206);
 assert.equal(failed.open,true);
 console.log('PASS v155: ordinary backup preview, current ID preservation, independent cash-only recovery, duplicate/link holds, explicit selected rows, original categories/items, per-ID settings, one P increment, replay and stale preview guard');
}

// v162: distinguish purchase channel from settlement, and avoid cross-transaction logo leakage.
{
 const fixture={version:1,opening:10000,dataRevision:300,entries:[
  {id:'cash-platform',date:'2026-12-19',kind:'expense',category:'食料品',memo:'合成購入A',store:'合成店舗',payment:'Uber Eats',amount:2515,items:[{name:'合成商品A',amount:2515,category:'食料品'}]},
  {id:'electronic-platform',date:'2026-12-19',kind:'expense',category:'食料品',memo:'合成購入B',store:'合成店舗',payment:'Uber Eats',amount:600},
  {id:'paypay',date:'2026-12-19',kind:'expense',category:'食料品',memo:'合成購入C',store:'合成店舗',payment:'PayPay',amount:500},
  {id:'direct-cash',date:'2026-12-19',kind:'expense',category:'食料品',memo:'合成購入D',store:'合成店舗',amount:200}
 ],bankAccounts:[],bankEntries:[],orders:[]};
 const b=bootStored141(JSON.stringify(fixture));assert(b.exec('valid(state)'));
 const amountIn=title=>b.exec("statementRange(state,'2026-12-19','2026-12-19').books.find(b=>b.title==="+JSON.stringify(title)+").rows.find(r=>r.kind==='total').values[5]");
 const before=b.exec('JSON.stringify(state)');assert.equal(amountIn('現金出納帳'),'¥200');assert.equal(amountIn('電子決済帳'),'¥3,615');
 b.exec("openEdit(state.entries[0])");assert(!b.cells.get('cashSettlementField').hidden);assert(!b.cells.get('cashSettlement').checked);
 b.cells.get('cashSettlement').checked=true;b.exec('confirm=()=>true');b.cells.get('form').onsubmit({preventDefault(){}});
 const changed=JSON.parse(b.exec('JSON.stringify(state)'));
 assert.equal(changed.entries[0].payment,'Uber Eats');assert.equal(changed.entries[0].cashSettlement,true);
 assert.deepEqual(changed.entries.slice(1),fixture.entries.slice(1));assert.deepEqual(changed.entries[0].items,fixture.entries[0].items);assert.equal(changed.entries[0].store,fixture.entries[0].store);assert.equal(changed.entries[0].amount,2515);
 assert.equal(amountIn('現金出納帳'),'¥2,715');assert.equal(amountIn('電子決済帳'),'¥1,100');
 assert.equal(b.exec("statementRange(state,'2026-12-19','2026-12-19').expense"),3815);
 assert.equal(b.exec("electronicRows(state,'2026-12','Uber Eats').payments"),600);
 assert.equal(b.exec("paymentOf(state.entries[0])"),'Uber Eats');
 assert.equal(b.exec("actualPaymentOf(state.entries[0])"),'');
 assert(b.exec("purchaseHistoryBook(state,'2026-12').rows.some(r=>r.editRef==='entry:cash-platform'||r.values.some(v=>String(v).includes('合成購入A')))"));
 // Reopening another transaction must not carry the checkbox.
 b.exec("openEdit(state.entries[1])");assert(!b.cells.get('cashSettlement').checked);
 b.exec("openEdit(state.entries[2])");assert(b.cells.get('cashSettlementField').hidden);
 b.exec("openEdit(state.entries[0])");assert(b.cells.get('cashSettlement').checked);
 const after=b.exec('JSON.stringify(state)');assert.notEqual(after,before);
 // A real purchase can be reversed by the user without modifying any other row.
 b.cells.get('cashSettlement').checked=false;b.cells.get('form').onsubmit({preventDefault(){}});
 assert.equal(amountIn('現金出納帳'),'¥200');assert.equal(amountIn('電子決済帳'),'¥3,615');
 assert.equal(b.exec('state.entries[0].cashSettlement'),undefined);
 // Individual selection never offers a bulk change option.
 b.exec("editLedgerCellLogo('entry:cash-platform',detailExactSlot({cellId:'i1'}),'合成商品A',logoIdentity('合成店舗'))");
 const dialog=b.exec('document.body.children.at(-1)'),scope=dialog.querySelectorAll('select').find(x=>x['aria-label']==='変更範囲'),logo=dialog.querySelectorAll('select').find(x=>x['aria-label']==='ロゴマーク');
 assert.equal(scope,undefined);logo.value='Amazon';dialog.querySelectorAll('button').find(x=>x.textContent==='保存').onclick();
 assert.equal(b.exec("exactCellLogo(state,'entry:cash-platform','detail:cell:i1')"),'Amazon');
 assert.equal(b.exec("exactCellLogo(state,'entry:electronic-platform','detail:cell:i1')"),undefined);
 assert.equal(b.exec("ledgerLogoDefault(state,logoIdentity('合成店舗'))"),undefined);
 assert.equal(b.exec("detailLogoProjection(state,'expense','食料品','entry:electronic-platform','合成購入B','合成店舗').detailLogo"),undefined);
 assert(b.exec('valid(state)'));assert.equal(b.exec("statementRange(state,'2026-12-19','2026-12-19').expense"),3815);
 console.log('PASS v162: individual settlement edit, mixed same-store payments, preserved purchase channel/items, no amount change, isolated logo selection without bulk options');
}
// v164: repeated product names, same merchant/date and different columns remain independent.
{
 const fixture={version:1,opening:10000,entries:[
  {id:'cell-164-a',date:'2026-12-19',kind:'expense',category:'食料品',memo:'同一品名',store:'マクドナルド北野田駅東口店',amount:300,items:[{name:'同一品名',category:'食料品',amount:100},{name:'同一品名',category:'食料品',amount:200}]},
  {id:'cell-164-b',date:'2026-12-19',kind:'expense',category:'食料品',memo:'同一品名',store:'マクドナルド北野田駅東口店',amount:400,items:[{name:'同一品名',category:'食料品',amount:400}]},
  {id:'cell-164-c',date:'2026-12-19',kind:'expense',category:'趣味',memo:'同一品名',store:'ホビーセンターカトー',amount:500,payment:'PayPay'}
 ]};
 c.fixture164=fixture;
 c.iso164=run(`(()=>{
  let s=fixture164,ref='entry:cell-164-a',rows=ledgerProductRows(s.entries[0],s),a=rows[0],b=rows[1];
  s=withExactCellLogo(s,ref,detailExactSlot(a),'Amazon');
  s=withExactCellLogo(s,ref,detailExactSlot(b),'PayPay');
  s=withExactCellLogo(s,ref,categoryExactSlot(b),'Google Play');
  s=withExactCellLogo(s,ref,accountExactSlot('現金',a),'りそな銀行');
  s=withExactCellText(s,ref,detailExactSlot(a),'この行のみ');
  s=withLogoCaption(s,'Amazon','オンライン',{ref,slot:detailExactSlot(a)},'個別店舗');
  return s
 })()`);
 const book=run("statementRange(iso164,'2026-12-19','2026-12-19').books.find(b=>b.title==='現金出納帳')");
 const r=book.rows.filter(x=>x.editRef?.startsWith('entry:cell-164-'));
 assert.deepEqual(Array.from(r.map(x=>x.detailLogo)),['Amazon','PayPay','マクドナルド']);
 assert.deepEqual(Array.from(r.map(x=>x.accountLogo)),['りそな銀行',undefined,undefined]);
 assert.deepEqual(Array.from(r.map(x=>x.selectedCategoryLogo)),['','Google Play','']);
 assert.equal(r[0].detailText,'（この行のみ）');assert(r[1].detailText.includes('同一品名'));assert(r[2].detailText.includes('同一品名'));
 assert.notEqual(r[0].detailLogoSlot,r[1].detailLogoSlot);assert.notEqual(r[0].accountLogoSlot,r[1].accountLogoSlot);assert.notEqual(r[0].categoryLogoSlot,r[1].categoryLogoSlot);
 assert.equal(run("logoCaptionValue(iso164,'Amazon','オンライン',{ref:'entry:cell-164-a',slot:'detail:cell:i1'})"),'個別店舗');
 assert.equal(run("logoCaptionValue(iso164,'Amazon','オンライン',{ref:'entry:cell-164-a',slot:'detail:cell:i2'})"),'オンライン');
 assert.equal(run("JSON.stringify(iso164.entries)"),run("JSON.stringify(fixture164.entries)"));
 c.renamed164=run("updateProductRow(iso164,'entry:cell-164-a',ledgerProductRows(iso164.entries[0],iso164)[0],{name:'変更品名',category:'食料品',amount:100})");
 const renamed=run("statementRange(renamed164,'2026-12-19','2026-12-19').books.find(b=>b.title==='現金出納帳').rows.filter(x=>x.editRef?.startsWith('entry:cell-164-'))");
 assert.deepEqual(Array.from(renamed.map(x=>x.detailLogo)),['Amazon','PayPay','マクドナルド']);assert(renamed[0].detailText.includes('変更品名'));
 assert.equal(renamed[1].detailText,r[1].detailText);assert.equal(renamed[2].detailText,r[2].detailText);
 assert.equal(run("statementRange(renamed164,'2026-12-19','2026-12-19').expense"),1200);
 assert.equal(run("valid(JSON.parse(JSON.stringify(renamed164)))"),true);
 assert.equal(run("selectedCategoryArtwork(withLedgerLogoDefault(iso164,'category-summary-only:食料品','Amazon'),'entry:cell-164-a','expense','食料品',{cellId:'i1'})"),'');
 assert.equal(run("summaryCategoryLogo(withLedgerLogoDefault(iso164,'category-summary-only:食料品','Amazon'),'食料品')"),'Amazon');
 // New exact logo writes do not propagate through old confirmed-source links.
 c.link164=run("withExactCellLogo(v146learn,'entry:link-e146',detailExactSlot(null),'Amazon')");
 assert.equal(run("exactCellLogo(link164,'bank:link-b146',detailExactSlot(null))"),undefined);
 assert.equal(run("exactCellLogo(link164,'entry:unrelated-e146',detailExactSlot(null))"),undefined);
 // Deleting a preceding item in the full editor keeps the surviving item's original ID.
 console.log('PASS v164: three independent cells, identical products, same store, unrelated refs, caption, rename, totals and old link isolation');
}


// v165: a composite item's derived ID never collides with an already
// materialized sibling (including a prior split), even with identical names.
// Test a fresh start, exact cell edits, re-materialization, and restart.
{
 const fixture={version:1,opening:10000,dataRevision:205,entries:[
  {id:'split-165',date:'2026-12-19',kind:'expense',category:'食料品',memo:'合成',amount:300,items:[
   {name:'同一品名 ／ 同一品名',amount:100,category:'食料品',cellId:'i1'},
   {name:'同一品名',amount:200,category:'食料品',cellId:'i1-p1'}]},
  {id:'other-165',date:'2026-12-19',kind:'expense',category:'食料品',memo:'同一品名',amount:400}
 ]};
 let b=bootStored141(JSON.stringify(fixture));assert(b.exec('valid(state)'));
 const ids=Array.from(b.exec('ledgerProductRows(state.entries[0],state).map(r=>r.cellId)'));
 assert.equal(ids[0],'i1');assert.equal(ids[2],'i1-p1');assert.equal(new Set(ids).size,3);
 assert(b.exec('ledgerProductRows(state.entries[0],state).every(r=>validCellId(r.cellId))'));
 assert.deepEqual(Array.from(b.exec('ledgerProductRows(state.entries[0],state).map(r=>r.cellId)')),ids);
 b.exec(`var r165=ledgerProductRows(state.entries[0],state),ref165='entry:split-165';
  var edit165=withExactCellLogo(state,ref165,detailExactSlot(r165[0]),'Amazon');
  edit165=withExactCellLogo(edit165,ref165,detailExactSlot(r165[1]),'PayPay');
  edit165=withExactCellLogo(edit165,ref165,detailExactSlot(r165[2]),'マクドナルド');
  edit165=withExactCellLogo(edit165,ref165,categoryExactSlot(r165[1]),'Google Play');
  edit165=withExactCellLogo(edit165,ref165,accountExactSlot('現金',r165[2]),'りそな銀行');
  edit165=withExactCellText(edit165,ref165,detailExactSlot(r165[2]),'既存行だけ');
  edit165=withLogoCaption(edit165,'PayPay','',{ref:ref165,slot:detailExactSlot(r165[1])},'分割分だけ');`);
 assert.deepEqual(Array.from(b.exec('r165.map(r=>exactCellLogo(edit165,ref165,detailExactSlot(r)))')),['Amazon','PayPay','マクドナルド']);
 assert.deepEqual(Array.from(b.exec('r165.map(r=>exactCellLogo(edit165,ref165,categoryExactSlot(r)))')), [undefined,'Google Play',undefined]);
 assert.deepEqual(Array.from(b.exec("r165.map(r=>exactCellLogo(edit165,ref165,accountExactSlot('現金',r)))")), [undefined,undefined,'りそな銀行']);
 assert.equal(b.exec("exactCellLogo(edit165,'entry:other-165',detailExactSlot(r165[1]))"),undefined);
 assert.equal(b.exec("exactCellText(edit165,ref165,detailExactSlot(r165[2]))"),'既存行だけ');
 assert.equal(b.exec("logoCaptionValue(edit165,'PayPay','',{ref:ref165,slot:detailExactSlot(r165[1])})"),'分割分だけ');
 // A stale selection with the same row index/name but a different identity
 // is not editable, and materializing the split preserves all remaining IDs.
 assert.equal(b.exec("editableProductSource(edit165,ref165,{...r165[1],cellId:'not-the-row'})"),null);
 b.exec("var material165=updateProductRow(edit165,ref165,r165[1],{name:'同一品名',category:'食料品',amount:40})");
 assert(b.exec('valid(material165)'));
 assert.deepEqual(Array.from(b.exec('ledgerProductRows(material165.entries[0],material165).map(r=>r.cellId)')),ids);
 assert.equal(b.exec('material165.entries[0].items.reduce((n,x)=>n+x.amount,0)'),300);
 const snapshot=b.exec('JSON.stringify(material165)');b=bootStored141(snapshot);
 assert(b.exec('valid(state)'));assert.equal(b.exec('recoveryRequired'),false);
 assert.deepEqual(Array.from(b.exec('ledgerProductRows(state.entries[0],state).map(r=>r.cellId)')),ids);
 assert.deepEqual(Array.from(b.exec("ledgerProductRows(state.entries[0],state).map(r=>exactCellLogo(state,'entry:split-165',detailExactSlot(r)))")),['Amazon','PayPay','マクドナルド']);
 assert.equal(b.exec("exactCellText(state,'entry:split-165',detailExactSlot(ledgerProductRows(state.entries[0],state)[2]))"),'既存行だけ');
 assert.equal(b.exec("logoCaptionValue(state,'PayPay','',{ref:'entry:split-165',slot:detailExactSlot(ledgerProductRows(state.entries[0],state)[1])})"),'分割分だけ');
 assert.equal(b.exec("statementRange(state,'2026-12-19','2026-12-19').expense"),700);
 assert.deepEqual(b.writes,[]);
 // The derived fallback also cannot borrow an explicit ID with the same
 // fallback stem, and 48-character legal base IDs remain legal on expansion.
 const stem=ids[1],long='x'.repeat(48);
 const extra={...fixture,entries:[{...fixture.entries[0],amount:500,items:[
  ...fixture.entries[0].items,{name:'別の品',amount:100,category:'食料品',cellId:stem},
  {name:'別の品 ／ 追加品',amount:100,category:'食料品',cellId:long}
 ]}]};
 b=bootStored141(JSON.stringify(extra));assert(b.exec('valid(state)'));
 const extraIds=Array.from(b.exec('ledgerProductRows(state.entries[0],state).map(r=>r.cellId)'));
 assert.equal(extraIds.length,6);assert.equal(new Set(extraIds).size,6);
 assert.equal(extraIds[3],stem);assert.equal(extraIds[4],long);
 assert(b.exec('ledgerProductRows(state.entries[0],state).every(r=>validCellId(r.cellId))'));
 assert.equal(b.exec("statementRange(state,'2026-12-19','2026-12-19').expense"),500);
 console.log('PASS v165: repeated split ID collision, reserved existing identities, fallback collision, maximum-length identity, isolated logos/captions/text, persisted restart, unchanged totals, stale-row guard');
}

// Full transaction editor: if the formerly conflicting sibling is deleted,
// a custom logo on the retained split cell must not jump to the deleted ID.
{
 const f={version:1,opening:0,dataRevision:205,entries:[
  {id:'editor-165',date:'2026-12-19',kind:'expense',category:'食料品',memo:'合成',amount:300,items:[
   {name:'商品A ／ 商品B',category:'食料品',amount:100,cellId:'i1'},
   {name:'別商品',category:'食料品',amount:200,cellId:'i1-p1'}]}]};
 let b=bootStored141(JSON.stringify(f));
 b.exec("var rows165=ledgerProductRows(state.entries[0],state), split165=rows165[1].cellId; var selected165=withExactCellLogo(state,'entry:editor-165',detailExactSlot(rows165[1]),'PayPay'); selected165=withExactCellLogo(selected165,'entry:editor-165',detailExactSlot(rows165[2]),'Amazon'); selected165=withExactCellText(selected165,'entry:editor-165',detailExactSlot(rows165[1]),'個別補足'); commit(selected165)");
 const split=b.exec('split165');
 b.exec('openEdit(state.entries[0])');
 const domRows=b.cells.get('purchaseRows').children;
 assert.equal(domRows[0].partCellIds['1'],split);
 assert.equal(domRows.length,2);
 domRows.splice(1,1);b.cells.get('amount').value='100';
 b.exec('confirm=()=>true');b.cells.get('form').onsubmit({preventDefault(){}});
 assert.equal(b.exec('state.entries[0].items.length'),1);
 assert.equal(b.exec('state.entries[0].items[0].partCellIds[1]'),split);
 assert.equal(b.exec('state.entries[0].amount'),100);
 assert.equal(b.exec("ledgerProductRows(state.entries[0],state)[1].cellId"),split);
 assert.equal(b.exec("exactCellLogo(state,'entry:editor-165',detailExactSlot(ledgerProductRows(state.entries[0],state)[1]))"),'PayPay');
 assert.equal(b.exec("exactCellText(state,'entry:editor-165',detailExactSlot(ledgerProductRows(state.entries[0],state)[1]))"),'個別補足');
 b=bootStored141(b.exec('JSON.stringify(state)'));
 assert.equal(b.exec('ledgerProductRows(state.entries[0],state)[1].cellId'),split);
 assert.equal(b.exec("exactCellLogo(state,'entry:editor-165',detailExactSlot(ledgerProductRows(state.entries[0],state)[1]))"),'PayPay');
 assert(!b.exec('recoveryRequired'));assert.deepEqual(b.writes,[]);
 for(const bad of ['"x"','[]','{"0":"valid"}','{"1":"INVALID"}','{"1":"abc","2":"abc"}']){
  assert(!b.exec('validPartCellIds('+bad+')'));
 }
 console.log('PASS v165: full editor deletion, alternate split ID retained across save/restart, original sibling logo not inherited, invalid optional-map rejection');
}
