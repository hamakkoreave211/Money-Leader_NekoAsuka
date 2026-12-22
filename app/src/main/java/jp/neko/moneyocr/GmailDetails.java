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
        String date,basis,product,merchant,orderId,transactionId,refundId,receiptHashId;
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
        long a=LedgerNative.parseAmount(n);return a>0?a:null;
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
    static Extracted extract(String service,String event,String content){
        String text=normal(content);
        Extracted r=new Extracted();
        String moneyLabel=null, dateLabel=null;
        boolean google="Google Play".equals(service),uber="Uber Eats".equals(service);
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
            // These two receipt formats label the final amount simply "合計".
            // A tax-included suffix is informational, never a second payment.
            boolean receiptTotal=(google||uber)&&"支払い".equals(event);
            String taxSuffix="(?:[ \\t]*\\(消費税[ \\t]*"+MONEY+"[ \\t]*込み\\))?";
            // Google Play subscription receipts express the paid total as ¥…/月.
            String periodSuffix=google&&receiptTotal?"(?:[ \\t]*/[ \\t]*(?:月|年|週|日|month|year|week|day))?":"";
            if(receiptTotal)moneyLabel+="|総合計|合計金額|合計(?:\\(税込\\))?";
            Field f=field(text,moneyLabel,receiptTotal?MONEY+periodSuffix+taxSuffix:MONEY);
            // Gmail snippets flatten HTML. Accept only provider-specific total labels
            // bounded by expected next heading or a tax annotation, not arbitrary amounts.
            if(receiptTotal){
                Matcher flat=Pattern.compile("(?:^|[ \\t])合計[ \\t]*[:：]?[ \\t]*("+MONEY+")"+periodSuffix+"(?=[ \\t]*(?:\\(消費税|利用明細を確認|お支払い|$))",Pattern.MULTILINE).matcher(text);
                while(flat.find()){f.present=true;f.values.add(flat.group(1));}
            }
            r.amountLabel=f.present;
            Set<Long> amounts=new LinkedHashSet<>();
            for(String v:f.values){String amountText=v.replaceFirst("[ \\t]*\\(消費税.*$","").trim();if(google&&receiptTotal)amountText=amountText.replaceFirst(periodSuffix+"$","");Long n=yen(amountText);if(n==null)f.invalid=true;else amounts.add(n);}
            r.conflict=f.invalid||amounts.size()>1;
            if(!r.conflict&&amounts.size()==1)r.amount=amounts.iterator().next();
        }
        Field df=field(text,dateLabel,DATE);
        Set<String> dates=new LinkedHashSet<>();for(String v:df.values){String d=date(v);if(d!=null)dates.add(d);else df.invalid=true;}
        if(!df.invalid&&dates.size()==1)r.date=dates.iterator().next();
        if(google&&"支払い".equals(event)&&r.date==null&&!df.present){
            // Google Play explicitly dates the order; do not call it a bank payment date.
            Field order=field(text,"注文日(?:時)?","(?:"+DATE+")(?:[ \\t]+JST)?");
            Matcher flat=Pattern.compile("(?:^|[ \\t])注文日[ \\t]*[:：][ \\t]*("+DATE+")[ \\t]+JST(?=\\s|$)").matcher(text);
            while(flat.find())order.values.add(flat.group(1));
            Set<String> od=new LinkedHashSet<>();for(String v:order.values){String x=date(v);if(x==null)order.invalid=true;else od.add(x);}
            if(!order.invalid&&od.size()==1){r.date=od.iterator().next();r.basis="注文日";}
        }
        r.product=safe(field(text,"商品名|購入商品|注文商品|品名|アイテム名|サービス名|item name|product name|description","[^\\n]{1,160}").unique());
        r.merchant=safe(field(text,"取引先|支払(?:い)?先|購入店舗|店舗名|販売店|販売元|加盟店名|ご利用店舗|レストラン名|merchant|store name|seller","[^\\n]{1,160}").unique());
        r.orderId=field(text,"注文番号|注文ID|購入ID|注文識別番号|order number|order id","[A-Za-z0-9][A-Za-z0-9._-]{5,127}").unique();
        if(google&&r.orderId==null){
            Matcher order=Pattern.compile("(?:^|[ \\t])注文番号[ \\t]*[:：][ \\t]*(GPA\\.[0-9]{4}-[0-9]{4}-[0-9]{4}-[0-9]{5}(?:\\.\\.[0-9]+)?)(?=\\s|$)").matcher(text);
            Set<String> ids=new LinkedHashSet<>();while(order.find())ids.add(order.group(1));
            if(ids.size()==1)r.orderId=ids.iterator().next();
        }
        r.transactionId=field(text,"取引番号|決済番号|取引ID|transaction id|transaction number","[A-Za-z0-9][A-Za-z0-9._-]{7,127}").unique();
        r.refundId=field(text,"返金取引番号|返金番号|refund id|refund number","[A-Za-z0-9][A-Za-z0-9._-]{7,127}").unique();
        r.receiptHashId=field(text,"領収書番号|請求書番号|receipt number|invoice number","[A-Za-z0-9][A-Za-z0-9._-]{5,127}").unique();
        return r;
    }
}
