package jp.neko.moneyocr;
import java.io.*;
import java.util.Arrays;
import java.util.Random;
import java.util.concurrent.atomic.AtomicInteger;
public final class PdfPrintCopyTest {
    public static void main(String[] args) throws Exception {
        byte[] original=new byte[110000];new Random(137).nextBytes(original);
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        PdfPrintCopy.copy(new ByteArrayInputStream(original),out,()->false);
        if(!Arrays.equals(original,out.toByteArray()))throw new AssertionError("changed print bytes");
        out.reset();boolean cancelled=false;
        try{PdfPrintCopy.copy(new ByteArrayInputStream(original),out,()->true);}
        catch(InterruptedIOException e){cancelled=true;}
        if(!cancelled||out.size()!=0)throw new AssertionError("early cancellation");
        AtomicInteger checks=new AtomicInteger();cancelled=false;
        try{PdfPrintCopy.copy(new ByteArrayInputStream(original),out,()->checks.incrementAndGet()>3);}
        catch(InterruptedIOException e){cancelled=true;}
        if(!cancelled||out.size()<=0||out.size()>=original.length)throw new AssertionError("mid-copy cancellation");
        System.out.println("PASS: original PDF byte parity, early cancellation and mid-copy cancellation");
    }
}
