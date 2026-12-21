package jp.neko.moneyocr;

import java.text.Normalizer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Bounded reference extraction only; COD amount is not a shipping fee or proof of payment. */
final class DeliveryMail {
    private static final String NAMES="ヤマト運輸|クロネコヤマト|佐川急便|日本郵便|ゆうパック";
    private static final Pattern NOTICE=Pattern.compile("お届け|配達|配送|荷物|宅急便|ゆうパック|代金引換|代引");
    private static final Pattern COD=Pattern.compile("(?m)(?:^[ \t]*(?:代金引換|代引き?)[ \t]*$|(?:お支払い方法|支払い方法|決済方法)[ \t]*[:：][ \t]*(?:代金引換|代引き?)|(?:代金引換|代引き?)(?:額|金額|代金|のお荷物|のお届け|便|でお届け))");
    private static final Pattern NEGATIVE=Pattern.compile("(?:代金引換|代引き?)(?:ではありません|ではない|なし|不可|不要|以外|対象外)");
    private static final Pattern UNSAFE=Pattern.compile("認証|確認コード|パスワード|不在.*再配達.*料金|再配達料金|クーポン|キャンペーン|決済失敗|キャンセル");
    static final String QUERY="({from:mail@kuronekoyamato.co.jp from:info@ds.sagawa-exp.co.jp from:info-nimotsu@sagawa-exp.co.jp from:info@delivery.post.japanpost.jp from:noreply@ml.post.japanpost.jp} {subject:お届け subject:配達 subject:配送 subject:荷物 subject:宅急便 subject:ゆうパック subject:代金引換 subject:代引})";
    static String sender(String address){
        switch(address){
            case "mail@kuronekoyamato.co.jp":return "ヤマト運輸";
            case "info@ds.sagawa-exp.co.jp":case "info-nimotsu@sagawa-exp.co.jp":return "佐川急便";
            case "info@delivery.post.japanpost.jp":case "noreply@ml.post.japanpost.jp":return "日本郵便";
            default:return null;
        }
    }
    static boolean isCarrier(String s){return "ヤマト運輸".equals(s)||"佐川急便".equals(s)||"日本郵便".equals(s);}
    static boolean notice(String text){return NOTICE.matcher(text).find()&&!UNSAFE.matcher(text).find();}
    static boolean cod(String text){return COD.matcher(text).find()&&!NEGATIVE.matcher(text).find()&&!UNSAFE.matcher(text).find();}
    static boolean contradicted(String text){return NEGATIVE.matcher(text).find()||UNSAFE.matcher(text).find();}
    static String titleCarrier(String title){
        for(String n:NAMES.split("\\|"))if(title.equals(n)||title.startsWith(n+" ")||title.startsWith(n+":")||title.startsWith("【"+n+"】"))return canonical(n);
        return null;
    }
    private static String canonical(String s){return "クロネコヤマト".equals(s)?"ヤマト運輸":"ゆうパック".equals(s)?"日本郵便":s;}
    static String carrier(String raw){
        String text=Normalizer.normalize(raw,Normalizer.Form.NFKC);
        Matcher m=Pattern.compile("(?m)^[ \\t]*(?:配送業者|配送会社|運送会社|配送方法)[ \\t]*[:：][ \\t]*("+NAMES+")[ \\t]*$").matcher(text);
        String value=null;
        while(m.find()){String n=canonical(m.group(1));if(value!=null&&!value.equals(n))return null;value=n;}
        return value;
    }
    private static Long money(String text,String labels,boolean zero){
        Matcher m=Pattern.compile("(?m)^[ \\t]*(?:"+labels+")[ \\t]*[:：][ \\t]*(?:[¥￥][ \\t]*([0-9,]+)|([0-9,]+)[ \\t]*円)[ \\t]*$").matcher(Normalizer.normalize(text,Normalizer.Form.NFKC));
        Long value=null;
        while(m.find()){
            String n=m.group(1)!=null?m.group(1):m.group(2);
            if(!n.matches("[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+"))return null;
            try{long v=Long.parseLong(n.replace(",",""));if(v>999999999||v<0||!zero&&v==0||value!=null&&value!=v)return null;value=v;}catch(NumberFormatException e){return null;}
        }
        return value;
    }
    static Long codFee(String text){return money(text,"代引き手数料|代引手数料|代金引換手数料",true);}
    static Long fee(String text){return money(text,"送料|配送料|配送料金|運賃",true);}
    static Long total(String text){return money(text,"代引き金額|代引金額|代引き代金|代金引換額|代金引換金額|お支払い金額",false);}
    static String tracking(String carrier,String text){
        if(!isCarrier(carrier))return null;
        Matcher m=Pattern.compile("(?m)^[ \\t]*(?:お問い合わせ番号|送り状番号|伝票番号|追跡番号)[ \\t]*[:：][ \\t]*([0-9-]{10,16})[ \\t]*$").matcher(Normalizer.normalize(text,Normalizer.Form.NFKC));
        String v=null;
        while(m.find()){String n=m.group(1).replace("-","");if(!n.matches("[0-9]{10,12}")||v!=null&&!v.equals(n))return null;v=n;}
        return v==null?null:ReceiptCandidate.hash("delivery:"+carrier+":"+v);
    }
    static void applyOrder(ReceiptCandidate r,String text){
        if(!"注文".equals(r.event)&&!"支払い".equals(r.event))return;
        r.deliveryCarrier=carrier(text);r.shippingFee=fee(text);r.trackingHash=tracking(r.deliveryCarrier,text);
        r.codOrder=cod(text);r.codFee=codFee(text);
    }
}
