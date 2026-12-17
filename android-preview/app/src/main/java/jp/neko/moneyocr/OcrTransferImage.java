package jp.neko.moneyocr;

import android.content.Context;
import android.net.Uri;
import java.io.File;
import java.io.InputStream;
import java.io.FileOutputStream;
import java.io.IOException;

/** One-time, bounded original-image handoff to the in-memory ledger preview. */
final class OcrTransferImage {
    static final long MAX_BYTES = 32L * 1024 * 1024;
    private OcrTransferImage() {}
    private static File directory(Context c) { return new File(c.getCacheDir(),"ledger_ocr_transfer"); }
    static File file(Context c,String id) {
        return new File(directory(c),OcrRequestId.resolve(id)+".img");
    }
    static boolean supported(String mime) {
        return "image/jpeg".equals(mime)||"image/png".equals(mime)||"image/webp".equals(mime)
            ||"image/gif".equals(mime)||"image/bmp".equals(mime)||"image/avif".equals(mime);
    }
    static void prepare(Context c,String id,Uri uri) throws IOException {
        File target=file(c,id),dir=directory(c);
        if (!dir.isDirectory()&&!dir.mkdirs()) throw new IOException("cache");
        boolean success=false;
        try (InputStream in=c.getContentResolver().openInputStream(uri);
             FileOutputStream out=new FileOutputStream(target,false)) {
            if(in==null)throw new IOException("image");
            byte[] buffer=new byte[65536];long n=0;int count;
            while((count=in.read(buffer))!=-1){
                n+=count;if(n>MAX_BYTES)throw new IOException("image too large");
                out.write(buffer,0,count);
            }
            if(n==0)throw new IOException("empty image");
            success=true;
        } finally { if(!success)target.delete(); }
    }
    static void discard(Context c,String id) {
        if(id!=null)file(c,id).delete();
    }
    static void purge(Context c){
        File[] files=directory(c).listFiles();
        if(files!=null)for(File f:files)if(System.currentTimeMillis()-f.lastModified()>86400000L)f.delete();
    }
}
