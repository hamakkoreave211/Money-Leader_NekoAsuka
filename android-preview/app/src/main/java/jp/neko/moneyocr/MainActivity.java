package jp.neko.moneyocr;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.ImageDecoder;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PersistableBundle;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.core.content.FileProvider;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.japanese.JapaneseTextRecognizerOptions;

import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** A data-free native OCR companion: photographs stay in app cache only until recognition. */
public final class MainActivity extends Activity {
    private static final int PICK = 101, CAPTURE = 102;
    private final ExecutorService decoder = Executors.newSingleThreadExecutor();
    private TextRecognizer recognizer;
    private final OcrRequestSession ocrSession = new OcrRequestSession();
    private File pendingPhoto;
    private Button photoButton, pickButton, copyButton, returnButton;
    private CheckBox alignRows;
    private EditText output;
    private TextView status;
    private boolean busy, disposed;
    private Text lastText;
    private String lastResultJson;
    private String ledgerId, ledgerMode, ledgerAction;
    private boolean delivered;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        // Only a same-package startActivityForResult may request direct delivery.
        if (getPackageName().equals(getCallingPackage())) {
            String id=getIntent().getStringExtra("ledgerRequestId"),mode=getIntent().getStringExtra("ledgerMode");
            if (id!=null && OcrRequestSession.validMode(mode)) {
                try { ledgerId=OcrRequestId.resolve(id);ledgerMode=mode;ledgerAction=getIntent().getStringExtra("ledgerAction"); }
                catch (IllegalArgumentException ignored) {}
            }
        }
        OcrTransferImage.purge(this);
        // Models come bundled with the APK. Reuse this recognizer for subsequent images.
        recognizer = TextRecognition.getClient(new JapaneseTextRecognizerOptions.Builder().build());
        if (saved != null) {
            String path = saved.getString("pendingPhoto");
            if (path != null) {
                File candidate = new File(path);
                if (candidate.getParentFile() != null && candidate.getParentFile().equals(captureDirectory())) pendingPhoto = candidate;
            }
        }
        purgeStaleCaptures();
        makeUi();
        if (ledgerId!=null && saved==null) {
            if ("camera".equals(ledgerAction)) photoButton.post(this::takePhoto);
            else if ("gallery".equals(ledgerAction)) pickButton.post(this::pickPhoto);
        }
    }
    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }
    private File captureDirectory() { return new File(getCacheDir(), "ocr_capture"); }
    private void purgeStaleCaptures() {
        File[] files = captureDirectory().listFiles();
        if (files != null) for (File f : files) {
            if (!f.equals(pendingPhoto) && System.currentTimeMillis() - f.lastModified() > 86400000L) f.delete();
        }
    }
    private void makeUi() {
        ScrollView scroll = new ScrollView(this);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(18), dp(18), dp(18), dp(18));
        scroll.addView(root);
        TextView title = new TextView(this);
        title.setText("ネコ飛鳥 OCR"); title.setTextSize(25); title.setGravity(Gravity.CENTER_VERTICAL);
        root.addView(title);
        TextView note = new TextView(this);
        note.setText("Google ML Kit（日本語・端末内認識）\n通帳は1ページずつ、文字が正面を向くように撮影してください。");
        note.setPadding(0,dp(8),0,dp(8)); root.addView(note);
        alignRows = new CheckBox(this);
        alignRows.setText("通帳の行を横方向に整列する");
        alignRows.setChecked(ledgerId!=null ? ("resona".equals(ledgerMode)||"jp".equals(ledgerMode)) : "passbook".equals(getIntent().getStringExtra("layout")));
        root.addView(alignRows);
        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        photoButton = button("撮影する", this::takePhoto);
        pickButton = button("画像を選ぶ", this::pickPhoto);
        actions.addView(photoButton,new LinearLayout.LayoutParams(0,ViewGroup.LayoutParams.WRAP_CONTENT,1));
        actions.addView(pickButton,new LinearLayout.LayoutParams(0,ViewGroup.LayoutParams.WRAP_CONTENT,1));
        root.addView(actions);
        status = new TextView(this);
        status.setText("画像を1枚選んでください。");
        status.setPadding(0,dp(12),0,dp(8)); root.addView(status);
        output = new EditText(this);
        output.setMinLines(9); output.setGravity(Gravity.TOP|Gravity.START);
        output.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_MULTI_LINE|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        output.setImeOptions(android.view.inputmethod.EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        output.setHint("読み取った文字がここに表示されます。");
        output.setSaveEnabled(false);
        root.addView(output,new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.WRAP_CONTENT));
        copyButton = button("認識文字をコピー", () -> copy(false));
        returnButton = button("コピーして台帳へ戻る", () -> copy(true));
        if (ledgerId==null) { root.addView(copyButton);root.addView(returnButton); }
        else {
            alignRows.setEnabled(false);alignRows.setVisibility(View.GONE);
            root.addView(button("読取を中止して台帳に戻る",()->{if(!busy)finish();}));
        }
        copyButton.setEnabled(false); returnButton.setEnabled(false);
        alignRows.setOnCheckedChangeListener((view,on) -> {
            if (!busy && lastText != null) output.setText(render(lastText,on));
        });
        setContentView(scroll);
        root.setFocusableInTouchMode(true); root.requestFocus();
    }
    private Button button(String label, Runnable action) {
        Button b = new Button(this); b.setText(label); b.setAllCaps(false);
        b.setOnClickListener(v -> action.run()); return b;
    }
    private void setBusy(boolean value) {
        busy=value; photoButton.setEnabled(!value); pickButton.setEnabled(!value);
        alignRows.setEnabled(!value && ledgerId==null); output.setEnabled(!value && ledgerId==null);
        copyButton.setEnabled(!value && output.length()>0); returnButton.setEnabled(!value && output.length()>0);
    }
    private void pickPhoto() {
        if (busy) return;
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
        try { startActivityForResult(i,PICK); }
        catch (RuntimeException e) { status.setText("画像選択画面を開けませんでした。"); }
    }
    private void takePhoto() {
        if (busy) return;
        try {
            File dir=captureDirectory();
            if (!dir.exists() && !dir.mkdirs()) throw new IOException("capture cache");
            pendingPhoto=File.createTempFile("scan_",".jpg",dir);
            Uri uri=FileProvider.getUriForFile(this,getPackageName()+".files",pendingPhoto);
            Intent i=new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            i.putExtra(MediaStore.EXTRA_OUTPUT,uri);
            i.setClipData(ClipData.newRawUri("OCR",uri));
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            startActivityForResult(i,CAPTURE);
        } catch (Exception e) {
            if (pendingPhoto != null) pendingPhoto.delete();
            pendingPhoto=null; status.setText("カメラを開けませんでした。画像選択をお試しください。");
        }
    }
    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (pendingPhoto != null) state.putString("pendingPhoto",pendingPhoto.getAbsolutePath());
    }
    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        if (request == CAPTURE) {
            File photo=pendingPhoto; pendingPhoto=null;
            if (photo == null) { if(ledgerId!=null)finishError("撮影画像が見つかりませんでした。再試行してください。");return; }
            Uri uri=FileProvider.getUriForFile(this,getPackageName()+".files",photo);
            revokeUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            if (result != RESULT_OK) { photo.delete(); status.setText("撮影を中止しました。"); if(ledgerId!=null)finish(); return; }
            if (photo.length()==0 && data!=null && data.getData()!=null) {
                try (java.io.InputStream in=getContentResolver().openInputStream(data.getData()); java.io.FileOutputStream out=new java.io.FileOutputStream(photo)) {
                    if(in==null)throw new IOException("empty stream");
                    byte[] buffer=new byte[65536]; long total=0; int n;
                    while((n=in.read(buffer))!=-1){total+=n;if(total>32L*1024*1024)throw new IOException("image too large");out.write(buffer,0,n);}
                } catch(Exception e){photo.delete();if(ledgerId!=null)finishError("撮影画像の受け渡しに失敗しました："+e.getClass().getSimpleName());else status.setText("撮影画像の受け渡しに失敗しました。");return;}
            }
            if(photo.length()==0){photo.delete();String message="カメラから撮影画像が返されませんでした。画像選択で再試行してください。";if(ledgerId!=null)finishError(message);else status.setText(message);return;}
            recognize(uri,photo);
        } else if (request == PICK && result == RESULT_OK && data != null && data.getData() != null) {
            recognize(data.getData(),null);
        } else if (request==PICK && ledgerId!=null) finish();
    }
    /** Decode at bounded resolution with orientation handling; no upsampling. */
    private Bitmap decode(Uri uri, boolean passbook) throws IOException {
        int longSide=passbook?3600:2800;
        long pixelLimit=passbook?9_000_000L:6_000_000L;
        return ImageDecoder.decodeBitmap(ImageDecoder.createSource(getContentResolver(),uri),(d,info,src)->{
            int w=info.getSize().getWidth(),h=info.getSize().getHeight();
            double scale=Math.min(1.0,Math.min((double)longSide/Math.max(w,h),Math.sqrt((double)pixelLimit/((double)w*h))));
            d.setTargetSize(Math.max(1,(int)Math.round(w*scale)),Math.max(1,(int)Math.round(h*scale)));
            d.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
            d.setMemorySizePolicy(ImageDecoder.MEMORY_POLICY_DEFAULT);
        });
    }
    private long imageModified(Uri uri) {
        try (android.database.Cursor cursor=getContentResolver().query(uri,
                new String[]{android.provider.DocumentsContract.Document.COLUMN_LAST_MODIFIED}, null,null,null)) {
            if(cursor!=null&&cursor.moveToFirst()&&!cursor.isNull(0))return cursor.getLong(0);
        } catch(RuntimeException ignored) { /* Not every image provider exposes this field. */ }
        return 0L;
    }
    private void recognize(Uri uri, File temporary) {
        if (busy || disposed) { if (temporary!=null) temporary.delete(); return; }
        final boolean passbook=alignRows.isChecked();
        final boolean vending="vending".equals(ledgerMode);
        final long start=SystemClock.elapsedRealtime();
        lastText=null; lastResultJson=null;
        final String recognitionId=OcrRequestId.resolve(ledgerId);
        final String mime;
        try { mime=ledgerId==null?null:temporary!=null?"image/jpeg":getContentResolver().getType(uri); }
        catch(RuntimeException e) {
            if(temporary!=null)temporary.delete();
            finishError("選択した画像にアクセスできませんでした。");return;
        }
        if(ledgerId!=null&&!OcrTransferImage.supported(mime)){
            if(temporary!=null)temporary.delete();
            finishError("原画像確認に対応するJPEG・PNG・WebP等の画像を選択してください。");return;
        }
        if (!ocrSession.begin(recognitionId, ledgerMode!=null?ledgerMode:(passbook ? "resona" : "receipt"))) {
            if (temporary != null) temporary.delete();
            return;
        }
        output.setText(""); setBusy(true);
        status.setText("画像準備中…");
        decoder.execute(() -> {
            Bitmap bitmap=null;
            try {
                if(ledgerId!=null)OcrTransferImage.prepare(this,recognitionId,uri);
                final long modified=temporary==null?imageModified(uri):0L;
                bitmap=decode(uri,passbook);
                if (bitmap==null) throw new IOException("empty bitmap");
                final Bitmap image=bitmap;
                final long prepared=SystemClock.elapsedRealtime();
                final int w=image.getWidth(),h=image.getHeight();
                runOnUiThread(() -> {
                    if (disposed) { ocrSession.finish(recognitionId); image.recycle(); if (temporary != null) temporary.delete(); if(ledgerId!=null)OcrTransferImage.discard(this,ledgerId); return; }
                    status.setText("端末内OCRで読み取り中…");
                    try {
                        recognizeWithRetry(image,vending).addOnCompleteListener(task -> {
                            try {
                                if (disposed) return;
                                long end=SystemClock.elapsedRealtime();
                                if (task.isSuccessful() && task.getResult()!=null && (vending || !task.getResult().getText().trim().isEmpty())) {
                                    lastText=task.getResult();
                                    try { lastResultJson=OcrResultJson.encode(recognitionId,lastText,w,h); }
                                    catch (org.json.JSONException e) { lastResultJson=null; }
                                    if(ledgerId!=null){
                                        if(lastResultJson==null)finishError("認識結果の変換に失敗しました。");
                                        else{
                                            try{
                                                String wire=new org.json.JSONObject(lastResultJson).put("mime",mime)
                                                    .put("seconds",(end-start)/1000.0).put("captured",temporary!=null)
                                                    .put("fileModified",modified).toString();
                                                if(wire.length()>240000)finishError("認識結果が大きすぎます。1ページずつ読み取ってください。");
                                                else { delivered=true;setResult(RESULT_OK,new Intent().putExtra("ledgerOcrResult",wire));finish(); }
                                            }catch(org.json.JSONException e){finishError("認識結果の変換に失敗しました。");}
                                        }
                                        return;
                                    }
                                    output.setText(render(lastText,passbook));
                                    status.setText(String.format(Locale.JAPAN,"%d×%d px ／ 画像準備 %.2f秒 ／ OCR %.2f秒 ／ 合計 %.2f秒\n原本と文字・数値を確認してください。",
                                        w,h,(prepared-start)/1000.0,(end-prepared)/1000.0,(end-start)/1000.0));
                                } else {
                                    Exception failure=task.getException();
                                    String message=task.isSuccessful()?"ML Kit認識結果が空です（"+w+"×"+h+" px）。":"ML Kit認識失敗："+(failure==null?"原因不明":failure.getClass().getSimpleName()+(failure instanceof com.google.mlkit.common.MlKitException?" code="+((com.google.mlkit.common.MlKitException)failure).getErrorCode():""));
                                    status.setText(message);if(ledgerId!=null)finishError(message);
                                }
                            } finally {
                                ocrSession.finish(recognitionId);
                                image.recycle(); if (temporary != null) temporary.delete();
                                if (ledgerId!=null&&!delivered) OcrTransferImage.discard(this,ledgerId);
                                if (!disposed&&!isFinishing()) setBusy(false);
                            }
                        });
                    } catch (RuntimeException e) {
                        ocrSession.finish(recognitionId);
                        image.recycle(); if (temporary!=null) temporary.delete();
                        if(ledgerId!=null)OcrTransferImage.discard(this,ledgerId);
                        if (!disposed) { if(ledgerId!=null)finishError("OCRを実行できませんでした。");else{status.setText("OCRを実行できませんでした。再試行してください。");setBusy(false);} }
                    }
                });
            } catch (Exception | OutOfMemoryError e) {
                ocrSession.finish(recognitionId);
                if (bitmap!=null) bitmap.recycle();
                if (temporary!=null) temporary.delete();
                if(ledgerId!=null)OcrTransferImage.discard(this,ledgerId);
                runOnUiThread(() -> { if (!disposed) { if(ledgerId!=null)finishError("画像を読み込めませんでした。32MB以下の画像で再試行してください。");else{status.setText("画像を読み込めませんでした。別の画像または小さな画像を選択してください。");setBusy(false);} } });
            }
        });
    }
    private com.google.android.gms.tasks.Task<Text> recognizeWithRetry(Bitmap image, boolean vending) {
        return recognizer.process(InputImage.fromBitmap(image,0)).continueWithTask(first -> {
            if (!first.isSuccessful() || vending || first.getResult()==null || !first.getResult().getText().trim().isEmpty()) return first;
            if (disposed) return first;
            status.setText("認識文字が空のため、画像補正して再認識中…");
            Bitmap corrected=Bitmap.createBitmap(image.getWidth(),image.getHeight(),Bitmap.Config.ARGB_8888);
            try {
                android.graphics.ColorMatrix gray=new android.graphics.ColorMatrix();
                gray.setSaturation(0);
                gray.postConcat(new android.graphics.ColorMatrix(new float[]{1.35f,0,0,0,-44.8f,0,1.35f,0,0,-44.8f,0,0,1.35f,0,-44.8f,0,0,0,1,0}));
                android.graphics.Paint paint=new android.graphics.Paint();
                paint.setColorFilter(new android.graphics.ColorMatrixColorFilter(gray));
                new android.graphics.Canvas(corrected).drawBitmap(image,0,0,paint);
                return recognizer.process(InputImage.fromBitmap(corrected,0)).addOnCompleteListener(done -> corrected.recycle());
            } catch (RuntimeException e) { corrected.recycle(); return first; }
        });
    }
    private void finishError(String message) {
        if(ledgerId==null)return;
        OcrTransferImage.discard(this,ledgerId);
        try { setResult(RESULT_OK,new Intent().putExtra("ledgerOcrResult",new org.json.JSONObject().put("id",ledgerId).put("error",message).toString())); }
        catch(org.json.JSONException ignored) { setResult(RESULT_CANCELED); }
        finish();
    }
    private static final class Segment {
        final String text; final Rect box;
        Segment(String text,Rect box){this.text=text;this.box=new Rect(box);}
    }
    static String render(Text text,boolean rows) {
        if (!rows) return text.getText();
        List<Segment> segments=new ArrayList<>();
        for (Text.TextBlock b:text.getTextBlocks()) for (Text.Line l:b.getLines()) {
            Rect box=l.getBoundingBox();
            if (box==null || box.height()<=0) return text.getText();
            segments.add(new Segment(l.getText(),box));
        }
        if (segments.isEmpty()) return text.getText();
        segments.sort(Comparator.comparingInt((Segment s)->s.box.centerY()).thenComparingInt(s->s.box.left));
        List<List<Segment>> lines=new ArrayList<>();
        for (Segment s:segments) {
            List<Segment> current=lines.isEmpty()?null:lines.get(lines.size()-1);
            if (current==null || !sameLine(current.get(0).box,s.box)) {
                current=new ArrayList<>(); lines.add(current);
            }
            current.add(s);
        }
        StringBuilder result=new StringBuilder();
        for (List<Segment> line:lines) {
            line.sort(Comparator.comparingInt(s->s.box.left));
            if (result.length()>0) result.append('\n');
            boolean first=true;
            for (Segment s:line) {
                if (!first) result.append("   "); first=false;
                result.append(s.text.trim());
            }
        }
        return result.toString();
    }
    private static boolean sameLine(Rect a,Rect b) {
        int min=Math.min(a.height(),b.height());
        int overlap=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
        return overlap>=min*0.55 && Math.abs(a.centerY()-b.centerY())<=min*0.65;
    }
    private void copy(boolean returnToLedger) {
        String result=output.getText().toString().trim();
        if (busy || result.isEmpty()) return;
        ClipboardManager clipboard=(ClipboardManager)getSystemService(Context.CLIPBOARD_SERVICE);
        if (clipboard==null) { status.setText("クリップボードを利用できません。");return; }
        ClipData clip=ClipData.newPlainText("OCR文字",result);
        if (Build.VERSION.SDK_INT>=33) {
            PersistableBundle extras=new PersistableBundle();
            extras.putBoolean(ClipDescription.EXTRA_IS_SENSITIVE,true);
            clip.getDescription().setExtras(extras);
        }
        clipboard.setPrimaryClip(clip);
        status.setText("コピーしました。台帳で貼り付け、原本と照合してください。");
        if (returnToLedger) finish();
    }
    @Override protected void onDestroy() {
        disposed=true;
        if(ledgerId!=null&&!delivered)OcrTransferImage.discard(this,ledgerId);
        decoder.shutdown();
        if (recognizer!=null) recognizer.close();
        if (isFinishing() && pendingPhoto!=null) pendingPhoto.delete();
        super.onDestroy();
    }
}
