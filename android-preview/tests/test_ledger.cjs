const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
class Element {
 constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.value='';this.type='';this.checked=false;this.style={};this.dataset={};this.classList={add(){},remove(){},toggle(){}};this._text=''}
 append(...nodes){this.children.push(...nodes)}
 appendChild(x){this.append(x);return x}
 replaceChildren(...nodes){this.children=nodes}
 set textContent(v){this._text=String(v);this.children=[]}
 get textContent(){return this._text+this.children.map(x=>typeof x==='string'?x:x?.textContent??'').join('')}
 setAttribute(k,v){this[k]=v} addEventListener(){} removeEventListener(){} remove(){} showModal(){} close(){} focus(){} scrollIntoView(){}
 querySelectorAll(sel){const out=[];const [tag,attr,val]=(sel.match(/^(\w+)(?:\[(\w+)=(\w+)\])?$/)||[]).slice(1);for(const n of this.children){if(!(n instanceof Element))continue;if((!tag||n.tagName===tag.toUpperCase())&&(!attr||n[attr]===val))out.push(n);out.push(...n.querySelectorAll(sel))}return out}
 querySelector(s){return this.querySelectorAll(s)[0]||null}
}
(async()=>{
 const html=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/index.html'),'utf8');
 const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 const nodes=new Map(),doc={body:new Element('body'),createElement:t=>new Element(t),createTextNode:s=>String(s),getElementById(id){if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id)},addEventListener(){},querySelectorAll:s=>doc.body.querySelectorAll(s),querySelector:s=>doc.body.querySelector(s)};
 const store=new Map(),operations=[];let allowRestore=false;
 let resultText; const sample='2026-10-01 給与 入金 5000 出金 0 残高 15000\n2026-10-02 手数料 入金 0 出金 110 残高 14890';
 const blob=new Blob(['mock-original'],{type:'image/jpeg'});
 let savedData,pinStatus="requested";
 const bridge={available:()=>true,recognize:async(mode,action)=>{operations.push([mode,action]);return {text:resultText??sample,width:1000,height:1000,lines:(resultText??sample).split('\n').map((text,i)=>({text,left:10,right:990,top:10+40*i,bottom:40+40*i})),blob,seconds:0.2}},backup:async data=>{savedData=data;return true},restore:async()=>savedData,pinShortcut:async()=>pinStatus};
 const c=vm.createContext({console,document:doc,window:{addEventListener(){},location:{href:''},nekoOCR:bridge},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},navigator:{},alert(){},confirm(){return allowRestore},URL,Blob,crypto:require('node:crypto').webcrypto,setTimeout:()=>0,clearTimeout(){},requestAnimationFrame(){},performance,location:{href:'https://appassets.androidplatform.net/assets/index.html'},TextEncoder,TextDecoder});
 // No rendering engine exists here: use minimal DOM and substitute only render entry points.
 vm.runInContext(script.replace("drawImages();switchTab('home');","/* mock test startup */"),c);
 vm.runInContext("drawImages=()=>{};review=()=>{};render=()=>{}; $('captureType').value='jp'",c);
 const initial=vm.runInContext('JSON.stringify(state)',c);
 await vm.runInContext("$('pinHomeShortcut').onclick()",c);assert.match(nodes.get('pinHomeStatus').textContent,/承認/);assert.equal(nodes.get('pinHomeShortcut').disabled,false);
 pinStatus='unsupported';await vm.runInContext("$('pinHomeShortcut').onclick()",c);assert.match(nodes.get('pinHomeStatus').textContent,/長押し/);
 assert.equal(vm.runInContext('JSON.stringify(state)',c),initial);assert.equal(store.size,0);
 await vm.runInContext("$('camStart').onclick()",c);
 assert.deepEqual(operations,[['jp','camera']]);assert.equal(vm.runInContext('images.length',c),1);
 const imported=vm.runInContext('images[0]',c);assert.equal(imported.blob,blob);assert.equal(imported.sourceType,'jp');assert.equal(imported.nativeOCR,true);assert(imported.url.startsWith('blob:'));
 assert.equal(vm.runInContext('JSON.stringify(state)',c),initial);assert.equal(store.size,0);
 const scan=JSON.parse(vm.runInContext('JSON.stringify(bankScanRows(images[0].text,"令和",true,10000))',c));
 assert.deepEqual(scan.rows.map(r=>[r.kind,r.amount,r.balance]),[['income',5000,15000],['expense',110,14890]]);
 vm.runInContext('releaseOriginal(images[0])',c);assert.equal(vm.runInContext('images[0].blob===null && images[0].url===null',c),true);
 await vm.runInContext("$('pickImages').onclick()",c);assert.deepEqual(operations.at(-1),['jp','gallery']);
 await vm.runInContext("$('export').onclick()",c);assert.equal(JSON.stringify(JSON.parse(savedData)),initial);
 await vm.runInContext("$('restore').onclick()",c);assert.equal(store.size,0);
 allowRestore=true;await vm.runInContext("$('restore').onclick()",c);assert.equal(store.has('neko_money_master_v1'),true);
 resultText='';vm.runInContext("$('captureType').value='vending'",c);await vm.runInContext("$('camStart').onclick()",c);assert.deepEqual(operations.at(-1),['vending','camera']);assert.equal(vm.runInContext('images.at(-1).sourceType',c),'vending');assert.equal(vm.runInContext('images.at(-1).text',c),'');assert.equal((await vm.runInContext('images.at(-1).photoDatePromise',c)).source,'アプリ内撮影日');
 console.log('PASS: P188 capture handlers, coordinate readback, no auto-register, retained original and release, same storage key backup/restore');
})().catch(e=>{console.error(e);process.exitCode=1});
