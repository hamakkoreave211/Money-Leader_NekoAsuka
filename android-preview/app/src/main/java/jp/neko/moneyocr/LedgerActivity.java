package jp.neko.moneyocr;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Bundle;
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
import org.json.JSONException;

import java.io.ByteArrayInputStream;
import java.io.OutputStream;
import java.io.InputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/** Local-only ledger host. Only its top-level trusted origin can request native operations. */
public final class LedgerActivity extends Activity {
    static final String ORIGIN = "https://appassets.androidplatform.net";
    static final String PAGE = ORIGIN + "/assets/index.html";
    private static final int OCR = 201, LOAD_JSON = 202, SAVE_JSON = 203, READ_STATEMENT = 204;
    private static final int MAX_BACKUP = 5 * 1024 * 1024;
    private WebView web;
    private boolean closed;
    private final OcrRequestSession session = new OcrRequestSession();
    private JavaScriptReplyProxy ocrReply, backupReply;
    private String backupId, backupJson;
    private JavaScriptReplyProxy restoreReply;
    private String restoreId;
    private String statementId;
    private JavaScriptReplyProxy statementReply;
    private boolean writing;
    private static final class Transfer {
        final String id,mime;
        Transfer(String id,String mime){this.id=id;this.mime=mime;}
    }
    private volatile Transfer imageTransfer;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        OcrTransferImage.purge(this);
        web = new WebView(this);
        setContentView(web);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setAllowFileAccessFromFileURLs(false);
        web.getSettings().setAllowUniversalAccessFromFileURLs(false);
        web.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);
        web.getSettings().setSupportMultipleWindows(false);
        web.getSettings().setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        // Manifest explicitly removes INTERNET; only allow the two bundled assets.
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !request.isForMainFrame() || !PAGE.equals(request.getUrl().toString());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (PAGE.equals(url) || (ORIGIN + "/assets/neko-native-ocr-bridge.js").equals(url) || (ORIGIN + "/assets/statement-import.js").equals(url)) {
                    WebResourceResponse response = loader.shouldInterceptRequest(request.getUrl());
                    if (response != null) return response;
                }
                Transfer t=imageTransfer;
                if(t!=null && "GET".equals(request.getMethod()) &&
                    (ORIGIN+"/ocr-image/"+t.id).equals(url)){
                    try{
                        File f=OcrTransferImage.file(LedgerActivity.this,t.id);
                        if(f.isFile()&&f.length()>0&&f.length()<=OcrTransferImage.MAX_BYTES)
                            return new WebResourceResponse(t.mime,null,200,"OK",
                                Collections.singletonMap("Cache-Control","no-store"),new FileInputStream(f));
                    }catch(Exception ignored){}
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
                .setMessage("安全な端末内OCR連携に対応するWebViewが必要です。Google Playで更新してください。")
                .setPositiveButton("閉じる", (d,w)->finish()).setCancelable(false).show();
            return;
        }
        WebViewCompat.addWebMessageListener(web, "NekoNativeOCR", Collections.singleton(ORIGIN),
            (view, message, sourceOrigin, isMainFrame, reply) -> {
                if (closed || !isMainFrame || !ORIGIN.equals(sourceOrigin.toString()) || !PAGE.equals(view.getUrl())) return;
                String data;
                try { data = message.getData(); } catch (RuntimeException e) { return; }
                if (data == null || data.length() > MAX_BACKUP * 2) return;
                handle(data, reply);
            });
        web.loadUrl(PAGE);
    }
    private boolean busy() { return session.current()!=null||backupId!=null||restoreId!=null||statementId!=null||writing; }
    private void releaseTransfer(String id){
        Transfer t=imageTransfer;
        if(t!=null && t.id.equals(id)){imageTransfer=null;OcrTransferImage.discard(this,id);}
    }
    private void handle(String raw, JavaScriptReplyProxy reply) {
        String id = null;
        try {
            JSONObject msg = new JSONObject(raw);
            id = msg.optString("id", "");
            OcrRequestId.resolve(id);
            String type = msg.optString("type");
            switch (type) {
                case "ocr": startOCR(id, msg.optString("mode"), msg.optString("action"), reply); break;
                case "cancel": if(id.equals(session.current()))ocrReply=null;break;
                case "releaseImage": releaseTransfer(id);break;
                case "restore": startRestore(id,reply);break;
                case "pinShortcut": pinHomeShortcut(id,reply);break;
                case "statement": startStatement(id,reply);break;
                case "backup": startBackup(id, msg.optString("data"), reply); break;
                default: error(reply,id,"未対応の操作です。");
            }
        } catch (JSONException | IllegalArgumentException e) {
            if (id != null && id.matches("[A-Za-z0-9_-]{1,80}")) error(reply,id,"要求形式が不正です。");
        }
    }
    // Android asks the active launcher to pin the icon; approval belongs to the user.
    private void pinHomeShortcut(String id, JavaScriptReplyProxy reply) {
        if (busy()) { error(reply,id,"他の処理が完了してからお試しください。"); return; }
        String status = "unsupported";
        try {
            ShortcutManager manager = getSystemService(ShortcutManager.class);
            if (manager != null && manager.isRequestPinShortcutSupported()) {
                Intent launch = new Intent(this, LedgerActivity.class)
                    .setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
                ShortcutInfo shortcut = new ShortcutInfo.Builder(this,"neko-ledger-home")
                    .setShortLabel("金銭管理台帳")
                    .setLongLabel("ネコ飛鳥流金銭管理台帳")
                    .setIcon(Icon.createWithResource(this,R.drawable.ic_ledger))
                    .setIntent(launch).build();
                if (manager.requestPinShortcut(shortcut,null)) status = "requested";
            }
        } catch (RuntimeException ignored) {
            status = "unsupported";
        }
        try { send(reply,new JSONObject().put("id",id).put("status",status).toString()); }
        catch (JSONException ignored) {}
    }
    private void startOCR(String id, String mode, String action, JavaScriptReplyProxy reply) {
        if (busy() || !("camera".equals(action) || "gallery".equals(action) || "choose".equals(action)) || !session.begin(id,mode)) {
            error(reply,id,"読み取り中、または無効な読み取り要求です。");return;
        }
        if(imageTransfer!=null)releaseTransfer(imageTransfer.id);
        ocrReply = reply;
        Intent scan = new Intent(this, MainActivity.class).putExtra("ledgerRequestId",id)
            .putExtra("ledgerMode",mode).putExtra("ledgerAction",action);
        try { startActivityForResult(scan,OCR); }
        catch (RuntimeException e) { session.finish(id);ocrReply=null;error(reply,id,"OCR画面を開けませんでした。"); }
    }
    private void startBackup(String id, String json, JavaScriptReplyProxy reply) {
        if (busy() || json.isEmpty() || json.getBytes(StandardCharsets.UTF_8).length > MAX_BACKUP) {
            error(reply,id,"バックアップが大きすぎるか他の処理中です。");return;
        }
        backupId=id;backupJson=json;backupReply=reply;
        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/json").putExtra(Intent.EXTRA_TITLE,"ネコ飛鳥流金銭管理台帳_バックアップ.json");
        try { startActivityForResult(save,SAVE_JSON); }
        catch (RuntimeException e) { clearBackup();error(reply,id,"保存先を選択できませんでした。"); }
    }
    private void startRestore(String id,JavaScriptReplyProxy reply){
        if(busy()){error(reply,id,"他の処理中です。");return;}
        restoreId=id;restoreReply=reply;
        Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/json","text/plain","application/octet-stream"});
        try{startActivityForResult(pick,LOAD_JSON);}
        catch(RuntimeException e){restoreId=null;restoreReply=null;error(reply,id,"バックアップを選択できませんでした。");}
    }
    private void startStatement(String id,JavaScriptReplyProxy reply){
        if(busy()){error(reply,id,"他の処理中です。");return;}
        statementId=id;statementReply=reply;
        Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"text/*","application/csv","application/pdf","application/vnd.ms-excel","application/octet-stream"});
        try{startActivityForResult(pick,READ_STATEMENT);}
        catch(RuntimeException e){statementId=null;statementReply=null;error(reply,id,"明細ファイルを選択できませんでした。");}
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
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request,result,data);
        if (request == OCR) {
            String id=session.current();
            JavaScriptReplyProxy reply=ocrReply;ocrReply=null;
            if (id==null || !session.finish(id)) return;
            if (reply==null || result!=RESULT_OK || data==null) {
                OcrTransferImage.discard(this,id);error(reply,id,"読み取りを中止しました。");return;
            }
            String json=data.getStringExtra("ledgerOcrResult");
            try {
                if(json==null||json.length()>240000)throw new JSONException("invalid result");
                JSONObject obj=new JSONObject(json);
                if(!id.equals(obj.optString("id")))throw new JSONException("invalid id");
                if(obj.has("error")){OcrTransferImage.discard(this,id);send(reply,json);return;}
                String mime=obj.optString("mime");
                File image=OcrTransferImage.file(this,id);
                if(!OcrTransferImage.supported(mime)||!image.isFile()||image.length()<=0||image.length()>OcrTransferImage.MAX_BYTES)
                    throw new JSONException("missing original");
                imageTransfer=new Transfer(id,mime);
                send(reply,obj.put("imageReady",true).toString());
            }catch(JSONException e){
                OcrTransferImage.discard(this,id);error(reply,id,"認識結果または原画像を受信できませんでした。");
            }
        } else if(request==READ_STATEMENT){
            String id=statementId;JavaScriptReplyProxy reply=statementReply;statementId=null;statementReply=null;
            if(id==null)return;
            if(result!=RESULT_OK||data==null||data.getData()==null){error(reply,id,"明細の選択を中止しました。");return;}
            Uri source=data.getData();writing=true;
            new Thread(()->{
                String payload=null,problem=null;
                try{payload=StatementReader.read(this,source).put("id",id).toString();}
                catch(java.io.IOException e){problem=e.getMessage();}
                catch(Exception|OutOfMemoryError e){problem="明細を読み取れませんでした。PDFの場合は日本語OCRモデルの準備・通信状態を確認し、10ページ以下で再試行してください。";}
                final String value=payload,message=problem;
                runOnUiThread(()->{writing=false;if(value==null)error(reply,id,message==null?"読み取り失敗":message);else send(reply,value);});
            },"statement-read").start();
        } else if(request==LOAD_JSON){
            String id=restoreId;JavaScriptReplyProxy reply=restoreReply;restoreId=null;restoreReply=null;
            if(id==null)return;
            if(result!=RESULT_OK||data==null||data.getData()==null){error(reply,id,"復元を中止しました。");return;}
            Uri source=data.getData();writing=true;
            new Thread(()->{
                String value=null;
                try(InputStream in=getContentResolver().openInputStream(source);ByteArrayOutputStream out=new ByteArrayOutputStream()){
                    if(in==null)throw new java.io.IOException("file");
                    byte[] buf=new byte[8192];int n,total=0;
                    while((n=in.read(buf))!=-1){total+=n;if(total>MAX_BACKUP)throw new java.io.IOException("too large");out.write(buf,0,n);}
                    value=new String(out.toByteArray(),StandardCharsets.UTF_8);
                }catch(Exception ignored){}
                final String json=value;
                runOnUiThread(()->{
                    writing=false;
                    if(json==null){error(reply,id,"バックアップを読み込めませんでした。");return;}
                    try{send(reply,new JSONObject().put("id",id).put("data",json).toString());}
                    catch(JSONException ignored){}
                });
            },"ledger-restore").start();
        } else if (request == SAVE_JSON) {
            String id=backupId, json=backupJson;JavaScriptReplyProxy reply=backupReply;clearBackup();
            if (id==null || json==null) return;
            if (result!=RESULT_OK || data==null || data.getData()==null) { error(reply,id,"保存を中止しました。");return; }
            Uri target=data.getData();writing=true;
            new Thread(() -> {
                boolean ok=false;
                try {
                    try(OutputStream out=getContentResolver().openOutputStream(target,"wt")){
                        if(out==null)throw new java.io.IOException("output");
                        out.write(json.getBytes(StandardCharsets.UTF_8));out.flush();
                    }
                    ok=true;
                }catch(Exception ignored){}
                final boolean saved=ok;
                runOnUiThread(() -> {
                    writing=false;
                    if (!saved) { error(reply,id,"バックアップを保存できませんでした。");return; }
                    try { send(reply,new JSONObject().put("id",id).put("saved",true).toString()); }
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
        closed=true;
        if(imageTransfer!=null)releaseTransfer(imageTransfer.id);
        restoreId=null;restoreReply=null;
        clearBackup();ocrReply=null;
        if (web!=null) {
            if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))
                WebViewCompat.removeWebMessageListener(web,"NekoNativeOCR");
            web.stopLoading();web.destroy();web=null;
        }
        super.onDestroy();
    }
}
