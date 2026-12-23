package jp.neko.moneyocr;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.os.ParcelFileDescriptor;
import java.io.*;
import java.security.MessageDigest;

/** Private staging, complete-PDF checks and bounded page rendering. No ledger mutations. */
final class PdfExport {
    static final String CACHE_FOLDER="pdf-preview";
    private static final String PREFIX="ledger-report-";
    private static final long MAX_AGE=24L*60L*60L*1000L;
    private PdfExport() {}
    static File directory(Context c) throws IOException {
        File dir=new File(c.getCacheDir(),CACHE_FOLDER);
        if(!dir.isDirectory()&&!dir.mkdirs())throw new IOException("PDF cache");
        return dir;
    }
    static void cleanup(Context c) {
        try{
            File[] files=directory(c).listFiles();
            if(files==null)return;
            long before=System.currentTimeMillis()-MAX_AGE;
            for(File f:files)if(f.isFile()&&validName(f.getName())&&f.lastModified()<before)f.delete();
        }catch(IOException|SecurityException ignored){}
    }
    static boolean validName(String s){return s!=null&&s.matches("ledger-report-[A-Za-z0-9_-]+\\.pdf");}
    static File create(Context c) throws IOException {
        File f=File.createTempFile(PREFIX,".pdf",directory(c));
        if(!validName(f.getName())){f.delete();throw new IOException("PDF filename");}
        return f;
    }
    static File resolve(Context c,String name) throws IOException {
        if(!validName(name))throw new IOException("PDF filename");
        File dir=directory(c).getCanonicalFile(),f=new File(dir,name).getCanonicalFile();
        if(!dir.equals(f.getParentFile())||!f.isFile())throw new IOException("PDF missing");
        return f;
    }
    static PdfRenderer open(File file) throws IOException {
        ParcelFileDescriptor descriptor=ParcelFileDescriptor.open(file,ParcelFileDescriptor.MODE_READ_ONLY);
        try{return new PdfRenderer(descriptor);}
        catch(IOException|RuntimeException e){try{descriptor.close();}catch(IOException ignored){}throw e;}
    }
    static int verify(File file) throws IOException {
        // Verify both the byte-level envelope and real PDF rendering.
        try(RandomAccessFile in=new RandomAccessFile(file,"r")){
            if(in.length()<16)throw new IOException("PDF empty");
            byte[] head=new byte[5];in.readFully(head);
            if(!"%PDF-".equals(new String(head,java.nio.charset.StandardCharsets.US_ASCII)))throw new IOException("PDF header");
            int size=(int)Math.min(4096,in.length());byte[] tail=new byte[size];
            in.seek(in.length()-size);in.readFully(tail);
            if(!new String(tail,java.nio.charset.StandardCharsets.US_ASCII).trim().endsWith("%%EOF"))throw new IOException("PDF trailer");
        }
        try(PdfRenderer pdf=open(file)){
            int count=pdf.getPageCount();
            if(count<1||count>10000)throw new IOException("PDF pages");
            // Open and render every exported page, not just the document's page count.
            for(int i=0;i<count;i++)try(PdfRenderer.Page page=pdf.openPage(i)){
                Bitmap probe=render(page,256);
                probe.recycle();
            }
            return count;
        }
    }
    static Bitmap render(PdfRenderer.Page page,int requestedWidth) {
        if(page.getWidth()<=0||page.getHeight()<=0)throw new IllegalArgumentException("PDF geometry");
        double w=Math.max(1,Math.min(2400,requestedWidth));
        double h=w*page.getHeight()/page.getWidth();
        double scale=Math.min(1,Math.sqrt(3_200_000d/Math.max(1,w*h)));
        int width=Math.max(1,(int)Math.floor(w*scale)),height=Math.max(1,(int)Math.floor(h*scale));
        Bitmap image=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888);
        try{
            image.eraseColor(Color.WHITE);
            page.render(image,null,null,PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
            return image;
        }catch(RuntimeException e){image.recycle();throw e;}
    }
    static byte[] digest(InputStream in) throws IOException,java.security.NoSuchAlgorithmException {
        MessageDigest digest=MessageDigest.getInstance("SHA-256");
        byte[] buffer=new byte[32768];int n;
        while((n=in.read(buffer))!=-1)digest.update(buffer,0,n);
        return digest.digest();
    }
}
