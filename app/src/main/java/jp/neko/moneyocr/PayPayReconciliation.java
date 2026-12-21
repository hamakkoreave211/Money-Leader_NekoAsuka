package jp.neko.moneyocr;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.HashSet;
import java.util.Set;

/**
 * Real PayPay CSV -> read-only Rust shadow reconciliation.
 * A one-time random scope identifies ONLY the user-confirmed common account
 * for this preview. It is not a provider account ID, grant, or persistent binding.
 * Stored ledger evidence is a separate channel, never labeled as a new official file.
 */
final class PayPayReconciliation {
    static final class Record {
        final String id;
        final int date,event,funding;
        final long amount;
        Record(String id,int date,int event,long amount,int funding){
            this.id=id;this.date=date;this.event=event;this.amount=amount;this.funding=funding;
            if(id==null||!id.matches("[a-f0-9]{64}")||id.matches("0{64}")||date<20000101||date>20991231||
                (event!=2&&event!=3&&event!=4&&event!=8)||amount<1||amount>999999999||
                (funding!=1&&funding!=2&&funding!=3&&funding!=4&&funding!=8&&funding!=9))throw new IllegalArgumentException("PayPay evidence");
        }
    }
    private static String hex(byte[] a){
        char[] out=new char[a.length*2];String h="0123456789abcdef";
        for(int i=0;i<a.length;i++){int v=a[i]&255;out[2*i]=h.charAt(v>>>4);out[2*i+1]=h.charAt(v&15);}return new String(out);
    }
    private static String sha(String text){
        try{return hex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));}
        catch(NoSuchAlgorithmException e){throw new IllegalStateException("SHA-256",e);}
    }
    private static ReconciliationEvidence.Row[] adapt(Record[] rows,String scope,boolean file,int limit){
        if(rows==null||rows.length>limit)throw new IllegalArgumentException("size");
        Set<String> ids=new HashSet<>();ReconciliationEvidence.Row[] out=new ReconciliationEvidence.Row[rows.length];
        for(int i=0;i<rows.length;i++){
            Record r=rows[i];
            if(r==null||!ids.add(r.id))throw new IllegalArgumentException("duplicate or missing row");
            out[i]=new ReconciliationEvidence.Row("PayPay",scope,sha((file?"paypay-csv-source-v1:":"paypay-ledger-source-v1:")+r.id),
                r.id,file?ReconciliationEvidence.OFFICIAL_FILE:ReconciliationEvidence.MANUAL,r.event,ReconciliationEvidence.SETTLED,r.funding,r.date,r.amount);
        }
        return out;
    }
    static int[] preview(boolean accountConfirmed,Record[] incoming,Record[] known){
        if(!accountConfirmed||incoming==null||incoming.length==0||incoming.length>ReconciliationEvidence.MAX_INCOMING||
            known==null||known.length>ReconciliationEvidence.MAX_KNOWN)throw new IllegalArgumentException("confirmation or bounds");
        byte[] scope=new byte[32];new SecureRandom().nextBytes(scope);
        String binding=hex(scope);
        // No state or provider identity is persisted, no network or financial writes.
        return ReconciliationEvidence.classify(adapt(incoming,binding,true,ReconciliationEvidence.MAX_INCOMING),
            adapt(known,binding,false,ReconciliationEvidence.MAX_KNOWN));
    }
    private PayPayReconciliation(){}
}
