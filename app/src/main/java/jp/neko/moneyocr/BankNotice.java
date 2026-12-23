package jp.neko.moneyocr;

import java.text.Normalizer;
import java.time.LocalDate;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Recognizes narrowly scoped reference-only bank alerts, never a payment proof. */
final class BankNotice {
    static final String RESONA="jp.co.resona_gr.ss.SmartApp", YUCHO="jp.japanpost.jp_bank.bankbookapp";
    static boolean supported(String pkg){return RESONA.equals(pkg)||YUCHO.equals(pkg);}
    private static final Pattern BLOCK=Pattern.compile("認証|暗証|パスワード|パスコード|確認コード|承認コード|ワンタイム|ログイン|本人確認|不正利用|セキュリティ|予定|振替不能|残高アラート|キャンペーン|失敗|取消|キャンセル|手続き中|otp|passcode|password|verification",Pattern.CASE_INSENSITIVE);
    // Only self-contained headings/sentences; unrelated prose with an amount or
    // a bank name never becomes a recognized bank transaction.
    private static final String PREFIX="(?:(?:りそな銀行|りそなグループ|ゆうちょ銀行|ゆうちょ通帳アプリ)\\s*)?";
    private static final Pattern IN=Pattern.compile("^"+PREFIX+"(?:ご?入金(?:がありました|されました|のお知らせ|通知|完了)|ことら送金メッセージ付きの入金がありました)[。！! ]*$");
    private static final Pattern OUT=Pattern.compile("^"+PREFIX+"(?:ご?出金(?:がありました|されました|のお知らせ|通知|完了)|お引落し(?:がありました|のお知らせ))[。！! ]*$");
    private static final Pattern BOTH=Pattern.compile("^"+PREFIX+"(?:入出金(?:のお知らせ|通知|がありました)|口座の入出金のお知らせ)[。！! ]*$");
    private static final Pattern IN_LABEL=Pattern.compile("^入金(?:金額|額)\\s*[:：].*$");
    private static final Pattern OUT_LABEL=Pattern.compile("^(?:出金|引落(?:し)?)(?:金額|額)\\s*[:：].*$");
    private static final Pattern DATE=Pattern.compile("(?m)^\\s*(?:取引日|入金日|出金日|取引日時)\\s*[:：]\\s*(20[0-9]{2})(?:年|[-/])([0-9]{1,2})(?:月|[-/])([0-9]{1,2})日?(?:[ \\t]+[0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?)?[ \\t]*$");
    static final class Result {
        final String event,date;final Long amount;
        Result(String event,Long amount,String date){this.event=event;this.amount=amount;this.date=date;}
    }
    private static String normal(String v){return Normalizer.normalize(v==null?"":v,Normalizer.Form.NFKC).replace("\r\n","\n").replace('\r','\n');}
    static Result parse(String pkg,String title,String body){
        if(!supported(pkg)||title!=null&&title.length()>12000||body!=null&&body.length()>12000)return null;
        String text=normal(title)+"\n"+normal(body);
        if(BLOCK.matcher(text).find())return null;
        if(RESONA.equals(pkg)&&(text.contains("ゆうちょ銀行")||text.contains("ゆうちょ通帳アプリ"))||
           YUCHO.equals(pkg)&&(text.contains("りそな銀行")||text.contains("りそなグループ")))return null;
        boolean in=false,out=false,generic=false;
        for(String line:text.split("\n")){
            String v=line.trim();
            in|=IN.matcher(v).matches();out|=OUT.matcher(v).matches();generic|=BOTH.matcher(v).matches();
        }
        if(!in&&!out&&!generic)return null;
        // A recognized generic bank heading may explicitly name the direction
        // on a separate amount label. Never derive direction from the balance,
        // a bare amount, or the sign of a balance. Opposite labels are held.
        if(generic&&!in&&!out){
            for(String line:text.split("\n")){
                String v=line.trim();
                in|=IN_LABEL.matcher(v).matches();out|=OUT_LABEL.matcher(v).matches();
            }
        }
        String event=in==out?"要確認":in?"入金":"出金";
        if(in&&out)return new Result("要確認",null,null);
        Long amount=null;String date=null;
        // Without a direction, neither an amount nor a date can be a movement.
        if(!"要確認".equals(event)){
            String label="入金".equals(event)?"入金(?:金額|額)":"出金(?:金額|額)|引落(?:し)?(?:金額|額)";
            Pattern value=Pattern.compile("(?m)^\\s*(?:"+label+")\\s*[:：]\\s*(?:¥[ \\t]*([0-9,]+)|([0-9,]+)[ \\t]*円)[ \\t]*$");
            Pattern anyAmount=Pattern.compile("^(?:入金|出金|引落(?:し)?)(?:金額|額)\\s*[:：].*$");
            Pattern anyDate=Pattern.compile("^(?:取引日|入金日|出金日|取引日時)\\s*[:：].*$");
            Set<Long> vals=new LinkedHashSet<>();Set<String> dates=new LinkedHashSet<>();
            boolean badAmount=false,badDate=false;
            for(String line:text.split("\n")){
                String v=line.trim();
                if(anyAmount.matcher(v).matches()){
                    Matcher m=value.matcher(v);
                    if(!m.matches()){badAmount=true;}
                    else{
                        long n=LedgerNative.parseAmount(m.group(1)!=null?m.group(1):m.group(2));
                        if(n<=0)badAmount=true;else vals.add(n);
                    }
                }
                if(anyDate.matcher(v).matches()){
                    Matcher d=DATE.matcher(v);
                    if(!d.matches()||"入金".equals(event)&&v.startsWith("出金日")||"出金".equals(event)&&v.startsWith("入金日")){badDate=true;}
                    else try{dates.add(LocalDate.of(Integer.parseInt(d.group(1)),Integer.parseInt(d.group(2)),Integer.parseInt(d.group(3))).toString());}
                    catch(RuntimeException invalid){badDate=true;}
                }
            }
            if(!badAmount&&vals.size()==1)amount=vals.iterator().next();
            if(!badDate&&dates.size()==1)date=dates.iterator().next();
        }
        return new Result(event,amount,date);
    }
    private BankNotice(){}
}
