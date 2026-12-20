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
        x=ReceiptCandidate.fromNotification(paypay,"お支払い完了","支払い金額：500円\n取引番号：SYNTHETIC12345\n取引日時：2026/12/20 15:10:11\n支払い方法：PayPay残高\n取引先：テスト店");
        check(x!=null&&x.transactionHash.equals(ReceiptCandidate.hash("paypay:SYNTHETIC12345"))&&x.transactionDate.equals("2026-12-20")&&x.transactionTime.equals("15:10:11")&&x.merchant.equals("テスト店")&&x.method.equals("PayPay残高"),"complete proof for exact CSV hash");
        String proof="支払い金額：500円\n取引番号：SYNTHETIC12345\n取引日時：2026/12/20 15:10:11\n支払い方法：PayPay残高\n取引先：テスト店";
        check(ReceiptCandidate.fromNotification(gmail,"PayPay お支払い完了",proof).transactionHash==null,"mail never posts");
        check(ReceiptCandidate.fromNotification(paypay,"お支払い完了",proof.replace("PayPay残高","クレジット")).transactionHash==null,"unknown funding held");
        check(ReceiptCandidate.fromNotification(paypay,"お支払い完了",proof.replace("2026/12/20","2026/02/30")).transactionHash==null,"invalid date held");
        check(ReceiptCandidate.fromNotification(paypay,"お支払い完了",proof.replace("支払い金額","ポイント残高")).transactionHash==null,"amount label required");
        check(ReceiptCandidate.fromNotification(paypay,"お支払い完了",proof+"\n別の金額 1000円").transactionHash==null,"multi amount held");
        check(ReceiptCandidate.fromNotification(paypay,"お支払い完了","1,2円").amount==null,"malformed comma");
        check(ReceiptCandidate.fromNotification(paypay,"お支払い完了","¥1.50").amount==null,"non-yen fractional amount");
        check(ReceiptCandidate.fromNotification(paypay,"お支払い完了","-500円").amount==null,"negative amount not guessed");
        check(ReceiptCandidate.fromNotification(paypay,"お支払い完了","200円 200円").amount==200,"repeated identical amount");
        check(ReceiptCandidate.fromNotification(paypay,"お支払い完了","200円").fingerprint.equals(ReceiptCandidate.fromNotification(paypay,"お支払い完了","２００円").fingerprint),"normalized hash");
        check(ReceiptCandidate.SOURCES.size()==10,"fixed allow list");
        x=ReceiptCandidate.fromNotification(gmail,"Amazon","ご注文の確認\n注文日：2026年12月19日\n商品名：鉄道模型 Nゲージ\n購入店舗：テスト店\n注文合計：2,500円\n送料：500円");
        check(x!=null&&x.amount==2500&&"2026-12-19".equals(x.detailDate)&&"注文日".equals(x.dateBasis)&&"鉄道模型 Nゲージ".equals(x.productName)&&"テスト店".equals(x.detailMerchant),"explicit receipt fields");
        x=ReceiptCandidate.fromNotification(gmail,"Amazon","ご注文の確認\n注文日：2026年2月30日\n商品名：https://example.com\n注文合計：500円\n注文金額：800円");
        check(x!=null&&x.detailDate==null&&x.productName==null&&x.amount==null,"invalid and conflicting fields");
        x=ReceiptCandidate.fromNotification(gmail,"PayPay お支払い完了","支払い金額：500円\n取引番号：SYNTHETIC12345");
        check(x!=null&&x.referenceHash.equals(ReceiptCandidate.hash("paypay:SYNTHETIC12345"))&&x.transactionHash==null,"mail identifier reference only");
        x=ReceiptCandidate.fromNotification(gmail,"Amazon","ご注文の確認\n注文番号：111-1234567-1234567\n注文金額：500円");
        check(x!=null&&"111-1234567-1234567".equals(x.orderId)&&x.transactionHash==null,"validated Amazon order identifier");
        x=ReceiptCandidate.fromNotification(gmail,"Amazon","ご注文の確認\n注文番号：111-1234567-1234567\n注文番号：111-1234567-1234568\n注文金額：500円");
        check(x!=null&&x.orderId==null,"conflicting Amazon identifiers not retained");
        String google="決済金額：400円\n取引番号：GPA.TEST12345\n決済日時：2026/12/20 15:10:11\n決済方法：Google Play残高\n店舗名：テスト店\n取引後残高：600円";
        x=ReceiptCandidate.fromNotification("com.android.vending","決済完了",google);
        check(x!=null&&x.transactionHash!=null&&Long.valueOf(600).equals(x.afterBalance)&&x.amount==400L,"direct wallet payment and explicit balance");
        x=ReceiptCandidate.fromNotification("com.android.vending","決済完了",google.replace("Google Play残高","クレジット"));
        check(x!=null&&x.transactionHash==null,"unknown funding reference only");
        x=ReceiptCandidate.fromNotification("com.android.vending","決済完了",google+"\n別の金額 100円");
        check(x!=null&&x.transactionHash==null,"unknown extra amount not ignored");
        x=ReceiptCandidate.fromNotification("com.android.vending","返金完了","返金額：100円\n返金番号：REFUND12345\n返金日時：2026/12/20 15:10:11\n返金先：Google Play残高\n取引先：テスト店");
        check(x!=null&&x.transactionHash!=null&&x.event.equals("返金"),"proven wallet refund");
        System.out.println("PASS: "+count+" receipt metadata and privacy cases");
    }
}
