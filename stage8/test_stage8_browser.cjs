// Standalone reproducible browser integration test of the *released APK* assets.
// Requirements: Node.js, Playwright, Chromium, unzip. Does not use user data or access network.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const {chromium}=require('playwright');
const apk=process.argv[2];if(!apk)throw Error('Usage: node test_stage8_browser.cjs <APK>');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ledger-stage8-')),profile=path.join(tmp,'profile'),assets=path.join(tmp,'assets');
cp.execFileSync('unzip',['-q',apk,'assets/*','-d',tmp]);
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const origin='https://appassets.androidplatform.net',key='neko_money_master_v1';
const seed={version:1,opening:100000,entries:[{id:'legacy',kind:'expense',date:'2026-10-01',category:'日用品',memo:'初期記録',amount:100}],bankAccounts:[{id:'a',name:'テスト口座',opening:15000}],bankEntries:[{id:'bank-legacy',accountId:'a',date:'2026-10-01',kind:'expense',category:'その他',memo:'既存銀行明細',amount:1000}],dataRevision:201};
const receipt=(i,service)=>{
 const n=Math.floor(i/24),day=new Date(Date.UTC(2026,10,1+n)).toISOString().slice(0,10);
 const receivedAt=Date.parse(day+'T12:01:00+09:00'),id=sha('stage8-notice-'+i+'-'+service),amount=100+i;
 if(service==='Amazon')return {id,service,origin:'Gmail（領収・注文通知のみ）',event:'注文',amount,receivedAt,details:{date:day,dateBasis:'注文日',amazonOrderId:'111-'+String(i).padStart(7,'0')+'-1234567',productName:'鉄道模型'}};
 return {id,service,origin:service,event:'支払い',amount,receivedAt,proof:{id:sha('stage8-proof-'+i+'-'+service),date:day,time:'12:00:00',merchant:'テスト店',method:service+'残高'}};
};
let ctx,page,errors=[],blocked=0;
// Poll from the test runner; never weaken the deployed CSP or evaluate strings inside the page.
async function until(predicate,timeout=12000){const end=Date.now()+timeout;while(Date.now()<end){if(await page.evaluate(predicate))return;await new Promise(r=>setTimeout(r,50))}throw Error('Timed out: '+predicate.toString())}
async function open(){
 ctx=await chromium.launchPersistentContext(profile,{executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,viewport:{width:390,height:844},args:['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking']});
 await ctx.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin===origin&&u.pathname==='/favicon.ico')return route.fulfill({status:204});
  if(u.origin!==origin||!u.pathname.startsWith('/assets/')){blocked++;return route.abort();}
  const p=path.resolve(tmp,'.'+decodeURIComponent(u.pathname));
  if(!p.startsWith(assets+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile())return route.fulfill({status:404,body:'not found'});
  return route.fulfill({path:p});
 });
 await ctx.addInitScript(({key})=>{
  const m=window.mock={allowed:false,connected:true,rows:[],full:false,polls:0,acks:[],badAck:false,failAck:false,failPoll:false,failSave:false,backup:null,verified:true,backupDelay:0,restoreData:null};
  const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key&&m.failSave)throw new DOMException('synthetic quota','QuotaExceededError');return original.call(this,k,v)};
  window.NekoLedgerFiles={postMessage(raw){
   const r=JSON.parse(raw);let v={id:r.id},delay=0;
   switch(r.type){
    case 'receiptPoll':m.polls++;Object.assign(v,m.failPoll?{error:'synthetic poll failure'}:{allowed:m.allowed,connected:m.connected,full:m.full,rows:m.rows});break;
    case 'receiptAck':{
     const stored=JSON.parse(localStorage.getItem(key)||'{}'),ids=new Set((stored.notificationRecords||[]).map(x=>x.id));
     if(!r.data.every(id=>ids.has(id))){m.badAck=true;v.error='Ack before persist';break}
     if(m.failAck){v.error='synthetic ack failure';break}
     m.acks.push(...r.data);m.rows=m.rows.filter(x=>!r.data.includes(x.id));v.saved=true;break;
    }
    case 'backup':m.backup=r.data;v.saved=true;v.verified=m.verified;delay=m.backupDelay;break;
    case 'restore':v.data=m.restoreData;break;
    default:v.error='test: unsupported native operation';break;
   }
   const payload=JSON.stringify(v);setTimeout(()=>window.NekoLedgerFiles.onmessage?.({data:payload}),delay);
  }};
 },{key});
 page=ctx.pages()[0]||await ctx.newPage();page.on('pageerror',e=>errors.push(String(e)));
 page.on('dialog',d=>d.accept());
 await page.goto(origin+'/assets/index.html');await until(()=>typeof syncReceipts==='function'&&!receiptSyncRunning);
}
const snap=()=>page.evaluate(()=>JSON.parse(JSON.stringify(state)));
const sync=async()=>{await until(()=>!receiptSyncRunning);await page.evaluate(()=>syncReceipts());await until(()=>!receiptSyncRunning)};
const enqueue=rows=>page.evaluate(rows=>{mock.rows.push(...rows)},rows);
const report=()=>page.evaluate(()=>({count:state.notificationRecords?.length||0,pp:state.paypayTransactions?.length||0,wallet:LedgerNotifications.walletPostings(state).rows.length,cash:cashBalance(),p:dataP(state),valid:valid(state),q:mock.rows.length,badAck:mock.badAck,ack:mock.acks.length}));
const check=async(n,pp,wallet,q=0)=>{const r=await report();assert.deepEqual([r.count,r.pp,r.wallet,r.cash,r.p,r.valid,r.q,r.badAck],[n,pp,wallet,99900,'P201',true,q,false])};
(async()=>{
 await open();await page.evaluate(seed=>{if(!commit(seed,true))throw Error('seed failed');mock.allowed=true},seed);
 // Real timer (not a manual sync call): the deployed 3-second interval must import a received row.
 const first=receipt(0,'PayPay');await enqueue([first]);await until(()=>state.notificationRecords?.length===1&&mock.rows.length===0,12000);await check(1,1,0);
 console.log('PASS: actual Chromium page, native bridge mock, deployed periodic timer & persist-before-ACK');
 // Failure before persist: no ACK, durable state unchanged, then retry.
 const second=receipt(1,'au PAY');await enqueue([second]);await page.evaluate(()=>mock.failSave=true);await sync();await check(1,1,0,1);
 await page.evaluate(()=>mock.failSave=false);await sync();await check(2,1,1);
 // Failure after persist and before ACK: reload same disk-backed Chromium profile, replay.
 const third=receipt(2,'Amazon');await enqueue([third]);await page.evaluate(()=>mock.failAck=true);await sync();await check(3,1,1,1);
 const persisted=await snap();await ctx.close();ctx=null;await open();assert.deepEqual(await snap(),persisted);
 await page.evaluate(()=>mock.allowed=true);await enqueue([third]);await sync();await check(3,1,1);
 console.log('PASS: storage failure retains queue, ACK failure recovered across process restart, no duplicate accounting');
 // 30 synthetic calendar days, 24 events per day; replay each batch twice.
 let pp=1,wallet=1,total=3,ppSum=first.amount,walletSum=second.amount;
 for(let d=0;d<30;d++){
  const batch=[];for(let j=0;j<24;j++){const i=d*24+j;if(i<3)continue;const service=['PayPay','au PAY','Amazon'][j%3],r=receipt(i,service);batch.push(r);total++;if(service==='PayPay'){pp++;ppSum+=r.amount}else if(service==='au PAY'){wallet++;walletSum+=r.amount}}
  await enqueue(batch);await sync();await check(total,pp,wallet);
  await enqueue(batch);await sync();await check(total,pp,wallet);
  if(d===9||d===19){const before=await snap();await ctx.close();ctx=null;await open();assert.deepEqual(await snap(),before);await page.evaluate(()=>mock.allowed=true)}
 }
 assert.equal(total,720);assert.equal(pp,240);assert.equal(wallet,240);const ledger=await snap();
 assert.deepEqual(ledger.entries,seed.entries);assert.deepEqual(ledger.bankEntries,seed.bankEntries);assert.equal(ledger.opening,seed.opening);
 const sums=await page.evaluate(()=>({pp:LedgerPayPay.postings(state,'2026-11').rows.reduce((n,r)=>n+r.amount,0),wallet:LedgerNotifications.walletPostings(state).rows.reduce((n,r)=>n+r.amount,0),ref:state.notificationRecords.filter(r=>r.service==='Amazon'&&r.disposition==='reference').length}));
 assert.deepEqual(sums,{pp:ppSum,wallet:walletSum,ref:240});
 console.log('PASS: 30 simulated days, 720 unique notifications, twice-replayed batches, 3 full browser restarts, 480 proven payments & 240 reference-only orders; exact totals & original cash/bank/P201 retained');
 // Consent and disconnect; valid events resume; corrupt row retained without blocking good.
 const later=receipt(720,'PayPay'),invalid={id:sha('bad'),service:'Fake',origin:'Unknown',event:'注文',amount:100,receivedAt:later.receivedAt};
 await enqueue([later,invalid]);await page.evaluate(()=>mock.allowed=false);await sync();await check(total,pp,wallet,2);
 await page.evaluate(()=>{mock.allowed=true;mock.failPoll=true});await sync();await check(total,pp,wallet,2);
 await page.evaluate(()=>mock.failPoll=false);await sync();await check(++total,++pp,wallet,1);
 assert.match(await page.locator('#autoReceiptStatus').textContent(),/形式不正 1件/);
 await page.evaluate(()=>mock.rows=[]);
 // A blocked/in-progress backup has a separate request slot; verify result must be true.
 await page.evaluate(()=>{mock.verified=false});await page.evaluate(()=>$('export').onclick());
 assert.match(await page.locator('#status').textContent(),/不正/);
 await until(()=>!receiptSyncRunning);await page.evaluate(()=>{mock.verified=true;mock.backupDelay=1500});
 let added=receipt(721,'au PAY');await enqueue([added]);await page.evaluate(()=>{window.saveTask=$('export').onclick()});await until(()=>nativeBackupBusy);
 await sync();await check(total,pp,wallet,1);
 await page.evaluate(()=>saveTask);await until(()=>!receiptSyncRunning);await check(++total,pp,++wallet);
 const back=await page.evaluate(()=>JSON.parse(mock.backup));assert.equal(back.notificationRecords.length,total-1);
 const now=await snap();await page.evaluate(now=>{mock.restoreData=JSON.stringify(now)},now);
 await page.evaluate(()=>$('restore').onclick());await until(()=>!receiptSyncRunning);assert.deepEqual(await snap(),now);
 console.log('PASS: consent denied & poll failure block ACK, malformed row retained, backup verification required, notification deferred during backup, restore round trip');
 // Corrupt existing disk data; restart, must not overwrite it or ACK until validated restore.
 await page.evaluate(key=>localStorage.setItem(key,'{corrupt-test'),key);await ctx.close();ctx=null;
 await open();assert.equal(await page.evaluate(()=>recoveryRequired),true);
 await page.evaluate(()=>mock.allowed=true);await enqueue([receipt(722,'Amazon')]);await sync();assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),'{corrupt-test');assert.equal(await page.evaluate(()=>mock.acks.length),0);
 await page.evaluate(now=>mock.restoreData=JSON.stringify(now),now);await page.evaluate(()=>$('restore').onclick());await until(()=>!receiptSyncRunning);await check(total+1,pp,wallet);
 assert.equal(await page.evaluate(()=>recoveryRequired),false);
 assert.deepEqual(errors,[]);assert.equal(blocked,0);
 console.log('PASS: corrupted persisted data protected across restart; validated restore resumes queue; zero page errors and no external network requests');
 console.log('FINAL: released APK assets SHA-256 '+sha(fs.readFileSync(apk)));
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(ctx)await ctx.close();fs.rmSync(tmp,{recursive:true,force:true})});
