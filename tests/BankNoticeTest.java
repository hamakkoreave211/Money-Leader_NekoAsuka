package jp.neko.moneyocr;
public final class BankNoticeTest {
    private static int count;
    private static void check(boolean b,String name){count++;if(!b)throw new AssertionError(name);}
    public static void main(String[] args){
        String r=BankNotice.RESONA,y=BankNotice.YUCHO;
        ReceiptCandidate c=ReceiptCandidate.fromDeviceNotification(r,"入金のお知らせ","入金額：￥１，２３４\n取引日：2026年12月20日\n口座番号：123456789",false);
        check(c!=null&&"りそなグループ".equals(c.service)&&"入金".equals(c.event)&&Long.valueOf(1234).equals(c.amount)&&"2026-12-20".equals(c.detailDate),"labelled credit");
        check(c.transactionHash==null&&c.referenceHash==null&&c.productName==null&&c.detailMerchant==null,"reference only");
        c=ReceiptCandidate.fromDeviceNotification(y,"ゆうちょ銀行","ことら送金メッセージ付きの入金がありました。",false);
        check(c==null&&!ReceiptCandidate.eligibleSource(y,true),"archived bank is disabled even with all-app access");
        c=ReceiptCandidate.fromNotification(y,"ゆうちょ銀行","ことら送金メッセージ付きの入金がありました。");
        check(c!=null&&"ゆうちょ銀行".equals(c.service)&&"入金".equals(c.event)&&c.amount==null&&c.detailDate==null,"historical parser remains usable");
        check("出金".equals(BankNotice.parse(r,"出金のお知らせ","出金額:500円").event),"debit");
        check(BankNotice.parse(r,"入出金のお知らせ","残高:1000円").amount==null,"neutral alert");
        check(BankNotice.parse(r,"入金のお知らせ","入金額:500円\n入金額:700円").amount==null,"ambiguous amounts");
        check(BankNotice.parse(r,"入金のお知らせ","入金額:500円\n入金額:1,2円").amount==null,"malformed amount");
        check(BankNotice.parse(r,"入金のお知らせ","入金額:500円\n出金額:500円").amount==null,"mixed directions");
        check(BankNotice.parse(r,"入金のお知らせ","残高:500円").amount==null,"balance is not amount");
        check(BankNotice.parse(r,"出金のお知らせ","出金額:500円\n取引日:2026/2/30").date==null,"calendar validity");
        check(BankNotice.parse(r,"出金のお知らせ","取引日:2026/12/20\n出金日:2026/12/21").date==null,"conflicting dates");
        check(BankNotice.parse(r,"入金のお知らせ","ワンタイムパスワード:123456")==null,"private security");
        check(BankNotice.parse(r,"入金のお知らせ","入金予定:500円")==null,"not completed");
        check(BankNotice.parse(y,"ゆうちょ銀行からのお知らせ","キャンペーン:500円")==null,"unrelated");
        check(BankNotice.parse("example.bank.fake","出金のお知らせ","出金額:500円")==null,"unregistered package");
        check(BankNotice.parse(y,"りそな銀行 入金のお知らせ","入金額:500円")==null,"brand mismatch");
        BankNotice.Result genericIn=BankNotice.parse(r,"入出金のお知らせ","入金額:1,500円\n取引日:2026/12/20\n残高:90,000円");
        check("入金".equals(genericIn.event)&&Long.valueOf(1500).equals(genericIn.amount)&&"2026-12-20".equals(genericIn.date),"generic headline with explicit credit label");
        BankNotice.Result genericOut=BankNotice.parse(y,"入出金通知","引落し金額:￥500\n出金日:2026/12/20");
        check("出金".equals(genericOut.event)&&Long.valueOf(500).equals(genericOut.amount),"generic headline with explicit debit label");
        BankNotice.Result mixed=BankNotice.parse(r,"入出金のお知らせ","入金額:500円\n出金額:500円");
        check("要確認".equals(mixed.event)&&mixed.amount==null&&mixed.date==null,"generic headline, contradictory directions");
        BankNotice.Result bare=BankNotice.parse(y,"入出金通知","金額:500円\n残高:1000円");
        check("要確認".equals(bare.event)&&bare.amount==null,"bare amount does not establish direction");
        check(BankNotice.parse(r,"入出金のお知らせ","入金額:1,2円").amount==null,"generic malformed amount held");
        check(BankNotice.parse(r,"入出金のお知らせ","入金額:500円\n確認コード:1234")==null,"generic private security excluded");
        System.out.println("BankNoticeTest: "+count+" passed");
    }
}
