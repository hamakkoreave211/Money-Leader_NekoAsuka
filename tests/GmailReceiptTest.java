package jp.neko.moneyocr;
public final class GmailReceiptTest {
    public static void main(String[] args){
        ReceiptCandidate a=GmailReceipt.parse("Amazon.co.jp <order-confirm@amazon.co.jp>","ご注文の確認","注文番号：123-1234567-1234567\n注文合計：1,234円");
        if(a==null||!"注文".equals(a.event)||a.transactionHash!=null||a.amount!=1234L||!"123-1234567-1234567".equals(a.orderId))throw new AssertionError("order");
        for(String s:new String[]{"Amazon <fake@amazon.co.jp.evil.example>","Amazon <fake@evil.example>","amazon.co.jp <fake@evil.example>"})
            if(GmailReceipt.parse(s,"ご注文の確認","注文合計：1,234円")!=null)throw new AssertionError("sender");
        for(String s:new String[]{"ご注文の確認コード","ご注文の発送通知","ご注文のキャンペーン"})
            if(GmailReceipt.parse("order@amazon.co.jp",s,"注文合計：1,234円")!=null)throw new AssertionError("excluded subject");
        if(GmailReceipt.parse("order@amazon.co.jp","ご注文の確認","ログインコード 123456")!=null)throw new AssertionError("excluded content");
        System.out.println("PASS: Gmail transactional allowlist, reference only, excluded unrelated/authentication mail");
    }
}
