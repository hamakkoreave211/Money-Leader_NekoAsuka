package jp.neko.moneyocr;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.PermissionRequest;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONObject;
import org.json.JSONArray;
import org.json.JSONException;

import java.io.ByteArrayInputStream;
import java.io.OutputStream;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.ArrayList;
import java.util.LinkedHashSet;

/** Local-only ledger host. Only its top-level trusted origin can request native operations. */
public final class LedgerActivity extends Activity {
    static final String ORIGIN = "https://appassets.androidplatform.net";
    static final String PAGE = ORIGIN + "/assets/index.html";
    private static final int LOAD_JSON = 202, SAVE_JSON = 203, SAVE_PDF = 204, LOAD_LOGO = 205, LOAD_STATEMENT = 206, OPEN_SAVED_PDF = 207, CHAT_SYNC_DOCUMENT = 209, AUTO_DELTA_DOCUMENT = 210, AUTO_BACKUP_DOCUMENT = 211, ITEM_EVIDENCE_DOCUMENT = 212;
    private static final int MAX_BACKUP = BackupIntegrity.MAX_BYTES;
    private static final int MAX_IMPORT = 5 * 1024 * 1024;
    private WebView web;
    private boolean closed, receiptForeground;
    private final Handler receiptHandler=new Handler(Looper.getMainLooper());
    private final Runnable receiptWake=()->{
        if(receiptForeground&&!closed&&web!=null&&PAGE.equals(web.getUrl()))
            web.evaluateJavascript("if(typeof window.ledgerReceiptSignal==='function')window.ledgerReceiptSignal()",null);
    };
    private final Runnable receiptListener=()->{
        receiptHandler.removeCallbacks(receiptWake);
        receiptHandler.postDelayed(receiptWake,100);
    };
    private JavaScriptReplyProxy backupReply;
    private String backupId, backupJson;
    private JavaScriptReplyProxy restoreReply;
    private String restoreId, logoId;
    private JavaScriptReplyProxy logoReply;
    private String statementId, statementType;
    private JavaScriptReplyProxy statementReply;
    private boolean writing;
    private String chatLinkId;
    private JavaScriptReplyProxy chatLinkReply;
    private String itemEvidenceId;
    private JavaScriptReplyProxy itemEvidenceReply;
    private String autoDeltaId;
    private JavaScriptReplyProxy autoDeltaReply;
    private String autoBackupId, autoBackupJson;
    private JavaScriptReplyProxy autoBackupReply;
    private String pdfId;
    private ReportPdf pdfReport;
    private JavaScriptReplyProxy pdfReply;
    private String openPdfId;
    private boolean openPdfForPrint;
    private JavaScriptReplyProxy openPdfReply;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        PdfExport.cleanup(this);
        web = new WebView(this);
        setContentView(web);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setCacheMode(android.webkit.WebSettings.LOAD_NO_CACHE); // Bundled assets must match the installed APK.
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setAllowFileAccessFromFileURLs(false);
        web.getSettings().setAllowUniversalAccessFromFileURLs(false);
        web.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);
        web.getSettings().setSupportMultipleWindows(false);
        web.getSettings().setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        // Native Gmail API uses Internet. This WebView may access only bundled ledger assets.
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !request.isForMainFrame() || !PAGE.equals(request.getUrl().toString());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (PAGE.equals(url) || (ORIGIN + "/assets/ledger-files.js").equals(url) || (ORIGIN + "/assets/ledger-logo-artwork.js").equals(url) || (ORIGIN + "/assets/ledger-notifications.js").equals(url) || (ORIGIN + "/assets/ledger-service-reconcile.js").equals(url) || (ORIGIN + "/assets/ledger-auto-delta.js").equals(url) || (ORIGIN + "/assets/ledger-capacity.js").equals(url) || (ORIGIN + "/assets/ledger-data.js").equals(url) || (ORIGIN + "/assets/ledger-paypay.js").equals(url) || (ORIGIN + "/assets/ledger-import.js").equals(url) || (ORIGIN + "/assets/ledger-bank-import.js").equals(url) || (ORIGIN + "/assets/ledger-export-import.js").equals(url) || (ORIGIN + "/assets/ledger-projection-audit.js").equals(url)
                    || (ORIGIN + "/assets/ledger-official-sync.js").equals(url)
                    || (ORIGIN + "/assets/ledger-official-transaction.js").equals(url) || (ORIGIN + "/assets/ledger-pen-ja.ttf").equals(url) || (ORIGIN + "/assets/ledger-pen-regular.woff2").equals(url) || (ORIGIN + "/assets/ledger-pen-bold.woff2").equals(url) || (ORIGIN + "/assets/kato-label.otf").equals(url) || ((request.getUrl().getScheme().equals("https")) && "appassets.androidplatform.net".equals(request.getUrl().getHost()) && url.matches(java.util.regex.Pattern.quote(ORIGIN)+"/assets/logos/[a-z]+\\.webp"))) {
                    WebResourceResponse response = loader.shouldInterceptRequest(request.getUrl());
                    if (response != null) return response;
                }
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden",
                    Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) { request.deny(); }

        });
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            new AlertDialog.Builder(this).setTitle("Android System WebViewの更新が必要です")
                .setMessage("安全なファイル管理に対応するWebViewが必要です。Google Playで更新してください。")
                .setPositiveButton("閉じる", (d,w)->finish()).setCancelable(false).show();
            return;
        }
        WebViewCompat.addWebMessageListener(web, "NekoLedgerFiles", Collections.singleton(ORIGIN),
            (view, message, sourceOrigin, isMainFrame, reply) -> {
                if (closed || !isMainFrame || !ORIGIN.equals(sourceOrigin.toString()) || !PAGE.equals(view.getUrl())) return;
                String data;
                try { data = message.getData(); } catch (RuntimeException e) { return; }
                if (data == null || data.length() > MAX_BACKUP * 2) return;
                handle(data, reply);
            });
        web.loadUrl(PAGE);
    }
    @Override protected void onResume(){
        super.onResume();
        receiptForeground=true;ReceiptInbox.setWakeup(receiptListener);
        receiptListener.run();
        AutoSyncCoordinator.ensureScheduled(this);
        ChatSyncScheduler.ensure(this);
        AutoDeltaScheduler.ensure(this);
        ItemEvidenceScheduler.ensure(this);
        AutoSyncCoordinator.checkNotification(this,false);
        GmailConnector.schedule(this);GmailConnector.silent(this,false,null);
    }
    @Override protected void onPause(){
        receiptForeground=false;ReceiptInbox.clearWakeup(receiptListener);
        receiptHandler.removeCallbacks(receiptWake);
        super.onPause();
    }
    private void openOfficialSite(String id,String service,JavaScriptReplyProxy reply){
        if(busy()){error(reply,id,"別の処理が実行中です。");return;}
        OfficialConnections.Site site=OfficialConnections.find(service);
        if(!OfficialConnections.openable(site)){error(reply,id,"公式ログイン先は未確認です。");return;}
        try{
            if("app".equals(site.mode)&&!site.pkg.isEmpty()){
                Intent official=getPackageManager().getLaunchIntentForPackage(site.pkg);
                if(official!=null){
                    startActivity(official);send(reply,new JSONObject().put("id",id).put("opened",true).put("mode","app").toString());return;
                }
            }
            // Browser owns TLS, page contents, credentials, cookies and authentication.
            // No remote page is ever loaded in the trusted ledger WebView.
            Uri uri=Uri.parse(site.url);
            new androidx.browser.customtabs.CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(this,uri);
            send(reply,new JSONObject().put("id",id).put("opened",true).put("mode","browser").toString());
        }catch(JSONException|RuntimeException e){error(reply,id,"公式サイト・アプリを開けませんでした。");}
    }
    private boolean busy() { return backupId!=null||restoreId!=null||pdfId!=null||openPdfId!=null||logoId!=null||statementId!=null||chatLinkId!=null||autoDeltaId!=null||autoBackupId!=null||itemEvidenceId!=null||writing; }
    private void handle(String raw, JavaScriptReplyProxy reply) {
        String id = null;
        try {
            JSONObject msg = new JSONObject(raw);
            id = msg.optString("id", "");
            if (!id.matches("[A-Za-z0-9_-]{1,80}")) throw new IllegalArgumentException("id");
            String type = msg.optString("type");
            switch (type) {
                case "serviceRustPreview":
                    if(raw.length()>4*1024*1024||busy()){error(reply,id,"照合する明細が多すぎるか、別の処理中です。");break;}
                    runServiceRustPreview(id,msg.optJSONObject("data"),reply);break;
                case "paypayRustPreview":
                    if(raw.length()>3*1024*1024||busy()){error(reply,id,"照合する明細が多すぎるか、別の処理中です。");break;}
                    runPayPayRustPreview(id,msg.optJSONObject("data"),reply);break;
                case "reconcileSelfTest":
                    if(msg.has("data")||busy()){error(reply,id,"照合確認を実行できません。");break;}
                    try {
                        int checks=ReconciliationEvidence.selfTest();
                        send(reply,new JSONObject().put("id",id).put("verified",true).put("checks",checks).toString());
                    }catch(RuntimeException|LinkageError e){error(reply,id,"Rust照合エンジンの確認に失敗しました。");}
                    break;
                case "autoBackupConnect":
                    if(busy()||!(msg.opt("data") instanceof String)||msg.optString("data").isEmpty()||msg.optString("data").getBytes(StandardCharsets.UTF_8).length>MAX_BACKUP){error(reply,id,"バックアップの許可または容量を確認してください。");break;}
                    autoBackupId=id;autoBackupReply=reply;autoBackupJson=msg.optString("data");
                    Intent autoBackupPick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/json","text/plain","application/octet-stream"})
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                    try{startActivityForResult(autoBackupPick,AUTO_BACKUP_DOCUMENT);}
                    catch(RuntimeException e){autoBackupId=null;autoBackupReply=null;autoBackupJson=null;error(reply,id,"自動バックアップ先を選択できませんでした。");}
                    break;
                case "autoBackupStatus": case "autoBackupDisconnect": case "autoBackupSync": case "autoBackupRevalidate":
                    if(busy()){error(reply,id,"別の処理が実行中です。");break;}
                    if(("autoBackupSync".equals(type)||"autoBackupRevalidate".equals(type))&&(!(msg.opt("data") instanceof String)||msg.optString("data").isEmpty()||msg.optString("data").getBytes(StandardCharsets.UTF_8).length>MAX_BACKUP)){error(reply,id,"バックアップ形式・容量が不正です。");break;}
                    runAutoBackup(id,reply,type,null,msg.optString("data"));break;
                case "itemEvidenceConnect":
                    if(busy()||!Boolean.TRUE.equals(msg.opt("data"))){error(reply,id,"補完の許可または他の処理をご確認ください。");break;}
                    itemEvidenceId=id;itemEvidenceReply=reply;
                    Intent itemPick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/json","text/plain","application/octet-stream"})
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                    try{startActivityForResult(itemPick,ITEM_EVIDENCE_DOCUMENT);}
                    catch(RuntimeException e){itemEvidenceId=null;itemEvidenceReply=null;error(reply,id,"補完専用ファイルを選択できませんでした。");}
                    break;
                case "itemEvidenceStatus":
                    try{send(reply,ItemEvidenceLink.status(this).put("id",id).toString());}
                    catch(Exception e){error(reply,id,"補完ファイルの接続状態を確認できませんでした。");}
                    break;
                case "itemEvidenceRead": case "itemEvidenceDisconnect":
                    if(busy()){error(reply,id,"別の処理が実行中です。");break;}
                    runItemEvidence(id,reply,null,"itemEvidenceDisconnect".equals(type));break;
                case "autoDeltaConnect":
                    if(busy()||!Boolean.TRUE.equals(msg.opt("data"))){error(reply,id,"自動反映の許可または他の処理をご確認ください。");break;}
                    autoDeltaId=id;autoDeltaReply=reply;
                    Intent deltaPick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/json","text/plain","application/octet-stream"})
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                    try{startActivityForResult(deltaPick,AUTO_DELTA_DOCUMENT);}
                    catch(RuntimeException e){autoDeltaId=null;autoDeltaReply=null;error(reply,id,"自動反映ファイルを選択できませんでした。");}
                    break;
                case "autoDeltaStatus":
                    try{send(reply,AutoDeltaLink.status(this).put("id",id).toString());}
                    catch(Exception e){error(reply,id,"自動反映先を確認できませんでした。");}
                    break;
                case "autoDeltaRead": case "autoDeltaDisconnect":
                    if(busy()){error(reply,id,"別の処理が実行中です。");break;}
                    runAutoDelta(id,reply,null,"autoDeltaDisconnect".equals(type));break;
                case "chatSyncConnect":
                    if(busy()){error(reply,id,"別の処理が実行中です。");break;}
                    chatLinkId=id;chatLinkReply=reply;
                    Intent chatPick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/json","text/plain","application/octet-stream"})
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                    try{startActivityForResult(chatPick,CHAT_SYNC_DOCUMENT);}
                    catch(RuntimeException e){chatLinkId=null;chatLinkReply=null;error(reply,id,"連携ファイルを選択できませんでした。");}
                    break;
                case "chatSyncStatus":
                    try{send(reply,ChatSyncLink.snapshot(this).put("id",id).toString());}
                    catch(Exception e){error(reply,id,"定期連携状態を確認できませんでした。");}
                    break;
                case "chatSyncConfigure":
                    if(!(msg.opt("data") instanceof Boolean)){error(reply,id,"設定値が不正です。");break;}
                    try{send(reply,ChatSyncLink.configure(this,(Boolean)msg.opt("data")).put("id",id).toString());}
                    catch(Exception e){error(reply,id,"定期連携を設定できませんでした。");}
                    break;
                case "chatSyncTest":
                    if(!ChatSyncScheduler.test(this)){error(reply,id,"バックグラウンド確認を予約できませんでした。");break;}
                    try{send(reply,ChatSyncLink.snapshot(this).put("id",id).toString());}
                    catch(Exception e){error(reply,id,"定期連携状態を確認できませんでした。");}
                    break;
                case "chatHandoff": case "categoryHandoff": case "logoHandoff":
                    if(busy()){error(reply,id,"別の処理中です。");break;}
                    String target=msg.has("data")?ChatHandoff.normalizeTarget(msg.opt("data")):null;
                    if(msg.has("data")&&target==null){error(reply,id,"連携先URLが不正です。");break;}
                    openChatHandoff(id,reply,target,"categoryHandoff".equals(type)?ChatHandoff.CATEGORY_PROMPT:"logoHandoff".equals(type)?ChatHandoff.LOGO_PROMPT:ChatHandoff.PROMPT);break;
                case "chatSyncCheck": case "chatSyncDisconnect":
                    if(busy()){error(reply,id,"別の処理が実行中です。");break;}
                    runChatLink(id,reply,null,"chatSyncDisconnect".equals(type));break;
                case "restore": startRestore(id,reply);break;
                case "backup": startBackup(id, msg.optString("data"), reply); break;
                case "logoBackupExport":
                    if(!(msg.opt("data") instanceof String)||msg.optString("data").getBytes(StandardCharsets.UTF_8).length>1105000){error(reply,id,"ロゴ画像バックアップの形式・容量が不正です。");break;}
                    startBackup(id,msg.optString("data"),reply,"Aurelia Ledger【ロゴ画像バックアップ】.json");break;
                case "restoreCheckpointSave": case "restoreCheckpointRead":
                    runRestoreCheckpoint(id,type,msg.optJSONObject("data"),reply);break;
                case "restoreCheckpointExport":
                    JSONObject checkpointExport=msg.optJSONObject("data");
                    if(checkpointExport==null||!(checkpointExport.opt("raw") instanceof String)||!validCheckpointKind(checkpointExport.optString("kind"))){error(reply,id,"退避データの形式が不正です。");break;}
                    startBackup(id,checkpointExport.optString("raw"),reply,"raw".equals(checkpointExport.optString("kind"))?"Aurelia Ledger【読込不能原本】.json":"alternate".equals(checkpointExport.optString("kind"))?"Aurelia Ledger【退避復元前】.json":"Aurelia Ledger【復元前退避】.json");break;
                case "pdf": startPdf(id,msg.optString("data"),reply);break;
                case "openPdf": startOpenPdf(id,reply,false);break;
                case "printPdf": startOpenPdf(id,reply,true);break;
                case "logo": startLogo(id,reply);break;
                case "statement": startStatement(id,msg.optString("data"),reply);break;
                case "syncKick":
                    // A foreground handoff requests only previously granted retrieval.
                    // Respect stop, minimum interval, and Google account pin; never prompt.
                    if(msg.has("data")||!receiptForeground){error(reply,id,"前面で実行してください。");break;}
                    AutoSyncCoordinator.checkNotification(this,false);
                    boolean started=GmailConnector.silent(this,false,null);
                    send(reply,new JSONObject().put("id",id).put("gmailStarted",started).toString());break;
                case "gmailStatus":
                    GmailConnector.continueIfMore(this);
                    send(reply,GmailConnector.snapshot(this).put("id",id).toString());break;
                case "gmailConnect":
                    if(busy()){error(reply,id,"別の処理が実行中です。");break;}
                    GmailConnector.connect(this);send(reply,GmailConnector.snapshot(this).put("id",id).toString());break;
                case "gmailDisconnect":
                    if(!GmailConnector.disconnect(this)){error(reply,id,"Gmail自動取得停止の保存に失敗しました。再実行してください。");break;}
                    send(reply,GmailConnector.snapshot(this).put("id",id).toString());break;
                case "gmailAck":
                    if(!ReceiptInbox.acknowledgeGmail(this,msg.optJSONArray("data"))){error(reply,id,"Gmailの保存確認に失敗しました。");break;}
                    send(reply,new JSONObject().put("id",id).put("saved",true).toString());break;
                case "receiptPoll":
                    boolean allowed=ReceiptNotificationService.allowed(this);
                    if(!allowed)ReceiptInbox.deactivate(this);
                    send(reply,new JSONObject().put("id",id).put("allowed",allowed)
                        .put("connected",ReceiptNotificationService.connected).put("allApps",ReceiptInbox.allApps(this)).put("rows",ReceiptInbox.list(this))
                        .put("full",ReceiptInbox.missedBecauseFull(this)).toString());
                    break;
                case "receiptScope":
                    Object scope=msg.opt("data");
                    if(!(scope instanceof Boolean)||!ReceiptInbox.configureAllApps(this,(Boolean)scope)){
                        error(reply,id,"通知の対象設定を保存できませんでした。");break;
                    }
                    if((Boolean)scope)ReceiptNotificationService.rescanActive(this);
                    send(reply,new JSONObject().put("id",id).put("allApps",ReceiptInbox.allApps(this)).toString());break;
                case "receiptAck":
                    if(!ReceiptInbox.acknowledge(this,msg.optJSONArray("data"))){error(reply,id,"通知の保存確認に失敗しました。");break;}
                    send(reply,new JSONObject().put("id",id).put("saved",true).toString());
                    break;
                case "officialGuide": openOfficialGuide(id,msg.optString("data"),reply);break;
                case "officialSite": openOfficialSite(id,msg.optString("data"),reply);break;
                case "connectionStatus": send(reply,AutoSyncCoordinator.snapshot(this).put("id",id).toString());break;
                case "syncConfigure":
                    if(!AutoSyncCoordinator.configure(this,msg.optString("data"))){error(reply,id,"定期実行間隔を保存できませんでした。");break;}
                    AutoSyncCoordinator.checkNotification(this,false);
                    GmailConnector.schedule(this);
                    send(reply,AutoSyncCoordinator.snapshot(this).put("id",id).toString());
                    break;
                default: error(reply,id,"未対応の操作です。");
            }
        } catch (JSONException | IllegalArgumentException e) {
            if (id != null && id.matches("[A-Za-z0-9_-]{1,80}")) error(reply,id,"要求形式が不正です。");
        }
    }
    private static long exactLong(Object v){
        if(!(v instanceof Integer)&&!(v instanceof Long))throw new IllegalArgumentException("number");
        return ((Number)v).longValue();
    }
    private static PayPayReconciliation.Record[] paypayRows(JSONArray a,int limit)throws JSONException{
        if(a==null||a.length()>limit)throw new IllegalArgumentException("rows");
        PayPayReconciliation.Record[] rows=new PayPayReconciliation.Record[a.length()];
        for(int i=0;i<rows.length;i++){
            JSONArray r=a.getJSONArray(i);if(r.length()!=5||!(r.get(0) instanceof String))throw new IllegalArgumentException("row");
            long date=exactLong(r.get(1)),event=exactLong(r.get(2)),amount=exactLong(r.get(3)),funding=exactLong(r.get(4));
            if(date<20000101||date>20991231||event<1||event>8||funding<1||funding>9)throw new IllegalArgumentException("range");
            rows[i]=new PayPayReconciliation.Record((String)r.get(0),(int)date,(int)event,amount,(int)funding);
        }
        return rows;
    }
    private static ServiceReconciliation.Record[] serviceRows(JSONArray a,int limit)throws JSONException{
        if(a==null||a.length()>limit)throw new IllegalArgumentException("rows");
        ServiceReconciliation.Record[] rows=new ServiceReconciliation.Record[a.length()];
        for(int i=0;i<rows.length;i++){
            JSONArray r=a.getJSONArray(i);
            if(r.length()!=8||!(r.get(0) instanceof String)||(!r.isNull(1)&&!(r.get(1) instanceof String)))throw new IllegalArgumentException("row");
            long date=exactLong(r.get(2)),event=exactLong(r.get(3)),amount=exactLong(r.get(4)),status=exactLong(r.get(5)),funding=exactLong(r.get(6)),channel=exactLong(r.get(7));
            if(date<0||date>20991231||event<1||event>8||status<1||status>4||funding<1||funding>9||channel<4||channel>6)throw new IllegalArgumentException("range");
            rows[i]=new ServiceReconciliation.Record((String)r.get(0),r.isNull(1)?null:(String)r.get(1),(int)date,(int)event,amount,(int)status,(int)funding,(int)channel);
        }
        return rows;
    }
    private void runServiceRustPreview(String id,JSONObject data,JavaScriptReplyProxy reply){
        if(data==null||data.length()!=4||!Boolean.TRUE.equals(data.opt("confirmed"))||!(data.opt("service") instanceof String)){error(reply,id,"同じサービスアカウントの明細であることを確認してください。");return;}
        writing=true;
        try{
            new Thread(()->{
                String result=null;
                try{
                    ServiceReconciliation.Record[] incoming=serviceRows(data.optJSONArray("incoming"),1024),known=serviceRows(data.optJSONArray("known"),20000);
                    int[] plan=ServiceReconciliation.preview(data.getString("service"),true,incoming,known);
                    if(plan[0]!=0)throw new IllegalStateException("native preview");
                    JSONArray decisions=new JSONArray();
                    for(int i=0;i<incoming.length;i++){int code=plan[1+2*i],arg=plan[2+2*i];if(code==ReconciliationEvidence.NEW_CANDIDATE)throw new IllegalStateException("reference-only input");decisions.put(new JSONArray().put(code).put(code==ReconciliationEvidence.REVIEW?arg:-1));}
                    result=new JSONObject().put("id",id).put("decisions",decisions).toString();
                }catch(JSONException|RuntimeException|LinkageError ignored){/* no source data logged */}
                final String output=result;
                runOnUiThread(()->{writing=false;if(output==null)error(reply,id,"Rust照合に失敗しました。メール・通知・登録済み明細を確認してください。");else send(reply,output);});
            },"ledger-service-rust-preview").start();
        }catch(RuntimeException e){writing=false;error(reply,id,"照合を開始できませんでした。");}
    }
    private void runPayPayRustPreview(String id,JSONObject data,JavaScriptReplyProxy reply){
        if(data==null||data.length()!=3||!Boolean.TRUE.equals(data.opt("confirmed"))){error(reply,id,"同じPayPayアカウントの明細であることを確認してください。");return;}
        writing=true;
        try{
            new Thread(()->{
                String result=null;
                try{
                    PayPayReconciliation.Record[] incoming=paypayRows(data.optJSONArray("incoming"),1024),known=paypayRows(data.optJSONArray("known"),20000);
                    int[] plan=PayPayReconciliation.preview(true,incoming,known);
                    if(plan[0]!=0)throw new IllegalStateException("native preview");
                    JSONArray decisions=new JSONArray();
                    for(int i=0;i<incoming.length;i++){int code=plan[1+2*i],arg=plan[2+2*i];decisions.put(new JSONArray().put(code).put(code==ReconciliationEvidence.REVIEW?arg:-1));}
                    result=new JSONObject().put("id",id).put("decisions",decisions).toString();
                }catch(JSONException|RuntimeException|LinkageError ignored){/* fail closed, no source data logged */}
                final String output=result;
                runOnUiThread(()->{writing=false;if(output==null)error(reply,id,"Rust照合に失敗しました。公式明細と登録済み明細を確認してください。");else send(reply,output);});
            },"ledger-paypay-rust-preview").start();
        }catch(RuntimeException e){writing=false;error(reply,id,"照合を開始できませんでした。");}
    }
    private static boolean validCheckpointKind(String kind){return "valid".equals(kind)||"alternate".equals(kind)||"raw".equals(kind);}
    private void runRestoreCheckpoint(String id,String type,JSONObject data,JavaScriptReplyProxy reply){
        boolean save="restoreCheckpointSave".equals(type);
        if(busy()||data==null||!validCheckpointKind(data.optString("kind"))||
            save&&(!(data.opt("raw") instanceof String)||data.optString("raw").isEmpty()||data.optString("raw").getBytes(StandardCharsets.UTF_8).length>MAX_BACKUP)){
            error(reply,id,"退避データの形式・容量、または処理中の操作を確認してください。");return;
        }
        String kind=data.optString("kind"),raw=save?data.optString("raw"):null;
        writing=true;
        try{
            new Thread(()->{
                String output=null;
                try{
                    JSONObject result=new JSONObject().put("id",id);
                    if(save){RestoreCheckpoint.save(getNoBackupFilesDir(),kind,raw);result.put("saved",true).put("verified",true);}
                    else{String found=RestoreCheckpoint.read(getNoBackupFilesDir(),kind);result.put("data",found==null?JSONObject.NULL:found);}
                    output=result.toString();
                }catch(Exception ignored){/* no financial data in logs */}
                final String response=output;
                runOnUiThread(()->{writing=false;if(response==null)error(reply,id,"復元前退避の保存・確認に失敗しました。空き容量や保存状態を確認してください。");else send(reply,response);});
            },"ledger-restore-checkpoint").start();
        }catch(RuntimeException e){writing=false;error(reply,id,"復元前退避を開始できませんでした。");}
    }
    private void startBackup(String id, String json, JavaScriptReplyProxy reply) {
        startBackup(id,json,reply,"Aurelia Ledger【全データバックアップ】.json");
    }
    private void startBackup(String id, String json, JavaScriptReplyProxy reply,String suggestedName) {
        if (busy() || json.isEmpty() || json.getBytes(StandardCharsets.UTF_8).length > MAX_BACKUP) {
            error(reply,id,"バックアップが大きすぎるか他の処理中です。");return;
        }
        backupId=id;backupJson=json;backupReply=reply;
        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/json").putExtra(Intent.EXTRA_TITLE,suggestedName);
        try { startActivityForResult(save,SAVE_JSON); }
        catch (RuntimeException e) { clearBackup();error(reply,id,"保存先を選択できませんでした。"); }
    }
    private void startPdf(String id,String data,JavaScriptReplyProxy reply) {
        if(busy()){error(reply,id,"別のファイル処理が実行中です。");return;}
        try { pdfReport=ReportPdf.parse(data,getAssets()); }
        catch (JSONException|RuntimeException e){error(reply,id,"収支レポートの準備に失敗しました。");return;}
        pdfId=id;pdfReply=reply;
        Intent save=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/pdf").putExtra(Intent.EXTRA_TITLE,"Aurelia_Ledger_"+(pdfReport.fromDate.isEmpty()?pdfReport.month+(pdfReport.month.equals(pdfReport.endMonth)?"":"_to_"+pdfReport.endMonth):pdfReport.fromDate+"_to_"+pdfReport.toDate)+"_"+new java.text.SimpleDateFormat("yyyyMMdd_HHmmss",java.util.Locale.ROOT).format(new java.util.Date())+".pdf");
        try{startActivityForResult(save,SAVE_PDF);}
        catch(RuntimeException e){clearPdf();error(reply,id,"PDF保存先を開けませんでした。");}
    }
    private void startOpenPdf(String id,JavaScriptReplyProxy reply,boolean forPrint){
        if(busy()){error(reply,id,"別のファイル処理が実行中です。");return;}
        openPdfId=id;openPdfReply=reply;openPdfForPrint=forPrint;
        Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/pdf");
        try{startActivityForResult(pick,OPEN_SAVED_PDF);}
        catch(RuntimeException e){clearOpenPdf();error(reply,id,"PDFを選択できませんでした。");}
    }
    private void clearOpenPdf(){openPdfId=null;openPdfReply=null;openPdfForPrint=false;}
    private boolean showVerifiedPdf(java.io.File file){
        try{
            startActivity(new Intent(this,PdfPreviewActivity.class).putExtra(PdfPreviewActivity.FILE_NAME,file.getName()));
            return true;
        }catch(RuntimeException e){file.delete();return false;}
    }
    private void clearPdf(){pdfId=null;pdfReport=null;pdfReply=null;}
    private void startLogo(String id,JavaScriptReplyProxy reply){
        if(busy()){error(reply,id,"別の処理が実行中です。");return;}
        logoId=id;logoReply=reply;
        Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("image/*").putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"image/png","image/jpeg","image/webp"});
        try{startActivityForResult(pick,LOAD_LOGO);}catch(RuntimeException e){logoId=null;logoReply=null;error(reply,id,"ロゴ画像を選択できませんでした。");}
    }
    // Fixed official help pages, opened outside the offline ledger WebView.
    private void openOfficialGuide(String id,String service,JavaScriptReplyProxy reply){
        if(busy()){error(reply,id,"別の処理が実行中です。");return;}
        String url;
        switch(service){
            case "resona": url="https://www.resonabank.co.jp/direct/faq/faq_mygate_0117.html";break;
            case "yucho": url="https://faq.jp-bank.japanpost.jp/faq_detail.html?category=102&id=134&page=1";break;
            default: error(reply,id,"公式手順が未確認です。");return;
        }
        try{
            startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE));
            send(reply,new JSONObject().put("id",id).put("opened",true).toString());
        }catch(Exception e){error(reply,id,"公式サイトを開けませんでした。");}
    }
    // A fixed, non-sensitive brief: no ledger contents, session tokens or account
    // credentials cross the application boundary. ChatGPT must receive a user turn.
    private void openChatHandoff(String id,JavaScriptReplyProxy reply,String target,String prompt){
        // Explicit user action, fixed nonsensitive request only. Keep a paste
        // fallback ready even if the receiver accepts but ignores EXTRA_TEXT.
        boolean copied=false;
        android.content.ClipData clip=android.content.ClipData.newPlainText("Aurelia Ledger連携依頼",prompt);
        try{
            android.content.ClipboardManager clipboard=(android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE);
            if(clipboard!=null){clipboard.setPrimaryClip(clip);copied=true;}
        }catch(RuntimeException unavailable){ /* Sharing can still work. */ }
        if(target!=null){
            if(!copied){error(reply,id,"依頼文をコピーできませんでした。");return;}
            try{
                startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(target)).addCategory(Intent.CATEGORY_BROWSABLE));
                send(reply,new JSONObject().put("id",id).put("mode","target_clipboard").toString());
            }catch(Exception unavailable){
                try{send(reply,new JSONObject().put("id",id).put("mode","target_copied_only").toString());}
                catch(Exception ignored){error(reply,id,"依頼文をコピーしましたが指定チャットを開けませんでした。");}
            }
            return;
        }
        try{
            Intent share=new Intent(Intent.ACTION_SEND).setType("text/plain")
                .setPackage(ChatHandoff.PACKAGE).putExtra(Intent.EXTRA_TEXT,prompt);
            share.setClipData(clip);
            startActivity(share);
            send(reply,new JSONObject().put("id",id).put("mode",copied?"share_with_clipboard":"share").toString());return;
        }catch(android.content.ActivityNotFoundException|SecurityException unavailable){
            // The official app may not support receiving plain text.
        }catch(Exception e){error(reply,id,"依頼画面を開けませんでした。");return;}
        try{
            Intent launch=getPackageManager().getLaunchIntentForPackage(ChatHandoff.PACKAGE);
            if(launch!=null){startActivity(launch);}
            else{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://chatgpt.com/")).addCategory(Intent.CATEGORY_BROWSABLE));}
            if(copied)send(reply,new JSONObject().put("id",id).put("mode","clipboard").toString());
            else error(reply,id,"ChatGPTは開きましたが依頼文を渡せませんでした。");
        }catch(Exception e){
            if(copied)try{send(reply,new JSONObject().put("id",id).put("mode","copied_only").toString());}catch(Exception ignored){error(reply,id,"依頼文をコピーしましたがChatGPTを開けませんでした。");}
            else error(reply,id,"依頼文をコピーするか、ChatGPTを開けませんでした。");
        }
    }
    private void startStatement(String id,String type,JavaScriptReplyProxy reply){
        if(busy()||!("csv".equals(type)||"json".equals(type)||"uberzip".equals(type)||"googlezip".equals(type))){error(reply,id,"明細の種類が不正か、別の処理中です。");return;}
        statementId=id;statementType=type;statementReply=reply;
        Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);
        if("csv".equals(type)) pick.setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"text/csv","text/comma-separated-values","text/plain","application/vnd.ms-excel","application/octet-stream"});
        else if("json".equals(type)) pick.setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/json","text/plain","application/octet-stream"});
        else if("uberzip".equals(type)||"googlezip".equals(type)) pick.setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/zip","application/x-zip-compressed","application/octet-stream"});
        try{startActivityForResult(pick,LOAD_STATEMENT);}
        catch(RuntimeException e){clearStatement();error(reply,id,"明細ファイルを選択できませんでした。");}
    }
    private void clearStatement(){statementId=null;statementType=null;statementReply=null;}
    private JSONObject readStatement(Uri source,String type) throws Exception {
        if("application/pdf".equalsIgnoreCase(getContentResolver().getType(source)))throw new java.io.IOException("unsupported statement format");
        if("csv".equals(type)||"json".equals(type)){
            try(InputStream in=getContentResolver().openInputStream(source);ByteArrayOutputStream out=new ByteArrayOutputStream()){
                if(in==null)throw new java.io.IOException("file");
                byte[] buf=new byte[8192];int n,total=0;
                while((n=in.read(buf))!=-1){total+=n;if(total>MAX_IMPORT)throw new java.io.IOException("size");out.write(buf,0,n);}
                if(total==0)throw new java.io.IOException("empty");
                byte[] bytes=out.toByteArray();
                // Reject a PDF even if its provider labels it as text or octet-stream.
                if(new String(bytes,0,Math.min(bytes.length,1024),java.nio.charset.StandardCharsets.ISO_8859_1).contains("%PDF-"))throw new java.io.IOException("unsupported statement format");
                return new JSONObject().put("kind",type).put("data",android.util.Base64.encodeToString(bytes,android.util.Base64.NO_WRAP));
            }
        }
        if("uberzip".equals(type)||"googlezip".equals(type)){
            try(InputStream in=getContentResolver().openInputStream(source)){
                if(in==null)throw new java.io.IOException("file");
                boolean google="googlezip".equals(type);
                JSONArray contents=new JSONArray();
                for(byte[] member:(google?OfficialExportZip.google(in):OfficialExportZip.uber(in)).values())
                    contents.put(android.util.Base64.encodeToString(member,android.util.Base64.NO_WRAP));
                return new JSONObject().put("kind",type).put(google?"jsons":"csvs",contents);
            }
        }
        throw new java.io.IOException("unsupported statement type");
    }
    private void startRestore(String id,JavaScriptReplyProxy reply){
        if(busy()){error(reply,id,"他の処理中です。");return;}
        restoreId=id;restoreReply=reply;
        Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/json","text/plain","application/octet-stream"});
        try{startActivityForResult(pick,LOAD_JSON);}
        catch(RuntimeException e){restoreId=null;restoreReply=null;error(reply,id,"ファイルを選択できませんでした。");}
    }
    private void clearBackup() { backupId=null;backupJson=null;backupReply=null; }
    private void send(JavaScriptReplyProxy reply, String data) {
        if (closed || reply == null || !PAGE.equals(web.getUrl())) return;
        try { reply.postMessage(data); } catch (RuntimeException ignored) { /* Page no longer exists. */ }
    }
    private void error(JavaScriptReplyProxy reply,String id,String message) {
        try { send(reply,new JSONObject().put("id",id).put("error",message).toString()); }
        catch (JSONException ignored) {}
    }
    private void runChatLink(String id,JavaScriptReplyProxy reply,Uri connect,boolean disconnect){
        writing=true;
        new Thread(()->{
            try{
                JSONObject value=disconnect?ChatSyncLink.disconnect(this):connect!=null?ChatSyncLink.connect(this,connect):ChatSyncLink.check(this);
                String result=value.put("id",id).toString();
                runOnUiThread(()->{writing=false;send(reply,result);});
            }catch(Exception e){
                runOnUiThread(()->{writing=false;error(reply,id,"連携ファイルを確認できませんでした。Driveの接続とファイル選択をご確認ください。");});
            }
        },"chat-sync-link").start();
    }
    private void runItemEvidence(String id,JavaScriptReplyProxy reply,Uri connect,boolean disconnect){
        writing=true;
        try{
            new Thread(()->{
                try{
                    JSONObject value=disconnect?ItemEvidenceLink.disconnect(this):connect!=null?ItemEvidenceLink.connect(this,connect):ItemEvidenceLink.read(this);
                    String output=value.put("id",id).toString();
                    runOnUiThread(()->{writing=false;send(reply,output);});
                }catch(Exception e){runOnUiThread(()->{writing=false;error(reply,id,"補完専用ファイルを確認できませんでした。接続先・形式をご確認ください。");});}
            },"ledger-item-evidence-read").start();
        }catch(RuntimeException e){writing=false;error(reply,id,"補完の確認を開始できませんでした。");}
    }
    private void runAutoDelta(String id,JavaScriptReplyProxy reply,Uri connect,boolean disconnect){
        writing=true;
        try{
            new Thread(()->{
                try{
                    JSONObject value=disconnect?AutoDeltaLink.disconnect(this):connect!=null?AutoDeltaLink.connect(this,connect):AutoDeltaLink.read(this);
                    String output=value.put("id",id).toString();
                    runOnUiThread(()->{writing=false;send(reply,output);});
                }catch(Exception e){
                    runOnUiThread(()->{writing=false;error(reply,id,"自動反映専用ファイルを確認できませんでした。形式・接続先をご確認ください。");});
                }
            },"ledger-auto-delta-read").start();
        }catch(RuntimeException e){writing=false;error(reply,id,"自動反映の確認を開始できませんでした。");}
    }
    private void runAutoBackup(String id,JavaScriptReplyProxy reply,String type,Uri uri,String json){
        writing=true;
        try{
            new Thread(()->{
                try{
                    JSONObject v;
                    switch(type){
                        case "autoBackupConnect": v=AutoBackupLink.connect(this,uri,json);break;
                        case "autoBackupSync": v=AutoBackupLink.sync(this,json);break;
                        case "autoBackupRevalidate": v=AutoBackupLink.revalidate(this,json);break;
                        case "autoBackupDisconnect": v=AutoBackupLink.disconnect(this);break;
                        default:v=AutoBackupLink.status(this);break;
                    }
                    String output=v.put("id",id).toString();
                    runOnUiThread(()->{writing=false;send(reply,output);});
                }catch(Exception e){
                    runOnUiThread(()->{writing=false;error(reply,id,"自動バックアップを確認できません。現在の台帳と同じ正式JSON・書込許可をご確認ください。");});
                }
            },"ledger-auto-backup").start();
        }catch(RuntimeException e){writing=false;error(reply,id,"自動バックアップを開始できませんでした。");}
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request,result,data);
        if(request==AUTO_BACKUP_DOCUMENT){
            String id=autoBackupId,json=autoBackupJson;JavaScriptReplyProxy reply=autoBackupReply;autoBackupId=null;autoBackupReply=null;autoBackupJson=null;
            if(id==null||json==null)return;
            if(result!=RESULT_OK||data==null||data.getData()==null){error(reply,id,"自動バックアップ先の選択を中止しました。");return;}
            int grants=data.getFlags();
            if((grants&Intent.FLAG_GRANT_WRITE_URI_PERMISSION)==0||(grants&Intent.FLAG_GRANT_READ_URI_PERMISSION)==0){error(reply,id,"選択した保存先は読み書きできません。");return;}
            runAutoBackup(id,reply,"autoBackupConnect",data.getData(),json);return;
        }
        if(request==ITEM_EVIDENCE_DOCUMENT){
            String id=itemEvidenceId;JavaScriptReplyProxy reply=itemEvidenceReply;itemEvidenceId=null;itemEvidenceReply=null;
            if(id==null)return;
            if(result!=RESULT_OK||data==null||data.getData()==null){error(reply,id,"補完専用ファイルの選択を中止しました。");return;}
            if((data.getFlags()&Intent.FLAG_GRANT_READ_URI_PERMISSION)==0){error(reply,id,"選択した補完ファイルの読み取りを許可してください。");return;}
            runItemEvidence(id,reply,data.getData(),false);return;
        }
        if(request==AUTO_DELTA_DOCUMENT){
            String id=autoDeltaId;JavaScriptReplyProxy reply=autoDeltaReply;autoDeltaId=null;autoDeltaReply=null;
            if(id==null)return;
            if(result!=RESULT_OK||data==null||data.getData()==null){error(reply,id,"自動反映ファイルの選択を中止しました。");return;}
            runAutoDelta(id,reply,data.getData(),false);return;
        }
        if(request==CHAT_SYNC_DOCUMENT){
            String id=chatLinkId;JavaScriptReplyProxy reply=chatLinkReply;chatLinkId=null;chatLinkReply=null;
            if(id==null)return;
            if(result!=RESULT_OK||data==null||data.getData()==null){error(reply,id,"連携ファイルの選択を中止しました。");return;}
            runChatLink(id,reply,data.getData(),false);return;
        }
        if(request==GmailConnector.REQUEST){GmailConnector.activityResult(this,result,data);return;}
        if(request==LOAD_STATEMENT){
            String id=statementId,type=statementType;JavaScriptReplyProxy reply=statementReply;clearStatement();
            if(id==null)return;
            if(result!=RESULT_OK||data==null){error(reply,id,"明細の選択を中止しました。");return;}
            LinkedHashSet<Uri> selected=new LinkedHashSet<>();
            if(data.getClipData()!=null)for(int i=0;i<data.getClipData().getItemCount();i++){
                Uri u=data.getClipData().getItemAt(i).getUri();if(u!=null)selected.add(u);
            }
            if(data.getData()!=null)selected.add(data.getData());
            if(selected.isEmpty()){error(reply,id,"明細の選択を中止しました。");return;}
            if(selected.size()>10){error(reply,id,"一度に選択できる公式明細は10ファイルまでです。");return;}
            final ArrayList<Uri> sources=new ArrayList<>(selected);
            writing=true;
            new Thread(()->{
                JSONObject value=null;int failed=0;
                try{
                    JSONArray files=new JSONArray();long total=0;
                    for(Uri source:sources){
                        failed++;
                        JSONObject file=readStatement(source,type);
                        total+=file.toString().length();
                        if(total>12L*1024*1024)throw new java.io.IOException("batch size");
                        files.put(file);
                    }
                    value=new JSONObject().put("id",id).put("kind","batch").put("files",files);
                }catch(Exception|LinkageError ignored){}
                final JSONObject output=value;final int failedIndex=failed;
                runOnUiThread(()->{
                    writing=false;
                    if(output==null){error(reply,id,failedIndex+"番目の明細を読み込めませんでした。一括取込は中止しました。ファイル形式・容量（CSV・JSON各5MB、ZIP展開Uber Eats 20MB・Google Play 64MB、一括解析結果12MBまで）を確認してください。");return;}
                    send(reply,output.toString());
                });
            },"ledger-statement").start();
        } else if(request==LOAD_LOGO){
            String id=logoId;JavaScriptReplyProxy reply=logoReply;logoId=null;logoReply=null;
            if(id==null)return;
            if(result!=RESULT_OK||data==null||data.getData()==null){error(reply,id,"画像の選択を中止しました。");return;}
            Uri source=data.getData();writing=true;
            new Thread(()->{
                String value=null;
                try(InputStream in=getContentResolver().openInputStream(source);ByteArrayOutputStream out=new ByteArrayOutputStream()){
                    if(in==null)throw new java.io.IOException("file");
                    byte[] buf=new byte[8192];int n,total=0;
                    while((n=in.read(buf))!=-1){total+=n;if(total>MAX_IMPORT)throw new java.io.IOException("too large");out.write(buf,0,n);}
                    byte[] raw=out.toByteArray();android.graphics.BitmapFactory.Options opt=new android.graphics.BitmapFactory.Options();opt.inJustDecodeBounds=true;
                    android.graphics.BitmapFactory.decodeByteArray(raw,0,raw.length,opt);
                    if(opt.outWidth<1||opt.outHeight<1||opt.outWidth>16000||opt.outHeight>16000)throw new java.io.IOException("size");
                    opt.inSampleSize=1;while(opt.outWidth/opt.inSampleSize>1024||opt.outHeight/opt.inSampleSize>1024)opt.inSampleSize*=2;
                    opt.inJustDecodeBounds=false;android.graphics.Bitmap bm=android.graphics.BitmapFactory.decodeByteArray(raw,0,raw.length,opt);
                    if(bm==null)throw new java.io.IOException("bitmap");
                    float scale=Math.min(1f,Math.min(512f/bm.getWidth(),160f/bm.getHeight()));
                    android.graphics.Bitmap small=android.graphics.Bitmap.createScaledBitmap(bm,Math.max(1,Math.round(bm.getWidth()*scale)),Math.max(1,Math.round(bm.getHeight()*scale)),true);
                    out.reset();small.compress(android.graphics.Bitmap.CompressFormat.PNG,100,out);
                    if(small!=bm)bm.recycle();small.recycle();
                    value="data:image/png;base64,"+android.util.Base64.encodeToString(out.toByteArray(),android.util.Base64.NO_WRAP);
                    if(value.length()>180000)value=null;
                }catch(Exception ignored){}
                final String image=value;
                runOnUiThread(()->{writing=false;if(image==null){error(reply,id,"画像を読み込めませんでした。小さいPNG/JPEG/WebPを選択してください。");return;}try{send(reply,new JSONObject().put("id",id).put("data",image).toString());}catch(JSONException ignored){}});
            },"ledger-logo").start();
        } else if(request==LOAD_JSON){
            String id=restoreId;JavaScriptReplyProxy reply=restoreReply;restoreId=null;restoreReply=null;
            if(id==null)return;
            if(result!=RESULT_OK||data==null||data.getData()==null){error(reply,id,"ファイルの選択を中止しました。");return;}
            Uri source=data.getData();writing=true;
            new Thread(()->{
                String value=null;
                try(InputStream in=getContentResolver().openInputStream(source)){
                    value=BackupIntegrity.readUtf8(in);
                }catch(Exception ignored){}
                final String json=value;
                runOnUiThread(()->{
                    writing=false;
                    if(json==null){error(reply,id,"ファイルを読み込めませんでした。");return;}
                    try{send(reply,new JSONObject().put("id",id).put("data",json).toString());}
                    catch(JSONException ignored){}
                });
            },"ledger-restore").start();
        } else if (request == OPEN_SAVED_PDF) {
            String id=openPdfId;JavaScriptReplyProxy reply=openPdfReply;boolean forPrint=openPdfForPrint;clearOpenPdf();
            if(id==null)return;
            if(result!=RESULT_OK||data==null||data.getData()==null){error(reply,id,"PDF選択を中止しました。");return;}
            Uri source=data.getData();writing=true;
            new Thread(()->{
                java.io.File staged=null;boolean ok=false;int pages=0;
                try{
                    staged=PdfExport.create(this);
                    // Copy only the explicitly selected document into the private preview area.
                    // Capped to avoid filling storage with an unrelated huge file.
                    try(InputStream in=getContentResolver().openInputStream(source);
                        java.io.FileOutputStream out=new java.io.FileOutputStream(staged)){
                        if(in==null)throw new java.io.IOException("PDF input");
                        byte[] buffer=new byte[32768];int n;long total=0;
                        while((n=in.read(buffer))!=-1){total+=n;if(total>64L*1024L*1024L)throw new java.io.IOException("PDF size");out.write(buffer,0,n);}
                        out.flush();
                    }
                    pages=PdfExport.verify(staged);ok=true;
                }catch(Exception ignored){}finally{if(!ok&&staged!=null)staged.delete();}
                final java.io.File preview=staged;final boolean verified=ok;final int pageCount=pages;
                runOnUiThread(()->{
                    writing=false;
                    if(closed){if(preview!=null)preview.delete();return;}
                    if(!verified){error(reply,id,"PDFが破損しているか、表示できない形式です（64MBまで）。台帳から新しくPDFを保存してみてください。");return;}
                    if(forPrint){
                        writing=true;
                        SavedPdfPrint.choose(this,preview,pageCount,(mode,failure)->{
                            writing=false;
                            if(closed)return;
                            if(failure!=null){error(reply,id,failure);return;}
                            try{send(reply,new JSONObject().put("id",id).put("mode",mode).toString());}catch(JSONException ignored){}
                        });
                        return;
                    }
                    if(!showVerifiedPdf(preview)){error(reply,id,"PDFプレビューを開けませんでした。");return;}
                    try{send(reply,new JSONObject().put("id",id).put("opened",true).toString());}catch(JSONException ignored){}
                });
            },"ledger-open-pdf").start();
        } else if (request == SAVE_PDF) {
            String id=pdfId;ReportPdf report=pdfReport;JavaScriptReplyProxy reply=pdfReply;clearPdf();
            if(id==null||report==null)return;
            if(result!=RESULT_OK||data==null||data.getData()==null){error(reply,id,"PDF保存を中止しました。");return;}
            Uri target=data.getData();writing=true;
            new Thread(()->{
                java.io.File staged=null;
                String failure="PDFの作成・表示検査に失敗しました。";
                boolean saved=false;
                try {
                    // Complete and render the local report before copying to the selected provider.
                    staged=PdfExport.create(this);
                    try(java.io.FileOutputStream out=new java.io.FileOutputStream(staged)){
                        report.write(out);out.flush();out.getFD().sync();
                    }
                    PdfExport.verify(staged);
                    byte[] expected;
                    try(InputStream in=new java.io.FileInputStream(staged)){expected=PdfExport.digest(in);}
                    failure="PDFの保存先に書き込めませんでした。端末のダウンロード等、別の保存先で再試行してください。";
                    try(InputStream in=new java.io.FileInputStream(staged);
                        OutputStream out=getContentResolver().openOutputStream(target,"wt")){
                        if(out==null)throw new java.io.IOException("output");
                        byte[] buffer=new byte[32768];int n;
                        while((n=in.read(buffer))!=-1)out.write(buffer,0,n);
                        out.flush();
                    }
                    failure="保存したPDFの再読込検査に失敗しました。別の保存先で再試行してください。";
                    try(InputStream in=getContentResolver().openInputStream(target)){
                        if(in==null||!java.security.MessageDigest.isEqual(expected,PdfExport.digest(in)))
                            throw new java.io.IOException("PDF verification failed");
                    }
                    saved=true;
                }catch(Exception ignored){}finally{if(!saved&&staged!=null)staged.delete();}
                final java.io.File preview=staged;
                final boolean verified=saved;
                final String message=failure;
                runOnUiThread(()->{
                    writing=false;
                    if(closed){if(preview!=null)preview.delete();return;}
                    if(!verified){error(reply,id,message);return;}
                    boolean opened=showVerifiedPdf(preview);
                    try{send(reply,new JSONObject().put("id",id).put("saved",true).put("preview",opened).toString());}catch(JSONException ignored){}
                });
            },"ledger-pdf").start();
        } else if (request == SAVE_JSON) {
            String id=backupId, json=backupJson;JavaScriptReplyProxy reply=backupReply;clearBackup();
            if (id==null || json==null) return;
            if (result!=RESULT_OK || data==null || data.getData()==null) { error(reply,id,"保存を中止しました。");return; }
            Uri target=data.getData();writing=true;
            new Thread(() -> {
                boolean ok=false;
                try {
                    byte[] bytes=json.getBytes(StandardCharsets.UTF_8);
                    try(OutputStream out=getContentResolver().openOutputStream(target,"wt")){
                        if(out==null)throw new java.io.IOException("output");
                        out.write(bytes);out.flush();
                    }
                    try(InputStream in=getContentResolver().openInputStream(target)){
                        ok=BackupIntegrity.matches(in,bytes);
                    }
                }catch(Exception ignored){}
                final boolean saved=ok;
                runOnUiThread(() -> {
                    writing=false;
                    if (!saved) { error(reply,id,"バックアップの保存・再読込照合に失敗しました。別の保存先で再試行してください。");return; }
                    try { send(reply,new JSONObject().put("id",id).put("saved",true).put("verified",true).toString()); }
                    catch (JSONException ignored) {}
                });
            },"ledger-backup").start();
        }
    }
    @Override public void onBackPressed() {
        if (busy()) return;
        super.onBackPressed();
    }
    @Override protected void onDestroy() {
        closed=true;receiptForeground=false;ReceiptInbox.clearWakeup(receiptListener);
        receiptHandler.removeCallbacks(receiptWake);
        restoreId=null;restoreReply=null;
        clearBackup();clearPdf();clearOpenPdf();clearStatement();
        if (web!=null) {
            if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))
                WebViewCompat.removeWebMessageListener(web,"NekoLedgerFiles");
            web.stopLoading();web.destroy();web=null;
        }
        super.onDestroy();
    }
}
