package jp.neko.moneyocr;

import java.util.Arrays;

public final class ReconciliationEvidenceTest {
    private static void require(boolean x){if(!x)throw new AssertionError("reconciliation test");}
    private static void bad(Runnable r){try{r.run();throw new AssertionError("accepted invalid input");}catch(IllegalArgumentException expected){}}
    public static void main(String[] args){
        boolean nativeRequired=args.length>0&&args[0].equals("--native");
        ReconciliationEvidence.Row r=ReconciliationEvidence.fixture("PayPay",ReconciliationEvidence.OFFICIAL_FILE,'b','c',500);
        byte[] data=ReconciliationEvidence.encode(new ReconciliationEvidence.Row[]{r},1024);
        require(data.length==116&&data[0]==1&&data[2]==2&&data[6]==7);
        bad(()->ReconciliationEvidence.encode(new ReconciliationEvidence.Row[]{ReconciliationEvidence.fixture("楽天ペイ",2,'b','c',500)},1024));
        bad(()->ReconciliationEvidence.encode(new ReconciliationEvidence.Row[]{ReconciliationEvidence.fixture("PayPay",2,'z','c',500)},1024));
        bad(()->ReconciliationEvidence.encode(new ReconciliationEvidence.Row[]{r},0));
        if(!nativeRequired){require(Arrays.equals(LedgerNative.classifyBatchV1(data,new byte[0]),new int[]{-4}));System.out.println("PASS: native unavailable fails closed; Java wire validation");return;}
        require(LedgerNative.available());
        require(ReconciliationEvidence.selfTest()==30);
        require(Arrays.equals(LedgerNative.classifyBatchV1(new byte[115],new byte[0]),new int[]{-1}));
        require(Arrays.equals(LedgerNative.classifyBatchV1(new byte[116*1025],new byte[0]),new int[]{-2}));
        require(Arrays.equals(LedgerNative.classifyBatchV1(new byte[0],new byte[0]),new int[]{0}));
        for(int i:new int[]{0,2,3,4,5,6,7}){
            byte[] bad=data.clone();bad[i]=(byte)255;
            require(Arrays.equals(LedgerNative.classifyBatchV1(bad,new byte[0]),new int[]{-1}));
        }
        byte[] zeroAccount=data.clone();Arrays.fill(zeroAccount,20,52,(byte)0);
        require(Arrays.equals(LedgerNative.classifyBatchV1(zeroAccount,new byte[0]),new int[]{-1}));
        ReconciliationEvidence.Row missing=new ReconciliationEvidence.Row("PayPay",r.accountHash,r.sourceHash,null,2,2,1,9,0,0);
        require(Arrays.equals(ReconciliationEvidence.classify(new ReconciliationEvidence.Row[]{missing},new ReconciliationEvidence.Row[0]),new int[]{0,5,6}));
        System.out.println("PASS: Java -> JNI -> Rust: 30 active-provider checks, malformed inputs, capacity, no native fallback");
    }
}
