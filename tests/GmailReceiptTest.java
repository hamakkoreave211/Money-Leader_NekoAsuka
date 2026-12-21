package jp.neko.moneyocr;
public final class GmailReceiptTest {
    public static void main(String[] args){
        ReceiptCandidate a=GmailReceipt.parse("Amazon.co.jp <order-confirm@amazon.co.jp>","ご注文の確認","注文番号：123-1234567-1234567\n注文合計：1,234円");
        if(a==null||!"注文".equals(a.event)||a.transactionHash!=null||a.amount!=1234L||!"123-1234567-1234567".equals(a.orderId))throw new AssertionError("order");
        for(String s:new String[]{"Amazon <fake@amazon.co.jp.evil.example>","Amazon <fake@evil.example>","amazon.co.jp <fake@evil.example>"})
            if(GmailReceipt.parse(s,"ご注文の確認","注文合計：1,234円")!=null)throw new AssertionError("sender");
        for(String s:new String[]{"ご注文の確認コード","ご注文の発送通知","ご注文のキャンペーン"})
            if(GmailReceipt.parse("order@amazon.co.jp",s,"注文合計：1,234円")!=null)throw new AssertionError("excluded subject");
        if(GmailReceipt.parse("order@amazon.co.jp","ご注文の確認","ログインコード 123456")!=null)throw new AssertionError("excluded content");
        check("Google Play <googleplay-noreply@google.com>","Google Play のご注文の領収書","支払い金額：2,345円","Google Play","支払い",2345L);
        check("noreply@paidy.com","ご請求金額のお知らせ","請求額：3,900円","Paidy","請求・支払予定",3900L);
        check("noreply@uber.com","Uber Eats のご注文の確認","注文合計：2,100円","Uber Eats","注文",2100L);
        check("notice@mercari.jp","メルペイ お支払い完了","支払い金額：660円","メルペイ","支払い",660L);
        check("notice@mercari.jp","ご購入ありがとうございます","注文金額：660円","メルカリ","注文",660L);
        check("order@rakuten.co.jp","楽天市場 ご注文の確認","注文合計：880円","楽天市場","注文",880L);
        if(GmailReceipt.parse("notice@rakuten.co.jp","楽天ペイ 決済完了","決済金額：880円")!=null)throw new AssertionError("inactive Rakuten Pay");
        check("hobbycenter@kato-train.co.jp","ご注文の確認","注文合計：910円","ホビーセンターカトー（オンライン）","注文",910L);
        check("shopping-order-master@mail.yahoo.co.jp","ご注文の確認","注文合計：910円","Yahoo!ショッピング","注文",910L);
        check("notice@mail.yahoo.co.jp","Yahoo!フリマ 購入完了","注文合計：910円","Yahoo!フリマ","注文",910L);
        check("notice@abc-mart.co.jp","ご注文ありがとうございます","注文合計：3,400円","ABC-MART","注文",3400L);
        check("store@shop.example","注文確認","注文合計：2,000円","その他","注文",2000L);
        check("service@paypay.ne.jp","チャージ完了","チャージ金額：1,000円","PayPay","チャージ",1000L);
        check("service@paypay.ne.jp","返金完了","返金金額：1,000円","PayPay","返金",1000L);
        check("service@paypay.ne.jp","支払い完了","支払い金額：1,000円\n支払い金額：2,000円","PayPay","支払い",null);
        for(String[] bad:new String[][]{
            {"uber@uber.com","Uber ご利用のお知らせ","利用金額：1,200円"},
            {"evil@unknown.example","Google Play のご注文の領収書","支払い金額：9,999円"},
            {"store@shop.example","注文確認","会員番号12345"},
            {"notice@mercari.jp","商品が売れました・注文確認","注文合計：550円"},
            {"notice@paidy.com","支払い予定のキャンペーン","請求額：550円"},
            {"store@shop.example","ご注文のキャンセル","注文合計：550円"},
            {"notice@paypay.ne.jp","ログイン通知","取引金額：550円"}})
            if(GmailReceipt.parse(bad[0],bad[1],bad[2])!=null)throw new AssertionError("excluded "+bad[1]);
        System.out.println("PASS: Gmail transactional allowlist, reference only, excluded unrelated/authentication mail");
    }
    static void check(String from,String subject,String snippet,String service,String event,Long amount){
        ReceiptCandidate r=GmailReceipt.parse(from,subject,snippet);
        if(r==null||!service.equals(r.service)||!event.equals(r.event)||!java.util.Objects.equals(amount,r.amount)||r.transactionHash!=null||!"Gmail API（取引メール）".equals(r.origin))
            throw new AssertionError(service+" "+event+" => "+(r==null?"null":r.service+" "+r.event+" "+r.amount));
    }
}
