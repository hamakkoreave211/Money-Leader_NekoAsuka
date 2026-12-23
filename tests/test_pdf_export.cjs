const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const root=path.resolve(__dirname,'../app/src/main'),java=path.join(root,'java/jp/neko/moneyocr'),read=n=>fs.readFileSync(path.join(java,n),'utf8');
const activity=read('LedgerActivity.java'),preview=read('PdfPreviewActivity.java'),pdf=read('PdfExport.java'),manifest=fs.readFileSync(path.join(root,'AndroidManifest.xml'),'utf8'),paths=fs.readFileSync(path.join(root,'res/xml/pdf_preview_paths.xml'),'utf8');
const save=activity.slice(activity.indexOf('} else if (request == SAVE_PDF)'),activity.indexOf('} else if (request == SAVE_JSON)'));
assert(save.includes('PdfExport.create(this)'));assert(save.indexOf('report.write(out)')<save.indexOf('PdfExport.verify(staged)'));assert(save.indexOf('PdfExport.verify(staged)')<save.indexOf('openOutputStream(target,"wt")'));assert(save.indexOf('MessageDigest.isEqual')<save.indexOf('saved=true'));assert(save.indexOf('saved=true')<save.indexOf('showVerifiedPdf(preview)'));
assert.match(save,/if\(!saved&&staged!=null\)staged\.delete\(\)/);assert.match(save,/put\("preview",opened\)/);assert.match(activity,/setType\("application\/pdf"\).*yyyyMMdd_HHmmss/);
assert.match(activity,/case "openPdf": startOpenPdf/);assert.match(activity,/ACTION_OPEN_DOCUMENT\).addCategory\(Intent.CATEGORY_OPENABLE\).setType\("application\/pdf"\)/);assert.match(activity,/total>64L\*1024L\*1024L/);assert.match(activity,/startActivity\(new Intent\(this,PdfPreviewActivity.class\)/);assert.match(pdf,/"%PDF-"/);assert.match(pdf,/endsWith\("%%EOF"\)/);assert.match(pdf,/for\(int i=0;i<count;i\+\+\).*pdf\.openPage\(i\)/);assert.match(pdf,/page\.render\(image,null,null,PdfRenderer\.Page\.RENDER_MODE_FOR_DISPLAY\)/);assert.match(pdf,/3_200_000d/);
assert.match(preview,/PdfExport\.resolve\(this,getIntent\(\)\.getStringExtra\(FILE_NAME\)\)/);assert.match(preview,/getUriForFile\(this,getPackageName\(\)\+"\.pdf",file\)/);assert.match(preview,/ACTION_VIEW\)\.setDataAndType\(uri,"application\/pdf"\)\.addFlags\(Intent\.FLAG_GRANT_READ_URI_PERMISSION\)/);assert.match(preview,/setClipData\(ClipData\.newRawUri/);assert.match(preview,/revokeUriPermission/);assert.match(preview,/staged\.delete\(\)/);assert.match(preview,/FLAG_SECURE/);
assert.match(manifest,/android:name="\.PdfPreviewActivity" android:exported="false"/);assert.match(manifest,/android:name="\.LedgerPdfProvider"[\s\S]*?android:exported="false"[\s\S]*?android:grantUriPermissions="true"/);assert.match(paths,/<cache-path name="verified_pdf" path="pdf-preview\/"\s*\/>/);assert(!/<(?:root-path|files-path|external-path|external-files-path)/.test(paths));
// The viewport must pin all visible pages, defer sharp rendering during zoom,
 // and never draw a white placeholder over a currently available bitmap.
assert.match(preview,/cache.setVisible\(first,last\)/);
assert.match(preview,/PdfPreviewPageCache<PageImage>/);
assert.match(preview,/if\(image==null\)\{paint.setColor\(Color.WHITE\);c.drawRect\(rect,paint\);\}\s*else c.drawBitmap/);
assert.match(preview,/if\(missing>=0\)requestPage\(missing,missingWidth\);\s*else if\(upgrade>=0\)/);
assert.match(preview,/postDelayed\(refineAfterZoom,180\)/);
assert.match(preview,/if\(!firstImageShown\)\{firstImageShown=true;status.setText/);
assert.match(preview,/document.cache.clear\(\)/);
(async()=>{let message;const native={postMessage:m=>message=JSON.parse(m)},window={NekoLedgerFiles:native},src=fs.readFileSync(path.join(root,'assets/ledger-files.js'),'utf8');vm.runInNewContext(src,{window,crypto:{randomUUID:()=>Date.now().toString()},setTimeout,clearTimeout});
let result=window.ledgerFiles.pdf('{}');assert.equal(message.type,'pdf');native.onmessage({data:JSON.stringify({id:message.id,saved:true,preview:false})});assert.equal((await result).preview,false);
result=window.ledgerFiles.pdf('{}');native.onmessage({data:JSON.stringify({id:message.id,saved:true,preview:true})});assert.equal((await result).preview,true);
result=window.ledgerFiles.pdf('{}');native.onmessage({data:JSON.stringify({id:message.id,error:'PDFの作成・表示検査に失敗しました。'})});await assert.rejects(result,/表示検査/);
result=window.ledgerFiles.openPdf();assert.equal(message.type,'openPdf');native.onmessage({data:JSON.stringify({id:message.id,opened:true})});assert.equal(await result,true);
for(const mode of ['print','share']){result=window.ledgerFiles.printPdf();assert.equal(message.type,'printPdf');assert(!Object.hasOwn(message,'data'));native.onmessage({data:JSON.stringify({id:message.id,mode})});assert.equal(await result,mode);}
result=window.ledgerFiles.printPdf();native.onmessage({data:JSON.stringify({id:message.id,mode:'printed'})});await assert.rejects(result);
result=window.ledgerFiles.printPdf();native.onmessage({data:JSON.stringify({id:message.id,error:'PDF選択を中止しました。'})});await assert.rejects(result,/中止/);
const print=read('SavedPdfPrint.java'),html=fs.readFileSync(path.join(root,'assets/index.html'),'utf8');
assert.match(activity,/case "printPdf": startOpenPdf\(id,reply,true\)/);
const selected=activity.slice(activity.indexOf('} else if (request == OPEN_SAVED_PDF)'),activity.indexOf('} else if (request == SAVE_PDF)'));
assert(selected.indexOf('PdfExport.verify(staged)')<selected.indexOf('SavedPdfPrint.choose'));
assert(html.indexOf("addPdfAction('保存済みPDFを開く'")<html.indexOf("addPdfAction('PDFを印刷'"));
assert.match(print,/Intent.ACTION_SEND/);assert.match(print,/setType\("application\/pdf"\)/);assert.match(print,/putExtra\(Intent.EXTRA_STREAM,uri\)/);assert.match(print,/FLAG_GRANT_READ_URI_PERMISSION/);
assert(!print.includes('FLAG_GRANT_WRITE_URI_PERMISSION'));assert.match(print,/Intent.createChooser/);assert.match(print,/PdfPrintCopy.copy\(in,out,signal::isCanceled\)/);assert.match(print,/new PageRange\(0,pages-1\)/);
result=window.ledgerFiles.backup('{}');native.onmessage({data:JSON.stringify({id:message.id,saved:true,verified:true})});assert.equal(await result,true);
console.log('PASS: staged PDF envelope and all-page render, readback before preview, private cache, MIME, scoped read grant, delayed deletion and bridge result/error handling');
})().catch(e=>{console.error(e);process.exitCode=1});
