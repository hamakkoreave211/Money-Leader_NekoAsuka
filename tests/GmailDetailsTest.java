package jp.neko.moneyocr;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Objects;
public final class GmailDetailsTest {
    static void require(boolean test,String desc){if(!test)throw new AssertionError(desc);}
    public static void main(String[] args){
        String body="注文番号：123-1234567-1234567\n注文日：2026年12月17日\n商品名：参考書\n店舗名：Amazon\n小計：1,000円\n送料：300円\n注文合計：1,300円";
        ReceiptCandidate brief=GmailReceipt.parse("order@amazon.co.jp","ご注文の確認","注文を承りました");
        require(brief!=null&&brief.amount==null&&GmailReceipt.needsBody(brief),"eligible known mail");
        ReceiptCandidate a=GmailReceipt.withBody(brief,body);
        require(a!=null&&a.amount==1300L&&"2026-12-17".equals(a.detailDate)&&"注文日".equals(a.dateBasis)&&"参考書".equals(a.productName)&&"Amazon".equals(a.detailMerchant)&&"123-1234567-1234567".equals(a.orderId)&&a.gmailReceiptHash!=null&&a.transactionHash==null,"exact detailed order");
        require(!GmailReceipt.needsBody(a),"avoid second read for complete candidate");
        ReceiptCandidate pay=GmailReceipt.parse("googleplay-noreply@google.com","Google Play のご注文の領収書","ご購入ありがとうございます");
        ReceiptCandidate g=GmailReceipt.withBody(pay,"注文番号: GPA.1234-5678-9012-34567\n取引日: December 17, 2026\n商品名: オンライン教材\nTotal: JPY 2,345\n税額: 165円");
        require(g.amount==2345L&&"2026-12-17".equals(g.detailDate)&&"オンライン教材".equals(g.productName)&&g.gmailReceiptHash!=null&&g.transactionHash==null,"Google Play receipt");
        require(GmailReceipt.withBody(brief,"注文合計：1,300円\n注文合計：1,400円").amount==null,"conflicting totals not guessed");
        require(GmailReceipt.withBody(brief,"送料：500円\nポイント：300円\n税額：50円").amount==null,"no subtotal misclassification");
        require(GmailReceipt.withBody(brief,"注文合計：1,300円\n注文合計：¥1,300").amount==1300L,"consistent repeated labels accepted");
        ReceiptCandidate conflict=GmailReceipt.parse("order@amazon.co.jp","ご注文の確認","注文合計：1,200円");
        require(GmailReceipt.withBody(conflict,body).amount==null,"contradicting preview and body");
        require(GmailReceipt.withBody(brief,"注文をキャンセルしました")==null,"cancelled full message");
        require(GmailReceipt.withBody(brief,"注文日：2026年2月30日").detailDate==null,"impossible date");
        require(GmailReceipt.withBody(brief,"商品名：https://example.com/secret\n店舗名：foo@example.com").productName==null&&GmailReceipt.withBody(brief,"店舗名：〒123-4567").detailMerchant==null,"personal data exclusion");
        String html="<html><head><style>注文合計：999円</style></head><body><table><tr><td>注文合計</td><td>&yen;1,300</td></tr><tr><td>商品名</td><td>参考書</td></tr></table><script>注文合計：300円</script></body></html>";
        byte[] bytes=html.getBytes(StandardCharsets.UTF_8);
        String encoded=Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        String text=GmailBodyText.decode(encoded,bytes.length,"text/html; charset=UTF-8",true);
        require(text!=null&&GmailReceipt.withBody(brief,text).amount==1300L&&"参考書".equals(GmailReceipt.withBody(brief,text).productName),"HTML table, entity and inactive content");
        require(GmailBodyText.decode(encoded,bytes.length+1,"text/html",true)==null&&GmailBodyText.decode("bad!",4,"text/plain",false)==null&&GmailBodyText.decode(encoded,bytes.length,"text/html; charset=unknown",true)==null,"bounded strict decoding");
        ReceiptCandidate bill=GmailReceipt.parse("noreply@paidy.com","ご請求額のお知らせ","通知");
        ReceiptCandidate b=GmailReceipt.withBody(bill,"ご請求額：3,900円\n請求日：2026/12/17\n支払期限：2026/12/31");
        require(b.amount==3900L&&"請求日".equals(b.dateBasis)&&"2026-12-17".equals(b.detailDate),"bill date not deadline");
        ReceiptCandidate generic=GmailReceipt.parse("store@shop.example","注文確認","注文合計：2,000円");
        require(generic==null&&!GmailReceipt.needsBody(generic),"unknown sender no body");
        require(GmailReceipt.parse("store@shop.example","支払い完了","支払い金額：2,000円")==null,"unregistered payment service not added");
        require(ReceiptCandidate.activeSource("jp.co.westjr.android.icocaapp")&&ReceiptCandidate.activeSource("jp.co.yahoo.android.yshopping")&&ReceiptCandidate.activeSource("jp.co.yahoo.android.ymail")&&ReceiptCandidate.activeSource("jp.ne.paypay.android.app")&&!ReceiptCandidate.activeMailService("ICOCA"),"separate notification and Gmail source guards");
        ReceiptCandidate renew=GmailReceipt.parse("Google Play googleplay-noreply@google.com","「架空教材社」の定期購入を更新しました","定期購入を管理");
        ReceiptCandidate full=GmailReceipt.withBody(renew,"注文番号: GPA.1111-2222-3333-44444\n注文日: 2026/01/08 09:10:00 JST\n商品名: 架空教材\n合計: ￥800 (消費税 ￥72 込み)");
        require(full.amount==800L&&"2026-01-08".equals(full.detailDate)&&"注文日".equals(full.dateBasis)&&full.gmailReceiptHash!=null&&full.transactionHash==null,"provider total/tax and order date");
        require(GmailReceipt.withBody(renew,"合計: ￥800\n合計: ￥900").amount==null,"different totals rejected");
        require(GmailReceipt.withBody(renew,"消費税: ￥72\n小計: ￥800").amount==null,"no inferred total");
        // Synthetic recurring receipt: exact total, tax is not another payment.
        ReceiptCandidate monthly=GmailReceipt.parse("Google Play <googleplay-noreply@google.com>","Google Play のご注文明細（ご注文: 2026/11/11）","Google Play ありがとうございました 注文番号: GPA.1111-2222-3333-44444..0 注文日: 2026/11/11 09:30:00 JST アイテム 価格 試験購読 ￥1,800 合計: ￥1,800/月 （消費税 ￥164 込み） お支払い方法: Google Play における残高");
        require(monthly!=null&&monthly.amount==1800L&&"2026-11-11".equals(monthly.detailDate)&&monthly.gmailReceiptHash!=null&&monthly.transactionHash==null,"monthly receipt metadata");
        ReceiptCandidate monthlyFull=GmailReceipt.withBody(monthly,"注文番号: GPA.1111-2222-3333-44444..0\n注文日: 2026/11/11 09:30:00 JST\n合計: ￥1,800/月 (消費税 ￥164 込み)");
        require(monthlyFull.amount==1800L&&monthlyFull.gmailReceiptHash.equals(monthly.gmailReceiptHash),"monthly receipt body agrees");
        require(GmailReceipt.withBody(renew,"合計:\n￥2,000 / 年\n消費税: ￥182").amount==2000L,"yearly separate total");
        require(GmailReceipt.withBody(renew,"合計: ￥800/月\n合計: ￥900/月").amount==null,"recurring conflicting totals rejected");
        require(GmailReceipt.withBody(renew,"合計: ￥800/任意").amount==null,"unknown recurring suffix rejected");
        ReceiptCandidate order=GmailReceipt.parse("noreply@uber.com","土曜日 午前の Uber Eats のご注文","領収書をお受け取りください");
        require(GmailReceipt.withBody(order,"合計\n￥1,400\n店舗名：架空食堂").amount==1400L,"Uber separate total cell");
        System.out.println("PASS: transaction-only Gmail body, labelled amount/date/item/store/ID, conflicts, charset/HTML, privacy and priority sources");
    }
}
