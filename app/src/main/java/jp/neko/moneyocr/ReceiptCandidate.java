package jp.neko.moneyocr;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.Normalizer;
import java.util.Collections;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Extracts only bounded, unverified receipt metadata. Never returns or stores message body. */
final class ReceiptCandidate {
    static final class Source {
        final String pkg, label, service;
        final boolean mail;
        Source(String pkg, String label, String service, boolean mail) {
            this.pkg=pkg;this.label=label;this.service=service;this.mail=mail;
        }
    }
    static final Map<String,Source> SOURCES;
    static final String[] SERVICES={"PayPay","Amazon","Paidy","Uber Eats","メルペイ","楽天ペイ","d払い","Google Play","楽天市場","Yahoo!ショッピング","Yahoo!フリマ","メルカリ","モノタロウ","駿河屋","Joshin web","ABC-MART","ブックオフ","マクドナルド","セブンイレブン","ケンタッキーフライドチキン","ホビーセンターカトー（オンライン）","EVANGELION STORE","タグアーツ","東豊精工","au PAY","Suica","ICOCA","PASMO","WAON","nanaco","FamiPay","楽天Edy","QUICPay","iD","ヤマト運輸","佐川急便","日本郵便","りそなグループ","ゆうちょ銀行","その他"};
    private static final Set<String> PURCHASE_SERVICES=Collections.unmodifiableSet(new LinkedHashSet<>(Arrays.asList("楽天市場","Yahoo!ショッピング","Yahoo!フリマ","メルカリ","モノタロウ","駿河屋","Joshin web","ABC-MART","ブックオフ","マクドナルド","セブンイレブン","ケンタッキーフライドチキン","ホビーセンターカトー（オンライン）","EVANGELION STORE","タグアーツ","東豊精工")));
    private static final Set<String> EXPANDED_SERVICES=Collections.unmodifiableSet(new LinkedHashSet<>(Arrays.asList("楽天市場","Yahoo!ショッピング","Yahoo!フリマ","メルカリ","モノタロウ","駿河屋","Joshin web","ABC-MART","ブックオフ","マクドナルド","セブンイレブン","ケンタッキーフライドチキン","ホビーセンターカトー（オンライン）","EVANGELION STORE","タグアーツ","東豊精工","au PAY","Suica","ICOCA","PASMO","WAON","nanaco","FamiPay","楽天Edy","QUICPay","iD")));
    static {
        Map<String,Source> m=new LinkedHashMap<>();
        add(m,"jp.ne.paypay.android.app","PayPay","PayPay",false);
        add(m,"com.amazon.mShop.android.shopping","Amazon","Amazon",false);
        add(m,"com.paidy.paidy","Paidy","Paidy",false);
        add(m,"com.ubercab.eats","Uber Eats","Uber Eats",false);
        add(m,"com.kouzoh.mercari","メルカリ（メルペイ）","メルペイ",false);
        add(m,"jp.co.rakuten.pay","楽天ペイ","楽天ペイ",false);
        add(m,"com.nttdocomo.keitai.payment","d払い","d払い",false);
        add(m,"com.android.vending","Google Play","Google Play",false);
        add(m,"com.google.android.gm","Gmail（領収・注文通知のみ）","",true);
        add(m,"jp.co.yahoo.android.ymail","Yahoo!メール（領収・注文通知のみ）","",true);
        add(m,BankNotice.RESONA,"りそなグループアプリ","りそなグループ",false);
        add(m,BankNotice.YUCHO,"ゆうちょ通帳アプリ","ゆうちょ銀行",false);
        // Exact package IDs verified against the official developers’ Google Play listings.
        add(m,"jp.auone.wallet","au PAY","au PAY",false);
        add(m,"com.mobilesuica.msb.android","Suica","Suica",false);
        add(m,"jp.co.westjr.android.icocaapp","ICOCA","ICOCA",false);
        add(m,"com.mobilepasmo.android","PASMO","PASMO",false);
        add(m,"waon.app","WAON","WAON",false);
        add(m,"jp.nanaco.android","nanaco","nanaco",false);
        add(m,"jp.co.family.familymart_app","FamiPay","FamiPay",false);
        add(m,"jp.co.yahoo.android.yshopping","Yahoo!ショッピング","Yahoo!ショッピング",false);
        add(m,"jp.co.yahoo.android.paypayfleamarket","Yahoo!フリマ","Yahoo!フリマ",false);
        add(m,"com.monotaro.monotarobasket","モノタロウ","モノタロウ",false);
        add(m,"jp.surugaya.android","駿河屋","駿河屋",false);
        add(m,"jp.co.joshin.Joshin","Joshin web","Joshin web",false);
        add(m,"mobi.abcmart.app","ABC-MART","ABC-MART",false);
        add(m,"jp.co.bookoff.bookoffapp","ブックオフ","ブックオフ",false);
        add(m,"jp.co.mcdonalds.android","マクドナルド","マクドナルド",false);
        add(m,"jp.co.sej.app","セブンイレブン","セブンイレブン",false);
        add(m,"jp.dreambrain.adiorama","ケンタッキーフライドチキン","ケンタッキーフライドチキン",false);
        SOURCES=Collections.unmodifiableMap(m);
    }
    private static final Set<String> ACTIVE_PAYMENTS=Collections.unmodifiableSet(new LinkedHashSet<>(Arrays.asList("PayPay","Amazon","Paidy","Uber Eats","メルペイ","Google Play")));
    // The API-mail allowlist stays independent of Android notification recognition.
    static boolean activeSource(String pkg){return SOURCES.containsKey(pkg);}
    static boolean validPackage(String pkg){return pkg!=null&&pkg.length()<=200&&pkg.matches("[A-Za-z][A-Za-z0-9_]*(?:[.][A-Za-z][A-Za-z0-9_]*)+");}
    static boolean eligibleSource(String pkg,boolean allApps){
        return validPackage(pkg)&&!BankNotice.YUCHO.equals(pkg)&&(activeSource(pkg)||allApps);
    }
    // Unknown applications: exact transaction-like TITLE plus labelled amount.
    // Never interpret arbitrary conversation content, links or authentication codes.
    private static final Pattern UNKNOWN_TITLE=Pattern.compile("(?i)^(?:お?支払(?:い)?(?:が)?(?:完了|しました)|決済(?:が)?(?:完了|しました)|ご利用速報|利用速報|注文(?:確認|完了|確定)|ご注文の確認|購入完了|返金(?:が)?完了|チャージ完了|請求(?:額確定|のお知らせ)|入金(?:が)?完了|入金のお知らせ|出金(?:が)?完了|出金のお知らせ|payment complete|order confirmed|refund complete)[。！! ]*$");
    static boolean unknownTitle(String title){return title!=null&&title.length()<=12000&&UNKNOWN_TITLE.matcher(normalized(title).trim()).matches();}
    /** Device ingress. New sources are references only; never infer official identity from text. */
    static ReceiptCandidate fromDeviceNotification(String pkg,String title,String body,boolean allApps){
        if(!eligibleSource(pkg,allApps)||title==null||body==null||title.length()>12000||body.length()>12000)return null;
        Source source=SOURCES.get(pkg);
        if(BankNotice.supported(pkg))return bankNotice(source,pkg,title,body);
        if(source==null){
            String t=normalized(title).trim(),text=t+"\n"+normalized(body);
            if(!unknownTitle(t)||matches(BLOCK,text)||matches(CANCEL,text)||matches(NON_PURCHASE,text))return null;
            ReceiptCandidate c=parse("その他","その他のアプリ通知",t);
            String event=t.startsWith("入金")?"入金":t.startsWith("出金")?"出金":c==null?null:c.event;
            String label;
            if(event==null)return null;
            switch(event){
                case "支払い":label="お?支払(?:い)?金額|決済金額|ご?利用金額";break;
                case "注文":label="注文合計|注文金額";break;
                case "返金":label="返金額|返金金額";break;
                case "チャージ":label="チャージ金額";break;
                case "請求・支払予定":label="請求額|請求金額";break;
                case "入金":label="入金額|入金金額";break;
                case "出金":label="出金額|出金金額";break;
                default:return null;
            }
            String raw=field(text,label,"(?:[¥￥] ?[0-9,]+|[0-9,]+ ?円)");
            Long value=amount(text);
            if(raw==null||value==null||!value.equals(amount(raw)))return null;
            // No raw text, merchant, product, or identifier taken from an unknown application.
            return new ReceiptCandidate("その他",event,"その他のアプリ通知",value,hash(text));
        }
        ReceiptCandidate c=fromNotification(pkg,title,body);
        if(c==null)return null;
        if(source.mail&&!activeMailService(c.service))return null;
        // Keep the pre-existing, strict direct Google Play wallet proof path.
        // All newly enabled app origins (including PayPay / Mercari) are receipt references.
        if(c.transactionHash!=null&&!"Google Play".equals(c.service)){
            ReceiptCandidate ref=new ReceiptCandidate(c.service,c.event,c.origin,c.amount,c.fingerprint);
            ref.detailDate=c.detailDate;ref.dateBasis=c.dateBasis;ref.detailMerchant=c.detailMerchant;
            ref.productName=c.productName;ref.referenceHash=c.referenceHash;
            ref.purchaseHash=c.purchaseHash;ref.orderId=c.orderId;
            c=ref;
        }
        if(c.transactionHash==null&&!DeliveryMail.isCarrier(c.service)){
            GmailDetails.Extracted d=GmailDetails.extract(c.service,c.event,normalized(title)+"\n"+normalized(body));
            if(!d.conflict&&d.amountLabel&&d.amount!=null&&d.amount.equals(c.amount)){
                c.gmailReceiptHash=sharedReceiptHash(c.service,c.event,d);
                if("PayPay".equals(c.service)){
                    String exact=payPayReference(c.event,d);
                    if(exact!=null&&(c.referenceHash==null||exact.equals(c.referenceHash)))c.referenceHash=exact;
                }
                if(c.detailDate==null&&d.date!=null){c.detailDate=d.date;c.dateBasis=d.basis;}
            }
        }
        return c;
    }
    static boolean activeMailService(String service){return ACTIVE_PAYMENTS.contains(service)||PURCHASE_SERVICES.contains(service)||DeliveryMail.isCarrier(service);}
    static boolean shippingSite(String service){return "Amazon".equals(service)||PURCHASE_SERVICES.contains(service);}
    private static void add(Map<String,Source> m,String pkg,String label,String service,boolean mail){
        m.put(pkg,new Source(pkg,label,service,mail));
    }
    // Reject auth, security and sales/marketing messages even if they contain amounts.
    private static final Pattern BLOCK=Pattern.compile("認証|確認コード|承認コード|確認番号|認証番号|セキュリティコード|ワンタイム|ログイン|パスワード|セキュリティ|不正利用|本人確認|暗証|クーポン|キャンペーン|広告|ポイント最大|お得情報|verification|passcode|password|one.time|sign.in|security|otp|coupon|campaign",Pattern.CASE_INSENSITIVE);
    private static final Pattern COMPLETED_PAYMENT=Pattern.compile("支払(?:い)?(?:が)?(?:完了|しました|されました|を完了)|決済(?:が)?(?:完了|しました|されました)|お支払い(?:完了|のお知らせ)|(?:ご)?利用速報|ご利用(?:内容)?(?:のお知らせ|がありました|通知)|領収書|receipt|payment (?:complete|successful|received)|paid successfully",Pattern.CASE_INSENSITIVE);
    private static final Pattern ORDER=Pattern.compile("注文(?:の確認|確認|完了|確定|受付|を受け付け|を承り|しました)|ご注文(?:ありがとう|を確認|の確認|内容)|購入(?:完了|しました)|ご購入(?:ありがとう|の確認)|purchase (?:complete|confirmation)|order (?:confirmed|confirmation|received|placed)|thank you for your order",Pattern.CASE_INSENSITIVE);
    private static final Pattern REFUND=Pattern.compile("返金(?:が)?(?:完了|されました|しました)|払い戻し(?:が)?(?:完了|されました)|refund(?:ed| complete| processed)",Pattern.CASE_INSENSITIVE);
    private static final Pattern CHARGE=Pattern.compile("チャージ(?:が)?(?:完了|しました|されました)|top.?up (?:complete|successful)|charged successfully",Pattern.CASE_INSENSITIVE);
    private static final Pattern POINTS=Pattern.compile("ポイント(?:が)?(?:付与|獲得|還元)(?:されました|しました|完了)?|points (?:earned|awarded)",Pattern.CASE_INSENSITIVE);
    private static final Pattern BILL=Pattern.compile("請求(?:額|金額|確定|のお知らせ)|お支払い(?:期限|予定)|請求書|invoice|bill(?:ing)? statement|payment due",Pattern.CASE_INSENSITIVE);
    private static final Pattern CANCEL=Pattern.compile("キャンセル|取消|取り消し|失敗|未完了|未払い|支払(?:い)?予定|payment failed|payment pending|declined|cancelled|canceled",Pattern.CASE_INSENSITIVE);
    private static final Pattern MONEY=Pattern.compile("(?<![0-9.,-])(?:[¥￥]\\s*([0-9][0-9,]{0,12})(?![0-9,.])|([0-9][0-9,]{0,12})\\s*円)(?![0-9])");
    // Expanded shopping apps also send many seller, advertising and delivery messages.
    private static final Pattern NON_PURCHASE=Pattern.compile("おすすめ|セール|特価|値下げ|発売|予約受付開始|販売開始|抽選|発送通知|配達予定|配送状況|売れました|購入されました|売上|買取|査定|出品|落札されました|sale ends|listing|your item sold",Pattern.CASE_INSENSITIVE);
    private static final Pattern EXPLICIT_PAYMENT=Pattern.compile("支払(?:い)?(?:が)?(?:完了|しました|されました|を完了)|決済(?:が)?(?:完了|しました|されました)|お支払い完了|payment (?:complete|successful)|paid successfully",Pattern.CASE_INSENSITIVE);
    final String service,event,origin, fingerprint;
    final Long amount;
    final String transactionHash, transactionDate, transactionTime, merchant, method;
    String detailDate, dateBasis, productName, detailMerchant, referenceHash, orderId, purchaseHash, gmailReceiptHash;
    boolean gmailAmountExplicit,deliveryConfirmed,codOrder,gmailBodyRead;
    String deliveryCarrier,trackingHash;
    Long shippingFee,codFee;
    Long afterBalance;
    private ReceiptCandidate withProof(String id,String date,String time,String merchant,String method){
        ReceiptCandidate result=new ReceiptCandidate(service,event,origin,amount,fingerprint,id,date,time,merchant,method);
        result.detailDate=detailDate;result.dateBasis=dateBasis;result.productName=productName;result.detailMerchant=detailMerchant;result.referenceHash=referenceHash;result.orderId=orderId;result.purchaseHash=purchaseHash;result.afterBalance=afterBalance;return result;
    }
    private ReceiptCandidate(String service,String event,String origin,Long amount,String fingerprint){
        this(service,event,origin,amount,fingerprint,null,null,null,null,null);
    }
    private ReceiptCandidate(String service,String event,String origin,Long amount,String fingerprint,String transactionHash,String transactionDate,String transactionTime,String merchant,String method){
        this.service=service;this.event=event;this.origin=origin;this.amount=amount;this.fingerprint=fingerprint;
        this.transactionHash=transactionHash;this.transactionDate=transactionDate;this.transactionTime=transactionTime;this.merchant=merchant;this.method=method;
    }
    private static String normalized(String s){
        if(s==null)return "";
        if(s.length()>12000)s=s.substring(0,12000);
        return Normalizer.normalize(s,Normalizer.Form.NFKC).replaceAll("[\\p{Cc}\\p{Cf}&&[^\\n\\t]]"," ");
    }
    private static boolean matches(Pattern p,String v){return p.matcher(v).find();}
    static boolean validService(String s){for(String name:SERVICES)if(name.equals(s))return true;return false;}
    /** Mail sender display names are not authenticated. Require a recognizable label in the visible title. */
    private static String mailService(String title){
        String t=title.trim().toLowerCase(Locale.ROOT);
        String[] names={"amazon.co.jp","amazon","paypay","ペイペイ","paidy","ペイディ","uber eats","ウーバーイーツ","メルペイ","メルカリ","楽天ペイ","d払い","google play","楽天市場","yahoo!ショッピング","yahoo! japan ショッピング","yahooショッピング","yahoo!フリマ","paypayフリマ","モノタロウ","monotaro","駿河屋","joshin web","abc-mart","ブックオフ","bookoff","マクドナルド","セブンイレブン","セブン-イレブン","ケンタッキーフライドチキン","kfc","ホビーセンターカトー(オンライン)","ホビーセンターカトーオンラインショップ","ホビーセンターカトー","katoオンライン","evangelion store","エヴァンゲリオンストア","タグアーツ","東豊精工","au pay","モバイルsuica","suica","モバイルicoca","icoca","モバイルpasmo","pasmo","waon","nanaco","ファミペイ","famipay","楽天edy","quicpay","id決済"};
        String[] out={"Amazon","Amazon","PayPay","PayPay","Paidy","Paidy","Uber Eats","Uber Eats","メルペイ","メルカリ","楽天ペイ","d払い","Google Play","楽天市場","Yahoo!ショッピング","Yahoo!ショッピング","Yahoo!ショッピング","Yahoo!フリマ","Yahoo!フリマ","モノタロウ","モノタロウ","駿河屋","Joshin web","ABC-MART","ブックオフ","ブックオフ","マクドナルド","セブンイレブン","セブンイレブン","ケンタッキーフライドチキン","ケンタッキーフライドチキン","ホビーセンターカトー（オンライン）","ホビーセンターカトー（オンライン）","ホビーセンターカトー（オンライン）","ホビーセンターカトー（オンライン）","EVANGELION STORE","EVANGELION STORE","タグアーツ","東豊精工","au PAY","Suica","Suica","ICOCA","ICOCA","PASMO","PASMO","WAON","nanaco","FamiPay","FamiPay","楽天Edy","QUICPay","iD"};
        for(int i=0;i<names.length;i++){
            String name=names[i];
            if(t.equals(name)||t.startsWith(name+" ")||t.startsWith(name+":")||t.startsWith(name+"：")||t.startsWith(name+"【")||t.startsWith("【"+name+"】"))return out[i];
        }
        return null;
    }
    private static ReceiptCandidate bankNotice(Source source,String pkg,String title,String body){
        BankNotice.Result b=BankNotice.parse(pkg,title,body);
        if(b==null)return null;
        // Do not retain or hash the notification text itself: even a benign
        // alert can contain an account number, sender or message.
        ReceiptCandidate c=new ReceiptCandidate(source.service,b.event,source.label,b.amount,
            hash("bank-alert-v1:"+source.service+":"+b.event+":"+b.amount+":"+b.date));
        c.detailDate=b.date;c.dateBasis=b.date==null?null:"取引日";return c;
    }
    static ReceiptCandidate fromNotification(String pkg,String title,String body){
        Source source=SOURCES.get(pkg);if(source==null||title!=null&&title.length()>12000||body!=null&&body.length()>12000)return null;
        if(BankNotice.supported(pkg))return bankNotice(source,pkg,title,body);
        String t=normalized(title),b=normalized(body);
        String carrier=source.mail?DeliveryMail.titleCarrier(t):null;
        if(carrier!=null)return DeliveryMail.notice(t+" "+b)&&DeliveryMail.cod(t+"\n"+b)?delivery(carrier,source.label,t+"\n"+b):null;
        String service=source.mail?mailService(t):source.service;
        if(service==null)return null;
        String text=t+"\n"+b, origin=source.label;
        // Mercari purchase and Rakuten Edy are separate from wallet funding.
        if(!source.mail&&service.equals("メルペイ")&&matches(ORDER,text)&&!matches(COMPLETED_PAYMENT,text)){
            service="メルカリ";origin="メルカリ（購入通知）";
        }
        if(!source.mail&&service.equals("楽天ペイ")&&t.toLowerCase(Locale.ROOT).matches(".*楽天edy.*")){
            service="楽天Edy";origin="楽天ペイ（楽天Edy）";
        }
        // Mail notification title is only a visible service label, not an
        // authenticated sender. Reuse the exact provider receipt subject and
        // labelled total parser, but never generate a financial posting.
        // Some mail apps put the actual subject on the first body line.
        if(source.mail&&("Google Play".equals(service)||"Uber Eats".equals(service))){
            String first=b.trim().split("\\n",2)[0].trim();
            boolean known=GmailReceipt.providerReceiptTitle(service,t.trim())||GmailReceipt.providerReceiptTitle(service,first);
            if(known){
                if(matches(BLOCK,text)||matches(CANCEL,text)||matches(NON_PURCHASE,text))return null;
                GmailDetails.Extracted d=GmailDetails.extract(service,"支払い",text);
                ReceiptCandidate ref=new ReceiptCandidate(service,"支払い",origin,d.amount,hash(text));
                if(!d.conflict)applyGmailDetails(ref,d);
                return ref; // no direct proof, including matching order ID
            }
        }
        // Reference-only new services: require an explicit completed event or
        // a completed order/charge/refund; "usage notice" alone is not enough.
        boolean auUsage=service.equals("au PAY")&&matches(COMPLETED_PAYMENT,text)&&field(text,"ご利用金額|利用金額","(?:[¥￥] ?[0-9,]+|[0-9,]+ ?円)")!=null;
        if(EXPANDED_SERVICES.contains(service)&&(!matches(EXPLICIT_PAYMENT,text)&&!matches(ORDER,text)&&!matches(REFUND,text)&&!matches(CHARGE,text)&&!auUsage||matches(NON_PURCHASE,text)))return null;
        ReceiptCandidate candidate=parse(service,origin,text);
        if(candidate==null)return null;
        if(source.mail)DeliveryMail.applyOrder(candidate,text);
        if(PURCHASE_SERVICES.contains(service)){
            if(!candidate.event.equals("注文")&&!candidate.event.equals("支払い")&&!candidate.event.equals("返金")&&!candidate.event.equals("要確認"))return null;
            if(candidate.event.equals("注文")){
                String order=field(text,"注文番号|注文ID|購入ID|注文識別番号","[A-Za-z0-9][A-Za-z0-9._-]{5,127}");
                if(order!=null)candidate.purchaseHash=hash("purchase:"+service+":"+order);
            }
            return candidate; // order/payment notice is never wallet proof
        }
        // Explicit receipt identifiers are reference-only unless the existing
        // complete direct-app proof below succeeds. Never treat a mail as payment proof.
        if(service.equals("PayPay")){
            GmailDetails.Extracted detail=GmailDetails.extract(service,candidate.event,text);
            if(!detail.conflict)candidate.referenceHash=payPayReference(candidate.event,detail);
        }
        if(service.equals("Amazon")&&candidate.event.equals("注文"))
            candidate.orderId=field(text,"注文番号|注文ID","[0-9]{3}-[0-9]{7}-[0-9]{7}");
        if(source.mail||candidate.amount==null||!candidate.event.equals("支払い")&&!candidate.event.equals("返金"))return candidate;
        // Only explicit, completed, direct-app wallet transactions qualify.
        // Orders, credit-card funding, bills, charges and points remain references.
        String methods;
        switch(service){
            case "PayPay":methods="PayPay残高|PayPayポイント";break;
            case "メルペイ":methods="メルペイ残高";break;
            case "楽天ペイ":methods="楽天キャッシュ";break;
            case "d払い":methods="d払い残高";break;
            case "Google Play":methods="Google Play残高";break;
            case "au PAY":methods="au PAY 残高|au PAY残高";break;
            default:return candidate;
        }
        boolean refund=candidate.event.equals("返金");
        String number=field(text,refund?"返金取引番号|返金番号":"取引番号|決済番号|取引ID","[A-Za-z0-9.-]{8,128}");
        String stamp=field(text,refund?"返金日時|取引日時":"取引日時|決済日時","[0-9]{4}[-/][0-9]{2}[-/][0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}");
        String method=field(text,refund?"返金先|取引方法":"支払い方法|取引方法|決済方法",methods);
        String shop=field(text,"取引先|支払い先|店舗名","[^\\r\\n]{1,160}");
        String paid=field(text,refund?"返金金額|返金額":"支払い金額|お支払い金額|決済金額|支払金額","(?:[¥￥] ?[0-9,]+|[0-9,]+ ?円)");
        String balanceLabel="取引後残高|決済後残高|返金後残高";
        String balance=field(text,balanceLabel,"(?:[¥￥] ?[0-9,]+|[0-9,]+ ?円)");
        Long after=explicitNonnegative(balance);
        // Subtract only a single unambiguous labelled balance line from the
        // amount check. An arbitrary second amount still prevents auto-posting.
        String amounts=after==null?text:text.replaceFirst("(?m)^[ \\t]*(?:"+balanceLabel+")[ \\t]*[:：][ \\t]*(?:[¥￥] ?[0-9,]+|[0-9,]+ ?円)[ \\t]*$","");
        if(number==null||stamp==null||method==null||safeDetail(shop)==null||paid==null||!candidate.amount.equals(amount(paid))||!candidate.amount.equals(amount(amounts))||
            !(refund?matches(REFUND,text):matches(Pattern.compile("支払(?:い)?(?:が)?(?:完了|しました|されました|を完了)|決済(?:が)?(?:完了|しました|されました)|お支払い完了"),text)))return candidate;
        String date=stamp.substring(0,10).replace('/','-'),time=stamp.substring(11);
        try{java.time.LocalDate.parse(date);java.time.LocalTime.parse(time);}catch(java.time.DateTimeException bad){return candidate;}
        if(service.equals("au PAY"))method="au PAY残高";
        candidate.afterBalance=method.equals("PayPayポイント")?null:after;
        String id=hash((service.equals("PayPay")?"paypay:":"wallet:"+service+":")+number);
        if(service.equals("PayPay"))candidate.referenceHash=id;
        return candidate.withProof(id,date,time,shop.trim().replaceAll("\\s+"," "),method);
    }
    /** Gmail API receipts are reference-only even when a payment identifier is present. */
    static ReceiptCandidate fromGmailReference(String service,String event,String subject,String preview){
        if(!validService(service))return null;
        String text=normalized(subject)+"\n"+normalized(preview);
        GmailDetails.Extracted detail=GmailDetails.extract(service,event,preview);
        Long value=("要確認".equals(event)||"ポイント".equals(event))?null:detail.amountLabel?detail.amount:("Google Play".equals(service)||"Uber Eats".equals(service))?null:referenceAmount(event,text);
        ReceiptCandidate r=new ReceiptCandidate(service,event,"Gmail API（取引メール）",value,hash(text));
        r.gmailAmountExplicit=detail.amountLabel&&detail.amount!=null;
        if(!detail.conflict)applyGmailDetails(r,detail);
        DeliveryMail.applyOrder(r,preview);
        return r;
    }
    /** Enrich from a single bounded text part; conflicting amounts remain unknown. */
    static ReceiptCandidate enrichGmailReference(ReceiptCandidate base,String body){
        if(base==null||!"Gmail API（取引メール）".equals(base.origin)||base.transactionHash!=null||body==null)return base;
        GmailDetails.Extracted d=GmailDetails.extract(base.service,base.event,body);
        boolean conflict=d.conflict||base.gmailAmountExplicit&&d.amount!=null&&!d.amount.equals(base.amount);
        Long value=conflict?null:d.amountLabel?d.amount:base.amount;
        ReceiptCandidate r=new ReceiptCandidate(base.service,base.event,base.origin,value,base.fingerprint);
        r.gmailBodyRead=true;
        if(conflict)return r;
        DeliveryMail.applyOrder(r,body);
        r.deliveryCarrier=agree(base.deliveryCarrier,r.deliveryCarrier);
        r.shippingFee=base.shippingFee==null?r.shippingFee:r.shippingFee==null||base.shippingFee.equals(r.shippingFee)?base.shippingFee:null;
        r.codFee=agreeAmount(base.codFee,r.codFee);
        r.trackingHash=agree(base.trackingHash,r.trackingHash);
        r.codOrder=!DeliveryMail.contradicted(body)&&(base.codOrder||r.codOrder);
        r.gmailAmountExplicit=d.amount!=null||base.gmailAmountExplicit;
        // Full fields must agree with any already extracted preview fields.
        r.detailDate=agree(base.detailDate,d.date);
        r.dateBasis=r.detailDate==null?null:d.date!=null?d.basis:base.dateBasis;
        r.productName=agree(base.productName,d.product);
        r.detailMerchant=agree(base.detailMerchant,d.merchant);
        ReceiptCandidate full=new ReceiptCandidate(base.service,base.event,base.origin,value,base.fingerprint);
        applyGmailDetails(full,d);
        r.referenceHash=agree(base.referenceHash,full.referenceHash);
        r.orderId=agree(base.orderId,full.orderId);
        r.purchaseHash=agree(base.purchaseHash,full.purchaseHash);
        r.gmailReceiptHash=agree(base.gmailReceiptHash,full.gmailReceiptHash);
        return r;
    }
    static ReceiptCandidate delivery(String carrier,String origin,String text){
        ReceiptCandidate r=new ReceiptCandidate(carrier,"代引き",origin,DeliveryMail.cod(text)?DeliveryMail.total(text):null,hash(text));
        r.deliveryCarrier=carrier;r.deliveryConfirmed=DeliveryMail.cod(text);
        r.shippingFee=DeliveryMail.fee(text);r.codFee=DeliveryMail.codFee(text);r.trackingHash=DeliveryMail.tracking(carrier,text);
        return r;
    }
    static ReceiptCandidate enrichDelivery(ReceiptCandidate base,String body){
        if(DeliveryMail.contradicted(body))return null;
        ReceiptCandidate r=delivery(base.service,base.origin,body);
        if(!r.deliveryConfirmed&&!base.deliveryConfirmed)return null;
        Long bodyAmount=DeliveryMail.total(body);
        Long amount=base.amount==null?bodyAmount:bodyAmount==null||base.amount.equals(bodyAmount)?base.amount:null;
        ReceiptCandidate result=new ReceiptCandidate(base.service,base.event,base.origin,amount,base.fingerprint);
        result.deliveryConfirmed=true;result.gmailBodyRead=true;result.deliveryCarrier=base.service;
        result.shippingFee=base.shippingFee==null?r.shippingFee:r.shippingFee==null||base.shippingFee.equals(r.shippingFee)?base.shippingFee:null;
        result.codFee=agreeAmount(base.codFee,r.codFee);
        result.trackingHash=agree(base.trackingHash,r.trackingHash);
        return result;
    }
    private static Long agreeAmount(Long old,Long value){return old==null?value:value==null||old.equals(value)?old:null;}
    private static String agree(String old,String value){
        return old==null?value:value==null||old.equals(value)?old:null;
    }
    private static void applyGmailDetails(ReceiptCandidate r,GmailDetails.Extracted d){
        r.detailDate=d.date;r.dateBasis=d.date==null?null:d.basis;
        r.productName=d.product;r.detailMerchant=d.merchant;
        if("Amazon".equals(r.service)&&"注文".equals(r.event)&&d.orderId!=null&&d.orderId.matches("[0-9]{3}-[0-9]{7}-[0-9]{7}"))
            r.orderId=d.orderId;
        if(PURCHASE_SERVICES.contains(r.service)&&"注文".equals(r.event)&&d.orderId!=null)
            r.purchaseHash=hash("purchase:"+r.service+":"+d.orderId);
        if("PayPay".equals(r.service))r.referenceHash=payPayReference(r.event,d);
        r.gmailReceiptHash=sharedReceiptHash(r.service,r.event,d);
    }
    private static String payPayReference(String event,GmailDetails.Extracted d){
        // Refund IDs must explicitly identify the refund, not the original payment.
        String id="返金".equals(event)?d.refundId:("支払い".equals(event)||"チャージ".equals(event))?d.transactionId:null;
        return id!=null&&id.matches("[A-Za-z0-9-]{8,128}")?hash("paypay:"+id):null;
    }
    private static String sharedReceiptHash(String service,String event,GmailDetails.Extracted d){
        // Retain the original Gmail namespace for compatibility, now also used
        // by recognized, reference-only Android notifications. Separate event types.
        if("その他".equals(service)||!Arrays.asList("支払い","注文","返金","チャージ","請求・支払予定").contains(event))return null;
        String id="注文".equals(event)?d.orderId:"返金".equals(event)?d.refundId:d.transactionId;
        if(id==null&&"請求・支払予定".equals(event))id=d.receiptHashId;
        if(id==null&&"支払い".equals(event)&&"Google Play".equals(service)&&d.orderId!=null&&d.orderId.matches("GPA[.][0-9]{4}-[0-9]{4}-[0-9]{4}-[0-9]{5}(?:[.][.][0-9]+)?"))id=d.orderId;
        return id==null?null:hash("gmail-reference:"+service+":"+event+":"+id);
    }
    private static Long explicitNonnegative(String raw){
        if(raw==null)return null;
        String v=raw.replace("¥","").replace("￥","").replace("円","").trim();
        long n=LedgerNative.parseAmount(v);return n>=0?n:null;
    }
    private static String field(String text,String label,String value){
        Matcher m=Pattern.compile("(?m)^\\s*(?:"+label+")\\s*[:：]\\s*("+value+")[ \\t]*$").matcher(text);
        if(!m.find())return null;String v=m.group(1).trim();return m.find()||v.isEmpty()?null:v;
    }
    // Only exact, bounded labels; never retain arbitrary text or guess from a sender name.
    private static String safeDetail(String v){
        if(v==null||v.isEmpty()||v.length()>160||matches(BLOCK,v)||v.matches(".*(?:https?://|www\\.|[@＠]|[0-9]{8,}|郵便番号|住所|電話番号|口座番号|カード番号).*")||!v.matches("[^\\p{Cc}\\p{Cf}]+"))return null;
        return v;
    }
    private static void details(ReceiptCandidate r,String text){
        r.productName=safeDetail(field(text,"商品名|購入商品|注文商品|品名","[^\\r\\n]{1,160}"));
        r.detailMerchant=safeDetail(field(text,"取引先|支払い先|購入店舗|店舗名|販売店","[^\\r\\n]{1,160}"));
        String label=r.event.equals("注文")?"注文日|注文日時|購入日|購入日時":r.event.equals("支払い")?"取引日|取引日時|支払日|支払い日|決済日|決済日時":r.event.equals("返金")?"返金日|返金日時":null;
        if(label==null)return;
        String stamp=field(text,label,"[0-9]{4}(?:[-/]|年)[0-9]{1,2}(?:[-/]|月)[0-9]{1,2}日?(?: [0-9]{2}:[0-9]{2}(?::[0-9]{2})?)?");
        if(stamp==null)return;
        try{
            String[] parts=stamp.split(" ")[0].replace('年','-').replace('月','-').replace("日","").replace('/','-').split("-");
            java.time.LocalDate d=java.time.LocalDate.of(Integer.parseInt(parts[0]),Integer.parseInt(parts[1]),Integer.parseInt(parts[2]));
            if(d.getYear()<2000||d.getYear()>2100)return;
            r.detailDate=d.toString();r.dateBasis=r.event.equals("注文")?"注文日":r.event.equals("返金")?"返金日":"取引日";
        }catch(RuntimeException ignored){}
    }
    private static Long referenceAmount(String event,String text){
        String label=event.equals("注文")?"注文合計|注文金額|合計金額|合計":event.equals("支払い")?"支払い金額|お支払い金額|決済金額|支払金額|ご利用金額|利用金額":event.equals("返金")?"返金金額|返金額":event.equals("チャージ")?"チャージ金額|チャージ額":null;
        if(label==null)return amount(text);
        Matcher m=Pattern.compile("(?m)^[ \\t]*(?:"+label+")[ \\t]*[:：][ \\t]*(.*)$").matcher(text);
        Set<Long> values=new LinkedHashSet<>();boolean found=false;
        while(m.find()){
            found=true;Long v=amount(m.group(1));if(v==null||!m.group(1).trim().matches("(?:[¥￥] ?[0-9,]+|[0-9,]+ ?円)"))return null;values.add(v);
        }
        return found?(values.size()==1?values.iterator().next():null):amount(text);
    }
    private static ReceiptCandidate parse(String service,String origin,String text){
        if(text.trim().isEmpty()||matches(BLOCK,text))return null;
        Set<String> events=new LinkedHashSet<>();
        if(matches(COMPLETED_PAYMENT,text))events.add("支払い");
        if(matches(ORDER,text))events.add("注文");
        if(matches(REFUND,text))events.add("返金");
        if(matches(CHARGE,text))events.add("チャージ");
        if(matches(POINTS,text))events.add("ポイント");
        if(matches(BILL,text))events.add("請求・支払予定");
        // Do not treat failed/cancelled events as successful payments.
        if(matches(CANCEL,text)){
            if(events.size()==1&&events.contains("請求・支払予定"))return new ReceiptCandidate(service,"請求・支払予定",origin,amount(text),hash(text));
            return null;
        }
        if(events.isEmpty())return null;
        String event=events.size()==1?events.iterator().next():"要確認";
        ReceiptCandidate r=new ReceiptCandidate(service,event,origin,referenceAmount(event,text),hash(text));
        details(r,text);return r;
    }
    private static Long amount(String text){
        Set<Long> values=new LinkedHashSet<>();
        Matcher m=MONEY.matcher(text);
        while(m.find()){
            String number=m.group(1)!=null?m.group(1):m.group(2);
            long v=LedgerNative.parseAmount(number);if(v>0)values.add(v);
        }
        return values.size()==1?values.iterator().next():null;
    }
    static String hash(String value){
        try {
            byte[] bytes=MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            StringBuilder b=new StringBuilder(64);
            for(byte v:bytes)b.append(String.format(Locale.ROOT,"%02x",v&255));
            return b.toString();
        } catch(java.security.NoSuchAlgorithmException e){throw new AssertionError(e);}
    }
}
