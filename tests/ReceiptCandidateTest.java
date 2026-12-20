package jp.neko.moneyocr;

public final class ReceiptCandidateTest {
    private static int count;
    static void check(boolean v,String label){count++;if(!v)throw new AssertionError(label);}
    public static void main(String[] args){
        String paypay="jp.ne.paypay.android.app",gmail="com.google.android.gm",paidy="com.paidy.paidy";
        ReceiptCandidate x=ReceiptCandidate.fromNotification(paypay,"お支払いが完了しました","お支払い金額：￥１，２３４");
        check(x!=null&&"PayPay".equals(x.service)&&"支払い".equals(x.event)&&Long.valueOf(1234).equals(x.amount),"PayPay Japanese money");
        check(ReceiptCandidate.fromNotification("unknown.app","お支払い完了","500円")==null,"unknown app");
        check(ReceiptCandidate.fromNotification(paypay,"本人確認","認証コード123456 お支払い完了 500円")==null,"auth excluded");
        check(ReceiptCandidate.fromNotification(paypay,"クーポン","500円のお支払い完了")==null,"coupon excluded");
        check(ReceiptCandidate.fromNotification(paypay,"決済失敗","500円")==null,"failed payment excluded");
        check(ReceiptCandidate.fromNotification(gmail,"友人","Amazon ご注文の確認 500円")==null,"mail sender label required");
        x=ReceiptCandidate.fromNotification(gmail,"Amazon.co.jp","ご注文の確認 合計： 2,500円");
        check(x!=null&&"Amazon".equals(x.service)&&"注文".equals(x.event)&&Long.valueOf(2500).equals(x.amount),"Amazon order, not payment");
        x=ReceiptCandidate.fromNotification(gmail,"Amazon","ご注文の確認");
        check(x!=null&&x.amount==null,"truncated notification leaves amount unknown");
        x=ReceiptCandidate.fromNotification(paidy,"請求額確定","お支払い予定 1000円");
        check(x!=null&&"請求・支払予定".equals(x.event),"invoice distinct from payment");
        x=ReceiptCandidate.fromNotification(paypay,"チャージ完了","¥2,000");
        check(x!=null&&"チャージ".equals(x.event),"charge");
        x=ReceiptCandidate.fromNotification(paypay,"ポイント付与","100円");
        check(x!=null&&"ポイント".equals(x.event),"points");
        x=ReceiptCandidate.fromNotification(paypay,"返金完了","500円");
        check(x!=null&&"返金".equals(x.event),"refund");
        x=ReceiptCandidate.fromNotification(paypay,"お支払い完了","合計 500円 残高 1000円");
        check(x!=null&&x.amount==null,"ambiguous amounts held");
        x=ReceiptCandidate.fromText("その他","領収書 合計 2,300円");
        check(x!=null&&Long.valueOf(2300).equals(x.amount)&&x.fingerprint.matches("[0-9a-f]{64}"),"manual receipt");
        check(ReceiptCandidate.fromText("その他","本人確認コード 123456")==null,"manual security excluded");
        check(ReceiptCandidate.fromText(" invalid ","領収書 400円")==null,"invalid service");
        check(ReceiptCandidate.fromText("その他","こんにちは")==null,"unrelated paste excluded");
        check(ReceiptCandidate.fromText("その他","領収書 1,2円").amount==null,"malformed comma");
        check(ReceiptCandidate.fromText("その他","領収書 ¥1.50").amount==null,"non-yen fractional amount");
        check(ReceiptCandidate.fromText("その他","領収書 -500円").amount==null,"negative amount not guessed");
        check(ReceiptCandidate.fromText("その他","領収書 200円 200円").amount==200,"repeated identical amount");
        check(ReceiptCandidate.fromText("その他","領収書 200円").fingerprint.equals(ReceiptCandidate.fromText("その他","領収書 ２００円").fingerprint),"normalized hash");
        check(ReceiptCandidate.SOURCES.size()==10,"fixed allow list");
        System.out.println("PASS: "+count+" receipt metadata and privacy cases");
    }
}
