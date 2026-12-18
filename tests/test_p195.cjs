const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
class Element{
 constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.value='';this.checked=false;this.style={};this.dataset={};this.hidden=false;this._text='';this.classes=new Set();this.classList={add:x=>this.classes.add(x),remove:x=>this.classes.delete(x),contains:x=>this.classes.has(x),toggle:(x,f)=>f?this.classes.add(x):this.classes.delete(x)}}
 append(...x){this.children.push(...x)} appendChild(x){this.append(x);return x} prepend(...x){this.children.unshift(...x)} replaceChildren(...x){this.children=x;this._text=''} set textContent(v){this._text=String(v);this.children=[]}get textContent(){return this._text+this.children.map(x=>typeof x==='string'?x:x?.textContent??'').join('')} get options(){return this.children} get lastChild(){return this.children.at(-1)}
 setAttribute(k,v){this[k]=v} addEventListener(){} removeEventListener(){} remove(){} showModal(){this.open=true} close(){this.open=false} focus(){} scrollIntoView(){} querySelectorAll(sel){const out=[];const [tag,attr,val]=(sel.match(/^(\w+)(?:\[(\w+)=(\w+)\])?$/)||[]).slice(1);for(const n of this.children){if(!(n instanceof Element))continue;if((!tag||n.tagName===tag.toUpperCase())&&(!attr||n[attr]===val))out.push(n);out.push(...n.querySelectorAll(sel))}return out} querySelector(s){return this.querySelectorAll(s)[0]||null}
}
const html=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/index.html'),'utf8'),script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const old={version:1,opening:10000,entries:[{id:'x',kind:'expense',date:'2026-12-03',category:'日用品',memo:'用品',amount:100}],bankAccounts:[{id:'a',name:'テスト口座',opening:15000}],bankEntries:[{id:'b',accountId:'a',date:'2026-12-03',kind:'expense',category:'その他',memo:'テスト',amount:1000,documentEvidence:[{source:'passbook',date:'2026-12-03',kind:'expense',amount:1000,memo:'テスト'}]}],categoryMemory:[{kind:'expense',key:'用品',category:'日用品'}],orders:[],supportPlans:[]};
const nodes=new Map(),store=new Map([['neko_money_master_v1',JSON.stringify(old)]]),doc={body:new Element('body'),createElement:t=>new Element(t),createTextNode:s=>String(s),getElementById(id){if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id)},addEventListener(){}};
const c=vm.createContext({console,Blob,document:doc,window:{},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},alert:console.log,confirm:()=>true,prompt:()=>null,crypto:require('node:crypto').webcrypto,LedgerPayPay:require('../app/src/main/assets/ledger-paypay.js'),LedgerData:require('../app/src/main/assets/ledger-data.js')});
const run=s=>vm.runInContext(s,c);run(script);assert.equal(run('recoveryRequired'),false);assert.equal(run('valid(state)'),true);
for(const tab of ['home','ledger','summary','bank','accounts','paidy','capture','data','settings'])run('switchTab('+JSON.stringify(tab)+')');
assert.equal(run('Object.keys(tabs).length'),9);assert.equal(run('KEY'),'neko_money_master_v1');assert.equal(run('cashBalance()'),9900);assert.equal(run('dataP(state)'),'P194');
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
assert(!/OCR|ML Kit|画像取り込み/.test(html));assert.match(html,/id="reconcileService"/);assert.match(html,/銀行からの問い合わせ回答待ち/);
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
assert.match(html,/Ver\.1\.0\.15/);
console.log('PASS: startup, old data, 9 tabs, 4 delta types, no duplicate, invalid input rejection, order supplement, existing evidence preserved, delta-only version increments, backup restore and fresh-install migration');

for(const [key,label] of [['official','公式明細（CSV・履歴）'],['resona','りそな銀行（自己管理）'],['japanpost','ゆうちょ銀行（社協管理）'],['paidy','Paidy（後払い）'],['paypay','PayPay（生計費）']]){assert(html.includes('<option value="'+key+'">'+label+'</option>'));nodes.get('reconcileService').value=key;nodes.get('reconcileService').onchange();assert.match(nodes.get('reconcileStatus').textContent,key==='official'?/差分/:/未接続/)}
assert.equal(run('dataP(state)'),'P194');
console.log('PASS: five service options, selection status, unchanged data version');
const ppRow={id:'a'.repeat(64),date:'2026-12-04',time:'10:15:00',type:'支払い',out:800,inc:0,merchant:'テスト店舗',method:'PayPay残高',balanceIn:0,pointsIn:0,balanceOut:800,pointsOut:0};
c.ppPacket={schema:'neko-money-delta-v1',batchId:'ui-paypay',rows:[{id:ppRow.id,type:'paypay',record:ppRow}]};
run("switchTab('data');showDelta(JSON.stringify(ppPacket))");
assert.match(nodes.get('deltaPreview').textContent,/PayPay/);
nodes.get('deltaPreview').querySelectorAll('button').find(x=>x.textContent==='確認した明細を登録').onclick();
assert.equal(run('state.paypayTransactions.length'),1);assert.equal(run('dataP(state)'),'P195');
assert.equal(run('cashBalance()'),9900);
nodes.get('month').value='2026-12';run("switchTab('paidy')");
assert.match(nodes.get('paidy').textContent,/PayPay（生計費）公式明細/);assert.match(nodes.get('paidy').textContent,/テスト店舗/);
console.log('PASS: PayPay normalized delta import, reference display, unchanged cash balance');
// Existing official records are now projected into all accounting views, not copied into cash.
assert.equal(run("accounting(state,'2026-12').totals.expense.get('PayPay（生計費）')"),800);
assert.equal(run("accounting(state,'2026').totals.expense.get('PayPay（生計費）')"),800);
assert.equal(run("accounting(state,'2026-11').totals.expense.get('PayPay（生計費）')"),undefined);
assert.match(nodes.get('paidy').textContent,/支払合計（注文除外）.*800/);
run("accountingMonth='2026-12';switchTab('accounts')");
assert.match(nodes.get('accounts').textContent,/PayPay（生計費）/);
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
