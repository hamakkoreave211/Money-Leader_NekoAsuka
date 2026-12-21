package jp.neko.moneyocr;
import java.util.Arrays;
public final class PayPayReconciliationTest {
    private static void expect(int[] a,int... b){if(!Arrays.equals(a,b))throw new AssertionError(Arrays.toString(a));}
    private static void bad(Runnable x){try{x.run();throw new AssertionError("accepted invalid scope");}catch(IllegalArgumentException e){}}
    private static String hash(char c){char[] a=new char[64];Arrays.fill(a,c);return new String(a);}
    private static PayPayReconciliation.Record row(char c,int date,int event,long amount,int funding){return new PayPayReconciliation.Record(hash(c),date,event,amount,funding);}
    public static void main(String[] args){
        PayPayReconciliation.Record a=row('a',20261220,2,500,2),b=row('b',20261220,2,500,2),
            c=row('c',20261220,8,50,3),m=row('d',20261220,2,500,8),
            conflict=row('a',20261220,2,700,2);
        PayPayReconciliation.Record[] none={};
        bad(()->PayPayReconciliation.preview(false,new PayPayReconciliation.Record[]{a},none));
        bad(()->PayPayReconciliation.preview(true,new PayPayReconciliation.Record[]{a,a},none));
        bad(()->PayPayReconciliation.preview(true,none,none));
        bad(()->row('x',20261220,2,500,2));
        if(args.length==0){expect(PayPayReconciliation.preview(true,new PayPayReconciliation.Record[]{a},none),-4);System.out.println("PASS: PayPay real-evidence adapter unavailable fails closed");return;}
        expect(PayPayReconciliation.preview(true,new PayPayReconciliation.Record[]{a,b,c},new PayPayReconciliation.Record[]{a}),0,2,0,4,-1,3,-1);
        expect(PayPayReconciliation.preview(true,new PayPayReconciliation.Record[]{conflict},new PayPayReconciliation.Record[]{a}),0,5,3);
        expect(PayPayReconciliation.preview(true,new PayPayReconciliation.Record[]{m},none),0,5,6);
        expect(PayPayReconciliation.preview(true,new PayPayReconciliation.Record[]{row('a',20260230,2,500,2)},none),-1);
        System.out.println("PASS: real-shape PayPay -> Java -> JNI -> Rust, same-account consent, exact ID, distinct same-day amount, conflict, point/mixed funding, invalid dates");
    }
}
