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
        if(GmailReceipt.parse("store@shop.example","注文確認","注文合計：2,000円")!=null)throw new AssertionError("unknown sender");
        if(!GmailReceipt.QUERY.contains("from:googleplay-noreply@google.com")||!GmailReceipt.QUERY.contains("from:mercari.jp")||GmailReceipt.TRANSACTION_SENDERS.contains("paypay.ne.jp")||!GmailReceipt.QUERY.contains(DeliveryMail.QUERY))throw new AssertionError("scoped query");
        check("service@paypay.ne.jp","チャージ完了","チャージ金額：1,000円","PayPay","チャージ",1000L);
        check("service@paypay.ne.jp","返金完了","返金金額：1,000円","PayPay","返金",1000L);
        check("service@paypay.ne.jp","支払い完了","支払い金額：1,000円\n支払い金額：2,000円","PayPay","支払い",null);
        for(String[] bad:new String[][]{
            {"uber@uber.com","Uber ご利用のお知らせ","利用金額：1,200円"},
            {"evil@unknown.example","Google Play のご注文の領収書","支払い金額：9,999円"},
            {"store@shop.example","注文確認","会員番号12345"},
            {"marketplace-messages@amazon.co.jp","注文確認","注文合計：1,234円"},
            {"support@paidy.com","支払い完了","支払い金額：1,234円"},
            {"notice@mercari.jp","商品が売れました・注文確認","注文合計：550円"},
            {"notice@paidy.com","支払い予定のキャンペーン","請求額：550円"},
            {"store@shop.example","ご注文のキャンセル","注文合計：550円"},
            {"notice@paypay.ne.jp","ログイン通知","取引金額：550円"}})
            if(GmailReceipt.parse(bad[0],bad[1],bad[2])!=null)throw new AssertionError("excluded "+bad[1]);
        // Fictional examples reproduce the observed Japanese receipt layouts, not real transactions.
        check("Google Play googleplay-noreply@google.com","Google Play のご注文明細（ご注文: 2026/01/08）",
              "Google Play ありがとうございました 注文番号: GPA.1111-2222-3333-44444 注文日: 2026/01/08 09:10:00 JST アイテム 価格 架空教材 ￥800 合計: ￥800 （消費税 ￥72 込み）",
              "Google Play","支払い",800L);
        check("Google Play <googleplay-noreply@google.com>","「架空教材社」の定期購入を更新しました","合計: ￥1,200 （消費税 ￥109 込み）","Google Play","支払い",1200L);
        check("\"Uber の領収書\" noreply@uber.com","土曜日 午前の Uber Eats のご注文","ご注文いただきありがとうございます 架空店舗の領収書 合計 ￥1,230 利用明細を確認するには","Uber Eats","支払い",1230L);
        check("noreply@uber.com","木曜日 夜間の Uber Eats のご注文","","Uber Eats","支払い",null);
        check("メルカリ notice@mercari.jp","メルペイ お支払い完了","支払い金額：800円","メルペイ","支払い",800L);
        for(String[] bad:new String[][]{
            {"Google Play googleplay-noreply@google.com","Google Play で保留中のお支払いを作成しました。"},
            {"Google Play googleplay-noreply@google.com","Google Play での購入の確認に関する今後の変更"},
            {"Google Play googleplay-noreply@google.com","架空サービス の定期購入は解約されます"},
            {"Uber Eats uber@uber.com","人気のレストランでご注文をどうぞ"},
            {"Uber Eats uber@uber.com","土曜日 午前の Uber Eats のご注文"},
            {"Google Play googleplay-noreply@google.com.evil.example","Google Play のご注文明細（ご注文: 2026/01/08）"},
            {"fake@example.com googleplay-noreply@google.com","Google Play のご注文明細（ご注文: 2026/01/08）"}})
            if(GmailReceipt.parse(bad[0],bad[1],"合計: ￥800")!=null)throw new AssertionError("false receipt "+bad[1]);
        if(!ReceiptCandidate.activeSource("com.kouzoh.mercari")||!ReceiptCandidate.activeMailService("メルペイ")||!ReceiptCandidate.activeMailService("メルカリ")||!ReceiptCandidate.activeSource("jp.co.yahoo.android.ymail"))
            throw new AssertionError("Mercari mail and Android notifications stay separate");
        ReceiptCandidate yahoo=ReceiptCandidate.fromNotification("jp.co.yahoo.android.ymail","メルペイ","お支払い完了\n支払い金額：800円");
        if(yahoo==null||!"メルペイ".equals(yahoo.service)||yahoo.transactionHash!=null)throw new AssertionError("Yahoo mail Merpay reference");
        if(!ReceiptCandidate.activeSource("jp.ne.paypay.android.app"))throw new AssertionError("PayPay notification restored");
        ReceiptCandidate delivery=GmailReceipt.parse("佐川急便 <info@ds.sagawa-exp.co.jp>","お荷物のお届け予定","配送のお知らせ");
        if(delivery==null||GmailReceipt.accepted(delivery)||!GmailReceipt.needsBody(delivery))throw new AssertionError("delivery preview only");
        delivery=GmailReceipt.withBody(delivery,"代金引換\n代引き金額：5,100円\n送料：500円\n代引き手数料：330円\n送り状番号：1234-5678-9012");
        if(!GmailReceipt.accepted(delivery)||delivery.amount!=5100L||delivery.shippingFee!=500L||delivery.codFee!=330L||delivery.transactionHash!=null||delivery.trackingHash==null)throw new AssertionError("separate COD / shipping");
        ReceiptCandidate merchant=GmailReceipt.parse("orders@monotaro.com","注文確認","注文合計：5100円\nお支払い方法：代金引換\n配送業者：佐川急便\n送料：600円\n送り状番号：1234-5678-9012");
        if(merchant==null||!merchant.codOrder||merchant.shippingFee!=600L||!delivery.trackingHash.equals(merchant.trackingHash))throw new AssertionError("purchase evidence exact tracking");
        if(GmailReceipt.accepted(GmailReceipt.withBody(GmailReceipt.parse("mail@kuronekoyamato.co.jp","お届け予定","お荷物のお知らせ"),"代金引換ではありません")))throw new AssertionError("ordinary delivery ignored");
        if(GmailReceipt.parse("mail@kuronekoyamato.co.jp.evil.invalid","お荷物のお届け予定","代引き金額：3000円")!=null)throw new AssertionError("spoof rejected");
        ReceiptCandidate unknown=GmailReceipt.parse("info@delivery.post.japanpost.jp","ゆうパックお届け予定","代金引換\n代金引換額：3000円");
        if(!GmailReceipt.accepted(unknown)||unknown.shippingFee!=null||unknown.codFee!=null)throw new AssertionError("COD is not fee");
        ReceiptCandidate yahooDelivery=ReceiptCandidate.fromNotification("jp.co.yahoo.android.ymail","日本郵便","ゆうパック\n代金引換\n送料：0円");
        if(yahooDelivery==null||yahooDelivery.shippingFee!=0L||yahooDelivery.transactionHash!=null)throw new AssertionError("Yahoo COD reference");
        String subject="「試験教材社」の定期購入を更新しました";
        String receipt="注文番号: GPA.1234-5678-9012-34567..1\n注文日: 2026/11/12 12:30:00 JST\n合計: ￥1,800/月 (消費税 ￥164 込み)";
        ReceiptCandidate viaApi=GmailReceipt.parse("googleplay-noreply@google.com",subject,receipt);
        for(String pkg:new String[]{"jp.co.yahoo.android.ymail","com.google.android.gm"}){
            ReceiptCandidate viaNotice=ReceiptCandidate.fromDeviceNotification(pkg,"Google Play",subject+"\n"+receipt,false);
            if(viaNotice==null||viaNotice.amount==null||viaNotice.amount!=1800L||!"支払い".equals(viaNotice.event)||
               viaNotice.transactionHash!=null||viaNotice.gmailReceiptHash==null||!viaNotice.gmailReceiptHash.equals(viaApi.gmailReceiptHash)||
               !"2026-11-12".equals(viaNotice.detailDate))throw new AssertionError("mail notification subscription using same reference identity");
            ReceiptCandidate conflicting=ReceiptCandidate.fromDeviceNotification(pkg,"Google Play",subject+"\n"+receipt+"\n合計: ￥1,900/月",false);
            if(conflicting==null||conflicting.amount!=null||conflicting.gmailReceiptHash!=null)throw new AssertionError("conflicting totals held");
            if(ReceiptCandidate.fromDeviceNotification(pkg,"Google Play",subject+"\n"+receipt+"\n決済失敗",false)!=null||
               ReceiptCandidate.fromDeviceNotification(pkg,"友人",subject+"\n"+receipt,false)!=null||
               ReceiptCandidate.fromDeviceNotification(pkg,"Google Play",subject+"\n認証コード 1234",false)!=null)
                throw new AssertionError("notification failed, unknown and auth rejected");
            ReceiptCandidate uber=ReceiptCandidate.fromDeviceNotification(pkg,"Uber Eats","土曜日 午前の Uber Eats のご注文\n合計: ￥1,250\n商品名: 試験商品",false);
            if(uber==null||uber.amount==null||uber.amount!=1250L||uber.transactionHash!=null||!"支払い".equals(uber.event))throw new AssertionError("Uber receipt notification");
        }
        long cutoff=java.time.Instant.parse("2026-09-30T15:00:00Z").toEpochMilli();
        long anchor=java.time.Instant.parse("2026-12-23T00:00:00Z").toEpochMilli(), day=86400000L;
        if(GmailReceipt.HISTORY_START!=cutoff||GmailReceipt.scanStart(anchor,0)!=cutoff||
           GmailReceipt.scanStart(anchor,cutoff-1)!=cutoff||GmailReceipt.scanStart(anchor,cutoff+40*day)!=cutoff+39*day||
           GmailReceipt.scanStart(anchor,anchor-2*day)!=anchor-3*day||GmailReceipt.scanStart(anchor,anchor+day)!=cutoff)
            throw new AssertionError("fixed JST history, long offline catch-up, overlap and reset");
        if(!GmailReceipt.inWindow(cutoff,cutoff,anchor)||!GmailReceipt.inWindow(anchor,cutoff,anchor)||
            GmailReceipt.inWindow(cutoff-1,cutoff,anchor)||GmailReceipt.inWindow(anchor+1,cutoff,anchor))
            throw new AssertionError("inclusive time window, reject outside");
        System.out.println("PASS: Gmail transactional allowlist, reference only, excluded unrelated/authentication mail");
    }
    static void check(String from,String subject,String snippet,String service,String event,Long amount){
        ReceiptCandidate r=GmailReceipt.parse(from,subject,snippet);
        if(r==null||!service.equals(r.service)||!event.equals(r.event)||!java.util.Objects.equals(amount,r.amount)||r.transactionHash!=null||!"Gmail API（取引メール）".equals(r.origin))
            throw new AssertionError(service+" "+event+" => "+(r==null?"null":r.service+" "+r.event+" "+r.amount));
    }
}
