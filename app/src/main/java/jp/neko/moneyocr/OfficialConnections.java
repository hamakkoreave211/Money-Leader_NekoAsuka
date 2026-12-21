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
        add(s,"merpay","メルペイ","電子決済","app","https://help.jp.mercari.com/guide/articles/746/","com.kouzoh.mercari",WAIT);
        add(s,"gmail","Gmail","領収メール","app","https://mail.google.com/","com.google.android.gm","Gmail API：取引メール（専用連携欄で許可）");
        add(s,"yahoomail","Yahoo!メール","領収メール","app","https://mail.yahoo.co.jp/","jp.co.yahoo.android.ymail","取引通知のみ・Yahoo!メールAPI未接続");
        SITES=Collections.unmodifiableList(s);
    }
    private static void add(List<Site>s,String id,String name,String kind,String mode,String url,String pkg,String api){
        for(Site e:s)if(e.id.equals(id))throw new IllegalArgumentException("duplicate id");
        s.add(new Site(id,name,kind,mode,url,pkg,api));
    }
    static Site find(String id){for(Site s:SITES)if(s.id.equals(id))return s;return null;}
    static boolean openable(Site s){return s!=null&&!"none".equals(s.mode)&&!s.url.isEmpty();}
}
