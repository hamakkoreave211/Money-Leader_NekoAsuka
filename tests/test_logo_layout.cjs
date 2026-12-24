// Real-browser layout check on CI runners equipped with Chrome; no user state.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const chrome=process.env.CHROME_BIN||['google-chrome','google-chrome-stable'].map(x=>cp.spawnSync('which',[x],{encoding:'utf8'}).stdout?.trim()).find(Boolean);
if(!chrome){console.log('SKIP: Chrome binary not available for visual geometry check');process.exit(0)}
const dir=path.resolve(__dirname,'../app/src/main/assets'),tmp=path.join(dir,'.logo-layout-test-'+process.pid+'.html');
const source=fs.readFileSync(path.join(dir,'index.html'),'utf8');
const script=`<script>
(async()=>{
 const result=document.createElement('pre');result.id='logo-test-result';document.body.append(result);
 try {
 // Real WebView-equivalent PNG decode for an actual browser-created image.
 const logoCanvas=document.createElement('canvas');logoCanvas.width=32;logoCanvas.height=16;
 logoCanvas.getContext('2d').fillRect(0,0,32,16);
 const candidate=logoCanvas.toDataURL('image/png');
 const decoded=await checkLogoImageBackup(JSON.stringify({schema:LOGO_BACKUP_SCHEMA,images:{PayPay:candidate}}));
 if(decoded.PayPay!==candidate)throw Error('Image backup round trip failed');
 const fixture=document.createElement('section');fixture.id='test-logo-fixture';fixture.style.cssText='width:340px;padding:4px;margin:10px auto;background:#fff';
 const scroll=document.createElement('div');scroll.className='ledger-scroll';const table=document.createElement('table');table.className='ledger-table';table.style.width='100%';fixture.append(scroll);scroll.append(table);document.body.append(fixture);
 for(const name of Object.keys(builtinLogoFiles)) {
   const tr=document.createElement('tr');const td=Object.hasOwn(retailerLogoFiles,name)?merchantCell(name,'store-display-cell'):ledgerServiceCell(name,'service-cell',true);
   const t=categoryEntryCell(name,'category-cell',name,'entry:test-'+builtinLogoFiles[name],'expense');t.style.height='62px';tr.append(td,t);table.append(tr);
 }
 for(const name of ['ホビーセンターカトー オンライン','マクドナルド 北野田駅東口店','セブンイレブン 南海天下茶屋駅','BOOKOFF オンライン','モノタロウ','Google Play','Yahoo!ショッピング','Yahoo!フリマ','マクドナルド 非常に長い店舗名称の表示試験東口特別店舗']){
   const tr=document.createElement('tr');const td=merchantCell(name,'store-display-cell');const t=document.createElement('td');t.textContent='銀行・店舗';t.style.height='86px';tr.append(td,t);table.append(tr);
 }

 // Data-URL canvas projections can replace src while decode() is pending.
 // Observe the final loaded images, not an obsolete decode promise.
 const sleep=ms=>new Promise(r=>setTimeout(r,ms)),images=[...fixture.querySelectorAll("img")];
 const loaded=()=>document.fonts.status==='loaded'&&images.every(i=>i.complete&&i.naturalWidth>0&&i.hasAttribute('data-flat-artwork'));
 for(let attempt=0;attempt<80&&!loaded();attempt++)await sleep(100);
 if(!loaded())throw Error('Logo or font did not finish loading');
 await sleep(500);
 function rect(el){const r=el.getBoundingClientRect();return {width:r.width,height:r.height,cx:r.x+r.width/2,cy:r.y+r.height/2}}
 const out=[...fixture.querySelectorAll('tr')].map(tr=>{const td=tr.cells[0],im=td.querySelector('img'),group=td.querySelector('.merchant-plate')||td.querySelector('.ledger-service-label')||td.querySelector('.pay-tag'),branch=td.querySelector('.merchant-branch'),online=td.querySelector('.store-badge'),caption=td.querySelector('.store-badge-caption');return {name:im.alt||group.title,im:rect(im),cell:rect(td),group:rect(group),branch:branch?rect(branch):null,online:online?rect(online):null,caption:caption?rect(caption):null,flat:im.getAttribute("data-flat-artwork"),captionText:caption?.textContent,storeName:online?.getAttribute('data-store-name'),filter:getComputedStyle(im).filter,captionColor:caption?getComputedStyle(caption).color:null,captionWeight:caption?getComputedStyle(caption).fontWeight:null,captionStroke:caption?getComputedStyle(caption).webkitTextStrokeWidth:null,captionSize:caption?getComputedStyle(caption).fontSize:null,captionSpacing:caption?getComputedStyle(caption).letterSpacing:null,captionFont:caption?getComputedStyle(caption).fontFamily:null,onlineColor:online?getComputedStyle(online).backgroundColor:null,onlineTexture:online?getComputedStyle(online).backgroundImage:null,objectFit:getComputedStyle(im).objectFit,pair:tr.cells[1]?.querySelector('img')?rect(tr.cells[1].querySelector('img')):null,pairArtwork:tr.cells[1]?.querySelector('img')?.getAttribute('data-flat-artwork')};});
 result.textContent=btoa(unescape(encodeURIComponent(JSON.stringify(out))));
 }catch(e){result.textContent='ERROR:'+e.message}
})();
</script>`;
fs.writeFileSync(tmp,source.replace(/<\/body>/i,script+'</body>'));
try {
 const r=cp.spawnSync(chrome,['--headless','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--allow-file-access-from-files','--window-size=360,800','--virtual-time-budget=30000','--dump-dom',pathToFileURL(tmp).href],{encoding:'utf8',timeout:60000,maxBuffer:16*1024*1024});
 assert.equal(r.status,0,'Chrome failed: '+r.stderr?.slice(-1200));
 const payload=r.stdout.match(/<pre id="logo-test-result">([^<]*)<\/pre>/)?.[1];
 assert(payload&&!payload.startsWith('ERROR:'),'Missing visual geometry result: '+payload+'; DOM tail: '+r.stdout.slice(-700)+'; Chrome: '+r.stderr?.slice(-500));
 const out=JSON.parse(Buffer.from(payload,'base64').toString('utf8'));
 assert.equal(out.length,45);
 for(const row of out){
   assert(row.im.width>=125&&row.im.width<=128,row.name);assert.equal(row.objectFit,'fill',row.name);assert(row.flat,'original artwork projection '+row.name);if(row.pair){assert.equal(row.im.width,row.pair.width,row.name+' paired width');assert.equal(row.im.height,row.pair.height,row.name+' paired height');assert.equal(row.flat,row.pairArtwork,row.name+' paired artwork')}
   if(row.online){
     assert.equal(row.online.width,128);assert.equal(row.online.height,row.caption?46:32);
     if(!row.caption){assert(Math.abs(row.im.cy-row.cell.cy)<1.1,row.name);continue;}
     assert.match(row.captionText,/^【.+】$/);
     assert.equal(row.im.height,30,row.name+' identical full-size upper logo');
     assert.equal(row.captionWeight,'700');assert(Math.abs(parseFloat(row.captionStroke)-.26)<.01,row.name+' PDF-style screen caption stroke');assert(row.captionFont.includes('Ledger Japanese'));assert(parseFloat(row.captionSize)>=11);
     assert(!row.branch);assert(Math.abs(row.caption.cx-row.online.cx)<1);assert(row.caption.cy>row.im.cy);assert(Math.abs(row.online.cy-row.cell.cy)<1.1);
     assert(row.caption.cy+row.caption.height/2<=row.online.cy+row.online.height/2+.1);assert(row.caption.width<=row.online.width+.5,row.captionText+' clips');
     if(row.storeName==='ホビーセンターカトー'){assert.equal(row.captionText,'【オンライン】');assert.equal(row.captionColor,'rgb(255, 255, 255)');assert.equal(row.onlineColor,'rgb(3, 55, 1)');}
     if(row.storeName==='モノタロウ'){assert.equal(row.captionText,'【オンライン】');assert.equal(row.onlineColor,'rgb(255, 242, 199)');assert.equal(row.filter,'none');}
     if(['Yahooショッピング','Yahoo!フリマ'].includes(row.storeName)){assert.equal(row.captionText,'【オンライン】');assert.equal(row.captionColor,'rgb(201, 8, 35)');assert.equal(row.filter,'none');}
     if(row.storeName==='Google Play'){assert.equal(row.captionText,'【オンライン】');assert.equal(row.captionColor,'rgb(37, 37, 37)');}
     if(row.storeName==='マクドナルド')assert.equal(row.captionColor,'rgb(255, 203, 5)');
   }else{assert.equal(row.im.height,30,row.name);assert(Math.abs(row.im.cy-row.cell.cy)<1.1,row.name+' image y');}
   assert(Math.abs(row.group.cx-row.cell.cx)<1.1,row.name+' group x '+JSON.stringify(row));
   assert(Math.abs(row.group.cy-row.cell.cy)<1.1,row.name+' group y '+JSON.stringify(row));
   assert(Math.abs(row.im.cx-row.cell.cx)<1.1,row.name+' image x');
   if(row.branch)assert(Math.abs(row.branch.cx-row.cell.cx)<1.1,row.name+' branch x');
 }
 const pdf=fs.readFileSync(path.resolve(__dirname,'../app/src/main/java/jp/neko/moneyocr/ReportPdf.java'),'utf8');assert.match(pdf,/LogoBranchStyle.colors/);assert.match(pdf,/logos\/katoonline\.webp/);assert.match(pdf,/setFakeBoldText\(false\)/);
 if(process.env.KATO_PREVIEW_PATH){
  const preview=source.replace(/<\/body>/i,`<script>(async()=>{const defs=document.querySelector('svg[aria-hidden="true"]')?.cloneNode(true);document.body.replaceChildren();if(defs)document.body.append(defs);document.body.style.cssText='margin:0;background:#fff;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:repeat(3,1fr);align-items:center;justify-items:center;height:480px';for(const name of ['KATO','マクドナルド 北野田駅東口店','モノタロウ','Google Play','Yahoo!ショッピング','Yahoo!フリマ']){const badge=merchantPlate(name);badge.style.transform='scale(2.65)';badge.style.transformOrigin='center';document.body.append(badge)}await document.fonts.ready;})()</script></body>`);
  fs.writeFileSync(tmp,preview);
  const shot=cp.spawnSync(chrome,['--headless','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--allow-file-access-from-files','--hide-scrollbars','--force-device-scale-factor=1','--window-size=780,480','--virtual-time-budget=5000','--screenshot='+process.env.KATO_PREVIEW_PATH,pathToFileURL(tmp).href],{encoding:'utf8',timeout:60000});
  assert.equal(shot.status,0,shot.stderr?.slice(-500));assert(fs.statSync(process.env.KATO_PREVIEW_PATH).size>1000);
 }
 console.log('PASS: browser rendered all 36 paired account/category badges and 9 branch examples with centered coordinates');
}finally{fs.rmSync(tmp,{force:true})}
