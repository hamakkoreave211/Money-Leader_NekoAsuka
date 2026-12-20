package jp.neko.moneyocr;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.*;
import androidx.core.content.FileProvider;
import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Shows exactly the verified bytes of the saved report, without installing a PDF app. */
public final class PdfPreviewActivity extends Activity {
    static final String FILE_NAME="pdf_cache_name";
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private File file;
    private volatile boolean destroyed;
    private boolean loading;
    private int page=0,count=0,zoom=1;
    private TextView pageLabel,status;
    private Button previous,next,smaller,larger,external;
    private ScrollView vertical;
    private HorizontalScrollView horizontal;
    private ImageView image;
    private int dp(float n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private Button button(String label,Runnable action){
        Button b=new Button(this);b.setText(label);b.setAllCaps(false);b.setOnClickListener(v->action.run());return b;
    }
    private LinearLayout line(){LinearLayout r=new LinearLayout(this);r.setOrientation(LinearLayout.HORIZONTAL);r.setGravity(Gravity.CENTER_VERTICAL);return r;}
    private void addWeighted(LinearLayout r,View v){r.addView(v,new LinearLayout.LayoutParams(0,ViewGroup.LayoutParams.WRAP_CONTENT,1));}
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        // Report is personal financial data. Do not display it in recent-app thumbnails.
        getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
        try{file=PdfExport.resolve(this,getIntent().getStringExtra(FILE_NAME));}
        catch(Exception e){new AlertDialog.Builder(this).setMessage("PDFを開けませんでした。帳簿画面からもう一度PDFを保存してください。").setPositiveButton("戻る",(d,w)->finish()).setOnCancelListener(d->finish()).show();return;}
        if(state!=null){page=Math.max(0,state.getInt("page",0));zoom=Math.max(1,Math.min(3,state.getInt("zoom",1)));}
        LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(0xfff5f0e8);
        LinearLayout bar=line();bar.setPadding(dp(6),dp(4),dp(6),dp(4));bar.setBackgroundColor(0xff520f1b);
        Button back=button("戻る",this::finish);bar.addView(back);
        TextView title=new TextView(this);title.setText("PDFプレビュー");title.setTextColor(Color.WHITE);title.setTextSize(18);title.setTypeface(null,Typeface.BOLD);title.setGravity(Gravity.CENTER);addWeighted(bar,title);
        root.addView(bar);
        status=new TextView(this);status.setText("PDFを読み込んでいます…");status.setTextColor(0xff352622);status.setGravity(Gravity.CENTER);status.setPadding(dp(8),dp(4),dp(8),dp(4));root.addView(status);
        vertical=new ScrollView(this);vertical.setFillViewport(true);vertical.setBackgroundColor(0xffdad6cf);horizontal=new HorizontalScrollView(this);horizontal.setFillViewport(true);
        FrameLayout canvas=new FrameLayout(this);canvas.setPadding(dp(4),dp(4),dp(4),dp(4));image=new ImageView(this);image.setAdjustViewBounds(false);image.setScaleType(ImageView.ScaleType.FIT_CENTER);image.setContentDescription("PDFページ");
        canvas.addView(image,new FrameLayout.LayoutParams(dp(1),dp(1),Gravity.CENTER_HORIZONTAL));horizontal.addView(canvas,new HorizontalScrollView.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT,ViewGroup.LayoutParams.WRAP_CONTENT));vertical.addView(horizontal,new ScrollView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.WRAP_CONTENT));root.addView(vertical,new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,0,1));
        LinearLayout nav=line();previous=button("前の頁",()->showPage(page-1,zoom));next=button("次の頁",()->showPage(page+1,zoom));pageLabel=new TextView(this);pageLabel.setTextSize(16);pageLabel.setGravity(Gravity.CENTER);pageLabel.setText("— / —");addWeighted(nav,previous);addWeighted(nav,pageLabel);addWeighted(nav,next);root.addView(nav);
        LinearLayout controls=line();smaller=button("縮小",()->showPage(page,zoom-1));larger=button("拡大",()->showPage(page,zoom+1));external=button("他のPDFアプリで開く",this::openExternal);controls.addView(smaller);controls.addView(larger);addWeighted(controls,external);root.addView(controls);
        setContentView(root);updateControls();root.post(()->showPage(page,zoom));
    }
    private void updateControls(){
        previous.setEnabled(!loading&&page>0);next.setEnabled(!loading&&count>0&&page+1<count);smaller.setEnabled(!loading&&count>0&&zoom>1);larger.setEnabled(!loading&&count>0&&zoom<3);external.setEnabled(!loading&&count>0);
    }
    private void showPage(int desired,int desiredZoom){
        if(destroyed||loading||file==null)return;
        loading=true;updateControls();status.setText("PDFを読み込んでいます…");
        final int target=Math.max(0,desired),magnification=Math.max(1,Math.min(3,desiredZoom));
        final int screen=Math.max(dp(240),vertical.getWidth()>0?vertical.getWidth()-dp(8):getResources().getDisplayMetrics().widthPixels-dp(8));
        worker.execute(()->{
            Bitmap output=null;int pages=0,index=0;
            try(PdfRenderer pdf=PdfExport.open(file)){
                pages=pdf.getPageCount();if(pages<1)throw new IllegalArgumentException("PDF pages");index=Math.min(target,pages-1);
                try(PdfRenderer.Page p=pdf.openPage(index)){output=PdfExport.render(p,screen*magnification);}
            }catch(Exception e){if(output!=null){output.recycle();output=null;}}
            final Bitmap bitmap=output;final int total=pages,actual=index;
            runOnUiThread(()->{
                if(destroyed){if(bitmap!=null)bitmap.recycle();return;}
                loading=false;
                if(bitmap==null){
                    status.setText("このPDFページを表示できません。保存ファイルを再確認してください。");
                    count=0;pageLabel.setText("— / —");updateControls();return;
                }
                count=total;page=actual;zoom=magnification;
                int w=bitmap.getWidth(),h=bitmap.getHeight();image.setLayoutParams(new FrameLayout.LayoutParams(w,h,Gravity.CENTER_HORIZONTAL));image.setImageBitmap(bitmap);
                pageLabel.setText((page+1)+" / "+count);status.setText("保存済みPDF • 拡大段階 "+zoom+"/3");
                vertical.scrollTo(0,0);horizontal.scrollTo(0,0);updateControls();
            });
        });
    }
    private void openExternal(){
        if(file==null||loading||count<1)return;
        try{
            Uri uri=FileProvider.getUriForFile(this,getPackageName()+".pdf",file);
            Intent view=new Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/pdf").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            view.setClipData(ClipData.newRawUri("Aurelia Ledger PDF",uri));
            startActivity(Intent.createChooser(view,"PDFを開くアプリ"));
        }catch(RuntimeException e){new AlertDialog.Builder(this).setMessage("外部PDFアプリで開けませんでした。台帳内のプレビューは引き続き利用できます。").setPositiveButton("閉じる",null).show();}
    }
    @Override protected void onSaveInstanceState(Bundle out){super.onSaveInstanceState(out);out.putInt("page",page);out.putInt("zoom",zoom);}
    @Override protected void onDestroy(){
        destroyed=true;
        if(image!=null)image.setImageDrawable(null);
        File staged=file;
        // Wait for any active renderer to close. Only a private preview copy is deleted.
        if(isFinishing()&&staged!=null){
            try{worker.execute(()->{
                try{revokeUriPermission(FileProvider.getUriForFile(this,getPackageName()+".pdf",staged),Intent.FLAG_GRANT_READ_URI_PERMISSION);}catch(RuntimeException ignored){}
                staged.delete();
            });}catch(RuntimeException ignored){}
        }
        worker.shutdown();super.onDestroy();
    }
}
