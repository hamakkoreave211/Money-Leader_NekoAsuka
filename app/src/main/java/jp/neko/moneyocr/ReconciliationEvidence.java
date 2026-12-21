package jp.neko.moneyocr;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.Arrays;

/**
 * Provider-scoped normalized evidence -> native Rust batch plan.
 * The caller must establish the account binding and canonical provider event ID
 * from an authorized source. A Gmail account or date/amount alone is not that ID.
 * No storage, network, transaction write or authorization is performed here.
 */
final class ReconciliationEvidence {
    static final int ROW_BYTES=116, MAX_INCOMING=1024, MAX_KNOWN=20000;
    static final int OFFICIAL_API=1, OFFICIAL_FILE=2, OFFICIAL_SCREEN=3, MAIL=4, NOTIFICATION=5, MANUAL=6;
    static final int ORDER=1, PAYMENT=2, REFUND=3, CHARGE=4, BILL=5, SALE=6, WITHDRAWAL=7, POINT=8;
    static final int SETTLED=1, PENDING=2, CANCELLED=3, UNKNOWN_STATUS=4;
    static final int CASH=1, BALANCE=2, POINTS=3, BANK=4, CARD=5, DEFERRED=6, CARRIER=7, MIXED=8, UNKNOWN_FUNDING=9;
    static final int SEEN=1, LINKED=2, REFERENCE=3, NEW_CANDIDATE=4, REVIEW=5, SAME_BATCH=6;
    static final String[] ACTIVE={"PayPay","Amazon","Paidy","Uber Eats","メルペイ","Google Play"};
    private static int provider(String name){
        for(int i=0;i<ACTIVE.length;i++)if(ACTIVE[i].equals(name))return i+1;
        throw new IllegalArgumentException("provider");
    }
    static final class Row {
        final String service,accountHash,sourceHash,providerEventHash;
        final int channel,event,status,funding,date;
        final long amount;
        Row(String service,String accountHash,String sourceHash,String providerEventHash,
            int channel,int event,int status,int funding,int date,long amount){
            this.service=service;this.accountHash=accountHash;this.sourceHash=sourceHash;this.providerEventHash=providerEventHash;
            this.channel=channel;this.event=event;this.status=status;this.funding=funding;this.date=date;this.amount=amount;
        }
    }
    private static byte[] hash(String v,boolean optional){
        if(v==null&&optional)return new byte[32];
        if(v==null||!v.matches("[a-f0-9]{64}")||v.matches("0{64}"))throw new IllegalArgumentException("scope or hash");
        byte[] b=new byte[32];
        for(int i=0;i<b.length;i++)b[i]=(byte)((Character.digit(v.charAt(i*2),16)<<4)|Character.digit(v.charAt(i*2+1),16));
        return b;
    }
    static byte[] encode(Row[] rows,int limit){
        if(rows==null||rows.length>limit)throw new IllegalArgumentException("limit");
        ByteBuffer b=ByteBuffer.allocate(rows.length*ROW_BYTES).order(ByteOrder.LITTLE_ENDIAN);
        for(Row r:rows){
            if(r==null||r.channel<1||r.channel>6||r.event<1||r.event>8||r.status<1||r.status>4||
                r.funding<1||r.funding>9||r.date<0||r.amount<0||r.amount>999999999L)throw new IllegalArgumentException("fields");
            int flags=(r.providerEventHash!=null?1:0)|(r.date!=0?2:0)|(r.amount!=0?4:0);
            b.putShort((short)provider(r.service)).put((byte)r.channel).put((byte)r.event).put((byte)r.status)
                .put((byte)r.funding).put((byte)flags).put((byte)0).putInt(r.date).putLong(r.amount)
                .put(hash(r.accountHash,false)).put(hash(r.sourceHash,false)).put(hash(r.providerEventHash,true));
        }
        return b.array();
    }
    /** Output status + per-row decision/argument, with validation at both boundaries. */
    static int[] classify(Row[] incoming,Row[] known){
        final int[] out=LedgerNative.classifyBatchV1(encode(incoming,MAX_INCOMING),encode(known,MAX_KNOWN));
        if(out==null||out.length<1)throw new IllegalStateException("native result");
        if(out[0]!=0){
            if(out.length!=1||out[0]<-4||out[0]>-1)throw new IllegalStateException("native status");
            return out;
        }
        if(out.length!=1+2*incoming.length)throw new IllegalStateException("length");
        for(int i=0;i<incoming.length;i++){
            int code=out[1+i*2],arg=out[2+i*2];
            if(code<SEEN||code>SAME_BATCH
                ||(code==LINKED?(arg<0||arg>=known.length)
                    :code==SAME_BATCH?(arg<0||arg>=incoming.length||arg==i)
                    :code==REVIEW?(arg<1||arg>6):arg!=-1))throw new IllegalStateException("decision");
            if(code==SAME_BATCH){
                int leader=out[1+arg*2];
                if(leader==SAME_BATCH||leader==REVIEW)throw new IllegalStateException("unresolved leader");
            }
        }
        return out;
    }
    private static String repeated(char c){char[] a=new char[64];Arrays.fill(a,c);return new String(a);}
    static Row fixture(String service,int channel,char source,char ref,long amount){
        return new Row(service,repeated('a'),repeated(source),repeated(ref),channel,PAYMENT,SETTLED,BALANCE,20261221,amount);
    }
    private static void expect(int[] got,int... expected){
        if(!Arrays.equals(got,expected))throw new IllegalStateException("self test");
    }
    /**
     * Device diagnostic. Uses only generated evidence for each active service,
     * never the user's account, stored ledger, or mailbox. No writes.
     */
    static int selfTest(){
        int count=0;
        for(String service:ACTIVE){
            Row file=fixture(service,OFFICIAL_FILE,'b','c',500);
            Row mail=fixture(service,MAIL,'d','c',500);
            Row conflict=fixture(service,MAIL,'d','c',600);
            Row other=fixture(service,OFFICIAL_FILE,'e','f',500);
            expect(classify(new Row[]{mail,file},new Row[0]),0,SAME_BATCH,1,NEW_CANDIDATE,-1);count++;
            expect(classify(new Row[]{file,conflict},new Row[0]),0,REVIEW,3,REVIEW,3);count++;
            expect(classify(new Row[]{mail},new Row[]{file}),0,LINKED,0);count++;
            expect(classify(new Row[]{file},new Row[]{file}),0,SEEN,-1);count++;
            expect(classify(new Row[]{file,other},new Row[0]),0,NEW_CANDIDATE,-1,NEW_CANDIDATE,-1);count++;
        }
        return count;
    }
    private ReconciliationEvidence(){}
}
