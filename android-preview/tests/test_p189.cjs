const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
class Element {
 constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.value='';this.type='';this.checked=false;this.style={};this.dataset={};this.classList={add(){},remove(){},toggle(){}};this._text=''}
 append(...nodes){this.children.push(...nodes)}
 appendChild(x){this.append(x);return x}
 replaceChildren(...nodes){this.children=nodes;this._text=''}
 set textContent(v){this._text=String(v);this.children=[]}
 get textContent(){return this._text+this.children.map(x=>typeof x==='string'?x:x?.textContent??'').join('')}
 setAttribute(k,v){this[k]=v} addEventListener(){} removeEventListener(){} remove(){} showModal(){} close(){} focus(){} scrollIntoView(){}
 querySelectorAll(sel){const out=[];const [tag,attr,val]=(sel.match(/^(\w+)(?:\[(\w+)=(\w+)\])?$/)||[]).slice(1);for(const n of this.children){if(!(n instanceof Element))continue;if((!tag||n.tagName===tag.toUpperCase())&&(!attr||n[attr]===val))out.push(n);out.push(...n.querySelectorAll(sel))}return out}
 querySelector(s){return this.querySelectorAll(s)[0]||null}
}
const doc={body:new Element('body'),createElement:t=>new Element(t),createTextNode:s=>String(s),getElementById(id){if(!this.nodes.has(id))this.nodes.set(id,new Element());return this.nodes.get(id)},nodes:new Map(),addEventListener(){},querySelectorAll:s=>doc.body.querySelectorAll(s),querySelector:s=>doc.body.querySelector(s)};
const store=new Map(),c=vm.createContext({console,document:doc,window:{addEventListener(){},location:{href:''}},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},navigator:{},alert:msg=>{throw Error(msg)},confirm:()=>true,URL,Blob,crypto:require('node:crypto').webcrypto,setTimeout:()=>0,clearTimeout(){},requestAnimationFrame(){},performance,location:{href:'https://example.test/index.html'},TextEncoder,TextDecoder});
const html=fs.readFileSync(process.argv[2]||'index.html','utf8');assert(html.includes('.income{color:#1759b5}'));assert(html.includes('.expense{color:#b91c1c}'));const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
vm.runInContext(script.replace("drawImages();switchTab('home');","/* mock test startup */"),c);
const run=x=>vm.runInContext(x,c),json=x=>JSON.parse(run('JSON.stringify('+x+')'));
run('render=()=>{};drawImages=()=>{};review=()=>{};state={version:1,opening:1000,entries:[],bankAccounts:[{id:"a",name:"銀行A",opening:10000}],bankEntries:[]};');
for(const label of ['(ﾀｺｳ)','タコウ','他行','出金(他行)'])assert.equal(json('bankMemoDetails('+JSON.stringify(label)+',"expense")').memo,'出金（銀行）');
assert.equal(json('bankScanRows("2026/12/01 (ﾀｺｳ) 入金 0 出金 1000 残高 9000","令和",true)').rows[0].memo,'出金（銀行）');
assert.equal(json('bankScanRows("2026/12/01 (ﾀｺｳ) *1000 *9000","令和",true,10000)').rows[0].memo,'出金（銀行）');
assert.equal(json('bankScanRows("2026/12/01 (ﾀｺｳ) 1000","令和",false)').rows[0].kind,'');
assert.deepEqual(json(String.raw`bankScanRows(bankAppText("2026/12/01\n給与\n+ 5,000円\n2026/12/02\n手数料\n- 110円"),"",false).rows.map(r=>[r.kind,r.amount])`),[['income',5000],['expense',110]]);
run('state.bankEntries=[{id:"b",accountId:"a",date:"2026-12-01",kind:"expense",amount:1000,category:"その他",memo:"出金（銀行）",documentEvidence:[{source:"bankApp",date:"2026-12-01",kind:"expense",amount:1000,memo:"出金（銀行）"}]}];');
run('var row={accountId:"a",date:"2026-12-01",kind:"expense",amount:1000,memo:"タコウ",balance:9000};var next=attachBankEvidence(state,"b",row,"passbook")');
assert.equal(run('next.bankEntries.length'),1);assert.equal(run('next.bankEntries[0].amount'),1000);assert.equal(run('next.bankEntries[0].passbookBalance'),9000);assert.equal(run('next.bankEntries[0].documentEvidence.length'),2);assert.equal(run('bankEvidenceLabel(next.bankEntries[0])'),'資料：口座アプリ・通帳（照合済み）');
assert.equal(run('bankEvidenceCompatible(next.bankEntries[0],{balance:8000})'),false);
assert.equal(run('attachBankEvidence(next,"b",{...row,balance:8000},"passbook")'),null);
assert.equal(run('attachBankEvidence({...state,bankEntries:[...state.bankEntries,{...state.bankEntries[0],id:"b2"}]},"b",row,"passbook")'),null);
assert.equal(run('attachBankEvidence(next,"b",row,"passbook").bankEntries[0].documentEvidence.length'),2);
assert.equal(run('valid(next)'),true);
run('state=next;state.entries=[{id:"c",date:"2026-12-03",kind:"expense",amount:120,category:"ジュース",memo:"ジュース",store:"自販機"},{id:"d",date:"2026-12-04",kind:"income",amount:500,category:"その他",memo:"ノート"}, {id:"e",date:"2026-11-01",kind:"expense",amount:400,category:"その他",memo:"先月"}]');
assert.deepEqual(json('[...accounting(state,"2026-12").totals.expense.values()]').sort((a,b)=>a-b),[120,1000]);
assert.deepEqual(json('[...accounting(state,"2026").totals.expense.values()]').sort((a,b)=>a-b),[120,1400]);
assert.deepEqual(json('[...accounting(state,"2026-12").totals.income.values()]'),[500]);
assert.deepEqual(json(String.raw`noteBankRows("2026/12/01 入金 給与 1000\n2026/12/02 出金 ジュース 150\n合計 1150").map(r=>[r.kind,r.label,r.amount])`),[['income','給与',1000],['expense','ジュース',150]]);

for(const label of ['(ﾀｺｳ)','タコウ','他行','出金(他行)'])assert.equal(json('bankMemoDetails('+JSON.stringify(label)+',"income")').memo,'入金（銀行）');
assert.equal(json('bankScanRows("2026/12/01 (ﾀｺｳ) 入金 1000 出金 0 残高 11000","令和",true)').rows[0].memo,'入金（銀行）');
assert.deepEqual(json(String.raw`bankScanRows("日付 摘要 出金 入金 残高\n2026/12/01 (ﾀｺｳ) - 1000 11000\n2026/12/02 (ﾀｺｳ) 2000 - 9000","令和",true).rows.map(r=>[r.kind,r.memo])`),[['income','入金（銀行）'],['expense','出金（銀行）']]);
assert.equal(json('bankScanRows("2026/12/01 (ﾀｺｳ) *1000 *9000","令和",true)').rows[0].kind,'');
assert.equal(json('bankScanRows("2026/12/01 (ﾀｺｳ) *1000 *11000","令和",true,10000)').rows[0].memo,'入金（銀行）');
assert.deepEqual(json(String.raw`bankScanRows(bankAppText("2026/12/01\n(ﾀｺｳ)\n+ 5,000円\n2026/12/02\n(ﾀｺｳ)\n- 110円"),"",false).rows.map(r=>[r.kind,r.memo])`),[['income','入金（銀行）'],['expense','出金（銀行）']]);
assert.deepEqual(json(String.raw`noteBankRows("2026/12/01 (ﾀｺｳ) +1000\n2026/12/02 (ﾀｺｳ) -150\n2026/12/03 (ﾀｺｳ) 100\n2026/12/04 入金 (ﾀｺｳ) -90").map(r=>[r.kind,flowLabel(r.kind,r.label)])`),[['income','入金（銀行）'],['expense','出金（銀行）'],['','タコウ'],['','タコウ']]);
assert.deepEqual(json(String.raw`receiptDirectionalCandidates({name:"test",text:"2026/12/01\n入金 (ﾀｺｳ) 1000\n出金 (ﾀｺｳ) 200"}).map(r=>[r.kind,r.memo,r.amount])`),[['income','入金（銀行）',1000],['expense','出金（銀行）',200]]);
assert.equal(run(String.raw`receiptDirectionalCandidates({name:"test",text:"お預り 5000\n入金 現金 5000\nお釣り 4000"}).length`),0);
run('state.categories={income:["その他","custom","unused"],expense:["食料品","ジュース","custom"]};state.bankEntries.push({id:"bi",accountId:"a",date:"2026-12-05",kind:"income",amount:400,category:"custom",memo:"(ﾀｺｳ)"});state.entries.push({id:"r",date:"2026-12-05",kind:"expense",amount:600,category:"custom",memo:"receipt",items:[{name:"A",category:"食料品",amount:100},{name:"B",category:"custom",amount:500}]})');
assert.deepEqual(json('categoryFlowRows(state,"2026-12").find(r=>r.category==="custom")'),{category:'custom',transfer:false,income:400,expense:500});
assert.deepEqual(json('categoryFlowRows(state,"2026-12").find(r=>r.category==="unused")'),{category:'unused',transfer:false,income:0,expense:0});
assert.deepEqual(json('generalLedgerRows([{date:"2026-12-05",account:"現金",kind:"expense",amount:600,category:"custom",memo:"receipt",items:[{name:"A",category:"食料品",amount:100},{name:"B",category:"custom",amount:500}]}]).map(x=>[x.values[0],x.values[5]])'),[['食料品','¥100'],['custom','¥500']]);
assert.equal(run('categoryFlowTable(state,"2026-12").querySelectorAll("td").some(x=>x.className==="num account-blue")'),true);
assert.deepEqual(json('renderDataMatch($("matches"),"receipt").children.map(x=>x.value)'),['receipt','passbook','bankApp','note','statement','resonaLink']);
run('var mode=renderDataMatch($("matches"),"passbook");mode.value="bankApp";mode.onchange()');
assert.equal(run('dataMatchType'),'bankApp');assert.equal(run('$("matches").textContent.includes("明細を確認・登録")'),true);
run('mode.value="note";mode.onchange()');assert.equal(run('$("matches").textContent.includes("ノートの明細を確認・登録")'),true);
assert.equal(run('vendingPrice("150円 500ml")'),150);assert.equal(run('vendingPrice("150円 160円")'),null);
assert.equal(run('exifDateValue("2026:02:30 01:00:00")'),'');
const tiff=Buffer.alloc(70);tiff.write('II',0);tiff.writeUInt16LE(42,2);tiff.writeUInt32LE(8,4);tiff.writeUInt16LE(1,8);tiff.writeUInt16LE(0x8769,10);tiff.writeUInt16LE(4,12);tiff.writeUInt32LE(1,14);tiff.writeUInt32LE(26,18);tiff.writeUInt16LE(1,26);tiff.writeUInt16LE(0x9003,28);tiff.writeUInt16LE(2,30);tiff.writeUInt32LE(20,32);tiff.writeUInt32LE(44,36);tiff.write('2026:12:10 10:20:30\0',44);
const app=Buffer.concat([Buffer.from('Exif\0\0'),tiff]),len=Buffer.alloc(2);len.writeUInt16BE(app.length+2);const jpeg=Buffer.concat([Buffer.from([255,216,255,225]),len,app,Buffer.from([255,217])]);c.bytes=Uint8Array.from(jpeg);
assert.equal(run('imageExifDay(bytes)'),'2026-12-10');
(async()=>{c.file=new Blob([jpeg],{type:'image/jpeg'});assert.equal((await run('photoDateHint(file)')).date,'2026-12-10');c.file2=new Blob(['none']);c.file2.lastModified=new Date(2026,11,9).getTime();assert.equal((await run('photoDateHint(file2)')).date,'2026-12-09');assert.equal((await run('photoDateHint(new Blob(["none"]))')).date,'');console.log('PASS P189: bank normalization, app rows, cross-source merge, ambiguity rejection, note directions, accounting month/year, metadata and price')})().catch(e=>{console.error(e);process.exitCode=1})
