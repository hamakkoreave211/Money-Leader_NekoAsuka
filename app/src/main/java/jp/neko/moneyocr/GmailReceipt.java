package jp.neko.moneyocr;

import java.text.Normalizer;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Header/preview transaction classifier. Mail is never payment proof, even from a recognized sender. */
final class GmailReceipt {
    static final int QUERY_VERSION=10;
    static final long HISTORY_START=java.time.LocalDate.of(2026,10,1).atStartOfDay(java.time.ZoneId.of("Asia/Tokyo")).toInstant().toEpochMilli();
    // Initial or parser-upgrade scan covers the agreed history. Subsequent
    // scans resume at the last completed window with a full day of overlap.
    // Never truncate a long offline interval to the most recent 30 days.
    static long scanStart(long anchor,long completed){
        return completed<HISTORY_START||completed>anchor?HISTORY_START:Math.max(HISTORY_START,completed-86400000L);
    }
    static boolean inWindow(long received,long start,long anchor){return received>=start&&received<=anchor;}
    // Search only established transaction sources before requesting message metadata. PayPay uses notifications/CSV.
    static final String TRANSACTION_SENDERS="{from:amazon.co.jp from:paidy.com from:googleplay-noreply@google.com from:uber.com from:mercari.jp from:merpay.com from:rakuten.co.jp from:yahoo.co.jp from:monotaro.com from:suruga-ya.jp from:joshin.co.jp from:abc-mart.co.jp from:bookoff.co.jp from:bookoffonline.co.jp from:bookoffonline.jp from:mcdonalds.co.jp from:sej.co.jp from:kfc.co.jp from:evastore.jp from:hobbycenter@kato-train.co.jp}";
    static final String TRANSACTION_SUBJECTS="{subject:注文 subject:購入 subject:定期購入 subject:取引明細 subject:領収 subject:領収書 subject:支払い subject:支払 subject:決済 subject:請求 subject:返金 subject:払い戻し subject:チャージ subject:ポイント付与 subject:ご利用 subject:利用明細 subject:入金 subject:振込 subject:引落 subject:receipt subject:invoice subject:refund subject:purchase subject:\"order confirmation\" subject:\"payment confirmation\" subject:\"payment received\" subject:\"top up\"}";
    static final String QUERY="{("+TRANSACTION_SENDERS+" "+TRANSACTION_SUBJECTS+") "+DeliveryMail.QUERY+"} -in:spam -in:trash -in:sent -in:drafts -from:marketplace-messages@amazon.co.jp -from:support@paidy.com -subject:認証コード -subject:ログイン通知 -subject:キャンペーン -subject:アンケート";
    // Gmail headers may use a bracketed mailbox, a bare mailbox, or a
    // display name followed by a bare mailbox. Reject multiple mailboxes.
    private static final String MAILBOX="[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[A-Za-z0-9-]+\\.)+[A-Za-z0-9-]+";
    private static final Pattern ADDRESS=Pattern.compile("^(?:[^<>@\\r\\n]*<("+MAILBOX+")>|(?:[^<>@\\r\\n]+[ \\t]+)?("+MAILBOX+"))$");
    private static Pattern p(String s){return Pattern.compile(s,Pattern.CASE_INSENSITIVE|Pattern.UNICODE_CASE);}
    private static boolean has(Pattern p,String s){return p.matcher(s).find();}
    private static final Pattern SECURITY=p("認証|確認コード|承認コード|ワンタイム|ログインコード|ログイン通知|パスワード|セキュリティ|不正利用|本人確認|暗証|verification|password|passcode|security alert|one.time code|sign.in|otp");
    private static final Pattern FAILED=p("注文(?:が|を)キャンセル(?:されました|しました)|決済(?:が)?失敗(?:しました|しました。)|支払(?:い)?(?:が)?失敗(?:しました|しました。)|payment (?:has failed|was declined)|order (?:was|has been) cancel[l]?ed");
    private static final Pattern REJECT=p("クーポン|キャンペーン|広告|セール|おすすめ|特価|値下げ|発売|販売開始|抽選|発送|配送|配達|売れました|購入されました|出品|買取査定|落札されました|キャンセル|取り消し|取消|決済失敗|支払い失敗|未完了|支払い方法変更|promotion|coupon|campaign|shipping|dispatch|delivery update|your item sold|listing|cancelled|canceled|payment failed|declined");
    private static final Pattern ORDER=p("注文(?:明細|の確認|確認|完了|確定|受付|を受け付け|を承り|しました)|ご注文(?:ありがとう|を確認|の確認|内容)|購入(?:が完了|完了|しました|の確認)|ご購入(?:ありがとう|の確認)|order (?:confirmed|confirmation|received|placed)|thank you for your order|purchase (?:complete|confirmation)");
    private static final Pattern PAYMENT=p("領収書|支払(?:い)?(?:が|を)?(?:完了|しました|されました|のお知らせ)|決済(?:が|を)?(?:完了|しました|されました|のお知らせ)|ご利用(?:内容)?(?:のお知らせ|がありました|通知|明細)|利用明細|receipt|payment (?:confirmation|complete|successful|received)|paid successfully");
    private static final Pattern REFUND=p("返金(?:が|を)?(?:完了|されました|しました|のお知らせ)|払い戻し(?:が|を)?(?:完了|されました|のお知らせ)|refund(?:ed| complete| processed| confirmation)");
    private static final Pattern CHARGE=p("チャージ(?:が|を)?(?:完了|しました|されました|のお知らせ)|top.?up (?:complete|successful|confirmation)");
    private static final Pattern BILL=p("請求(?:書|額|金額|確定|のお知らせ|明細)|お支払い(?:期限|予定)|invoice|bill(?:ing)? statement|payment due");
    private static final Pattern POINT=p("ポイント(?:が)?(?:付与|獲得|還元)(?:されました|しました|完了|のお知らせ)|points (?:earned|awarded)");
    private static final Pattern BANK=p("入金(?:のお知らせ|確認|通知|されました)|振込(?:のお知らせ|受付|完了)|引落(?:し)?(?:のお知らせ|結果)");
    private static final Pattern NON_TRANSACTION=p("保留中|未払い|支払(?:い)?の作成|支払い方法の変更|購入の確認に関する|定期購入.{0,60}(?:解約|キャンセル|終了|停止)|購入をどうぞ|ご注文をどうぞ|payment pending|pending payment|subscription.{0,60}(?:cancel|expired)|payment method change");
    private static final Pattern GOOGLE_PLAY_RECEIPT=p("^Google Play\\s*(?:の)?\\s*ご?注文明細(?:\\s*\\(.*\\))?$|^「[^」]{1,160}」の定期購入を更新しました[。.]?$|^Google Play\\s*(?:の)?\\s*定期購入(?:の更新|を更新しました)$");
    private static final Pattern UBER_EATS_RECEIPT=p("^(?:[月火水木金土日]曜日\\s+(?:午前|午後|昼間|夜間|早朝|深夜)\\s*の\\s+)?Uber Eats\\s*の\\s*ご注文[。.]?$");
    // Domains identify the provider, not the authenticity of an individual message.
    private static boolean domain(String a,String d){return a.equals(d)||a.endsWith("."+d);}
    private static boolean any(String a,String... ds){for(String d:ds)if(domain(a,d))return true;return false;}
    private static boolean brand(String t,String re){return has(p(re),t);}
    private static String service(String address,String title,String preview){
        String d=address.substring(address.lastIndexOf('@')+1), t=title+" "+preview;
        if(address.equals("marketplace-messages@amazon.co.jp")||address.equals("support@paidy.com"))return null;
        if(domain(d,"amazon.co.jp"))return "Amazon";
        if(domain(d,"paidy.com"))return "Paidy";
        if(address.equals("googleplay-noreply@google.com"))return "Google Play";
        if(domain(d,"uber.com"))return brand(t,"uber eats|ウーバーイーツ|レストラン.*注文|お料理.*注文")?"Uber Eats":null;
        if(domain(d,"mercari.jp"))return brand(title,"メルペイ|merpay")?"メルペイ":"メルカリ";
        if(domain(d,"merpay.com"))return "メルペイ";
        if(domain(d,"paypay.ne.jp"))return "PayPay";
        if(domain(d,"rakuten.co.jp")){
            if(brand(title,"楽天ペイ|rakuten pay"))return "楽天ペイ";
            if(brand(title,"楽天edy|rakuten edy"))return "楽天Edy";
            if(address.equals("order@rakuten.co.jp")||domain(d,"rms.rakuten.co.jp")||brand(title,"楽天市場"))return "楽天市場";
            return null;
        }
        if(domain(d,"yahoo.co.jp")){
            if(brand(title,"yahoo[!！]?\\s*フリマ|paypayフリマ"))return "Yahoo!フリマ";
            if(address.equals("shopping-order-master@mail.yahoo.co.jp")||brand(title,"yahoo[!！]?\\s*(?:japan\\s*)?ショッピング"))return "Yahoo!ショッピング";
            return null;
        }
        if(any(d,"nttdocomo.com","docomo.ne.jp")&&brand(title,"d払い"))return "d払い";
        if(any(d,"au.com","kddi.com")&&brand(title,"au\\s*pay"))return "au PAY";
        if(any(d,"jreast.co.jp","mobilesuica.com")&&brand(title,"suica"))return "Suica";
        if(domain(d,"westjr.co.jp")&&brand(title,"icoca"))return "ICOCA";
        if(domain(d,"pasmo.co.jp")&&brand(title,"pasmo"))return "PASMO";
        if(domain(d,"waon.net"))return "WAON";
        if(domain(d,"nanaco-net.jp"))return "nanaco";
        if(domain(d,"famipay.jp")||domain(d,"family.co.jp")&&brand(title,"ファミペイ|famipay"))return "FamiPay";
        if(domain(d,"edy.jp"))return "楽天Edy";
        if(domain(d,"quicpay.jp"))return "QUICPay";
        if(domain(d,"monotaro.com"))return "モノタロウ";
        if(domain(d,"suruga-ya.jp"))return "駿河屋";
        if(domain(d,"joshin.co.jp"))return "Joshin web";
        if(domain(d,"abc-mart.co.jp"))return "ABC-MART";
        if(any(d,"bookoff.co.jp","bookoffonline.co.jp","bookoffonline.jp"))return "ブックオフ";
        if(domain(d,"mcdonalds.co.jp"))return "マクドナルド";
        if(domain(d,"sej.co.jp"))return "セブンイレブン";
        if(domain(d,"kfc.co.jp"))return "ケンタッキーフライドチキン";
        if(domain(d,"evastore.jp"))return "EVANGELION STORE";
        if(address.equals("hobbycenter@kato-train.co.jp"))return "ホビーセンターカトー（オンライン）";
        return null;
    }
    private static String event(String s){
        if(has(REFUND,s))return "返金";
        if(has(CHARGE,s))return "チャージ";
        if(has(BILL,s))return "請求・支払予定";
        if(has(POINT,s))return "ポイント";
        boolean order=has(ORDER,s),pay=has(PAYMENT,s);
        if(order&&pay)return "要確認";
        if(order)return "注文";
        if(pay)return "支払い";
        if(has(BANK,s))return "要確認"; // receipt != confirmed bank movement
        return null;
    }
    static boolean providerReceiptTitle(String service,String title){
        return "Google Play".equals(service)&&has(GOOGLE_PLAY_RECEIPT,title)||"Uber Eats".equals(service)&&has(UBER_EATS_RECEIPT,title);
    }
    static boolean needsBody(ReceiptCandidate r){
        // Unknown senders and ambiguous subject types never cause a full-message request.
        return r!=null&&!r.gmailBodyRead&&(DeliveryMail.isCarrier(r.service)||r.codOrder||r.codFee!=null||!"その他".equals(r.service)&&!"要確認".equals(r.event)&&
            (r.amount==null||!r.gmailAmountExplicit||r.detailDate==null||
                (("注文".equals(r.event)||"支払い".equals(r.event))&&(r.productName==null||r.detailMerchant==null||r.gmailReceiptHash==null||ReceiptCandidate.shippingSite(r.service)&&(r.deliveryCarrier==null||r.shippingFee==null)))));
    }
    static ReceiptCandidate withBody(ReceiptCandidate candidate,String text){
        if(text==null)return candidate;
        if(has(FAILED,text))return null;
        if(DeliveryMail.isCarrier(candidate.service))return ReceiptCandidate.enrichDelivery(candidate,text);
        return ReceiptCandidate.enrichGmailReference(candidate,text);
    }
    static boolean accepted(ReceiptCandidate r){return r!=null&&(!DeliveryMail.isCarrier(r.service)||r.deliveryConfirmed);}
    static ReceiptCandidate parse(String from,String subject,String snippet){

        if(from==null||subject==null||from.length()>500||subject.length()>500||snippet==null||snippet.length()>4000)return null;
        Matcher m=ADDRESS.matcher(from.trim());if(!m.matches())return null;
        String address=(m.group(1)!=null?m.group(1):m.group(2)).toLowerCase(Locale.ROOT);
        String title=Normalizer.normalize(subject,Normalizer.Form.NFKC),preview=Normalizer.normalize(snippet,Normalizer.Form.NFKC);
        if(has(SECURITY,title)||has(SECURITY,preview)||has(FAILED,preview))return null;
        String carrier=DeliveryMail.sender(address);
        if(carrier!=null)return DeliveryMail.notice(title)?ReceiptCandidate.delivery(carrier,"Gmail API（取引メール）",title+"\n"+preview):null;
        if(has(REJECT,title)||has(NON_TRANSACTION,title))return null;
        String service=service(address,title,preview);
        String type=event(title);
        // Specific receipt subjects are not generic confirmation phrases.
        // Domain alone is insufficient: require the known exact sender and title.
        if(providerReceiptTitle(service,title)&&("Google Play".equals(service)||address.equals("noreply@uber.com")))type="支払い";
        if(type==null||service==null||!ReceiptCandidate.activeMailService(service))return null;
        ReceiptCandidate candidate=ReceiptCandidate.fromGmailReference(service,type,title,preview);
        if(candidate==null||candidate.transactionHash!=null)return null;
        return candidate;
    }
}
