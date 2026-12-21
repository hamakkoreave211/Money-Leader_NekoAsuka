package jp.neko.moneyocr;

import java.nio.charset.StandardCharsets;
import static jp.neko.moneyocr.AutoBackupPolicy.Decision.*;

public final class AutoBackupPolicyTest {
    private static void eq(Object a,Object b){if(!a.equals(b))throw new AssertionError(a+" != "+b);}
    public static void main(String[] args)throws Exception{
        String a=AutoBackupPolicy.digest("a".getBytes(StandardCharsets.UTF_8));
        String b=AutoBackupPolicy.digest("b".getBytes(StandardCharsets.UTF_8));
        String c=AutoBackupPolicy.digest("c".getBytes(StandardCharsets.UTF_8));
        eq(a,"ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb");
        eq(AutoBackupPolicy.decide(a,a,"",a),VERIFIED);
        eq(AutoBackupPolicy.decide(a,a,"",b),WRITE);
        eq(AutoBackupPolicy.decide(b,a,b,b),VERIFIED);
        eq(AutoBackupPolicy.decide(b,a,b,c),WRITE);
        eq(AutoBackupPolicy.decide(a,a,b,c),WRITE);
        eq(AutoBackupPolicy.decide(c,a,b,c),CONFLICT);
        eq(AutoBackupPolicy.decide(c,a,"",b),CONFLICT);
        eq(AutoBackupPolicy.decide(a,"","",b),CONFLICT);
        eq(AutoBackupPolicy.decide(a,a,"broken",b),CONFLICT);
        System.out.println("PASS: SHA-256, exact known bytes, interrupted write recovery, external change and invalid journal refusal");
    }
}
