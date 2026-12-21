package jp.neko.moneyocr;

import java.text.Normalizer;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.regex.*;

/** Conservative, explicit-label extraction from a transaction message, never a payment proof. */
final class GmailDetails {
    static final int MAX_TEXT=65536;
    static final String MONEY="(?:[¥￥]\\s*[0-9][0-9,]*|[0-9][0-9,]*\\s*(?:円|JPY)|JPY\\s*[0-9][0-9,]*)";
    private static final String DATE="[0-9]{4}(?:[-/]|年)[0-9]{1,2}(?:[-/]|月)[0-9]{1,2}日?(?:[ \\t]+[0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?)?|[A-Za-z]{3,9} [0-9]{1,2}, [0-9]{4}";
    static final class Field {
        final Set<String> values=new LinkedHashSet<>();
        boolean present,invalid;
        String unique(){return !invalid&&values.size()==1?values.iterator().next():null;}
        boolean conflict(){return invalid||values.size()>1;}
    }
    static final class Extracted {
        Long amount;
        boolean amountLabel,conflict;
        String date,basis,product,merchant,orderId,transactionId,receiptHashId;
    }
    static String normal(String input){
        if(input==null)return "";
        return Normalizer.normalize(input.substring(0,Math.min(input.length(),MAX_TEXT)),Normalizer.Form.NFKC)
            .replace("\r\n","\n").replace('\r','\n').replaceAll("[\\p{Cc}\\p{Cf}&&[^\\n\\t]]"," ");
    }
    // Match only full labelled lines, including HTML table cells on the next line.
    // Never search arbitrary prose for a monetary amount or personal details.
    private static Field field(String text,String label,String value){
        Field out=new Field();
        Pattern head=Pattern.compile("^(?:"+label+")(?:[ \\t]*[:：][ \\t]*|[ \\t]+|$)(.*)$",Pattern.CASE_INSENSITIVE|Pattern.UNICODE_CASE);
        Pattern valid=Pattern.compile("^(?:"+value+")$",Pattern.CASE_INSENSITIVE|Pattern.UNICODE_CASE);
        String[] lines=text.split("\n",-1);
        for(int i=0;i<lines.length;i++){
            String line=lines[i].trim();Matcher m=head.matcher(line);if(!m.matches())continue;
            out.present=true;String v=m.group(1).trim();
            if(v.isEmpty()&&i+1<lines.length){
                int j=i+1;
                while(j<lines.length&&j<=i+3&&lines[j].trim().isEmpty())j++;
                if(j<lines.length&&j<=i+3)v=lines[j].trim();
            }
            if(!valid.matcher(v).matches()){out.invalid=true;continue;}
            out.values.add(v);
        }
        return out;
    }
    private static Long yen(String v){
        if(v==null)return null;
        String n=v.replace("¥","").replace("￥","").replace("円","").replaceAll("(?i)JPY","").trim();
        if(!n.matches("(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)"))return null;
        try{long a=Long.parseLong(n.replace(",",""));return a>0&&a<=999999999L?a:null;}catch(NumberFormatException e){return null;}
    }
    private static String date(String text){
        if(text==null)return null;
        try{
            LocalDate d;
            if(text.matches("^[0-9].*")){
                String[] q=text.split("[ \\t]")[0].replace('年','-').replace('月','-').replace("日","").replace('/','-').split("-");
                d=LocalDate.of(Integer.parseInt(q[0]),Integer.parseInt(q[1]),Integer.parseInt(q[2]));
            }else{
                try{d=LocalDate.parse(text,DateTimeFormatter.ofPattern("MMM d, uuuu",Locale.US).withResolverStyle(java.time.format.ResolverStyle.STRICT));}
                catch(DateTimeParseException e){d=LocalDate.parse(text,DateTimeFormatter.ofPattern("MMMM d, uuuu",Locale.US).withResolverStyle(java.time.format.ResolverStyle.STRICT));}
            }
            return d.getYear()>=2000&&d.getYear()<=2100?d.toString():null;
        }catch(RuntimeException e){return null;}
    }
    static String safe(String v){
        if(v==null||v.isEmpty()||v.length()>160||!v.matches("[^\\p{Cc}\\p{Cf}]+"))return null;
        return Pattern.compile("https?://|www\\.|[@＠]|[0-9]{8,}|[0-9]{3}-[0-9]{4}|[0-9]{2,4}[-ー][0-9]{2,4}[-ー][0-9]{4}|〒|郵便番号|住所|電話番号|口座番号|カード番号|認証|パスワード|宛先|お届け先|氏名|お客様番号|会員番号|注文番号|支払い金額|取引日時|card ending|password|verification",Pattern.CASE_INSENSITIVE).matcher(v).find()?null:v;
    }
    static Extracted extract(String event,String content){
        String text=normal(content);
        Extracted r=new Extracted();
        String moneyLabel=null, dateLabel=null;
        switch(event){
            case "注文":
                moneyLabel="(?:ご)?注文(?:合計(?:金額)?|金額)|(?:ご購入|購入)金額|総合計|合計金額|合計(?:\\(税込\\))?|order total|grand total|total";
                dateLabel="注文日(?:時)?|ご注文日(?:時)?|購入日(?:時)?|order date|purchase date";r.basis="注文日";break;
            case "支払い":
                moneyLabel="(?:お)?支払(?:い)?(?:金額|額|合計)|決済(?:金額|額)|(?:ご)?利用(?:金額|額)|領収(?:金額|額)|(?:お)?支払(?:い)?合計金額|amount paid|payment amount|grand total|total";
                dateLabel="取引日(?:時)?|支払(?:い)?日(?:時)?|決済日(?:時)?|ご利用日(?:時)?|利用日(?:時)?|transaction date|payment date|date of purchase";r.basis="取引日";break;
            case "返金":
                moneyLabel="返金(?:金額|額|合計)|払い戻し(?:金額|額)|refund amount|amount refunded";
                dateLabel="返金日(?:時)?|払い戻し日(?:時)?|refund date";r.basis="返金日";break;
            case "チャージ":
                moneyLabel="チャージ(?:金額|額)|入金(?:金額|額)|top.up amount";
                dateLabel="チャージ日(?:時)?|入金日(?:時)?|top.up date";r.basis="チャージ日";break;
            case "請求・支払予定":
                moneyLabel="(?:ご)?請求(?:金額|額|合計)|お支払い予定(?:金額|額)|amount due|invoice total|bill amount";
                dateLabel="請求日(?:時)?|請求確定日|invoice date|billing date";r.basis="請求日";break;
            case "ポイント":
                // Points are not a yen balance. Do not convert or infer a cash amount.
                dateLabel="ポイント付与日|付与日|獲得日|還元日";r.basis="付与日";break;
            default:return r;
        }
        if(moneyLabel!=null){
            Field f=field(text,moneyLabel,MONEY);r.amountLabel=f.present;
            Set<Long> amounts=new LinkedHashSet<>();
            for(String v:f.values){Long n=yen(v);if(n==null)f.invalid=true;else amounts.add(n);}
            r.conflict=f.invalid||amounts.size()>1;
            if(!r.conflict&&amounts.size()==1)r.amount=amounts.iterator().next();
        }
        Field df=field(text,dateLabel,DATE);
        Set<String> dates=new LinkedHashSet<>();for(String v:df.values){String d=date(v);if(d!=null)dates.add(d);else df.invalid=true;}
        if(!df.invalid&&dates.size()==1)r.date=dates.iterator().next();
        r.product=safe(field(text,"商品名|購入商品|注文商品|品名|アイテム名|サービス名|item name|product name|description","[^\\n]{1,160}").unique());
        r.merchant=safe(field(text,"取引先|支払(?:い)?先|購入店舗|店舗名|販売店|販売元|加盟店名|ご利用店舗|レストラン名|merchant|store name|seller","[^\\n]{1,160}").unique());
        r.orderId=field(text,"注文番号|注文ID|購入ID|注文識別番号|order number|order id","[A-Za-z0-9][A-Za-z0-9._-]{5,127}").unique();
        r.transactionId=field(text,"取引番号|決済番号|取引ID|返金取引番号|transaction id|transaction number","[A-Za-z0-9][A-Za-z0-9._-]{7,127}").unique();
        r.receiptHashId=field(text,"領収書番号|請求書番号|receipt number|invoice number","[A-Za-z0-9][A-Za-z0-9._-]{5,127}").unique();
        return r;
    }
}
