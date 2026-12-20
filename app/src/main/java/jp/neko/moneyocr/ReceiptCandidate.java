package jp.neko.moneyocr;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.Normalizer;
import java.util.Collections;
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
    static final String[] SERVICES={"PayPay","Amazon","Paidy","Uber Eats","メルペイ","楽天ペイ","d払い","Google Play","Yahoo!ショッピング","その他"};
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
        SOURCES=Collections.unmodifiableMap(m);
    }
    private static void add(Map<String,Source> m,String pkg,String label,String service,boolean mail){
        m.put(pkg,new Source(pkg,label,service,mail));
    }
    // Reject auth, security and sales/marketing messages even if they contain amounts.
    private static final Pattern BLOCK=Pattern.compile("認証|確認コード|承認コード|ワンタイム|ログイン|パスワード|セキュリティ|不正利用|本人確認|暗証|クーポン|キャンペーン|広告|ポイント最大|お得情報|verification|passcode|password|one.time|sign.in|security|otp|coupon|campaign",Pattern.CASE_INSENSITIVE);
    private static final Pattern COMPLETED_PAYMENT=Pattern.compile("支払(?:い)?(?:が)?(?:完了|しました|されました|を完了)|決済(?:が)?(?:完了|しました|されました)|お支払い(?:完了|のお知らせ)|ご利用(?:のお知らせ|がありました|通知)|領収書|receipt|payment (?:complete|successful|received)|paid successfully",Pattern.CASE_INSENSITIVE);
    private static final Pattern ORDER=Pattern.compile("注文(?:確認|完了|確定|受付|を受け付け|を承り|しました)|ご注文(?:ありがとう|を確認|の確認|内容)|購入(?:完了|しました)|ご購入(?:ありがとう|の確認)|purchase (?:complete|confirmation)|order (?:confirmed|confirmation|received|placed)|thank you for your order",Pattern.CASE_INSENSITIVE);
    private static final Pattern REFUND=Pattern.compile("返金(?:が)?(?:完了|されました|しました)|払い戻し(?:が)?(?:完了|されました)|refund(?:ed| complete| processed)",Pattern.CASE_INSENSITIVE);
    private static final Pattern CHARGE=Pattern.compile("チャージ(?:が)?(?:完了|しました|されました)|top.?up (?:complete|successful)|charged successfully",Pattern.CASE_INSENSITIVE);
    private static final Pattern POINTS=Pattern.compile("ポイント(?:が)?(?:付与|獲得|還元)(?:されました|しました|完了)?|points (?:earned|awarded)",Pattern.CASE_INSENSITIVE);
    private static final Pattern BILL=Pattern.compile("請求(?:額|金額|確定|のお知らせ)|お支払い(?:期限|予定)|請求書|invoice|bill(?:ing)? statement|payment due",Pattern.CASE_INSENSITIVE);
    private static final Pattern CANCEL=Pattern.compile("キャンセル|取消|取り消し|失敗|未完了|未払い|支払(?:い)?予定|payment failed|payment pending|declined|cancelled|canceled",Pattern.CASE_INSENSITIVE);
    private static final Pattern MONEY=Pattern.compile("(?<![0-9.,-])(?:[¥￥]\\s*([0-9][0-9,]{0,12})(?![0-9,.])|([0-9][0-9,]{0,12})\\s*円)(?![0-9])");
    final String service,event,origin, fingerprint;
    final Long amount;
    final String transactionHash, transactionDate, transactionTime, merchant, method;
    private ReceiptCandidate withProof(String id,String date,String time,String merchant,String method){
        return new ReceiptCandidate(service,event,origin,amount,fingerprint,id,date,time,merchant,method);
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
        String[] names={"amazon.co.jp","amazon","paypay","ペイペイ","paidy","ペイディ","uber eats","ウーバーイーツ","メルペイ","メルカリ","楽天ペイ","d払い","google play","yahoo!ショッピング","yahoo! japan ショッピング"};
        String[] out={"Amazon","Amazon","PayPay","PayPay","Paidy","Paidy","Uber Eats","Uber Eats","メルペイ","メルペイ","楽天ペイ","d払い","Google Play","Yahoo!ショッピング","Yahoo!ショッピング"};
        for(int i=0;i<names.length;i++){
            String name=names[i];
            if(t.equals(name)||t.startsWith(name+" ")||t.startsWith(name+":")||t.startsWith(name+"：")||t.startsWith(name+"【")||t.startsWith("【"+name+"】"))return out[i];
        }
        return null;
    }
    static ReceiptCandidate fromNotification(String pkg,String title,String body){
        Source source=SOURCES.get(pkg);if(source==null||title!=null&&title.length()>12000||body!=null&&body.length()>12000)return null;
        String t=normalized(title),b=normalized(body);
        String service=source.mail?mailService(t):source.service;
        if(service==null)return null;
        String text=t+"\n"+b;
        ReceiptCandidate candidate=parse(service,source.label,text);
        if(candidate==null||source.mail||!source.service.equals("PayPay")||candidate.amount==null||!candidate.event.equals("支払い"))return candidate;
        // Auto-accounting only for a complete, explicitly labelled receipt from the PayPay app.
        // All fields must be compatible with the official CSV; never infer a date or funding source.
        String number=field(text,"取引番号","[A-Za-z0-9-]{8,128}");
        String stamp=field(text,"取引日時","[0-9]{4}[-/][0-9]{2}[-/][0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}");
        String method=field(text,"支払い方法|取引方法","PayPay残高|PayPayポイント");
        String shop=field(text,"取引先|支払い先","[^\\r\\n]{1,160}");
        String paid=field(text,"支払い金額|お支払い金額|決済金額","(?:[¥￥] ?[0-9,]+|[0-9,]+ ?円)");
        if(number==null||stamp==null||method==null||shop==null||paid==null||!candidate.amount.equals(amount(paid))||!matches(Pattern.compile("支払(?:い)?(?:が)?(?:完了|しました|されました|を完了)|決済(?:が)?(?:完了|しました|されました)|お支払い完了"),text))return candidate;
        String date=stamp.substring(0,10).replace('/','-'),time=stamp.substring(11);
        try{java.time.LocalDate.parse(date);java.time.LocalTime.parse(time);}catch(java.time.DateTimeException bad){return candidate;}
        if(!shop.matches("[^\\p{Cc}\\p{Cf}]+")||shop.contains("＠")||shop.contains("@")||shop.matches(".*[0-9]{8,}.*"))return candidate;
        return candidate.withProof(hash("paypay:"+number),date,time,shop.trim().replaceAll("\\s+"," "),method);
    }
    private static String field(String text,String label,String value){
        Matcher m=Pattern.compile("(?m)^\\s*(?:"+label+")\\s*[:：]\\s*("+value+")[ \\t]*$").matcher(text);
        if(!m.find())return null;String v=m.group(1).trim();return m.find()||v.isEmpty()?null:v;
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
        return new ReceiptCandidate(service,event,origin,amount(text),hash(text));
    }
    private static Long amount(String text){
        Set<Long> values=new LinkedHashSet<>();
        Matcher m=MONEY.matcher(text);
        while(m.find()){
            String number=m.group(1)!=null?m.group(1):m.group(2);
            if(!number.matches("(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)"))continue;
            try{long v=Long.parseLong(number.replace(",",""));if(v>0&&v<=999999999L)values.add(v);}catch(NumberFormatException ignored){}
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
