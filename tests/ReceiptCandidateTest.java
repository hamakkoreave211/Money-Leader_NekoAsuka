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
        check(ReceiptCandidate.SOURCES.size()==29,"fixed allow list");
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
        String purchase="注文の確認\n注文番号：ORDER-EXAMPLE123\n注文金額：1234円\n注文日：2026年12月20日\n商品名：鉄道模型";
        x=ReceiptCandidate.fromNotification("jp.co.yahoo.android.yshopping","ご注文の確認",purchase);
        check(x!=null&&"Yahoo!ショッピング".equals(x.service)&&"注文".equals(x.event)&&x.transactionHash==null&&x.purchaseHash.equals(ReceiptCandidate.hash("purchase:Yahoo!ショッピング:ORDER-EXAMPLE123")),"new shop order hash, never payment");
        ReceiptCandidate mail=ReceiptCandidate.fromNotification(gmail,"Yahoo!ショッピング",purchase);
        check(mail!=null&&x.purchaseHash.equals(mail.purchaseHash)&&mail.transactionHash==null,"cross channel order hash");
        check(ReceiptCandidate.fromNotification("jp.co.yahoo.android.paypayfleamarket","値下げおすすめ","ご注文の確認 1234円")==null,"shopping promotion excluded");
        check(ReceiptCandidate.fromNotification("jp.co.yahoo.android.paypayfleamarket","購入されました","注文確認 1234円")==null,"seller notice excluded");
        check(ReceiptCandidate.fromNotification("com.monotaro.monotarobasket","ご注文の確認",purchase).service.equals("モノタロウ"),"Monotaro reference");
        check(ReceiptCandidate.fromNotification(gmail,"ホビーセンターカトー（オンライン）",purchase).service.equals("ホビーセンターカトー（オンライン）"),"Kato email reference");
        check(ReceiptCandidate.fromNotification("com.kouzoh.mercari","購入完了",purchase).service.equals("メルカリ"),"Mercari purchase separate");
        check(ReceiptCandidate.fromNotification("jp.co.rakuten.pay","楽天Edy 支払い完了","決済金額：100円").service.equals("楽天Edy"),"Edy reference distinct from Rakuten cash");
        check(ReceiptCandidate.fromNotification("jp.co.westjr.android.icocaapp","チャージ完了","1000円").transactionHash==null,"ICOCA charge reference only");
        check(ReceiptCandidate.fromNotification("com.mobilesuica.msb.android","セキュリティ確認","支払い完了 100円")==null,"sensitive notification excluded");
        String au="支払い金額：500円\n取引番号：AU-TEST123456\n取引日時：2026/12/20 15:10:11\n支払い方法：au PAY 残高\n取引先：テスト店\n取引後残高：1500円";
        x=ReceiptCandidate.fromNotification("jp.auone.wallet","支払い完了",au);
        check(x!=null&&"au PAY残高".equals(x.method)&&x.transactionHash.equals(ReceiptCandidate.hash("wallet:au PAY:AU-TEST123456"))&&x.afterBalance==1500L,"explicit complete au wallet proof");
        check(ReceiptCandidate.fromNotification("jp.auone.wallet","支払い完了",au.replace("au PAY 残高","クレジット")).transactionHash==null,"au wallet funding unknown");
        check(ReceiptCandidate.fromNotification(gmail,"au PAY 支払い完了",au).transactionHash==null,"au email reference only");
        check(ReceiptCandidate.fromNotification(gmail,"au PAY ご利用内容のお知らせ","ご利用金額：500円").amount==500L,"au usage mail reference");
        check(ReceiptCandidate.fromNotification(gmail,"au PAY ご利用内容のお知らせ","残高：500円")==null,"balance is not payment");
        check(ReceiptCandidate.activeSource(paypay)&&ReceiptCandidate.activeSource("com.kouzoh.mercari"),"direct notifications restored");
        x=ReceiptCandidate.fromDeviceNotification(paypay,"PayPay利用速報","利用金額：500円",false);
        check(x!=null&&x.amount==500L&&x.transactionHash==null,"PayPay usage notice, reference only");
        x=ReceiptCandidate.fromDeviceNotification(paypay,"お支払い完了",proof,false);
        check(x!=null&&x.transactionHash==null&&x.referenceHash.equals(ReceiptCandidate.hash("paypay:SYNTHETIC12345")),"exact PayPay reference, not posting");
        x=ReceiptCandidate.fromDeviceNotification("jp.auone.wallet","支払い完了",au,false);
        check(x!=null&&x.transactionHash==null,"re-enabled legacy wallet is reference only");
        check(ReceiptCandidate.fromDeviceNotification("test.unknown.app","お支払い完了","支払い金額：500円",false)==null,"unknown apps not enabled by default");
        x=ReceiptCandidate.fromDeviceNotification("test.unknown.app","お支払い完了","支払い金額：500円",true);
        check(x!=null&&x.service.equals("その他")&&x.origin.equals("その他のアプリ通知")&&x.amount==500L&&x.transactionHash==null&&x.productName==null&&x.detailMerchant==null,"opt-in reference unknown app");
        x=ReceiptCandidate.fromDeviceNotification("test.bank.app","入金のお知らせ","入金額：1,000円",true);
        check(x!=null&&x.event.equals("入金")&&x.amount==1000L,"bank notification reference");
        for(String[] bad:new String[][]{
            {"友人からメッセージ","支払い金額：500円"},
            {"お支払い完了","認証コード 4321 支払い金額：500円"},
            {"お支払い完了","入金額：500円"},
            {"お支払い完了","残高：500円"},
            {"お支払い完了","支払い金額：500円\n支払い金額：600円"},
            {"お支払い完了","支払い金額：500円\nキャンペーン"}
        })check(ReceiptCandidate.fromDeviceNotification("test.unknown.app",bad[0],bad[1],true)==null,"unknown privacy / conflicting amount");
        String payRef="支払い金額：500円\n取引番号：SYNTHETIC12345";
        ReceiptCandidate cross=ReceiptCandidate.fromDeviceNotification(paypay,"支払い完了",payRef,false);
        ReceiptCandidate crossMail=ReceiptCandidate.fromGmailReference("PayPay","支払い","支払い完了",payRef);
        check(cross!=null&&cross.gmailReceiptHash!=null&&cross.gmailReceiptHash.equals(crossMail.gmailReceiptHash)&&cross.referenceHash.equals(crossMail.referenceHash)&&cross.transactionHash==null,"same explicit reference on Android and Gmail");
        String googleRef="支払い金額：800円\n注文番号：GPA.1234-5678-9012-34567";
        cross=ReceiptCandidate.fromDeviceNotification("com.android.vending","支払い完了",googleRef,false);
        crossMail=ReceiptCandidate.fromGmailReference("Google Play","支払い","支払い完了",googleRef);
        check(cross!=null&&cross.gmailReceiptHash!=null&&cross.gmailReceiptHash.equals(crossMail.gmailReceiptHash)&&cross.transactionHash==null,"Google Play reference order number");
        String charge="チャージ金額：1000円\n取引番号：CHARGE123456";
        cross=ReceiptCandidate.fromDeviceNotification(paypay,"チャージ完了",charge,false);
        crossMail=ReceiptCandidate.fromGmailReference("PayPay","チャージ","チャージ完了",charge);
        check(cross!=null&&cross.referenceHash.equals(ReceiptCandidate.hash("paypay:CHARGE123456"))&&cross.referenceHash.equals(crossMail.referenceHash)&&cross.transactionHash==null,"PayPay charge to CSV");
        String refund="返金額：500円\n返金取引番号：REFUND123456\n取引番号：ORIGINAL123456";
        cross=ReceiptCandidate.fromDeviceNotification(paypay,"返金完了",refund,false);
        crossMail=ReceiptCandidate.fromGmailReference("PayPay","返金","返金完了",refund);
        check(cross!=null&&cross.referenceHash.equals(ReceiptCandidate.hash("paypay:REFUND123456"))&&cross.referenceHash.equals(crossMail.referenceHash)&&cross.transactionHash==null,"separate refund identifier");
        cross=ReceiptCandidate.fromDeviceNotification(paypay,"返金完了","返金額：500円\n取引番号：ORIGINAL123456",false);
        check(cross!=null&&cross.referenceHash==null&&cross.gmailReceiptHash==null,"never re-use original payment ID as refund");
        cross=ReceiptCandidate.fromDeviceNotification("com.android.vending","支払い完了",googleRef+"\n支払い金額：900円",false);
        check(cross!=null&&cross.gmailReceiptHash==null,"amount conflict does not create shared identity");
        System.out.println("PASS: "+count+" receipt metadata and privacy cases");
    }
}
