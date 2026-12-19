package jp.neko.moneyocr;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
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
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/** Local-only ledger host. Only its top-level trusted origin can request native operations. */
public final class LedgerActivity extends Activity {
    static final String ORIGIN = "https://appassets.androidplatform.net";
    static final String PAGE = ORIGIN + "/assets/index.html";
    private static final int LOAD_JSON = 202, SAVE_JSON = 203, SAVE_PDF = 204, LOAD_LOGO = 205;
    private static final int MAX_BACKUP = 5 * 1024 * 1024;
    private WebView web;
    private boolean closed;
    private JavaScriptReplyProxy backupReply;
    private String backupId, backupJson;
    private JavaScriptReplyProxy restoreReply;
    private String restoreId, logoId;
    private JavaScriptReplyProxy logoReply;
    private boolean writing;
    private String pdfId;
    private ReportPdf pdfReport;
    private JavaScriptReplyProxy pdfReply;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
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
        // Manifest explicitly removes INTERNET; only allow bundled ledger assets.
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !request.isForMainFrame() || !PAGE.equals(request.getUrl().toString());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (PAGE.equals(url) || (ORIGIN + "/assets/ledger-files.js").equals(url) || (ORIGIN + "/assets/ledger-data.js").equals(url) || (ORIGIN + "/assets/ledger-paypay.js").equals(url) || (ORIGIN + "/assets/ledger-pen-ja.ttf").equals(url) || ((request.getUrl().getScheme().equals("https")) && "appassets.androidplatform.net".equals(request.getUrl().getHost()) && url.matches(java.util.regex.Pattern.quote(ORIGIN)+"/assets/logos/[a-z]+\\.webp"))) {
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
    private boolean busy() { return backupId!=null||restoreId!=null||pdfId!=null||logoId!=null||writing; }
    private void handle(String raw, JavaScriptReplyProxy reply) {
        String id = null;
        try {
            JSONObject msg = new JSONObject(raw);
            id = msg.optString("id", "");
            if (!id.matches("[A-Za-z0-9_-]{1,80}")) throw new IllegalArgumentException("id");
            String type = msg.optString("type");
            switch (type) {
                case "restore": startRestore(id,reply);break;
                case "backup": startBackup(id, msg.optString("data"), reply); break;
                case "pdf": startPdf(id,msg.optString("data"),reply);break;
                case "logo": startLogo(id,reply);break;
                default: error(reply,id,"未対応の操作です。");
            }
        } catch (JSONException | IllegalArgumentException e) {
            if (id != null && id.matches("[A-Za-z0-9_-]{1,80}")) error(reply,id,"要求形式が不正です。");
        }
    }
    private void startBackup(String id, String json, JavaScriptReplyProxy reply) {
        if (busy() || json.isEmpty() || json.getBytes(StandardCharsets.UTF_8).length > MAX_BACKUP) {
            error(reply,id,"バックアップが大きすぎるか他の処理中です。");return;
        }
        backupId=id;backupJson=json;backupReply=reply;
        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/json").putExtra(Intent.EXTRA_TITLE,"Aurelia Ledger【全データバックアップ】.json");
        try { startActivityForResult(save,SAVE_JSON); }
        catch (RuntimeException e) { clearBackup();error(reply,id,"保存先を選択できませんでした。"); }
    }
    private void startPdf(String id,String data,JavaScriptReplyProxy reply) {
        if(busy()){error(reply,id,"別のファイル処理が実行中です。");return;}
        try { pdfReport=ReportPdf.parse(data,getAssets()); }
        catch (JSONException|ArithmeticException e){error(reply,id,"収支レポートのデータが不正です。");return;}
        pdfId=id;pdfReply=reply;
        Intent save=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/pdf").putExtra(Intent.EXTRA_TITLE,"Aurelia_Ledger_"+pdfReport.month+".pdf");
        try{startActivityForResult(save,SAVE_PDF);}
        catch(RuntimeException e){clearPdf();error(reply,id,"PDF保存先を開けませんでした。");}
    }
    private static byte[] pdfDigest(InputStream in) throws java.io.IOException, java.security.NoSuchAlgorithmException {
        java.security.MessageDigest digest=java.security.MessageDigest.getInstance("SHA-256");
        byte[] buffer=new byte[32768];int n;
        while((n=in.read(buffer))!=-1)digest.update(buffer,0,n);
        return digest.digest();
    }
    private void clearPdf(){pdfId=null;pdfReport=null;pdfReply=null;}
    private void startLogo(String id,JavaScriptReplyProxy reply){
        if(busy()){error(reply,id,"別の処理が実行中です。");return;}
        logoId=id;logoReply=reply;
        Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("image/*").putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"image/png","image/jpeg","image/webp"});
        try{startActivityForResult(pick,LOAD_LOGO);}catch(RuntimeException e){logoId=null;logoReply=null;error(reply,id,"ロゴ画像を選択できませんでした。");}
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
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request,result,data);
        if(request==LOAD_LOGO){
            String id=logoId;JavaScriptReplyProxy reply=logoReply;logoId=null;logoReply=null;
            if(id==null)return;
            if(result!=RESULT_OK||data==null||data.getData()==null){error(reply,id,"画像の選択を中止しました。");return;}
            Uri source=data.getData();writing=true;
            new Thread(()->{
                String value=null;
                try(InputStream in=getContentResolver().openInputStream(source);ByteArrayOutputStream out=new ByteArrayOutputStream()){
                    if(in==null)throw new java.io.IOException("file");
                    byte[] buf=new byte[8192];int n,total=0;
                    while((n=in.read(buf))!=-1){total+=n;if(total>MAX_BACKUP)throw new java.io.IOException("too large");out.write(buf,0,n);}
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
                try(InputStream in=getContentResolver().openInputStream(source);ByteArrayOutputStream out=new ByteArrayOutputStream()){
                    if(in==null)throw new java.io.IOException("file");
                    byte[] buf=new byte[8192];int n,total=0;
                    while((n=in.read(buf))!=-1){total+=n;if(total>MAX_BACKUP)throw new java.io.IOException("too large");out.write(buf,0,n);}
                    value=new String(out.toByteArray(),StandardCharsets.UTF_8);
                }catch(Exception ignored){}
                final String json=value;
                runOnUiThread(()->{
                    writing=false;
                    if(json==null){error(reply,id,"ファイルを読み込めませんでした。");return;}
                    try{send(reply,new JSONObject().put("id",id).put("data",json).toString());}
                    catch(JSONException ignored){}
                });
            },"ledger-restore").start();
        } else if (request == SAVE_PDF) {
            String id=pdfId;ReportPdf report=pdfReport;JavaScriptReplyProxy reply=pdfReply;clearPdf();
            if(id==null||report==null)return;
            if(result!=RESULT_OK||data==null||data.getData()==null){error(reply,id,"PDF保存を中止しました。");return;}
            Uri target=data.getData();writing=true;
            new Thread(()->{
                boolean ok=false;
                java.io.File staged=null;
                try {
                    // Finish and close the complete PDF before touching the document provider.
                    staged=java.io.File.createTempFile("ledger-pdf-", ".pdf", getCacheDir());
                    try(java.io.FileOutputStream out=new java.io.FileOutputStream(staged)){
                        report.write(out);
                        out.flush();
                        out.getFD().sync();
                    }
                    if(staged.length()<8)throw new java.io.IOException("empty PDF");
                    try(android.graphics.pdf.PdfRenderer renderer=new android.graphics.pdf.PdfRenderer(
                            android.os.ParcelFileDescriptor.open(staged,android.os.ParcelFileDescriptor.MODE_READ_ONLY))){
                        if(renderer.getPageCount()<1)throw new java.io.IOException("invalid PDF");
                    }
                    byte[] expected;
                    try(InputStream in=new java.io.FileInputStream(staged)){
                        expected=pdfDigest(in);
                    }
                    try(InputStream in=new java.io.FileInputStream(staged);
                        OutputStream out=getContentResolver().openOutputStream(target,"wt")){
                        if(out==null)throw new java.io.IOException("output");
                        byte[] buffer=new byte[32768];int n;
                        while((n=in.read(buffer))!=-1)out.write(buffer,0,n);
                        out.flush();
                    }
                    // A provider may report successful writes but fail on close or return truncated bytes.
                    try(InputStream in=getContentResolver().openInputStream(target)){
                        if(in==null||!java.security.MessageDigest.isEqual(expected,pdfDigest(in)))
                            throw new java.io.IOException("PDF verification failed");
                    }
                    ok=true;
                }catch(Exception ignored){}finally{if(staged!=null)staged.delete();}
                final boolean saved=ok;
                runOnUiThread(()->{
                    writing=false;
                    if(!saved){error(reply,id,"PDFの作成・保存先の再読込検査に失敗しました。端末のダウンロード等、別の保存先を選んで再試行してください。");return;}
                    try{send(reply,new JSONObject().put("id",id).put("saved",true).toString());}catch(JSONException ignored){}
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
        restoreId=null;restoreReply=null;
        clearBackup();clearPdf();
        if (web!=null) {
            if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))
                WebViewCompat.removeWebMessageListener(web,"NekoLedgerFiles");
            web.stopLoading();web.destroy();web=null;
        }
        super.onDestroy();
    }
}
