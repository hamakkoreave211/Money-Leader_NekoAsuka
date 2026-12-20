const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const I=require('../app/src/main/assets/ledger-import.js'),crypto=require('node:crypto').webcrypto;
const os=require('node:os');
const chrome=process.env.CHROME_BIN||['google-chrome','google-chrome-stable'].map(x=>cp.spawnSync('which',[x],{encoding:'utf8'}).stdout?.trim()).find(Boolean);
if(!chrome){if(process.env.CI)throw Error('Chrome is required for bank statement UI regression in CI');console.log('SKIP: Chrome binary not available for statement UI check');process.exit(0)}
const dir=path.resolve(__dirname,'../app/src/main/assets'),temp=path.join(dir,'.statement-ui-test-'+process.pid+'.html');
(async()=>{
 const pp='取引日,出金金額（円）,入金金額（円）,取引内容,取引先,取引方法,取引番号\n2026/12/20 09:00:00,500,-,支払い,仮店舗,PayPay残高,test-ui';
 const packet=await I.packet(pp,crypto);
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'ledger-statement-chrome-'));
 const bank=Buffer.from('日付,摘要,金額\n'+Array.from({length:40},(_,i)=>'2026/12/20,テスト'+i+',100').join('\n')).toString('base64');
 const yucho=Buffer.from('お客さま口座情報\n現在高：,10000\nお客さま口座番号：,非公開\n明細件数：2\n取引日,入出金明細ＩＤ,受入金額（円）,払出金額（円）,詳細１,詳細２,現在（貸付）高,\n20261201,123456,1000,,テスト,,11000,\n20261202,123457,,500,テスト,,10500,').toString('base64');
 const glyph=(x,y,s)=>[...s].map((t,i)=>[x+i*4,y,t]);
 const page=[...glyph(248,130,'入出金明細'),...glyph(51,490,'日付'),...glyph(250,490,'入出金'),...glyph(375,490,'残高'),...glyph(290,422,'+1000円'),...glyph(290,449,'-500円'),...glyph(43,527,'2026.12.01'),...glyph(106,527,'入金'),...glyph(272,525,'+1,000円'),...glyph(390,525,'11,000円')];
 const p2=[...glyph(43,56,'2026.12.02'),...glyph(106,55,'出金'),...glyph(283,54,'-500円'),...glyph(390,54,'10,500円')];
 const script=`<script>
 (async()=>{
  const result=document.createElement('pre');result.id='statement-ui-result';document.body.append(result);
  try{
   const check=(condition,msg)=>{if(!condition)throw Error(msg)};
   window.ledgerFiles={available:()=>true,statement:async()=>({kind:'csv',data:${JSON.stringify(bank)}}),officialGuide:async()=>true};
   switchTab('data');const before=JSON.stringify(state);
   const select=$('statementSource');select.value='resona';select.onchange();
   await chooseStatement('csv');
   check($('statementPreview').querySelectorAll('tr').length===30,'bank page length');
   check($('statementPreview').textContent.includes('読み取り専用'),'bank readonly');
   const next=[...$('statementPreview').querySelectorAll('button')].find(x=>x.textContent==='次の30行');next.click();
   check($('statementPreview').querySelectorAll('tr').length===11,'bank remainder');
   check(JSON.stringify(state)===before,'bank mutated state');
   check(typeof window.LedgerBankImport==='object','bank parser not loaded');
   select.value='yucho';select.onchange();
   window.ledgerFiles.statement=async kind=>{check(kind==='csv','Yucho route');return {kind:'csv',data:${JSON.stringify(yucho)}}};
   await chooseStatement('csv');
   check($('statementPreview').textContent.includes('ゆうちょ銀行 公式明細'),'Yucho dedicated preview');
   check($('statementPreview').textContent.includes('取引後残高の連続性：一致'),'Yucho balance check');
   check($('statementPreview').querySelectorAll('tr').length===3,'Yucho row count');
   check(JSON.stringify(state)===before,'Yucho preview mutated state');
   select.value='resona';select.onchange();
   window.ledgerFiles.statement=async kind=>{check(kind==='bankpdf','Resona native bank PDF route');return {kind:'bankpdf',pages:${JSON.stringify([page,p2])}}};
   await chooseStatement('pdf');
   check($('statementPreview').textContent.includes('りそな銀行 公式明細'),'Resona dedicated preview');
   check($('statementPreview').textContent.includes('取引後残高の連続性：一致'),'Resona balance check');
   check($('statementPreview').querySelectorAll('tr').length===3,'Resona row count');
   check(JSON.stringify(state)===before,'Resona preview mutated state');
   let p=LedgerImport.packet;LedgerImport.packet=async()=>(${JSON.stringify(packet)});
   window.ledgerFiles.statement=async()=>({kind:'csv',data:${JSON.stringify(Buffer.from(pp).toString('base64'))}});
   select.value='paypay';select.onchange();await chooseStatement('csv');LedgerImport.packet=p;
   check($('deltaPreview').textContent.includes('1件追加'),'PayPay delta preview');
   check(JSON.stringify(state)===before,'PayPay preview mutated state');
   switchTab('home');check(!$('statementPreview').children.length&&!$('deltaPreview').children.length,'preview not cleared');
   result.textContent='PASS';
  }catch(e){result.textContent='ERROR:'+e.message}
 })();
 </script>`;
 fs.writeFileSync(temp,fs.readFileSync(path.join(dir,'index.html'),'utf8').replace('</body>',script+'</body>'));
 try{
  const r=cp.spawnSync(chrome,['--headless','--user-data-dir='+profile,'--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--allow-file-access-from-files','--window-size=360,800','--virtual-time-budget=10000','--dump-dom',pathToFileURL(temp).href],{encoding:'utf8',timeout:60000,maxBuffer:16*1024*1024});
  assert.equal(r.status,0,r.stderr?.slice(-300));
  const payload=r.stdout.match(/<pre id="statement-ui-result">([^<]*)<\/pre>/)?.[1];
  assert.equal(payload,'PASS','Browser result: '+payload+'; DOM tail: '+r.stdout.slice(-600)+'; Chrome: '+r.stderr?.slice(-400));
  console.log('PASS: browser statement selection, dedicated Yucho CSV and Resona PDF previews, read-only bank pagination, PayPay delta preview, no data mutation and preview discard');
 }finally{fs.rmSync(temp,{force:true});fs.rmSync(profile,{recursive:true,force:true})}
})().catch(e=>{console.error(e.message);process.exit(1)})
