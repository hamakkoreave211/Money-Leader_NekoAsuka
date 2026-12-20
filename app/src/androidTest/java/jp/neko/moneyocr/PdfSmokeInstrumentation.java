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
    @Override public void onStart(){
        Context context=getTargetContext();Bundle result=new Bundle();File file=null,bad=null;Activity viewer=null;
        try{
            JSONObject data=new JSONObject("{\"month\":\"2026-12\",\"income\":1000,\"expense\":250,\"orders\":0,\"held\":0,\"incomeRows\":[{\"name\":\"収入\",\"amount\":1000}],\"expenseRows\":[{\"name\":\"鉄道模型\",\"amount\":250}],\"books\":[{\"title\":\"購入履歴（参考）\",\"headers\":[\"日付\",\"購入サイト\",\"内訳\",\"収入\",\"支出\",\"合計\"],\"rows\":[{\"kind\":\"expense\",\"values\":[\"12月20日\",\"ホビーセンターカトー オンライン\",\"検証用商品のみ\",\"\",\"¥250\",\"¥250\"]}]}]}");
            file=PdfExport.create(context);
            try(FileOutputStream out=new FileOutputStream(file)){ReportPdf.parse(data.toString(),context.getAssets()).write(out);out.flush();out.getFD().sync();}
            PdfExport.verify(file);
            int count;try(PdfRenderer pdf=PdfExport.open(file)){count=pdf.getPageCount();check(count>=2,"multi page");try(PdfRenderer.Page p=pdf.openPage(count-1)){Bitmap bitmap=PdfExport.render(p,1200);check(bitmap.getWidth()>0&&bitmap.getHeight()>0,"render");bitmap.recycle();}}
            com.tom_roush.pdfbox.android.PDFBoxResourceLoader.init(context);
            try(com.tom_roush.pdfbox.pdmodel.PDDocument doc=com.tom_roush.pdfbox.pdmodel.PDDocument.load(file)){check(doc.getNumberOfPages()==count,"second parser page count");}
            Uri uri=FileProvider.getUriForFile(context,context.getPackageName()+".pdf",file);
            check("application/pdf".equals(context.getContentResolver().getType(uri)),"MIME");
            try(InputStream in=context.getContentResolver().openInputStream(uri);InputStream original=new FileInputStream(file)){check(in!=null&&java.security.MessageDigest.isEqual(PdfExport.digest(in),PdfExport.digest(original)),"provider bytes");}
            bad=PdfExport.create(context);try(FileOutputStream out=new FileOutputStream(bad)){out.write("%PDF-1.4\nnot a valid PDF".getBytes(java.nio.charset.StandardCharsets.US_ASCII));}
            boolean rejected=false;try{PdfExport.verify(bad);}catch(IOException|RuntimeException e){rejected=true;}check(rejected,"broken file rejected");
            viewer=startActivitySync(new Intent(context,PdfPreviewActivity.class).putExtra(PdfPreviewActivity.FILE_NAME,file.getName()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            check(waitForText(viewer,"保存済みPDF"),"internal preview rendered");
            Activity a=viewer;runOnMainSync(a::finish);viewer=null;
            for(int i=0;i<30&&file.exists();i++)SystemClock.sleep(100);
            check(!file.exists(),"preview copy removed");
            result.putString("stream","PASS: Android native PDF generation, all pages, PDFBox cross-parse, FileProvider MIME/bytes, corrupt rejection, internal preview and cleanup\n");
            Log.i("PdfSmoke","PASS: Android native PDF generation, all pages, PDFBox cross-parse, provider, preview and cleanup");
            finish(Activity.RESULT_OK,result);
        }catch(Throwable e){result.putString("stream","FAIL: "+e.getClass().getSimpleName()+": "+e.getMessage()+"\n");finish(Activity.RESULT_CANCELED,result);}
        finally{if(viewer!=null){Activity a=viewer;runOnMainSync(a::finish);}if(file!=null)file.delete();if(bad!=null)bad.delete();}
    }
}
