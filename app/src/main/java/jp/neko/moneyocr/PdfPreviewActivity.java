package jp.neko.moneyocr;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.GestureDetector;
import android.view.MotionEvent;
import android.view.ScaleGestureDetector;
import android.view.View;
import android.view.ViewGroup;
import android.widget.*;
import androidx.core.content.FileProvider;
import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Continuous, pinch-zoomable local preview of the exact verified PDF bytes. */
public final class PdfPreviewActivity extends Activity {
    static final String FILE_NAME="pdf_cache_name";
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private File file;
    private volatile boolean destroyed;
    private TextView pageLabel,status;
    private Button previous,next,smaller,larger,external;
    private ContinuousPages document;
    private int dp(float n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private Button button(String label,Runnable action){
        Button b=new Button(this);b.setText(label);b.setAllCaps(false);b.setOnClickListener(v->action.run());return b;
    }
    private LinearLayout line(){LinearLayout r=new LinearLayout(this);r.setOrientation(LinearLayout.HORIZONTAL);r.setGravity(Gravity.CENTER_VERTICAL);return r;}
    private void addWeighted(LinearLayout r,View v){r.addView(v,new LinearLayout.LayoutParams(0,ViewGroup.LayoutParams.WRAP_CONTENT,1));}
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
        try{file=PdfExport.resolve(this,getIntent().getStringExtra(FILE_NAME));}
        catch(Exception e){new AlertDialog.Builder(this).setMessage("PDFを開けませんでした。帳簿画面からもう一度PDFを保存してください。").setPositiveButton("戻る",(d,w)->finish()).setOnCancelListener(d->finish()).show();return;}
        LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(0xfff5f0e8);
        LinearLayout bar=line();bar.setPadding(dp(6),dp(4),dp(6),dp(4));bar.setBackgroundColor(0xff520f1b);
        bar.addView(button("戻る",this::finish));
        TextView title=new TextView(this);title.setText("PDFプレビュー");title.setTextColor(Color.WHITE);title.setTextSize(18);title.setTypeface(null,Typeface.BOLD);title.setGravity(Gravity.CENTER);addWeighted(bar,title);
        root.addView(bar);
        status=new TextView(this);status.setText("PDFを読み込んでいます…");status.setTextColor(0xff352622);status.setGravity(Gravity.CENTER);status.setPadding(dp(8),dp(4),dp(8),dp(4));root.addView(status);
        document=new ContinuousPages();root.addView(document,new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,0,1));
        LinearLayout nav=line();previous=button("前の頁",()->document.goTo(document.current()-1));next=button("次の頁",()->document.goTo(document.current()+1));pageLabel=new TextView(this);pageLabel.setTextSize(16);pageLabel.setGravity(Gravity.CENTER);pageLabel.setText("— / —");addWeighted(nav,previous);addWeighted(nav,pageLabel);addWeighted(nav,next);root.addView(nav);
        LinearLayout controls=line();smaller=button("縮小",()->document.zoomAt(document.zoom/1.35f,document.getWidth()/2f,document.getHeight()/2f));larger=button("拡大",()->document.zoomAt(document.zoom*1.35f,document.getWidth()/2f,document.getHeight()/2f));external=button("他のPDFアプリで開く",this::openExternal);controls.addView(smaller);controls.addView(larger);addWeighted(controls,external);root.addView(controls);
        setContentView(root);updateControls();
        final int restorePage=state==null?0:state.getInt("page",0);
        final float restoreZoom=state==null?1:state.getFloat("zoom115",1);
        worker.execute(()->{
            int[] widths=null,heights=null;
            try(PdfRenderer pdf=PdfExport.open(file)){
                int n=pdf.getPageCount();if(n<1||n>10000)throw new IllegalArgumentException("PDF pages");
                widths=new int[n];heights=new int[n];
                for(int i=0;i<n;i++)try(PdfRenderer.Page page=pdf.openPage(i)){widths[i]=page.getWidth();heights[i]=page.getHeight();}
            }catch(Exception e){widths=null;heights=null;}
            final int[] w=widths,h=heights;
            runOnUiThread(()->{if(destroyed)return;if(w==null){status.setText("PDFを表示できません。保存ファイルを再確認してください。");return;}
                document.setPages(w,h,restorePage,restoreZoom);updateControls();});
        });
    }
    private void updateControls(){
        int count=document==null?0:document.count(),page=count==0?0:document.current();
        if(pageLabel==null)return;
        int last=count==0?0:document.lastVisible();
        String label=count==0?"— / —":(page+1)+(last>page?"〜"+(last+1):"")+" / "+count;
        if(!label.contentEquals(pageLabel.getText()))pageLabel.setText(label);
        previous.setEnabled(count>0&&page>0);next.setEnabled(count>0&&page+1<count);
        smaller.setEnabled(count>0&&document.zoom>ContinuousPages.MIN_ZOOM);larger.setEnabled(count>0&&document.zoom<ContinuousPages.MAX_ZOOM);external.setEnabled(count>0);
    }
    private static final class PageImage {
        final Bitmap bitmap;final int requestWidth;
        PageImage(Bitmap image,int width){bitmap=image;requestWidth=width;}
    }
    private final class ContinuousPages extends View {
        static final float MIN_ZOOM=.65f,MAX_ZOOM=4f;
        final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
        final RectF rect=new RectF();
        final OverScroller fling=new OverScroller(PdfPreviewActivity.this);
        final GestureDetector gestures;
        ScaleGestureDetector scale;
        final PdfPreviewPageCache<PageImage> cache=new PdfPreviewPageCache<>(16L*1024*1024,value->value.bitmap.getAllocationByteCount());
        boolean refine=true,firstImageShown=false;
        final Runnable refineAfterZoom=()->{refine=true;if(!destroyed)postInvalidateOnAnimation();};
        void deferRefinement(){
            refine=false;removeCallbacks(refineAfterZoom);postDelayed(refineAfterZoom,180);
        }
        int[] widths=new int[0],heights=new int[0];
        float[] starts=new float[0];float widest=1,total=0,base=1,zoom=1,x=0,y=0;
        boolean pending=false,failed=false,multiTouch=false;
        ContinuousPages(){
            super(PdfPreviewActivity.this);setBackgroundColor(0xfff0ede1);setContentDescription("PDF全ページ。上下左右に移動し、ピンチで拡大・縮小できます。");setFocusable(true);
            gestures=new GestureDetector(PdfPreviewActivity.this,new GestureDetector.SimpleOnGestureListener(){
                @Override public boolean onDown(MotionEvent e){fling.forceFinished(true);return true;}
                @Override public boolean onScroll(MotionEvent a,MotionEvent b,float dx,float dy){if(!multiTouch&&!scale.isInProgress()){x+=dx;y+=dy;changed();}return true;}
                @Override public boolean onFling(MotionEvent a,MotionEvent b,float vx,float vy){
                    if(multiTouch)return true;
                    fling.fling(Math.round(x),Math.round(y),Math.round(-vx),Math.round(-vy),0,Math.round(maxX()),0,Math.round(maxY()));postInvalidateOnAnimation();return true;
                }
                @Override public boolean onDoubleTap(MotionEvent e){zoomAt(zoom>1.05f?1:2,e.getX(),e.getY());return true;}
            });
            scale=new ScaleGestureDetector(PdfPreviewActivity.this,new ScaleGestureDetector.SimpleOnScaleGestureListener(){
                @Override public boolean onScaleBegin(ScaleGestureDetector d){fling.forceFinished(true);deferRefinement();return true;}
                @Override public boolean onScale(ScaleGestureDetector d){zoomAt(zoom*d.getScaleFactor(),d.getFocusX(),d.getFocusY());return true;}
                @Override public void onScaleEnd(ScaleGestureDetector d){deferRefinement();postInvalidateOnAnimation();}
            });
            scale.setQuickScaleEnabled(false);
        }
        int count(){return widths.length;}
        float factor(){return base*zoom;}
        float contentWidth(){return widest*factor()+dp(12);}
        float leftOffset(){return Math.max(0,(getWidth()-contentWidth())/2f)+dp(6);}
        float maxX(){return Math.max(0,contentWidth()-getWidth());}
        float maxY(){return Math.max(0,total*factor()-getHeight());}
        void setPages(int[] w,int[] h,int restore,float z){
            widths=w;heights=h;starts=new float[w.length+1];widest=1;
            for(int i=0;i<w.length;i++){widest=Math.max(widest,w[i]);starts[i+1]=starts[i]+h[i]+10;}
            total=starts[w.length];base=Math.max(.001f,(getWidth()-dp(12))/widest);zoom=Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,z));goTo(restore);
        }
        @Override protected void onSizeChanged(int w,int h,int oldW,int oldH){
            float previousFactor=factor(),anchor=previousFactor>0?y/previousFactor:0;
            base=Math.max(.001f,(w-dp(12))/widest);y=anchor*factor();changed();
        }
        int at(float position){
            int lo=0,hi=count();while(lo<hi){int mid=(lo+hi)/2;if(starts[mid+1]<=position)lo=mid+1;else hi=mid;}
            return Math.max(0,Math.min(count()-1,lo));
        }
        int current(){return count()==0?0:at((y+1)/factor());}
        int lastVisible(){return count()==0?0:at((y+getHeight()-1)/factor());}
        void goTo(int index){
            if(count()==0)return;fling.forceFinished(true);y=starts[Math.max(0,Math.min(count()-1,index))]*factor();changed();
        }
        void zoomAt(float target,float focusX,float focusY){
            if(count()==0)return;
            fling.forceFinished(true);float old=factor(),ax=(x+focusX-leftOffset())/old,ay=(y+focusY)/old;
            zoom=Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,target));
            x=ax*factor()-focusX+leftOffset();y=ay*factor()-focusY;deferRefinement();changed();
        }
        void changed(){x=Math.max(0,Math.min(maxX(),x));y=Math.max(0,Math.min(maxY(),y));updateControls();postInvalidateOnAnimation();}
        @Override public boolean onTouchEvent(MotionEvent event){
            if(event.getActionMasked()==MotionEvent.ACTION_DOWN)multiTouch=false;
            if(event.getPointerCount()>1)multiTouch=true;
            scale.onTouchEvent(event);gestures.onTouchEvent(event);
            if(event.getActionMasked()==MotionEvent.ACTION_UP||event.getActionMasked()==MotionEvent.ACTION_CANCEL){if(multiTouch)deferRefinement();multiTouch=false;postInvalidateOnAnimation();}
            return true;
        }
        @Override public void computeScroll(){
            if(fling.computeScrollOffset()){x=fling.getCurrX();y=fling.getCurrY();changed();postInvalidateOnAnimation();}
        }
        @Override protected void onDraw(Canvas c){
            super.onDraw(c);if(destroyed||count()==0)return;
            float f=factor();int first=current(),last=lastVisible(),missing=-1,missingWidth=0,upgrade=-1,upgradeWidth=0;
            cache.setVisible(first,last);
            boolean canRefine=refine&&!multiTouch&&!scale.isInProgress()&&fling.isFinished();
            for(int i=first;i<=last;i++){
                float left=leftOffset()+(widest-widths[i])*f/2-x,top=starts[i]*f-y;
                rect.set(left,top,left+widths[i]*f,top+heights[i]*f);
                PageImage image=cache.getVisible(i);
                if(image==null){paint.setColor(Color.WHITE);c.drawRect(rect,paint);}
                else c.drawBitmap(image.bitmap,null,rect,paint);
                int desired=PdfPreviewPageCache.targetWidth(rect.width(),widths[i],heights[i],last-first+1,canRefine);
                // Fill missing pages before sharpening any existing page. Keep
                // the old image on screen until a new render is complete.
                if(image==null&&missing<0){missing=i;missingWidth=desired;}
                else if(image!=null&&canRefine&&upgrade<0&&desired>image.requestWidth*1.25f){upgrade=i;upgradeWidth=desired;}
            }
            if(!pending&&!failed){
                if(missing>=0)requestPage(missing,missingWidth);
                else if(upgrade>=0)requestPage(upgrade,upgradeWidth);
            }
        }
        void requestPage(int index,int width){
            pending=true;
            worker.execute(()->{
                Bitmap output=null;
                try(PdfRenderer pdf=PdfExport.open(file);PdfRenderer.Page p=pdf.openPage(index)){output=PdfExport.render(p,width);}
                catch(Exception e){if(output!=null){output.recycle();output=null;}}
                final Bitmap result=output;
                runOnUiThread(()->{
                    pending=false;if(destroyed){if(result!=null)result.recycle();return;}
                    if(result==null){failed=true;status.setText("PDFページを表示できません。保存ファイルを再確認してください。");}
                    else {
                        cache.put(index,new PageImage(result,width));
                        if(!firstImageShown){firstImageShown=true;status.setText("保存済みPDF • ピンチで拡大・縮小");}
                    }
                    postInvalidateOnAnimation();
                });
            });
        }
    }
    private void openExternal(){
        if(file==null||document==null||document.count()<1)return;
        try{
            Uri uri=FileProvider.getUriForFile(this,getPackageName()+".pdf",file);
            Intent view=new Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/pdf").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            view.setClipData(ClipData.newRawUri("Aurelia Ledger PDF",uri));
            startActivity(Intent.createChooser(view,"PDFを開くアプリ"));
        }catch(RuntimeException e){new AlertDialog.Builder(this).setMessage("外部PDFアプリで開けませんでした。台帳内のプレビューは引き続き利用できます。").setPositiveButton("閉じる",null).show();}
    }
    @Override protected void onSaveInstanceState(Bundle out){super.onSaveInstanceState(out);if(document!=null){out.putInt("page",document.current());out.putFloat("zoom115",document.zoom);}}
    @Override protected void onDestroy(){
        destroyed=true;
        if(document!=null){document.removeCallbacks(document.refineAfterZoom);document.cache.clear();}
        File staged=file;
        if(isFinishing()&&staged!=null){
            try{worker.execute(()->{
                try{revokeUriPermission(FileProvider.getUriForFile(this,getPackageName()+".pdf",staged),Intent.FLAG_GRANT_READ_URI_PERMISSION);}catch(RuntimeException ignored){}
                staged.delete();
            });}catch(RuntimeException ignored){}
        }
        worker.shutdown();super.onDestroy();
    }
}
