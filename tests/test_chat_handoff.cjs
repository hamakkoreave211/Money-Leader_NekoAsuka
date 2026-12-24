const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const root='app/src/main/';
const native={postMessage:s=>outgoing=JSON.parse(s)};let outgoing,serial=0;
const w={NekoLedgerFiles:native};
vm.runInNewContext(fs.readFileSync(root+'assets/ledger-files.js','utf8'),{window:w,crypto:{randomUUID:()=>String(++serial)},setTimeout,clearTimeout,Error});
const reply=v=>native.onmessage({data:JSON.stringify({id:outgoing.id,...v})});
(async()=>{
 for(const mode of ['share_with_clipboard','share','clipboard','copied_only']){
  const p=w.ledgerFiles.chatHandoff();assert.deepEqual(Object.keys(outgoing).sort(),['id','type']);assert.equal(outgoing.type,'chatHandoff');reply({mode});assert.equal(await p,mode);
 }
 for(const bad of [{mode:'success'},{completed:true},{mode:'browser'},{opened:true}]){
  const p=w.ledgerFiles.chatHandoff();reply(bad);await assert.rejects(p);
 }
 const target='https://chatgpt.com/c/11111111-2222-3333-4444-555555555555';
 for(const mode of ['target_clipboard','target_copied_only']){
  const p=w.ledgerFiles.chatHandoff(target);assert.equal(outgoing.data,target);reply({mode});assert.equal(await p,mode);
 }
 const kick=w.ledgerFiles.syncKick();assert.equal(outgoing.type,'syncKick');assert.equal(Object.hasOwn(outgoing,'data'),false);reply({gmailStarted:true});assert.equal((await kick).gmailStarted,true);
 const badKick=w.ledgerFiles.syncKick();reply({gmailStarted:'true'});await assert.rejects(badKick);
 const previous=outgoing;await assert.rejects(w.ledgerFiles.statement('pdf'));await assert.rejects(w.ledgerFiles.statement('bankpdf'));assert.equal(outgoing,previous);
 const oldPdf=w.ledgerFiles.statement('csv');reply({kind:'batch',files:[{kind:'pdf',pages:1,data:'data:image/jpeg;base64,AQ=='}]});await assert.rejects(oldPdf);
 const wrongKind=w.ledgerFiles.statement('csv');reply({kind:'json',data:'e30='});await assert.rejects(wrongKind);
 const archive=w.ledgerFiles.statement('googlezip');assert.equal(outgoing.type,'statement');assert.equal(outgoing.data,'googlezip');reply({kind:'batch',files:[{kind:'googlezip',jsons:['e30=']}]});assert.equal((await archive)[0].kind,'googlezip');
 const malformed=w.ledgerFiles.statement('googlezip');reply({kind:'batch',files:[{kind:'googlezip',jsons:['a','b','c']}]});await assert.rejects(malformed);
 const html=fs.readFileSync(root+'assets/index.html','utf8'),java=fs.readFileSync(root+'java/jp/neko/moneyocr/LedgerActivity.java','utf8'),brief=fs.readFileSync(root+'java/jp/neko/moneyocr/ChatHandoff.java','utf8');
 const statement=java.slice(java.indexOf('private void startStatement('),java.indexOf('private void startRestore('));
 assert(!statement.includes('BankPdf'));assert(!statement.includes('bankpdf'));assert(!statement.includes('pick.setType("application/pdf")'));assert(statement.includes('%PDF-'));
 assert(!html.includes("button('PDF明細を選択'"));assert(html.includes("addPdfAction('PDF保存（全帳簿を含む）'"));
 assert.match(html,/id="chatHandoff"[^>]*>ChatGPT連携/);
 assert.match(html,/入力欄を確認し、空の場合だけ貼り付けて送信してください/);
 assert.match(html,/依頼文をコピーしました。ChatGPTに貼り付けて送信してください/);
 assert.match(java,/case "syncKick":[\s\S]*?GmailConnector.silent\(this,false,null\)/);
 assert.match(java,/case "chatHandoff":[\s\S]{0,330}msg.has\("data"\)/);
 const code=java.slice(java.indexOf('private void openChatHandoff('),java.indexOf('private void startStatement('));
 assert.match(code,/Intent.ACTION_SEND/);assert(code.indexOf("setPrimaryClip")<code.indexOf("Intent.ACTION_SEND"));assert.match(code,/setClipData\(clip\)/);assert.match(code,/setPackage\(ChatHandoff.PACKAGE\)/);
 assert.match(code,/getLaunchIntentForPackage\(ChatHandoff.PACKAGE\)/);
 assert.match(code,/https:\/\/chatgpt.com\//);
 assert.doesNotMatch(code,/getSharedPreferences|openInputStream|openOutputStream|evaluateJavascript|msg.opt|backupJson/);
 for(const word of ['2026年10月1日','読み取り専用','本人','二重計上','定期配信タスク','現金出納帳','預金出納帳','電子決済帳','購入履歴','総勘定元帳','収支計算書','完了と報告しない'])assert(brief.includes(word),word);
 for(const obsolete of ["オオサカガス→水道光熱費", "KDDI→通信費（携帯代）", "APソフトバンク→通信費（WiFi代）", "摘要の部分一致の例だよ"])assert(!brief.includes(obsolete),obsolete);
 assert(brief.includes("正式な勘定科目名と登録済みルールを各帳簿に反映"));
 assert.match(brief,/PACKAGE="com.openai.chatgpt"/);
 assert.match(fs.readFileSync(root+'AndroidManifest.xml','utf8'),/package android:name="com.openai.chatgpt"/);
 console.log('PASS: explicit ChatGPT handoff, fixed non-sensitive brief, validated result, no automatic completion or direct financial write');
})().catch(e=>{console.error(e);process.exit(1)});
