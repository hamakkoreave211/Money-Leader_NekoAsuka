package jp.neko.moneyocr;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/** Local JSON backup read-back and UTF-8 validation. No network or data logging. */
final class BackupIntegrity {
    static final int MAX_BYTES=12*1024*1024;
    private BackupIntegrity(){}
    static String readUtf8(InputStream in)throws IOException{
        if(in==null)throw new IOException("missing");
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        byte[] buf=new byte[8192];int n,total=0;
        while((n=in.read(buf))!=-1){
            if(n<=0||n>MAX_BYTES-total)throw new IOException("backup size");
            total+=n;out.write(buf,0,n);
        }
        if(total==0)throw new IOException("empty");
        String result=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
            .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(out.toByteArray())).toString();
        return result.startsWith("\uFEFF")?result.substring(1):result;
    }
    static boolean matches(InputStream in,byte[] original)throws IOException{
        if(in==null||original==null||original.length==0||original.length>MAX_BYTES)return false;
        try{
            MessageDigest expected=MessageDigest.getInstance("SHA-256"),actual=MessageDigest.getInstance("SHA-256");
            byte[] buf=new byte[8192];int n,total=0;
            while((n=in.read(buf))!=-1){
                if(n<=0||n>original.length-total)return false;
                total+=n;actual.update(buf,0,n);
            }
            return total==original.length&&MessageDigest.isEqual(expected.digest(original),actual.digest());
        }catch(java.security.NoSuchAlgorithmException e){throw new IOException("digest unavailable",e);}
    }
}
