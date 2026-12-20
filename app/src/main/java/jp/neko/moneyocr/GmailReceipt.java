package jp.neko.moneyocr;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Restrict the first actual API adapter to Amazon transactional mail, never financial proof. */
final class GmailReceipt {
    static final String QUERY="from:(amazon.co.jp) {subject:注文 subject:領収書 subject:返金} -in:spam -in:trash";
    private static final Pattern ADDRESS=Pattern.compile("^(?:[^<>]*<)?([A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[A-Za-z0-9-]+\\.)+[A-Za-z0-9-]+)>?$");
    private static final Pattern SUBJECT=Pattern.compile("注文|領収書|返金");
    private static final Pattern REJECT=Pattern.compile("認証|確認コード|承認コード|ワンタイム|ログイン|パスワード|セキュリティ|不正利用|本人確認|暗証|クーポン|キャンペーン|広告|セール|おすすめ|発送|配送|配達|verification|password|passcode|security|otp",Pattern.CASE_INSENSITIVE);
    static ReceiptCandidate parse(String from,String subject,String snippet){
        if(from==null||subject==null||from.length()>500||subject.length()>500||snippet==null||snippet.length()>4000)return null;
        Matcher m=ADDRESS.matcher(from.trim());if(!m.matches())return null;
        String address=m.group(1).toLowerCase(Locale.ROOT);
        if(!address.endsWith("@amazon.co.jp")&&!address.endsWith(".amazon.co.jp"))return null;
        if(!SUBJECT.matcher(subject).find()||REJECT.matcher(subject).find()||REJECT.matcher(snippet).find())return null;
        ReceiptCandidate c=ReceiptCandidate.fromNotification("com.google.android.gm","Amazon "+subject,snippet);
        if(c==null||!"Amazon".equals(c.service)||c.transactionHash!=null||!java.util.Arrays.asList("注文","支払い","返金").contains(c.event))return null;
        return c;
    }
}
