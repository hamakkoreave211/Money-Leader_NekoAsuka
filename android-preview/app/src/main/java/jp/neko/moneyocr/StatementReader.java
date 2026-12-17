package jp.neko.moneyocr;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.japanese.JapaneseTextRecognizerOptions;
import org.json.JSONObject;
import java.io.*;
import java.nio.ByteBuffer;
import java.nio.charset.*;
import java.util.concurrent.TimeUnit;

/** Read only the user-selected official statement. Do not retain originals or credentials. */
final class StatementReader {
    private static final int MAX_FILE=20*1024*1024, MAX_TEXT=240000, MAX_PAGES=10;
    static JSONObject read(Context context,Uri uri) throws Exception {
        File file=File.createTempFile("statement_",".tmp",context.getCacheDir());
        try {
            try(InputStream in=context.getContentResolver().openInputStream(uri);OutputStream out=new FileOutputStream(file)){
                if(in==null)throw new IOException("明細を開けませんでした。");
                byte[] buffer=new byte[8192];int n,total=0;
                while((n=in.read(buffer))!=-1){total+=n;if(total>MAX_FILE)throw new IOException("20MB以下の明細を選択してください。");out.write(buffer,0,n);}
            }
            if(file.length()==0)throw new IOException("明細が空です。");
            byte[] magic=new byte[5];try(InputStream in=new FileInputStream(file)){in.read(magic);}
            boolean pdf="%PDF-".equals(new String(magic,StandardCharsets.US_ASCII));
            String text;int pages=0;
            if(pdf){
                StringBuilder result=new StringBuilder();
                try(TextRecognizer recognizer=TextRecognition.getClient(new JapaneseTextRecognizerOptions.Builder().build())){
                    OcrModel.ensure(context,recognizer,msg->{});
                    try(ParcelFileDescriptor descriptor=ParcelFileDescriptor.open(file,ParcelFileDescriptor.MODE_READ_ONLY);
                        PdfRenderer renderer=new PdfRenderer(descriptor)){
                        pages=renderer.getPageCount();
                        if(pages<1||pages>MAX_PAGES)throw new IOException("PDFは1～10ページずつ読み込んでください。");
                        for(int i=0;i<pages;i++){
                            try(PdfRenderer.Page page=renderer.openPage(i)){
                                double scale=Math.min(2400.0/Math.max(page.getWidth(),page.getHeight()),
                                    Math.sqrt(5_000_000.0/((double)page.getWidth()*page.getHeight())));
                                Bitmap bitmap=Bitmap.createBitmap(Math.max(1,(int)(page.getWidth()*scale)),Math.max(1,(int)(page.getHeight()*scale)),Bitmap.Config.ARGB_8888);
                                try{
                                    bitmap.eraseColor(Color.WHITE);page.render(bitmap,null,null,PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                                    Text recognized=Tasks.await(recognizer.process(InputImage.fromBitmap(bitmap,0)),60,TimeUnit.SECONDS);
                                    result.append("【PDF ").append(i+1).append("ページ】\n").append(MainActivity.render(recognized,true)).append("\n\n");
                                    if(result.length()>MAX_TEXT)throw new IOException("読み取った明細が長すぎます。分割してください。");
                                }finally{bitmap.recycle();}
                            }
                        }
                    }
                }
                text=result.toString();
            }else{
                if(file.length()>2*1024*1024)throw new IOException("CSV・テキストは2MB以下に分割してください。");
                byte[] bytes=new byte[(int)file.length()];
                try(DataInputStream input=new DataInputStream(new FileInputStream(file))){input.readFully(bytes);}
                try{text=decode(bytes,StandardCharsets.UTF_8);}catch(CharacterCodingException invalid){text=decode(bytes,Charset.forName("windows-31j"));}
                if(text.startsWith("\uFEFF"))text=text.substring(1);
                if(text.length()>MAX_TEXT||text.indexOf('\0')>=0||text.matches("(?s).*[^\\x09\\x0A\\x0D\\x20-\\x7E\\u0080-\\uFFFF].*"))
                    throw new IOException("CSV・テキストの形式を確認してください。");
            }
            return new JSONObject().put("format",pdf?"pdf":"text").put("text",text).put("pages",pages);
        } finally {file.delete();}
    }
    private static String decode(byte[] bytes,Charset charset)throws CharacterCodingException{
        return charset.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT)
            .decode(ByteBuffer.wrap(bytes)).toString();
    }
}
