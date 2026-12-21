package jp.neko.moneyocr;
import java.util.Arrays;
public final class ServiceReconciliationTest {
    private static void expect(int[] actual,int... expected){if(!Arrays.equals(actual,expected))throw new AssertionError(Arrays.toString(actual)+" != "+Arrays.toString(expected));}
    private static void bad(Runnable r){try{r.run();throw new AssertionError("invalid accepted");}catch(IllegalArgumentException expected){}}
    private static String h(char c){char[] x=new char[64];Arrays.fill(x,c);return new String(x);}
    private static ServiceReconciliation.Record row(char source,Character ref,int date,int event,long amount,int status,int funding,int channel){
        return new ServiceReconciliation.Record(h(source),ref==null?null:h(ref),date,event,amount,status,funding,channel);
    }
    private static ServiceReconciliation.Record[] rows(ServiceReconciliation.Record... r){return r;}
    public static void main(String[] args){
        final String[] services={"Amazon","Paidy","Uber Eats","メルペイ","Google Play"};
        final var a=row('a','b',20261220,1,500,4,9,4);
        final var known=row('c','b',20261220,1,500,4,9,6);
        final var conflict=row('c','b',20261220,1,600,4,9,6);
        final var mailPay=row('a','b',20261220,2,500,4,9,4);
        final var samePay=row('c','b',20261220,2,500,4,9,5);
        final var manual=row('d',null,20261220,2,500,1,9,6);
        bad(()->ServiceReconciliation.preview("PayPay",true,rows(a),rows()));
        bad(()->ServiceReconciliation.preview("Amazon",false,rows(a),rows()));
        bad(()->ServiceReconciliation.preview("Amazon",true,rows(a,a),rows()));
        bad(()->ServiceReconciliation.preview("Amazon",true,rows(known),rows()));
        bad(()->ServiceReconciliation.preview("Amazon",true,rows(a),rows(a)));
        bad(()->row('a','b',20261220,2,500,1,2,4));
        bad(()->row('a','b',20261220,2,500,1,9,5));
        if(args.length==0){expect(ServiceReconciliation.preview("Amazon",true,rows(a),rows()),-4);System.out.println("PASS: five-service adapter unavailable fails closed");return;}
        expect(ServiceReconciliation.preview("Amazon",true,rows(a),rows(known)),0,2,0);
        expect(ServiceReconciliation.preview("Amazon",true,rows(a),rows(conflict)),0,5,3);
        bad(()->ServiceReconciliation.preview("Paidy",true,rows(a),rows(known)));
        for(String s:services){
            var otherOrder=row('c','b',20261220,1,500,4,9,5);
            var conflictingOrder=row('c','b',20261220,1,600,4,9,5);
            expect(ServiceReconciliation.preview(s,true,rows(a,otherOrder),rows()),0,3,-1,6,0);
            expect(ServiceReconciliation.preview(s,true,rows(a,conflictingOrder),rows()),0,5,3,5,3);
            expect(ServiceReconciliation.preview(s,true,rows(mailPay,samePay),rows()),0,3,-1,6,0);
            expect(ServiceReconciliation.preview(s,true,rows(mailPay),rows(manual)),0,5,5);
            expect(ServiceReconciliation.preview(s,true,rows(a),rows(manual)),0,3,-1);
            expect(ServiceReconciliation.preview(s,true,rows(row('a',null,0,2,500,4,9,4)),rows()),0,3,-1);
        }
        for(String s:new String[]{"メルペイ","Google Play"}){
            final var wallet=row('e','f',20261220,2,500,1,2,5);
            expect(ServiceReconciliation.preview(s,true,rows(mailPay,wallet),rows()),0,5,5,5,5);
            expect(ServiceReconciliation.preview(s,true,rows(wallet),rows()),0,3,-1);
        }
        System.out.println("PASS: five real-shape service adapters -> Java/JNI/Rust: exact reference, conflicts, no guessed payment, different wallet ID namespace, bounded consent");
    }
}
