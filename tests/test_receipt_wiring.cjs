const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const main=path.resolve(__dirname,'../app/src/main'),read=x=>fs.readFileSync(path.join(main,x),'utf8');
const manifest=read('AndroidManifest.xml'),html=read('assets/index.html'),files=read('assets/ledger-files.js');
const java='java/jp/neko/moneyocr/';
const host=read(java+'LedgerActivity.java'),service=read(java+'ReceiptNotificationService.java'),store=read(java+'ReceiptInbox.java'),candidate=read(java+'ReceiptCandidate.java');
assert(manifest.includes('android:exported="false" android:permission="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE"'));
assert(manifest.includes('android.permission.INTERNET"/>')&&!manifest.includes('android.permission.INTERNET" tools:node="remove"'));
assert(manifest.includes('android:allowBackup="false"'));
assert(!manifest.includes('android.intent.action.SEND')&&!manifest.includes('ReceiptInboxActivity'));
assert(!fs.existsSync(path.join(main,java+'ReceiptInboxActivity.java')));
assert(html.includes('id="autoReceiptStatus"')&&!html.includes('id="receiptInboxButton"'));
assert(files.includes("receiptPoll:()=>request('receiptPoll')")&&files.includes("receiptAck:ids=>request('receiptAck',ids)"));
assert(host.includes('case "receiptPoll":')&&host.includes('case "receiptAck":'));
assert(service.indexOf('!ReceiptCandidate.eligibleSource(pkg,allApps)')<service.indexOf('n.extras'));
assert(service.includes('ReceiptCandidate.unknownTitle')&&service.indexOf('ReceiptCandidate.unknownTitle')<service.indexOf('Notification.EXTRA_BIG_TEXT'));
assert(service.includes('Notification.CATEGORY_MESSAGE')&&service.includes('Notification.EXTRA_MESSAGES')&&service.includes('Notification.VISIBILITY_SECRET'));
assert(host.includes('case "receiptScope":')&&files.includes("receiptScope:enabled=>request('receiptScope',enabled)")&&html.includes('id="allAppNotifications"')&&store.includes('getBoolean("allAppTransactionNotifications",false)'));
assert(service.includes('FLAG_GROUP_SUMMARY')&&service.includes('FLAG_ONGOING_EVENT'));
assert(service.includes('getActiveNotifications()')&&service.includes('ReceiptInbox.activate(this)'));
assert(!service.includes('Log.')&&!store.includes('Log.'));
assert(store.includes('Context.MODE_PRIVATE')&&store.includes('Result.FULL')&&store.includes('LIMIT=500'));
assert(store.includes('put("id",id)')&&store.includes('Result.DUPLICATE'));
assert(!store.includes('put("body"')&&!store.includes('put("text"')&&!store.includes('put("fingerprint"'));
assert(candidate.includes('BLOCK')&&candidate.includes('matches(BLOCK,text)')&&!candidate.includes('fromText('));
assert(![host,service,store,candidate].some(x=>x.includes('ACTION_NOTIFICATION_LISTENER_SETTINGS')||x.includes('HttpURLConnection')));
assert(html.indexOf('!commit(plan.next,false,false)')<html.indexOf('await window.ledgerFiles.receiptAck([...plan.ids,...ignoredIds])'));
assert(html.includes('else automaticReviewTick()},3000)')&&html.includes("document.addEventListener('visibilitychange'"));
console.log('PASS: consent status, no settings/manual/review screen, opt-in all-app recognition, durable handoff, save before acknowledge, retry and no network');

assert(store.indexOf("if(!p.edit().putString(ITEMS,items.toString()).commit())return Result.ERROR;")<store.indexOf("notifySaved();"));
assert(host.includes("ReceiptInbox.setWakeup(receiptListener)")&&host.includes("ReceiptInbox.clearWakeup(receiptListener)")&&host.includes("receiptForeground&&!closed&&web!=null&&PAGE.equals(web.getUrl())"));
assert(html.includes("window.ledgerReceiptSignal=()=>automaticReviewTick()")&&html.includes("else automaticReviewTick()},3000)"));

assert(html.includes("receiptSyncPromise=Promise.all([syncNotificationInbox(),syncGmail().catch"));
assert(html.includes("await receiptSyncPromise;"));
assert(html.includes("if(receiptSyncRunning)return receiptSyncPromise;"));
assert(files.includes("slots={main:null,notification:null,gmail:null,chatStatus:null,deltaStatus:null}"));
assert(!/turn-next|turn-prev|rotateY\(/.test(html));

// Exercise the real bridge with overlapping channels, out-of-order delivery and invalid messages.
(async()=>{
 const vm=require('node:vm'),posted=[],native={postMessage:raw=>posted.push(JSON.parse(raw))};
 const window={NekoLedgerFiles:native};
 vm.runInNewContext(files,{window,crypto:require('node:crypto').webcrypto,setTimeout,clearTimeout});
 const g=window.ledgerFiles.gmailStatus(),n=window.ledgerFiles.receiptPoll();
 await assert.rejects(window.ledgerFiles.gmailStatus(),/別の処理/);
 native.onmessage({data:'null'});native.onmessage({data:'{}'});
 const gmail=posted.find(x=>x.type==='gmailStatus'),notice=posted.find(x=>x.type==='receiptPoll');
 assert(gmail&&notice&&gmail.id!==notice.id);
 native.onmessage({data:JSON.stringify({id:notice.id,allowed:true,connected:true,full:false,allApps:false,rows:[]})});
 assert.equal((await n).allowed,true);
 native.onmessage({data:JSON.stringify({id:gmail.id,enabled:true,linked:true,scheduled:true,status:'ready',lastSuccess:0,diagnostic:'',lastAttempt:0,rows:[]})});
 assert.equal((await g).status,'ready');
 console.log('PASS: distinct native receipt channels, out-of-order response, malformed-response guard and same-channel lock');
})().catch(e=>{console.error(e);process.exitCode=1});
