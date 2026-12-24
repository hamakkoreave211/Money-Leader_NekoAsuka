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
// Synthetic data only: never include a customer's actual account, salary or evidence.
const assertSame=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
function make(ref,corrected,cellId='i0',batch='correction') {
 const target=JSON.parse(run('JSON.stringify(ledgerSource(state,'+JSON.stringify(ref)+'))'));
 const overrides=JSON.parse(run('JSON.stringify(correctionOverrides(state,'+JSON.stringify(ref)+'))'));
 return {schema:'neko-money-delta-v1',batchId:batch,rows:[{id:'correction-1',type:'transaction-correction',targetRef:ref,expected:target,expectedOverrides:overrides,cellId,corrected}]};
}
const bank={id:'bank-income',accountId:'a',date:'2026-12-04',kind:'income',category:'その他',bankImportUnclassified:true,memo:'原本のテスト摘要',amount:4567,passbookBalance:18567,documentEvidence:[{source:'bankApp',date:'2026-12-04',kind:'income',amount:4567,memo:'原本のテスト摘要',balance:18567}]};
const cash={id:'cash-pay',date:'2026-12-05',kind:'expense',category:'その他',memo:'テスト購入',amount:500};
const product={id:'product-pay',date:'2026-12-06',kind:'expense',category:'その他',memo:'テスト複数商品',amount:800,items:[{name:'商品A',amount:300,category:'その他',cellId:'product-a'},{name:'商品B',amount:500,category:'その他',cellId:'product-b'}]};
const pp={id:'a'.repeat(64),date:'2026-12-07',time:'10:15:00',type:'支払い',out:200,inc:0,merchant:'テスト店',method:'PayPay残高',balanceIn:0,pointsIn:0,balanceOut:200,pointsOut:0};
c.fixture={...old,entries:[...old.entries,cash,product],bankEntries:[...old.bankEntries,bank],paypayTransactions:[pp],dataRevision:206};
run('commit(fixture,true)');
const before=JSON.parse(run('JSON.stringify(state)')),balance=run('cashBalance()'),asset=run('assetBalance()');
const packet=make('bank:bank-income',{category:'給与',detail:'テスト株式会社'});
c.packet=packet;
assert.throws(()=>c.LedgerData.prepare(before,packet),/手動/);
run("switchTab('data');showDelta(JSON.stringify(packet))");
assert.match(nodes.get('deltaPreview').textContent,/訂正前：その他[\s\S]*原本のテスト摘要/);
assert.match(nodes.get('deltaPreview').textContent,/訂正後：給与.*テスト株式会社/);
assertSame(JSON.parse(run('JSON.stringify(state)')),before);
nodes.get('deltaPreview').querySelectorAll('button').find(x=>x.textContent==='確認した明細を登録').onclick();
assert.equal(run('dataP(state)'),'P207');
const saved=JSON.parse(run('JSON.stringify(state)')),modified=saved.bankEntries.find(x=>x.id===bank.id);
const expected={...bank,category:'給与'};delete expected.bankImportUnclassified;
assertSame(modified,expected);
assertSame(saved.entries,before.entries);assertSame(saved.bankEntries[0],before.bankEntries[0]);assertSame(saved.paypayTransactions,before.paypayTransactions);
assert.equal(run('cashBalance()'),balance);assert.equal(run('assetBalance()'),asset);
assert.equal(run("accounting(state,'2026-12').totals.income.get('給与')"),4567);
assert.equal(run("exactCellText(state,'bank:bank-income','detail:cell:i0')"),'テスト株式会社');
run("bankSelected='a';bankMonth='2026-12';renderBank()");assert.match(nodes.get('bank').textContent,/テスト株式会社/);
c.past=JSON.stringify(packet);run('showDelta(past)');assert.match(nodes.get('deltaPreview').textContent,/反映済み/);
assert.equal(run('dataP(state)'),'P207');
const check=(p,pattern)=>{c.probe=p;assert.throws(()=>run('LedgerData.prepare(state,probe,manualTransactionCorrection)'),pattern)};
check({...packet,batchId:'stale'},/一致しません/);
const makeBad=changes=>{const p=make('bank:bank-income',{detail:'改訂'},'i0','bad');Object.assign(p.rows[0],changes);return p};
check(makeBad({corrected:{amount:3}}),/形式/);
check(makeBad({corrected:{category:'現金振替'}}),/通常/);
check(makeBad({targetRef:'bank:unknown'}),/一致/);
check(makeBad({expectedOverrides:[]}),/一致/);
check(makeBad({cellId:'other'}),/照合|対象|分割/);
const mixed=make('bank:bank-income',{detail:'再編集'},'i0','mixed');mixed.rows.push({id:'add',type:'cash',date:'2026-12-03',kind:'expense',category:'その他',memo:'新規',amount:999});check(mixed,/訂正専用/);
const duplicate=make('bank:bank-income',{detail:'再編集'},'i0','dup');duplicate.rows.push({...duplicate.rows[0],id:'second'});check(duplicate,/1件/);
assertSame(JSON.parse(run('JSON.stringify(state)')),saved);
function apply(packet){
 c.probe=packet;
 assert.equal(run('(plan=LedgerData.prepare(state,probe,manualTransactionCorrection)).changes'),1);
 assert.equal(run('commit(plan.next,false,true,plan.correctionOnly)'),true);
}
run('var plan');
apply(make('entry:cash-pay',{category:'日用品',detail:'文房具'},'i0','cash'));
assert.equal(run("ledgerSource(state,'entry:cash-pay').category"),'日用品');
assert.equal(run("exactCellText(state,'entry:cash-pay','detail:cell:i0')"),'文房具');
apply(make('entry:product-pay',{category:'日用品',detail:'商品Aの訂正'},'product-a','product'));
assert.equal(run("ledgerSource(state,'entry:product-pay').items[0].category"),'日用品');
assertSame(JSON.parse(run("JSON.stringify(ledgerSource(state,'entry:product-pay').items[1])")),product.items[1]);
assert.equal(run("exactCellText(state,'entry:product-pay','detail:cell:product-a')"),'商品Aの訂正');
assert.equal(run("exactCellText(state,'entry:product-pay','detail:cell:product-b')"),undefined);
apply(make('paypay:'+pp.id,{category:'日用品',detail:'テストPayPay購入'},'i0','paypay'));
const final=JSON.parse(run('JSON.stringify(state)')),ppFinal=final.paypayTransactions[0],review=ppFinal.review;delete ppFinal.review;
assertSame(ppFinal,pp);assert.equal(review.category,'日用品');
assert.equal(run('cashBalance()'),balance);assert.equal(run('assetBalance()'),asset);assert.equal(run('valid(state)'),true);
const exactSaved=store.get('neko_money_master_v1');
run('state=JSON.parse(localStorage.getItem(KEY));render()');assert.equal(run('dataP(state)'),'P210');assert.equal(store.get('neko_money_master_v1'),exactSaved);
console.log('PASS: manual correction preview, guarded target snapshot, bank evidence+balance, cash and product cells, PayPay, replay, invalid fields, and restart');
