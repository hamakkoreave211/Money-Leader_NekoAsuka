const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
class Element{
 constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.value='';this.checked=false;this.style={};this.dataset={};this.hidden=false;this._text='';this.classes=new Set();this.classList={add:x=>this.classes.add(x),remove:x=>this.classes.delete(x),contains:x=>this.classes.has(x),toggle:(x,f)=>f?this.classes.add(x):this.classes.delete(x)}}
 append(...x){this.children.push(...x)} appendChild(x){this.append(x);return x} prepend(...x){this.children.unshift(...x)} replaceChildren(...x){this.children=x;this._text=''} set textContent(v){this._text=String(v);this.children=[]}get textContent(){return this._text+this.children.map(x=>typeof x==='string'?x:x?.textContent??'').join('')} get options(){return this.children} get lastChild(){return this.children.at(-1)}
 setAttribute(k,v){this[k]=v} addEventListener(){} removeEventListener(){} remove(){} showModal(){this.open=true} close(){this.open=false} focus(){} scrollIntoView(){} querySelectorAll(sel){const out=[];const [tag,attr,val]=(sel.match(/^(\w+)(?:\[(\w+)=(\w+)\])?$/)||[]).slice(1);for(const n of this.children){if(!(n instanceof Element))continue;if((!tag||n.tagName===tag.toUpperCase())&&(!attr||n[attr]===val))out.push(n);out.push(...n.querySelectorAll(sel))}return out} querySelector(s){return this.querySelectorAll(s)[0]||null}
}
const html=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/index.html'),'utf8'),script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const old={version:1,opening:10000,entries:[{id:'x',kind:'expense',date:'2026-12-03',category:'日用品',memo:'用品',amount:100}],bankAccounts:[{id:'a',name:'テスト口座',opening:15000}],bankEntries:[{id:'b',accountId:'a',date:'2026-12-03',kind:'expense',category:'その他',memo:'テスト',amount:1000,documentEvidence:[{source:'passbook',date:'2026-12-03',kind:'expense',amount:1000,memo:'テスト'}]}],categoryMemory:[{kind:'expense',key:'用品',category:'日用品'}],categoryRules:[{kind:'expense',match:'起動検証専用の品目',category:'日用品'}],orders:[],supportPlans:[]};
const nodes=new Map(),store=new Map([['neko_money_master_v1',JSON.stringify(old)]]),doc={body:new Element('body'),createElement:t=>new Element(t),createTextNode:s=>String(s),getElementById(id){if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id)},addEventListener(){}};
const c=vm.createContext({console,Blob,document:doc,window:{},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},alert:console.log,confirm:()=>true,prompt:()=>null,crypto:require('node:crypto').webcrypto,LedgerPayPay:require('../app/src/main/assets/ledger-paypay.js'),LedgerData:require('../app/src/main/assets/ledger-data.js'),LedgerNotifications:require('../app/src/main/assets/ledger-notifications.js'),LedgerExportImport:require('../app/src/main/assets/ledger-export-import.js'),LedgerBankImport:require('../app/src/main/assets/ledger-bank-import.js'),LedgerAutoDelta:require('../app/src/main/assets/ledger-auto-delta.js'),LedgerOfficialTransaction:require('../app/src/main/assets/ledger-official-transaction.js')});
const run=s=>vm.runInContext(s,c);run(script);assert.equal(run('recoveryRequired'),false);assert.equal(run('valid(state)'),true);
// Synthetic archived records exercise the real projection, persistence and Cash Management functions.
const fixture={version:1,opening:1000,entries:[{id:'spend',date:'2026-12-04',kind:'expense',category:'食料品',memo:'食品',amount:200}],
 bankAccounts:[{id:'r',name:'りそな銀行',opening:10000,manager:'自己管理'},
 {id:'y',name:'ゆうちょ銀行',opening:20000,manager:'社協管理'},
 {id:'ys',name:'ゆうちょ銀行（自己管理）',opening:100,manager:'自己管理'}],
 bankEntries:[{id:'old-receipt',accountId:'y',date:'2026-12-02',kind:'expense',category:'現金振替',memo:'受取原本',amount:500,
 documentEvidence:[{source:'passbook',date:'2026-12-02',kind:'expense',amount:500,memo:'保管済み原本',balance:19500}]},
 {id:'old-income',accountId:'ys',date:'2026-12-02',kind:'income',category:'給与',memo:'過去の証拠',amount:123}],
 orders:[],supportPlans:[],dataRevision:203};
c.fixture=fixture;
assert.equal(run('commit(fixture,true)'),true);
const saved=run('JSON.stringify(state)'),revision=run('dataRevision(state)');
assert.deepEqual(JSON.parse(run('JSON.stringify(activeBankAccounts(state).map(a=>a.id))')),['r']);
for(const name of ['ゆうちょ','ゆうちょ銀行','郵貯銀行','ＪＰ ＢＡＮＫ']){
 c.name=name;assert.equal(run('archivedBank({name,manager:"自己管理"})'),true);
}
assert.equal(run('cashBalance(state,null,null,"2026-12-31")'),1300);
assert.equal(run('legacySocialReceipts(state).length'),1);
assert.equal(run('assetBalance(state)'),11300);
assert.equal(run('JSON.stringify(statementRange(state,"2026-12","2026-12")).includes("過去の証拠")'),false);
run('switchTab("bank");renderBank();switchTab("cashManagement");renderCashManagement()');
assert.equal(nodes.get('bank').textContent.includes('ゆうちょ'),false);
assert(nodes.get('cashManagement').textContent.includes('社協生活費の受取'));
assert.equal(run('JSON.stringify(state)'),saved);
assert.equal(run('dataRevision(state)'),revision);
assert.equal(run('categoryLogoChoices().includes("ゆうちょ銀行")'),false);
// Old logo identity remains valid for backup/restore and historical evidence.
assert.equal(run('logoNames.includes("ゆうちょ銀行")'),true);
assert.equal(run('Object.hasOwn(statementSources,"yucho")'),false);
assert.throws(()=>run('previewBankStatement([{source:"yucho",rows:[]}])'),/対象外/);
assert.equal(run('commit({...state,bankEntries:state.bankEntries.filter(e=>e.id!=="old-receipt")})'),false);
assert.equal(run('JSON.stringify(state)'),saved);
const archive=run('archiveSignature(state)');
// Entering an already represented social receipt must not count the legacy movement twice.
assert.equal(run(`commit({...state,entries:[...state.entries,{id:'manual-receipt',date:'2026-12-02',kind:'income',category:SOCIAL_RECEIPT,memo:'社協から生活費を受領',amount:500}]})`),true);
assert.equal(run('cashBalance(state,null,null,"2026-12-31")'),1300);
assert.equal(run('legacySocialReceipts(state).length'),0);
// A genuinely new cash receipt is counted exactly once without a bank counterpart.
assert.equal(run(`commit({...state,entries:[...state.entries,{id:'new-receipt',date:'2026-12-05',kind:'income',category:SOCIAL_RECEIPT,memo:'社協から生活費を受領',amount:600}]})`),true);
assert.equal(run('cashBalance(state,null,null,"2026-12-31")'),1900);
assert.equal(run('dataRevision(state)'),revision);
assert.equal(run('archiveSignature(state)'),archive);
assert.deepEqual(JSON.parse(run('JSON.stringify(state.bankAccounts)')),fixture.bankAccounts);
assert.deepEqual(JSON.parse(run('JSON.stringify(state.bankEntries)')),fixture.bankEntries);
// Reload the exact saved backup in a fresh VM: archives and evidence must survive startup.
const persisted=new Map(store),beforeReload=JSON.stringify([...persisted]);
const reloadNodes=new Map(),reloadDoc={body:new Element('body'),createElement:t=>new Element(t),createTextNode:s=>String(s),getElementById(id){if(!reloadNodes.has(id))reloadNodes.set(id,new Element());return reloadNodes.get(id)},addEventListener(){}};
const reloaded=vm.createContext({console,Blob,document:reloadDoc,window:{},localStorage:{getItem:k=>persisted.get(k)||null,setItem:(k,v)=>persisted.set(k,v)},alert:()=>{},confirm:()=>false,prompt:()=>null,crypto:require('node:crypto').webcrypto,LedgerPayPay:c.LedgerPayPay,LedgerData:c.LedgerData,LedgerNotifications:c.LedgerNotifications,LedgerExportImport:c.LedgerExportImport,LedgerBankImport:c.LedgerBankImport,LedgerAutoDelta:c.LedgerAutoDelta,LedgerOfficialTransaction:c.LedgerOfficialTransaction});
vm.runInContext(script,reloaded);
assert.equal(vm.runInContext('recoveryRequired',reloaded),false);
assert.equal(vm.runInContext('archiveSignature(state)',reloaded),archive);
assert.equal(vm.runInContext('cashBalance(state,null,null,"2026-12-31")',reloaded),1900);
assert.equal(vm.runInContext('dataRevision(state)',reloaded),revision);
assert.equal(JSON.stringify([...persisted]),beforeReload);
const sync=require('../app/src/main/assets/ledger-official-sync.js');
assert.throws(()=>sync.normalize({provider:'yucho'}));
const java=fs.readFileSync(path.join(__dirname,'../app/src/main/java/jp/neko/moneyocr/LedgerActivity.java'),'utf8');
assert(!/case "yucho":/.test(java));
console.log('PASS v167: retired bank invisible in active UI, immutable archive and evidence, old logo compatibility, blocked import, cash receipt counted once, unchanged P revision');
