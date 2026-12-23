package jp.neko.moneyocr;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import android.webkit.WebView;
import org.json.JSONTokener;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import androidx.core.content.FileProvider;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;

/** Synthetic-only device/emulator regression for a real native PDF and its preview. */
public final class PdfSmokeInstrumentation extends Instrumentation {
    @Override public void onCreate(Bundle arguments){super.onCreate(arguments);start();}
    private static void check(boolean ok,String name){if(!ok)throw new AssertionError(name);}
    private static boolean contains(View v,String text){
        if(v instanceof TextView&&((TextView)v).getText().toString().contains(text))return true;
        if(v instanceof ViewGroup){ViewGroup g=(ViewGroup)v;for(int i=0;i<g.getChildCount();i++)if(contains(g.getChildAt(i),text))return true;}
        return false;
    }
    private boolean waitForText(Activity a,String text){
        for(int i=0;i<60;i++){
            boolean[] found={false};runOnMainSync(()->found[0]=contains(a.getWindow().getDecorView(),text));
            if(found[0])return true;SystemClock.sleep(100);
        }
        return false;
    }
    private static WebView webView(View v){
        if(v instanceof WebView)return (WebView)v;
        if(v instanceof ViewGroup){ViewGroup g=(ViewGroup)v;for(int i=0;i<g.getChildCount();i++){WebView found=webView(g.getChildAt(i));if(found!=null)return found;}}
        return null;
    }
    private String eval(WebView web,String js) throws Exception{
        CountDownLatch latch=new CountDownLatch(1);String[] raw={null};
        runOnMainSync(()->web.evaluateJavascript(js,x->{raw[0]=x;latch.countDown();}));
        check(latch.await(5,TimeUnit.SECONDS),"WebView callback");
        Object value=new JSONTokener(raw[0]).nextValue();return String.valueOf(value);
    }
    private void verifyBadgeWebView(Context context) throws Exception{
        Activity ledger=startActivitySync(new Intent(context,LedgerActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        try{
            WebView[] web={null};runOnMainSync(()->web[0]=webView(ledger.getWindow().getDecorView()));
            check(web[0]!=null,"Ledger WebView");
            String js="""
                (()=>{
                  try{
                    if(typeof merchantCell!=='function'||!document.body)return 'WAIT';
                    const examples=[
                      ['KATO','【オンライン】','rgb(255, 255, 255)','rgb(3, 55, 1)'],
                      ['マクドナルド 北野田駅東口店','【北野田駅東口店】','rgb(255, 203, 5)',null],
                      ['モノタロウ','【オンライン】',null,'rgb(255, 242, 199)'],
                      ['Google Play','【オンライン】','rgb(37, 37, 37)',null],
                      ['Yahoo!ショッピング','【オンライン】','rgb(201, 8, 35)',null],
                      ['Yahoo!フリマ','【オンライン】','rgb(201, 8, 35)',null]];
                    let table=document.getElementById('native-badge-test');
                    if(!table){
                      table=document.createElement('table');table.id='native-badge-test';table.className='ledger-table';
                      table.style.cssText='width:300px;position:absolute;top:0;left:0;background:white;z-index:100000';
                      for(const [name] of examples){const tr=document.createElement('tr');const cell=merchantCell(name,'store-display-cell');cell.style.height='52px';tr.append(cell);table.append(tr);}
                      document.body.append(table);return 'WAIT';
                    }
                    const rows=[...table.querySelectorAll('tr')];
                    if([...table.querySelectorAll('img')].some(i=>!i.complete)||document.fonts.status!=='loaded')return 'WAIT';
                    for(let i=0;i<examples.length;i++){
                      const [name,label,ink,bg]=examples[i],td=rows[i].cells[0],badge=td.querySelector('.store-badge'),caption=badge?.querySelector('.store-badge-caption'),im=badge?.querySelector('img');
                      if(!im?.naturalWidth||caption?.textContent!==label)return 'FAIL label/image '+name;
                      const a=td.getBoundingClientRect(),b=badge.getBoundingClientRect(),c=caption.getBoundingClientRect(),m=im.getBoundingClientRect();
                      if(Math.abs(b.width-128)>.5||Math.abs(b.height-46)>.5||Math.abs((a.left+a.right)-(b.left+b.right))>2||Math.abs((a.top+a.bottom)-(b.top+b.bottom))>2||
                         c.left<b.left-1||c.right>b.right+1||c.bottom>b.bottom+1||c.top<m.top)return 'FAIL geometry '+name;
                      const style=getComputedStyle(caption);
                      if(style.fontWeight!=='700'||ink&&style.color!==ink||bg&&getComputedStyle(badge).backgroundColor!==bg)return 'FAIL palette '+name;
                      if(!im.getAttribute('data-flat-artwork'))return 'WAIT';
                      if(getComputedStyle(im).filter!=='none')return 'FAIL decorated filter '+name;
                    }
                    table.remove();return 'PASS';
                  }catch(e){return 'WAIT '+e.message;}
                })()
                """;
            String status="WAIT";
            for(int i=0;i<75&&status.startsWith("WAIT");i++){status=eval(web[0],js);if(status.startsWith("WAIT"))SystemClock.sleep(200);}
            check("PASS".equals(status),"Android WebView merchant badges: "+status);
        }finally{runOnMainSync(ledger::finish);}
    }
    private void verifyPdfBadgeParity(Context context) throws Exception {
        JSONObject report=new JSONObject().put("month","2026-12").put("income",0).put("expense",250).put("orders",0).put("held",0)
            .put("incomeRows",new JSONArray()).put("expenseRows",new JSONArray().put(new JSONObject().put("name","Paidy").put("amount",250)))
            .put("logoCaptions",new JSONArray().put(new JSONObject().put("ref","test:1").put("slot","category:Paidy").put("name","Paidy").put("original","").put("caption","補足テスト")));
        JSONArray rows=new JSONArray().put(new JSONObject().put("kind","expense").put("editRef","test:1").put("categoryLogo","Paidy")
            .put("values",new JSONArray().put("12月22日").put("Paidy").put("Paidy").put("検証用").put("").put("¥250")));
        report.put("books",new JSONArray().put(new JSONObject().put("title","表示検証").put("headers",new JSONArray().put("日付").put("口座").put("勘定科目").put("内訳").put("収入").put("支出")).put("rows",rows)));
        File file=PdfExport.create(context);
        try{
            try(FileOutputStream out=new FileOutputStream(file)){ReportPdf.parse(report.toString(),context.getAssets()).write(out);}
            try(PdfRenderer pdf=PdfExport.open(file);PdfRenderer.Page page=pdf.openPage(pdf.getPageCount()-1)){
                Bitmap bitmap=PdfExport.render(page,1600);
                try{
                    // Solid Paidy background is unique to the paired cells; measure
                    // each horizontal run in the union of all rows, ignoring glyph holes.
                    boolean[] seen=new boolean[bitmap.getWidth()];int minY=bitmap.getHeight(),maxY=-1;
                    for(int y=0;y<bitmap.getHeight();y++)for(int x=0;x<seen.length;x++){
                        int c=bitmap.getPixel(x,y);
                        if(Math.abs((c>>16&255)-252)<=3&&Math.abs((c>>8&255)-224)<=3&&Math.abs((c&255)-232)<=3){seen[x]=true;minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
                    }
                    java.util.ArrayList<Integer> widths=new java.util.ArrayList<>();
                    for(int x=0;x<seen.length;){if(!seen[x]){x++;continue;}int l=x;while(x<seen.length&&seen[x])x++;if(x-l>20)widths.add(x-l);}
                    check(widths.size()==2,"two Paidy PDF badges");
                    check(Math.abs(widths.get(0)-widths.get(1))<=2,"same Paidy PDF width across columns");
                    check(maxY-minY>25,"caption contributes separate height");
                }finally{bitmap.recycle();}
            }
        }finally{file.delete();}
    }
    @Override public void onStart(){
        Context context=getTargetContext();Bundle result=new Bundle();File file=null,bad=null;Activity viewer=null;
        try{
            JSONObject data=new JSONObject("{\"month\":\"2026-12\",\"income\":1000,\"expense\":250,\"orders\":0,\"held\":0,\"incomeRows\":[{\"name\":\"収入\",\"amount\":1000}],\"expenseRows\":[{\"name\":\"鉄道模型\",\"amount\":250}],\"books\":[{\"title\":\"購入履歴（参考）\",\"headers\":[\"日付\",\"購入サイト\",\"内訳\",\"収入\",\"支出\",\"合計\"],\"rows\":[{\"kind\":\"expense\",\"values\":[\"12月20日\",\"ホビーセンターカトー オンライン\",\"検証用商品のみ\",\"\",\"¥250\",\"¥250\"]}]}]}");
            JSONArray rows=data.getJSONArray("books").getJSONObject(0).getJSONArray("rows");
            for(String name:new String[]{"マクドナルド 北野田駅東口店","モノタロウ","Google Play","Yahoo!ショッピング","Yahoo!フリマ"}){
                rows.put(new JSONObject().put("kind","expense").put("values",new JSONArray().put("12月20日").put(name).put("表示検証用").put("").put("¥0").put("¥0")));
            }
            file=PdfExport.create(context);
            try(FileOutputStream out=new FileOutputStream(file)){ReportPdf.parse(data.toString(),context.getAssets()).write(out);out.flush();out.getFD().sync();}
            int verifiedPages=PdfExport.verify(file);
            int count;try(PdfRenderer pdf=PdfExport.open(file)){count=pdf.getPageCount();check(count>=2,"multi page");try(PdfRenderer.Page p=pdf.openPage(count-1)){Bitmap bitmap=PdfExport.render(p,1200);check(bitmap.getWidth()>0&&bitmap.getHeight()>0,"render");bitmap.recycle();}}
            com.tom_roush.pdfbox.android.PDFBoxResourceLoader.init(context);
            verifyPdfBadgeParity(context);
            try(com.tom_roush.pdfbox.pdmodel.PDDocument doc=com.tom_roush.pdfbox.pdmodel.PDDocument.load(file)){check(doc.getNumberOfPages()==count,"second parser page count");}
            JSONObject compact=new JSONObject(data.toString()).put("layout","compact-v105").put("month","2026-11").put("endMonth","2026-12")
                .put("fromDate","2026-11-15").put("toDate","2026-12-22")
                .put("plan",new JSONObject().put("weekly",7000).put("weeks",2).put("total",8500).put("life",7000).put("hair",1000).put("count",1).put("actual",-3200).put("actualCount",1).put("items",new JSONArray().put(new JSONObject().put("category","生活費").put("amount",7000)).put(new JSONObject().put("category","散髪代").put("amount",1000)).put(new JSONObject().put("category","交通費").put("amount",500))))
                .put("monthlyComparison",new JSONArray().put(new JSONObject().put("month","2026-11").put("income",0).put("expense",50).put("net",-50).put("life",0).put("count",0))
                    .put(new JSONObject().put("month","2026-12").put("income",1000).put("expense",200).put("net",800).put("life",7000).put("count",1).put("actual",-3200).put("actualCount",1)));
            JSONObject balance138=new JSONObject("{\"title\":\"預金残高\",\"headers\":[\"口座\",\"金額\"],\"rows\":[{\"kind\":\"balance\",\"values\":[\"試験口座\",\"¥1,000\"]}]}");
            JSONObject bank138=new JSONObject("{\"title\":\"預金出納帳\",\"note\":\"BANK138\",\"headers\":[\"日付\",\"口座\",\"勘定科目\",\"内訳\",\"収入\",\"支出\"],\"rows\":[{\"kind\":\"income\",\"values\":[\"12月1日\",\"試験口座\",\"給与\",\"検証用\",\"¥1,000\",\"\"]},{\"kind\":\"total\",\"values\":[\"\",\"\",\"\",\"入出金合計\",\"¥1,000\",\"¥0\"]},{\"kind\":\"net\",\"values\":[\"\",\"\",\"\",\"最終収支\",\"¥1,000\",\"\"]}]}");
            JSONObject category138=new JSONObject("{\"title\":\"勘定科目別入出金帳\",\"note\":\"CATEGORY138\",\"headers\":[\"勘定科目\",\"入金\",\"出金\"],\"rows\":[{\"kind\":\"category\",\"values\":[\"給与\",\"¥1,000\",\"¥0\"]},{\"kind\":\"category\",\"values\":[\"鉄道模型\",\"¥0\",\"¥250\"]},{\"kind\":\"total\",\"values\":[\"入出金合計\",\"¥1,000\",\"¥250\"]},{\"kind\":\"net\",\"values\":[\"最終収支\",\"¥750\",\"\"]}]}");
            compact.put("categoryBookVersion",1).put("books",new JSONArray().put(balance138).put(bank138).put(category138).put(data.getJSONArray("books").getJSONObject(0)));
            File compactFile=PdfExport.create(context);
            try{
                try(FileOutputStream out=new FileOutputStream(compactFile)){ReportPdf.parse(compact.toString(),context.getAssets()).write(out);out.flush();out.getFD().sync();}
                PdfExport.verify(compactFile);
                try(PdfRenderer pdf=PdfExport.open(compactFile)){check(pdf.getPageCount()>=5,"compact aggregate, signed monthly chart, bank and category books");}
                try(com.tom_roush.pdfbox.pdmodel.PDDocument doc=com.tom_roush.pdfbox.pdmodel.PDDocument.load(compactFile)){
                    String extracted=new com.tom_roush.pdfbox.text.PDFTextStripper().getText(doc).replaceAll("\\s+","");
                    check(extracted.indexOf("BANK138")>=0&&extracted.indexOf("CATEGORY138")>extracted.indexOf("BANK138"),"PDF order: bank before category");
                }
                compact.getJSONArray("monthlyComparison").getJSONObject(0).put("net",0);
                boolean rejectedChart=false;try{ReportPdf.parse(compact.toString(),context.getAssets());}catch(org.json.JSONException expected){rejectedChart=true;}
                check(rejectedChart,"inconsistent chart rejected");
            }finally{compactFile.delete();}
            Uri uri=FileProvider.getUriForFile(context,context.getPackageName()+".pdf",file);
            check("application/pdf".equals(context.getContentResolver().getType(uri)),"MIME");
            try(InputStream in=context.getContentResolver().openInputStream(uri);InputStream original=new FileInputStream(file)){check(in!=null&&java.security.MessageDigest.isEqual(PdfExport.digest(in),PdfExport.digest(original)),"provider bytes");}
            check(verifiedPages==count,"verified count for print adapter");
            Intent share=SavedPdfPrint.shareIntent(context,file);
            check(Intent.ACTION_SEND.equals(share.getAction())&&"application/pdf".equals(share.getType()),"PDF share action and MIME");
            check(uri.equals(share.getParcelableExtra(Intent.EXTRA_STREAM))&&uri.equals(share.getClipData().getItemAt(0).getUri()),"scoped shared document");
            check((share.getFlags()&Intent.FLAG_GRANT_READ_URI_PERMISSION)!=0&&(share.getFlags()&Intent.FLAG_GRANT_WRITE_URI_PERMISSION)==0,"read-only share");
            ByteArrayOutputStream printBytes=new ByteArrayOutputStream();
            try(InputStream in=new FileInputStream(file)){PdfPrintCopy.copy(in,printBytes,()->false);}
            try(InputStream original=new FileInputStream(file)){check(java.security.MessageDigest.isEqual(PdfExport.digest(original),PdfExport.digest(new ByteArrayInputStream(printBytes.toByteArray()))),"unchanged original print PDF");}
            bad=PdfExport.create(context);try(FileOutputStream out=new FileOutputStream(bad)){out.write("%PDF-1.4\nnot a valid PDF".getBytes(java.nio.charset.StandardCharsets.US_ASCII));}
            boolean rejected=false;try{PdfExport.verify(bad);}catch(IOException|RuntimeException e){rejected=true;}check(rejected,"broken file rejected");
            viewer=startActivitySync(new Intent(context,PdfPreviewActivity.class).putExtra(PdfPreviewActivity.FILE_NAME,file.getName()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            check(waitForText(viewer,"保存済みPDF"),"internal preview rendered");
            Activity a=viewer;runOnMainSync(a::finish);viewer=null;
            for(int i=0;i<30&&file.exists();i++)SystemClock.sleep(100);
            check(!file.exists(),"preview copy removed");
            verifyBadgeWebView(context);
            result.putString("stream","PASS: Android WebView merchant badge layout/colors (6 synthetic cases)\nPASS: Android native PDF generation, all pages, PDFBox cross-parse, FileProvider MIME/bytes, corrupt rejection, internal preview and cleanup\n");
            Log.i("PdfSmoke","PASS: Android native PDF generation, all pages, PDFBox cross-parse, provider, preview and cleanup");
            finish(Activity.RESULT_OK,result);
        }catch(Throwable e){result.putString("stream","FAIL: "+e.getClass().getSimpleName()+": "+e.getMessage()+"\n");finish(Activity.RESULT_CANCELED,result);}
        finally{if(viewer!=null){Activity a=viewer;runOnMainSync(a::finish);}if(file!=null)file.delete();if(bad!=null)bad.delete();}
    }
}
