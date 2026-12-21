package jp.neko.moneyocr;

import java.util.Random;

/** Exercise the fallback locally, and the actual C++ JNI library in CI. */
public final class LedgerNativeTest {
    static void equal(String s, long expected) {
        long java = LedgerNative.parseAmountJava(s), actual = LedgerNative.parseAmount(s);
        if (java != expected || actual != expected) throw new AssertionError("amount parser discrepancy");
    }
    public static void main(String[] args) {
        boolean required=args.length>0 && "--native".equals(args[0]);
        if (required && !LedgerNative.available()) throw new AssertionError("native library unavailable");
        equal(null,-1);equal("",-1);equal("0",0);equal("000,001",1);equal("0000,100",-1);
        equal("999,999,999",999999999);equal("1000000000",-1);equal("1,000,000,000",-1);
        equal("00000000000000000000000000000001",1);equal("１",-1);equal("1\u00002",-1);
        equal("+1",-1);equal("-1",-1);equal("1.0",-1);equal("1,00",-1);equal("1234,567",-1);
        Random r=new Random(20261221);String alphabet="0123456789,,,x +-\n１";
        for(int i=0;i<100000;i++){
            StringBuilder b=new StringBuilder();int n=r.nextInt(50);
            for(int j=0;j<n;j++)b.append(alphabet.charAt(r.nextInt(alphabet.length())));
            String str=b.toString();equal(str,LedgerNative.parseAmountJava(str));
            int value=r.nextInt(1000000000);String digits=Integer.toString(value);
            equal(digits,value);b=new StringBuilder(digits);
            for(int j=b.length()-3;j>0;j-=3)b.insert(j,',');
            equal(b.toString(),value);
        }
        if(required&&!LedgerNative.available())throw new AssertionError("native library disabled during test");
        System.out.println("PASS: "+(LedgerNative.available()?"JNI C++/Java":"Java fallback")+" amount parser, 300000 randomized comparisons and boundary cases");
    }
}
