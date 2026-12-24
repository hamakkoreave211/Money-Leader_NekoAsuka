const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
class Element{
 constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.value='';this.checked=false;this.style={};this.dataset={};this.hidden=false;this._text='';this.classes=new Set();this.classList={add:x=>this.classes.add(x),remove:x=>this.classes.delete(x),contains:x=>this.classes.has(x),toggle:(x,f)=>f?this.classes.add(x):this.classes.delete(x)}}
 append(...x){this.children.push(...x)} appendChild(x){this.append(x);return x} prepend(...x){this.children.unshift(...x)} replaceChildren(...x){this.children=x;this._text=''} set textContent(v){this._text=String(v);this.children=[]}get textContent(){return this._text+this.children.map(x=>typeof x==='string'?x:x?.textContent??'').join('')} get options(){return this.children} get lastChild(){return this.children.at(-1)}
 setAttribute(k,v){this[k]=v} addEventListener(){} removeEventListener(){} remove(){} showModal(){this.open=true} close(){this.open=false} focus(){} scrollIntoView(){} querySelectorAll(sel){const out=[];const [tag,attr,val]=(sel.match(/^(\w+)(?:\[(\w+)=(\w+)\])?$/)||[]).slice(1);for(const n of this.children){if(!(n instanceof Element))continue;if((!tag||n.tagName===tag.toUpperCase())&&(!attr||n[attr]===val))out.push(n);out.push(...n.querySelectorAll(sel))}return out} querySelector(s){return this.querySelectorAll(s)[0]||null}
}
const html=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/index.html'),'utf8'),script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const old={version:1,opening:10000,entries:[{id:'x',kind:'expense',date:'2026-12-03',category:'日用品',memo:'用品',amount:100}],bankAccounts:[{id:'a',name:'テスト口座',opening:15000}],bankEntries:[{id:'b',accountId:'a',date:'2026-12-03',kind:'expense',category:'その他',memo:'テスト',amount:1000,documentEvidence:[{source:'passbook',date:'2026-12-03',kind:'expense',amount:1000,memo:'テスト'}]}],categoryMemory:[{kind:'expense',key:'用品',category:'日用品'}],categoryRules:[{kind:'expense',match:'起動検証専用の品目',category:'日用品'}],orders:[],supportPlans:[]};

// v141: cold restart with an existing rule, non-default revision and already populated storage.
function bootStored141(raw){
 const cells=new Map(),persist=new Map([['neko_money_master_v1',raw]]),writes=[];
 const document={body:new Element('body'),createElement:t=>new Element(t),createTextNode:s=>String(s),getElementById(id){if(!cells.has(id))cells.set(id,new Element());return cells.get(id)},addEventListener(){}};
 const context=vm.createContext({console,Blob,document,window:{},localStorage:{getItem:k=>persist.get(k)||null,setItem:(k,v)=>{writes.push(k);persist.set(k,v)}},alert:()=>{},confirm:()=>false,prompt:()=>null,crypto:require('node:crypto').webcrypto,LedgerPayPay:require('../app/src/main/assets/ledger-paypay.js'),LedgerData:require('../app/src/main/assets/ledger-data.js'),LedgerNotifications:require('../app/src/main/assets/ledger-notifications.js'),LedgerOfficialTransaction:require('../app/src/main/assets/ledger-official-transaction.js')});
 context.LedgerAutoDelta=require('../app/src/main/assets/ledger-auto-delta.js');context.LedgerExportImport=require('../app/src/main/assets/ledger-export-import.js');const exec=code=>vm.runInContext(code,context);exec(script);return {cells,persist,writes,exec,context};
}
(async()=>{
 const proof={id:'synthetic-split',date:'2026-12-03',kind:'expense',category:'食料品',memo:'品物A ／ 品物B',store:'試験店舗',amount:753,items:[{name:'品物A',amount:403,category:'食料品'},{name:'品物B',amount:350,category:'日用品'}]};
 const {category,...row}=proof;
 const packet={schema:'aurelia-ledger-item-evidence-v1',streamId:'a'.repeat(32),revision:1,entries:[row]};
 const existing={...proof,items:[{name:'品物A',amount:403,category:'嗜好品'},{name:'品物B',amount:null,category:'その他'}]};
 const s={...old,dataRevision:205,entries:[existing],ledgerCellLogos:[{ref:'entry:'+proof.id,slot:'account:現金',brand:'試験ロゴ'}],ledgerTextOverrides:[{ref:'entry:'+proof.id,key:'memo:品物A',text:'手動編集済み'}]};
 const b=bootStored141(JSON.stringify(s)),exec=b.exec;
 b.context.packet=packet;
 assert.equal(exec('recoveryRequired'),false);
 const before=exec('JSON.stringify(state)');const plan=await exec('prepareAutoItemEvidence(state,packet,packet.streamId)');
 assert.equal(plan.status,'ready');assert.equal(plan.count,1);
 assert.deepEqual(JSON.parse(JSON.stringify(plan.next.entries[0].items)),[{name:'品物A',amount:403,category:'嗜好品'},{name:'品物B',amount:350,category:'その他'}]);
 assert.equal(exec('JSON.stringify(state)'),before);assert.deepEqual(b.writes,[]);
 assert.equal(plan.next.entries[0].amount,753);assert.equal(plan.next.dataRevision,205);
 assert.equal(JSON.stringify(plan.next.ledgerCellLogos),JSON.stringify(s.ledgerCellLogos));assert.equal(JSON.stringify(plan.next.ledgerTextOverrides),JSON.stringify(s.ledgerTextOverrides));
 // Simulate the native persisted permission and actual foreground poll, then restart.
 b.context.window.ledgerFiles={available:()=>true,itemEvidenceStatus:async()=>({linked:true,streamId:packet.streamId}),itemEvidenceRead:async()=>({linked:true,streamId:packet.streamId,raw:JSON.stringify(packet)})};
 await exec('pollItemEvidence(true)');
 assert.equal(exec('dataP(state)'),'P206');assert.equal(exec('state.entries[0].items[1].amount'),350);
 assert.equal(exec('state.entries[0].items[0].category'),'嗜好品');assert.equal(exec('state.entries[0].items[1].category'),'その他');
 assert.equal(b.writes.length,1);assert.equal(exec('JSON.stringify(state)'),b.persist.get('neko_money_master_v1'));
 const saved=b.persist.get('neko_money_master_v1');
 await exec('pollItemEvidence(true)');assert.equal(b.writes.length,1);
 const restart=bootStored141(saved);restart.context.packet=packet;
 assert.equal(restart.exec('dataP(state)'),'P206');assert.equal(restart.exec('recoveryRequired'),false);assert.deepEqual(restart.writes,[]);
 assert.equal((await restart.exec('prepareAutoItemEvidence(state,packet,packet.streamId)')).status,'unchanged');
 // A later manual edit must never be silently undone by an old packet.
 restart.exec('state={...state,entries:[{...state.entries[0],items:undefined}]}');
 assert.equal((await restart.exec('prepareAutoItemEvidence(state,packet,packet.streamId)')).count,0);
 // Same revision, changed bytes / older revision / different binding are held.
 restart.context.bad={...packet,entries:[{...row,items:[{...row.items[0],amount:400},{...row.items[1],amount:353}]}]};
 assert.equal((await restart.exec('prepareAutoItemEvidence(state,bad,packet.streamId)')).status,'held');
 assert.equal((await restart.exec("prepareAutoItemEvidence(state,packet,'b'.repeat(32))")).status,'held');
 restart.context.bad={...packet,entries:[row,row]};
 await assert.rejects(restart.exec('prepareAutoItemEvidence(state,bad,packet.streamId)'),/重複/);
 restart.context.bad={...packet,entries:[{...row,amount:999}]};
 await assert.rejects(restart.exec('prepareAutoItemEvidence(state,bad,packet.streamId)'),/合計/);
 // Group-level detail edits must be retained; uncertain splits stay unchanged.
 const grouped={...s,entries:[{...proof,items:[{name:'品物A／品物B',amount:753,category:'その他'}]}]};
 const g=bootStored141(JSON.stringify(grouped));g.context.packet=packet;
 const held=await g.exec('prepareAutoItemEvidence(state,packet,packet.streamId)');
 assert.equal(held.status,'ready');assert.equal(held.held,1);assert.equal(held.count,0);assert.equal(held.next.itemEvidenceHistory.revision,1);assert.deepEqual(g.writes,[]);
 g.exec('state={...state,ledgerTextOverrides:[],ledgerCellLogos:[]}');
 const groupPlan=await g.exec('prepareAutoItemEvidence(state,packet,packet.streamId)');
 assert.equal(groupPlan.count,1);assert.deepEqual(Array.from(groupPlan.next.entries[0].items.map(x=>x.category)),['その他','その他']);
 // Stale/mismatched identity never applies or creates a new transaction.
 g.exec("state={...state,entries:[{...state.entries[0],memo:'別の明細'}]}");
 const mismatch=await g.exec('prepareAutoItemEvidence(state,packet,packet.streamId)');assert.equal(mismatch.count,0);assert.equal(mismatch.held,1);
 // Existing complete split protected by a durable receipt, without changing P.
 const complete=bootStored141(JSON.stringify({...s,entries:[proof]}));complete.context.packet=packet;
 const completePlan=await complete.exec('prepareAutoItemEvidence(state,packet,packet.streamId)');
 assert.equal(completePlan.count,0);assert.equal(completePlan.status,'ready');
 assert.equal(JSON.stringify(completePlan.next.entries),JSON.stringify([proof]));
 // v152: a newer valid envelope is recorded even when its entries have not
 // arrived yet. No transaction or P change, no receipt for unmatched IDs.
 const missing=bootStored141(JSON.stringify({...s,entries:[]}));
 const v2={...packet,revision:2};missing.context.packet=v2;
 missing.context.window.ledgerFiles={available:()=>true,itemEvidenceStatus:async()=>({linked:true,streamId:packet.streamId,backgroundScheduled:true,backgroundRevision:2,backgroundResult:'new_candidate',backgroundRead:Date.now(),backgroundAttempt:Date.now()}),itemEvidenceRead:async()=>({linked:true,streamId:packet.streamId,raw:JSON.stringify(v2)})};
 await missing.exec('pollItemEvidence(true)');
 assert.equal(missing.exec('dataP(state)'),'P205');
 assert.equal(missing.exec('state.entries.length'),0);
 assert.equal(missing.exec('state.itemEvidenceHistory.revision'),2);
 assert.equal(missing.exec('state.itemEvidenceHistory.receipts.length'),0);
 assert.match(missing.cells.get('itemEvidenceStatus').textContent,/到着待ち 1件/);
 assert.match(missing.cells.get('itemEvidenceBackground').textContent,/読取番号 2/);
 const waiting=bootStored141(missing.persist.get('neko_money_master_v1'));
 waiting.context.packet=packet;waiting.context.newest=v2;waiting.context.existing=existing;
 assert.equal((await waiting.exec('prepareAutoItemEvidence(state,packet,packet.streamId)')).status,'held');
 waiting.context.changed={...v2,entries:[]};
 assert.equal((await waiting.exec('prepareAutoItemEvidence(state,changed,packet.streamId)')).status,'held');
 waiting.exec('state={...state,entries:[existing]}');
 const arrived=await waiting.exec('prepareAutoItemEvidence(state,newest,newest.streamId)');
 assert.equal(arrived.status,'ready');assert.equal(arrived.count,1);assert.equal(arrived.next.entries[0].amount,753);
 assert.equal(arrived.next.entries[0].items[1].amount,350);
 // Empty envelopes also advance the revision, with no duplicate writes.
 waiting.context.empty={...packet,revision:3,entries:[]};
 const empty=await waiting.exec('prepareAutoItemEvidence(state,empty,empty.streamId)');
 assert.equal(empty.status,'ready');assert.equal(empty.count,0);assert.equal(empty.next.itemEvidenceHistory.revision,3);
 waiting.context.emptyState=empty.next;
 assert.equal((await waiting.exec('prepareAutoItemEvidence(emptyState,empty,empty.streamId)')).status,'unchanged');
 assert.equal((await waiting.exec('prepareAutoItemEvidence(emptyState,newest,newest.streamId)')).status,'held');
 // Background data is merely an observation and must never be parsed as a
 // financial posting; only the previously tested foreground path may commit.
 const javaDir=path.join(__dirname,'../app/src/main/java/jp/neko/moneyocr');
 const native=fs.readFileSync(path.join(javaDir,'ItemEvidenceLink.java'),'utf8');
 const service=fs.readFileSync(path.join(javaDir,'ItemEvidenceProbeJobService.java'),'utf8');
 const scheduler=fs.readFileSync(path.join(javaDir,'ItemEvidenceScheduler.java'),'utf8');
 assert.match(native,/active.getAsBoolean\(\).*current\(c,uri,id,token\)/);
 assert.match(native,/AutoDeltaProbePolicy.compare/);
 assert.match(native,/ItemEvidenceScheduler.ensure\(c\)/);
 assert.match(service,/extends AutoDeltaProbeJobService/);
 assert.match(service,/ItemEvidenceLink.probe\(this,active\)/);
 assert.match(scheduler,/JOB_ID=73106/);
 const manifest=fs.readFileSync(path.join(__dirname,'../app/src/main/AndroidManifest.xml'),'utf8');
 assert.match(manifest,/name="\.ItemEvidenceProbeJobService" android:exported="true"\s+android:permission="android.permission.BIND_JOB_SERVICE"/);
 // A concurrent edit during the asynchronous read prevents the save.
 const race=bootStored141(JSON.stringify(s));race.context.packet=packet;
 let finish,started;const reading=new Promise(resolve=>started=resolve);
 race.context.window.ledgerFiles={available:()=>true,itemEvidenceStatus:async()=>({linked:true,streamId:packet.streamId}),itemEvidenceRead:()=>new Promise(resolve=>{finish=resolve;started()})};
 const job=race.exec('pollItemEvidence(true)');await reading;
 race.exec("state={...state,entries:[{...state.entries[0],memo:'編集中'}]}");
 finish({linked:true,streamId:packet.streamId,raw:JSON.stringify(packet)});await job;
 assert.deepEqual(race.writes,[]);assert.equal(race.exec('state.entries[0].memo'),'編集中');
 assert.match(race.cells.get('itemEvidenceStatus').textContent,/変更/);
 console.log('PASS: auto item evidence exact identity, per-item manual categories/text/logo, group manual edit hold, no new transactions, exact totals, commit once, P once, restart, replay, revision conflict, empty/pending high-water, late arrival, read-only background reservation and concurrent edit guard');
})().catch(e=>{console.error(e);process.exitCode=1});
