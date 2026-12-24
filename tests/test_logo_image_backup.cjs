'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),zlib=require('node:zlib');
const page=fs.readFileSync('app/src/main/assets/index.html','utf8'),a=page.indexOf('const LOGO_BACKUP_SCHEMA='),b=page.indexOf('function logoSettingsPanel(){',a);
assert(a>=0&&b>a);
const script=page.slice(a,b),KEY='aurelia_authorized_logos_v1',schema='aurelia-logo-images-v1';
const logoNames=['PayPay','Paidy','モノタロウ','ホビーセンターカトー','Google Play','りそな銀行'];
function chunk(type,body){
 const buffer=Buffer.concat([Buffer.from(type),body]);let c=0xffffffff;
 for(const x of buffer){c^=x;for(let bit=0;bit<8;bit++)c=(c>>>1)^((c&1)?0xedb88320:0);}
 const len=Buffer.alloc(4),crc=Buffer.alloc(4);len.writeUInt32BE(body.length);crc.writeUInt32BE((c^0xffffffff)>>>0);
 return Buffer.concat([len,buffer,crc]);
}
function png(r=1,w=1,h=1){
 const ih=Buffer.alloc(13);ih.writeUInt32BE(w);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=6;
 const pixels=Buffer.alloc(h*(w*4+1));
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){pixels[y*(w*4+1)+1+x*4]=r;pixels[y*(w*4+1)+4+x*4]=255;}
 return 'data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),chunk('IDAT',zlib.deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]).toString('base64');
}
const p=png(12),q=png(34),t=png(56),raw=JSON.stringify({schema,images:{PayPay:p,Paidy:q,モノタロウ:t}});
const ledger={version:1,opening:1234,dataRevision:205,entries:[{id:'one',amount:100}],ledgerCellLogos:[{ref:'entry:one',slot:'detail',brand:'PayPay'}]};
const current=JSON.stringify({PayPay:q,Paidy:q,'旧名称':p});
class FakeImage{set src(v){this.naturalWidth=1;this.naturalHeight=1;queueMicrotask(()=>this.onload?.())}}
function boot(original=current){
 const store=new Map([['neko_money_master_v1',JSON.stringify(ledger)]]),alerts=[],writes=[],nativeCalls=[];
 if(original!==null)store.set(KEY,original);
 const ctx=vm.createContext({LOGO_KEY:KEY,logoNames,atob,btoa,Image:FakeImage,setTimeout,clearTimeout,console,alert:x=>alerts.push(x),confirm:()=>true,
  window:{ledgerFiles:{available:()=>true,logoBackupExport:async x=>nativeCalls.push(x),restore:async()=>raw}},
  localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>{writes.push(k);store.set(k,v)}}
 });
 vm.runInContext(script,ctx);ctx.raw=raw;
 return {ctx,store,writes,alerts,nativeCalls,run:code=>vm.runInContext(code,ctx)};
}
(async()=>{
 let b=boot();
 assert.equal(b.run('parseLogoImageBackup(raw).PayPay'),p);
 assert.deepEqual(JSON.parse(JSON.stringify(b.run('validateBackupPng(parseLogoImageBackup(raw).PayPay)'))),{width:1,height:1});
 b.run('var plan=planLogoImageRestore(logoBackupSnapshot(),parseLogoImageBackup(raw))');
 assert.deepEqual(Array.from(b.run('plan.added')),['モノタロウ']);
 assert.deepEqual(Array.from(b.run('plan.same')),['Paidy']);assert.deepEqual(Array.from(b.run('plan.conflicts')),['PayPay']);
 assert.throws(()=>b.run("saveLogoImageRestore(plan,['PayPay'])"),/選択/);
 assert.equal(b.run('saveLogoImageRestore(plan,[])'),false);assert.equal(b.writes.length,0);
 assert.equal(b.run("saveLogoImageRestore(plan,['モノタロウ'])"),true);
 assert.deepEqual(JSON.parse(b.store.get(KEY)),{PayPay:q,Paidy:q,'旧名称':p,モノタロウ:t});
 assert.equal(b.store.get('neko_money_master_v1'),JSON.stringify(ledger));assert.deepEqual(b.writes,[KEY]);
 assert.throws(()=>b.run("saveLogoImageRestore(plan,['モノタロウ'])"),/変更/);
 b.run('var replay=planLogoImageRestore(logoBackupSnapshot(),parseLogoImageBackup(raw))');assert.equal(b.run('replay.added.length'),0);
 b=boot();b.run('var plan=planLogoImageRestore(logoBackupSnapshot(),parseLogoImageBackup(raw))');b.ctx.localStorage.setItem=()=>{throw Error('quota')};assert.throws(()=>b.run("saveLogoImageRestore(plan,['モノタロウ'])"),/quota/);assert.equal(b.store.get(KEY),current);
 b=boot('damaged');assert.throws(()=>b.run('logoBackupSnapshot()'));assert.equal(b.store.get(KEY),'damaged');assert.equal(b.writes.length,0);
 b=boot(null);assert(await b.run('checkLogoImageBackup(raw)'));b.ctx.Image=class{set src(v){queueMicrotask(()=>this.onerror?.())}};await assert.rejects(b.run('checkLogoImageBackup(raw)'),/復号/);assert.equal(b.writes.length,0);
 const damaged=Buffer.from(p.split(',')[1],'base64');damaged[40]^=1;
 const bad=[{schema,images:{PayPay:'data:image/png;base64,'+damaged.toString('base64')}},{schema,images:{PayPay:png(1,513,1)}},{schema,images:{PayPay:'data:image/png;base64,AAAA'}},{schema,images:{unknown:p}},{schema,images:{PayPay:p},entries:[]},{schema:'neko-money-delta-v1',images:{PayPay:p}},ledger];
 for(const packet of bad){b.ctx.invalid=JSON.stringify(packet);assert.throws(()=>b.run('parseLogoImageBackup(invalid)'))}
 b.ctx.invalid='x'.repeat(1105001);assert.throws(()=>b.run('parseLogoImageBackup(invalid)'),/容量/);
 // A large legacy cache is held, not replaced (including unsupported names).
 b=boot(JSON.stringify({旧名称:'x'.repeat(1099980)}));b.run('var plan=planLogoImageRestore(logoBackupSnapshot(),parseLogoImageBackup(raw))');
 assert.throws(()=>b.run("saveLogoImageRestore(plan,['PayPay'])"),/容量/);assert.equal(b.writes.length,0);
 // Export sends image-only data and waits for native verified reply; no auto sync or ledger write.
 b=boot(JSON.stringify({PayPay:p}));await b.run('exportLogoImages()');assert.equal(b.nativeCalls.length,1);assert.deepEqual(JSON.parse(b.nativeCalls[0]),{schema,images:{PayPay:p}});assert.equal(b.writes.length,0);
 b.ctx.confirm=()=>false;await b.run('exportLogoImages()');assert.equal(b.nativeCalls.length,1);
 assert.equal(b.store.get('neko_money_master_v1'),JSON.stringify(ledger));
 // Bridge accepts only a verified successful write, shares native backup read-back implementation.
 let request,serial=0;const native={postMessage:m=>request=JSON.parse(m)},window={NekoLedgerFiles:native};
 vm.runInNewContext(fs.readFileSync('app/src/main/assets/ledger-files.js','utf8'),{window,crypto:{randomUUID:()=>String(++serial)},setTimeout,clearTimeout});
 let result=window.ledgerFiles.logoBackupExport(raw);assert.equal(request.type,'logoBackupExport');assert.equal(request.data,raw);
 native.onmessage({data:JSON.stringify({id:request.id,saved:true,verified:true})});assert.equal(await result,true);
 result=window.ledgerFiles.logoBackupExport(raw);native.onmessage({data:JSON.stringify({id:request.id,saved:true,verified:false})});await assert.rejects(result);
 const java=fs.readFileSync('app/src/main/java/jp/neko/moneyocr/LedgerActivity.java','utf8');
 assert.match(java,/case "logoBackupExport":[\s\S]*?1105000[\s\S]*?startBackup\(id,msg.optString\("data"\),reply,"Aurelia Ledger【ロゴ画像バックアップ】.json"\)/);
 assert.match(java,/ok=BackupIntegrity.matches\(in,bytes\)/);assert(page.includes("button('ロゴ画像のバックアップを復元'"));
 console.log('PASS v156: validated PNG signature/dimensions/CRC, actual decode failure guard, image-only export and native verification, current image priority, selected additions, unchanged ledger/P, stale/quota/invalid/replay protection');
})().catch(e=>{console.error(e);process.exit(1)});
