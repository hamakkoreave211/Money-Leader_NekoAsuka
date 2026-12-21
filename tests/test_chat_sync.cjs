const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const code=fs.readFileSync('app/src/main/assets/ledger-files.js','utf8');
let outgoing;
const native={postMessage:s=>outgoing=JSON.parse(s)};
const w={NekoLedgerFiles:native};
vm.runInNewContext(code,{window:w,crypto:{randomUUID:()=> 'probe'},setTimeout,clearTimeout,Error});
(async()=>{
 const p=w.ledgerFiles.chatSyncConnect();
 assert.equal(outgoing.type,'chatSyncConnect');
 native.onmessage({data:JSON.stringify({id:outgoing.id,linked:true,revision:1,challenge:'a'.repeat(32)})});
 assert.equal((await p).revision,1);
 for(const bad of [{linked:true,revision:0,challenge:'a'.repeat(32)},{linked:true,revision:1,challenge:'x'},{linked:'true'}]){
  const p=w.ledgerFiles.chatSyncCheck();
  native.onmessage({data:JSON.stringify({id:outgoing.id,...bad})});
  await assert.rejects(p);
 }
 const d=w.ledgerFiles.chatSyncDisconnect();
 native.onmessage({data:JSON.stringify({id:outgoing.id,linked:false})});
 assert.equal((await d).linked,false);
 const java=fs.readFileSync('app/src/main/java/jp/neko/moneyocr/ChatSyncLink.java','utf8');
 assert.match(java,/takePersistableUriPermission\(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION\)/);
 assert.match(java,/optJSONArray\("rows"\).length\(\)!=0/);
 assert.doesNotMatch(java,/openOutputStream|FLAG_GRANT_WRITE_URI_PERMISSION/);
 const html=fs.readFileSync('app/src/main/assets/index.html','utf8');
 assert.match(html,/id="chatSyncConnect"/);
 console.log('PASS: read-only probe bridge responses and invalid responses, empty probe only, no ledger writes');
})().catch(e=>{console.error(e);process.exit(1)});
