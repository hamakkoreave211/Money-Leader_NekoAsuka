const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
class Element{
 constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.value='';this.checked=false;this.style={};this.dataset={};this.hidden=false;this._text='';this.classes=new Set();this.classList={add:x=>this.classes.add(x),remove:x=>this.classes.delete(x),contains:x=>this.classes.has(x),toggle:(x,f)=>f?this.classes.add(x):this.classes.delete(x)}}
 append(...x){this.children.push(...x)} appendChild(x){this.append(x);return x} prepend(...x){this.children.unshift(...x)} replaceChildren(...x){this.children=x;this._text=''} set textContent(v){this._text=String(v);this.children=[]}get textContent(){return this._text+this.children.map(x=>typeof x==='string'?x:x?.textContent??'').join('')} get options(){return this.children} get lastChild(){return this.children.at(-1)}
 setAttribute(k,v){this[k]=v} addEventListener(){} removeEventListener(){} remove(){} showModal(){this.open=true} close(){this.open=false} focus(){} scrollIntoView(){} querySelectorAll(sel){const out=[];const [tag,attr,val]=(sel.match(/^(\w+)(?:\[(\w+)=(\w+)\])?$/)||[]).slice(1);for(const n of this.children){if(!(n instanceof Element))continue;if((!tag||n.tagName===tag.toUpperCase())&&(!attr||n[attr]===val))out.push(n);out.push(...n.querySelectorAll(sel))}return out} querySelector(s){return this.querySelectorAll(s)[0]||null}
}

function runtime(assets){
const html=fs.readFileSync(path.join(assets,'index.html'),'utf8'),script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const old={version:1,opening:10000,entries:[{id:'x',kind:'expense',date:'2026-12-03',category:'日用品',memo:'用品',amount:100}],bankAccounts:[{id:'a',name:'テスト口座',opening:15000}],bankEntries:[{id:'b',accountId:'a',date:'2026-12-03',kind:'expense',category:'その他',memo:'テスト',amount:1000,documentEvidence:[{source:'passbook',date:'2026-12-03',kind:'expense',amount:1000,memo:'テスト'}]}],categoryMemory:[{kind:'expense',key:'用品',category:'日用品'}],orders:[],supportPlans:[]};
const nodes=new Map(),store=new Map([['neko_money_master_v1',JSON.stringify(old)]]),doc={body:new Element('body'),createElement:t=>new Element(t),createTextNode:s=>String(s),getElementById(id){if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id)},addEventListener(){}};
const c=vm.createContext({console,Blob,document:doc,window:{},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},alert:console.log,confirm:()=>true,prompt:()=>null,crypto:require('node:crypto').webcrypto,LedgerPayPay:require(path.join(assets,'ledger-paypay.js')),LedgerData:require(path.join(assets,'ledger-data.js')),LedgerNotifications:require(path.join(assets,'ledger-notifications.js')),LedgerOfficialTransaction:require(path.join(assets,'ledger-official-transaction.js'))});
const run=s=>vm.runInContext(s,c);run(script);assert.equal(run('recoveryRequired'),false);assert.equal(run('valid(state)'),true);
return {run,c};
}

const {performance}=require('node:perf_hooks'),assets=path.resolve(__dirname,'../app/src/main/assets'),P=require(path.join(assets,'ledger-paypay.js'));
const hash=i=>i.toString(16).padStart(64,'0'),date=i=>'2026-'+String(i%12+1).padStart(2,'0')+'-'+String(i%27+1).padStart(2,'0');
const entries=Array.from({length:5000},(_,i)=>({id:'cash'+i,date:date(i),kind:i%11===0?'income':'expense',category:i%11===0?'給与':'食料品',memo:i%11===0?'PayPay返金':'商品',amount:100+i%997,...(i%3===0?{payment:'PayPay'}:{})}));
const bankAccounts=[{id:'a',name:'りそな銀行',opening:100000}],bankEntries=Array.from({length:300},(_,i)=>({id:'bank'+i,accountId:'a',date:date(i),kind:'expense',category:'その他',memo:i%2===0?'PayPayチャージ':'商品',amount:100+i%997}));
const paypayTransactions=Array.from({length:2000},(_,i)=>{const type=i%7===0?'チャージ':i%11===0?'返金':'支払い',out=type==='支払い'?100+i%997:0,inc=out?0:100+i%997;return {id:hash(i+1),date:date(i),time:'12:00:00',type,out,inc,balanceIn:inc,pointsIn:0,balanceOut:out,pointsOut:0,merchant:'商品店',method:type==='チャージ'?'りそな銀行':'PayPay残高'}});
const fixture={version:1,opening:100000,entries,bankAccounts,bankEntries,paypayTransactions};
assert(P.valid(paypayTransactions));
const candidate=P.candidateIndex(fixture);
for(const r of paypayTransactions)assert.deepEqual(candidate(r),P.candidates(fixture,r));
const median=f=>{const times=[];for(let i=0;i<3;i++){const start=performance.now();f();times.push(performance.now()-start)}return times.sort((a,b)=>a-b)[1]};
let legacyCount=0,indexedCount=0;
const legacyMs=median(()=>{legacyCount=0;for(const r of paypayTransactions)legacyCount+=P.candidates(fixture,r).length});
const indexedMs=median(()=>{const lookup=P.candidateIndex(fixture);indexedCount=0;for(const r of paypayTransactions)indexedCount+=lookup(r).length});
assert.equal(legacyCount,indexedCount);
const a=runtime(assets);a.c.fixture=fixture;
assert(a.run('valid(fixture)'));
const expr="JSON.stringify(statementRange(fixture,'2026-01','2026-12'))";
const before=JSON.stringify(fixture),result=a.run(expr),newMs=median(()=>a.run(expr));
assert.equal(JSON.stringify(fixture),before);
const R=require(path.join(assets,'ledger-projection-audit.js'));assert.deepEqual(R.inspectCompact(JSON.parse(result)).failures,[]);
if(process.env.BASELINE_ASSETS){const base=runtime(path.resolve(process.env.BASELINE_ASSETS));base.c.fixture=fixture;assert.equal(base.run(expr),result,'projection changed');base.run(expr);a.run(expr);const oldTimes=[],newTimes=[],measure=(r,ts)=>{const start=performance.now();r.run(expr);ts.push(performance.now()-start)};for(let i=0;i<5;i++){if(i%2){measure(base,oldTimes);measure(a,newTimes)}else{measure(a,newTimes);measure(base,oldTimes)}}const middle=ts=>ts.sort((a,b)=>a-b)[2];console.log('12-month report (synthetic, alternating warmed runs, ms): before '+middle(oldTimes).toFixed(1)+' / after '+middle(newTimes).toFixed(1)+'; exact JSON match')}
a.run("fixture.entries[0].amount+=1");assert.notEqual(a.run(expr),result,'stale result after edit');a.run("fixture.entries[0].amount-=1");assert.equal(a.run(expr),result,'stale result after restore');
assert.equal(a.run("ledgerReadScope"),null);assert.throws(()=>a.run("withLedgerReadScope(()=>{throw Error('test')})"));assert.equal(a.run("ledgerReadScope"),null);
console.log('PayPay candidate search (synthetic, ms): before '+legacyMs.toFixed(1)+' / after '+indexedMs.toFixed(1)+'; '+legacyCount+' equal matches');
console.log('PASS: 5000 cash, 300 bank, 2000 PayPay transactions, valid fixture, no state mutation, exact candidates, fresh projection and exception cleanup');
// Batched layout: all reads in a frame occur before any width writes; removed
// nodes are ignored; the original formula is applied again after fonts settle.
const frames=[],readyCallbacks=[],events=[];
a.c.requestAnimationFrame=f=>{frames.push(f)};
a.c.document.fonts={ready:{then:f=>{readyCallbacks.push(f)}}};
const items=Array.from({length:1000},(_,i)=>{
 const badge={isConnected:i!==999,get clientWidth(){events.push('read');return 125}};
 let transform='';const caption={get offsetWidth(){events.push('read');return 75},style:{get transform(){return transform},set transform(v){events.push('write');transform=v}}};return {badge,caption};
});
a.c.fitItems=items;a.run('for(const {badge,caption} of fitItems)queueBadgeFit(badge,caption)');
assert.equal(frames.length,1);assert.equal(readyCallbacks.length,1);frames.shift()();
assert.equal(events.filter(x=>x==='read').length,1998);assert.equal(events.filter(x=>x==='write').length,999);
assert.equal(events.indexOf('write'),1998);assert.equal(items[0].caption.style.transform,'scaleX('+Math.min(2.15,(125-9)/75)+')');assert.equal(items.at(-1).caption.style.transform,'');
events.length=0;readyCallbacks.shift()();assert.equal(frames.length,1);frames.shift()();assert.equal(events.indexOf('write'),1998);
assert.equal(a.run('badgeFitQueue.size+badgeFontQueue.size'),0);
assert.equal(a.run("withLedgerReadScope(()=>merchantParts('KATO')===merchantParts('KATO'))"),true);
assert.equal(a.run('ledgerReadScope'),null);
assert.equal(a.run("withLedgerReadScope(()=>{for(let i=0;i<600;i++)merchantParts('店舗'+i);return ledgerReadScope.merchants.size})"),512);
const flows=a.run("JSON.stringify(Array.from({length:12},(_,i)=>{const m='2026-'+String(i+1).padStart(2,'0'),x=accounting(fixture,m),y=accounting(fixture,m,true);const f=a=>[a.flowRows,[...a.totals.income],[...a.totals.expense],[...a.pp.held]];return JSON.stringify(f(x))===JSON.stringify(f(y))}))");
assert(JSON.parse(flows).every(Boolean),'full and flow-only projection differs');
console.log('PASS: 1000 badge measurements batched into one frame/one fonts callback, exact original scaling, disconnected node cleanup, bounded merchant memoization, identical full/flow-only totals across 12 months');
