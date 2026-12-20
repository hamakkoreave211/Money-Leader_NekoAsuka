package jp.neko.moneyocr;

import java.net.URI;
import java.util.*;

/** Fixed, reviewed destinations. No credential, cookie, token, navigation or account data access. */
final class OfficialConnections {
    static final class Site {
        final String id,name,kind,mode,url,pkg,api;
        Site(String id,String name,String kind,String mode,String url,String pkg,String api){
            this.id=id;this.name=name;this.kind=kind;this.mode=mode;this.url=url;this.pkg=pkg;this.api=api;
            if(!id.matches("[a-z0-9]{1,32}"))throw new IllegalArgumentException("id");
            if(!url.isEmpty()){
                URI u=URI.create(url);
                if(!"https".equals(u.getScheme())||u.getHost()==null||u.getUserInfo()!=null||u.getFragment()!=null)throw new IllegalArgumentException("unsafe URL");
            }
        }
    }
    static final String WAIT="公式API未接続";
    static final List<Site> SITES;
    static {
        List<Site> s=new ArrayList<>();
        add(s,"resona","りそな銀行","銀行","web","https://ib.resonabank.co.jp/web/0102/0102_010_00","","参照API利用条件・承認の確認待ち");
        add(s,"yucho","ゆうちょ銀行","銀行","web","https://direct3.jp-bank.japanpost.jp/tp1web/sp/U010101SCK.do","","参照API利用条件・承認の確認待ち");
        add(s,"paypay","PayPay","電子決済","app","https://paypay.ne.jp/help/c0141/","jp.ne.paypay.android.app",WAIT);
        add(s,"paidy","Paidy","電子決済","web","https://my.paidy.com/","",WAIT);
        add(s,"googleplay","Google Play","電子決済","web","https://payments.google.com/","",WAIT);
        add(s,"merpay","メルペイ","電子決済","app","https://help.jp.mercari.com/guide/articles/746/","com.kouzoh.mercari",WAIT);
        add(s,"rakuten","楽天ペイ","電子決済","app","https://appuser-help.pay.rakuten.net/--63182240422f1d001d9b8241","jp.co.rakuten.pay",WAIT);
        add(s,"dpay","d払い","電子決済","app","https://service.smt.docomo.ne.jp/keitai_payment/term/check.html","com.nttdocomo.keitai.payment",WAIT);
        add(s,"au","au PAY","電子決済","guide","https://aupay.auone.jp/","",WAIT);
        add(s,"suica","Suica","電子決済","guide","https://www.jreast.co.jp/mobilesuica/","",WAIT);
        add(s,"icoca","ICOCA","電子決済","app","https://www.jr-odekake.net/icoca/mobileicoca/use/","jp.co.westjr.android.icocaapp",WAIT);
        add(s,"pasmo","PASMO","電子決済","guide","https://www.pasmo.co.jp/mobile-and/","",WAIT);
        add(s,"waon","WAON","電子決済","guide","https://www.waon.net/site/mobile/","",WAIT);
        add(s,"nanaco","nanaco","電子決済","guide","https://www.nanaco-net.jp/","",WAIT);
        add(s,"edy","楽天Edy","電子決済","guide","https://edy.rakuten.co.jp/howto/card/edy_rpointcard/history/","",WAIT);
        add(s,"famipay","FamiPay","電子決済","guide","https://www.inq.family.co.jp/familymart/QA_Customer/web/knowledge15357.html","",WAIT);
        add(s,"quicpay","QUICPay","電子決済","guide","https://www.quicpay.jp/support/faq/","","カード発行会社の明細で確認");
        add(s,"id","iD","電子決済","guide","https://id-credit.com/contact.html","","カード発行会社の明細で確認");
        add(s,"other","その他電子決済","電子決済","none","","","連携先の特定が必要");
        add(s,"amazon","Amazon","購入サイト","web","https://www.amazon.co.jp/gp/css/order-history","",WAIT);
        add(s,"ubereats","Uber Eats","購入サイト","app","https://help.uber.com/ja-JP/ubereats/stores/article/%E9%A0%98%E5%8F%8E%E6%9B%B8%E3%81%A8%E6%B3%A8%E6%96%87%E5%B1%A5%E6%AD%B4%E3%82%92%E7%A2%BA%E8%AA%8D%E3%81%99%E3%82%8B%E3%81%AB%E3%81%AF%E3%81%A9%E3%81%86%E3%81%99%E3%82%8C%E3%81%B0%E3%82%88%E3%81%84%E3%81%A7%E3%81%99%E3%81%8B%E3%80%82?nodeId=047bb2c1-5c7d-4ca2-a45d-01478826958b","com.ubercab.eats",WAIT);
        add(s,"mercari","メルカリ","購入サイト","web","https://jp.mercari.com/","",WAIT);
        add(s,"kato","ホビーセンターカトー（オンライン）","購入サイト","web","https://www.e-katomodels2.com/shop/customer/menu.aspx","",WAIT);
        add(s,"katores","KATO 新製品・パーツ予約","購入サイト","web","https://ec-katomodels.com/","",WAIT);
        add(s,"monotaro","モノタロウ","購入サイト","web","https://www.monotaro.com/login","",WAIT);
        add(s,"yahoo","Yahoo!ショッピング","購入サイト","web","https://shopping.yahoo.co.jp/","",WAIT);
        add(s,"yahooflea","Yahoo!フリマ","購入サイト","web","https://paypayfleamarket.yahoo.co.jp/","",WAIT);
        add(s,"seveneleven","セブンイレブン","購入サイト","guide","https://www.sej.co.jp/products/app/faq/","",WAIT);
        add(s,"mcdonalds","マクドナルド","購入サイト","guide","https://www.mcdonalds.co.jp/shop/mobile/","",WAIT);
        add(s,"abcmart","ABC-MART","購入サイト","web","https://www.abc-mart.net/shop/","",WAIT);
        add(s,"kfc","ケンタッキーフライドチキン","購入サイト","web","https://www.kfc.co.jp/netorder","",WAIT);
        add(s,"evangelion","EVANGELION STORE","購入サイト","web","https://www.evastore.jp/","",WAIT);
        add(s,"bookoff","ブックオフ","購入サイト","web","https://shopping.bookoff.co.jp/","",WAIT);
        add(s,"surugaya","駿河屋","購入サイト","web","https://www.suruga-ya.jp/","",WAIT);
        add(s,"tagarts","タグアーツ","購入サイト","none","","","正確な公式ログイン先を確認中");
        add(s,"tohoseiko","東豊精工","購入サイト","web","https://shopping.yahoo.co.jp/","","Yahoo!ショッピングの注文履歴で確認");
        add(s,"joshin","Joshin web","購入サイト","web","https://joshinweb.jp/root/login/","",WAIT);
        add(s,"gmail","Gmail","領収メール","app","https://mail.google.com/","com.google.android.gm","Gmail API：Amazon注文・領収メール（専用連携欄で初回許可）");
        add(s,"yahoomail","Yahoo!メール","領収メール","app","https://mail.yahoo.co.jp/","jp.co.yahoo.android.ymail",WAIT);
        SITES=Collections.unmodifiableList(s);
    }
    private static void add(List<Site>s,String id,String name,String kind,String mode,String url,String pkg,String api){
        for(Site e:s)if(e.id.equals(id))throw new IllegalArgumentException("duplicate id");
        s.add(new Site(id,name,kind,mode,url,pkg,api));
    }
    static Site find(String id){for(Site s:SITES)if(s.id.equals(id))return s;return null;}
    static boolean openable(Site s){return s!=null&&!"none".equals(s.mode)&&!s.url.isEmpty();}
}
