package jp.neko.moneyocr;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
public final class BackupIntegrityTest {
    static void require(boolean ok){if(!ok)throw new AssertionError();}
    static ByteArrayInputStream in(byte[] b){return new ByteArrayInputStream(b);}
    static void bad(byte[] b)throws Exception{try{BackupIntegrity.readUtf8(in(b));throw new AssertionError();}catch(IOException expected){}}
    public static void main(String[] args)throws Exception{
        String json="{\"name\":\"ネコ飛鳥\",\"value\":123}";
        byte[] bytes=json.getBytes(StandardCharsets.UTF_8);
        require(BackupIntegrity.matches(in(bytes),bytes));
        require(BackupIntegrity.readUtf8(in(bytes)).equals(json));
        require(BackupIntegrity.readUtf8(in(("\uFEFF"+json).getBytes(StandardCharsets.UTF_8))).equals(json));
        byte[] changed=bytes.clone();changed[3]^=1;
        require(!BackupIntegrity.matches(in(changed),bytes));
        require(!BackupIntegrity.matches(in(Arrays.copyOf(bytes,bytes.length-1)),bytes));
        require(!BackupIntegrity.matches(in(Arrays.copyOf(bytes,bytes.length+1)),bytes));
        require(!BackupIntegrity.matches(null,bytes));
        require(!BackupIntegrity.matches(in(new byte[0]),new byte[0]));
        bad(new byte[]{(byte)0xc3,0x28});bad(new byte[0]);bad(new byte[]{(byte)0xe3,(byte)0x81});
        byte[] large=new byte[BackupIntegrity.MAX_BYTES];Arrays.fill(large,(byte)'x');
        require(BackupIntegrity.matches(in(large),large));
        require(BackupIntegrity.readUtf8(in(large)).length()==large.length);
        bad(Arrays.copyOf(large,large.length+1));
        require(!BackupIntegrity.matches(in(Arrays.copyOf(large,large.length+1)),large));
        System.out.println("PASS: JSON backup byte verification, changed/truncated/extra bytes, strict UTF-8, BOM, 12 MiB exact limit");
    }
}
