package jp.neko.moneyocr;

import java.security.SecureRandom;
import java.util.HashSet;
import java.util.Set;

/** Existing mail and notification evidence, not a provider grant or posting API. */
final class ServiceReconciliation {
    static final class Record {
        final String source,ref;
        final int date,event,status,funding,channel;
        final long amount;
        Record(String source,String ref,int date,int event,long amount,int status,int funding,int channel){
            this.source=source;this.ref=ref;this.date=date;this.event=event;this.amount=amount;
            this.status=status;this.funding=funding;this.channel=channel;
            if(!hash(source)||ref!=null&&!hash(ref)||(date!=0&&(date<20000101||date>20991231))||
                event<1||event>8||event==6||event==7||amount<0||amount>999999999||
                (status!=1&&status!=4)||(funding!=2&&funding!=9)||(channel<4||channel>6)||
                (channel==4&&(status!=4||funding!=9))||
                (channel==5&&(status==1?(funding!=2||ref==null||date==0||amount==0||(event!=2&&event!=3)):funding!=9))||
                (channel==6&&funding!=9))throw new IllegalArgumentException("evidence");
        }
    }
    private static boolean hash(String v){return v!=null&&v.matches("[a-f0-9]{64}")&&!v.matches("0{64}");}
    private static boolean service(String v){return "Amazon".equals(v)||"Paidy".equals(v)||"Uber Eats".equals(v)||"メルペイ".equals(v)||"Google Play".equals(v);}
    private static ReconciliationEvidence.Row[] adapt(String service,String scope,Record[] rows,boolean incoming){
        Set<String> seen=new HashSet<>();
        ReconciliationEvidence.Row[] out=new ReconciliationEvidence.Row[rows.length];
        for(int i=0;i<rows.length;i++){
            Record r=rows[i];
            if(r==null||(incoming?r.channel==6:r.channel!=6)||!seen.add(r.source)||
                (r.channel==5&&r.status==1&&!"メルペイ".equals(service)&&!"Google Play".equals(service))||
                (!incoming&&r.ref!=null&&(!"Amazon".equals(service)||r.event!=1)))
                throw new IllegalArgumentException("channel");
            out[i]=new ReconciliationEvidence.Row(service,scope,r.source,r.ref,r.channel,r.event,r.status,r.funding,r.date,r.amount);
        }
        return out;
    }
    static int[] preview(String service,boolean confirmed,Record[] incoming,Record[] known){
        if(!service(service)||!confirmed||incoming==null||incoming.length==0||incoming.length>1024||known==null||known.length>20000)
            throw new IllegalArgumentException("scope");
        byte[] b=new byte[32];new SecureRandom().nextBytes(b);
        StringBuilder scope=new StringBuilder(64);
        for(byte x:b)scope.append(Character.forDigit((x&255)>>>4,16)).append(Character.forDigit(x&15,16));
        return ReconciliationEvidence.classify(adapt(service,scope.toString(),incoming,true),adapt(service,scope.toString(),known,false));
    }
    private ServiceReconciliation(){}
}
