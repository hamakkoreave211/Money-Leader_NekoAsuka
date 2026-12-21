package jp.neko.moneyocr;
import java.util.HashSet;
import java.net.URI;
public final class OfficialConnectionsTest {
    static void require(boolean condition){if(!condition)throw new AssertionError();}
    public static void main(String[] args){
        HashSet<String> ids=new HashSet<>();
        int count=0;
        for(OfficialConnections.Site s:OfficialConnections.SITES){
            require(ids.add(s.id));require(OfficialConnections.find(s.id)==s);
            if(OfficialConnections.openable(s)){
                count++;URI u=URI.create(s.url);
                require("https".equals(u.getScheme())&&u.getHost()!=null&&u.getUserInfo()==null);
            }
        }
        require(ids.equals(new HashSet<>(java.util.Arrays.asList("resona","yucho","paypay","merpay","gmail","yahoomail")))&&count==6);
        require(OfficialConnections.find("resona").url.startsWith("https://ib.resonabank.co.jp/"));
        require(OfficialConnections.find("yucho").url.startsWith("https://direct3.jp-bank.japanpost.jp/"));
        require(!OfficialConnections.openable(OfficialConnections.find("https://arbitrary.invalid")));
        require(!OfficialConnections.openable(OfficialConnections.find("tagarts")));
        require(AutoSyncPolicy.authorizedApiCount()==0&&AutoSyncPolicy.DEFAULT_MINUTES==60);
        for(int n:new int[]{15,30,60,1440}){
            require(AutoSyncPolicy.interval(""+n)==n&&AutoSyncPolicy.millis(n)==60000L*n);
            require(AutoSyncPolicy.schedule(n,true)&&!AutoSyncPolicy.schedule(n,false));
        }
        require(!AutoSyncPolicy.schedule(0,true)&&!AutoSyncPolicy.schedule(-1,true)&&!AutoSyncPolicy.valid(1));
        for(String bad:new String[]{"", "1","-1","060","60.0","60 "}) {
            try{AutoSyncPolicy.interval(bad);throw new AssertionError();}catch(IllegalArgumentException expected){}
        }
        require(AutoSyncPolicy.due(60000,0,false)&&!AutoSyncPolicy.due(99999,40000,false));
        require(AutoSyncPolicy.due(100000,40000,false)&&AutoSyncPolicy.due(10000,40000,false));
        System.out.println("PASS: six priority official entries, six routes, strict IDs, zero authorized API, consent-aware intervals and throttle");
    }
}
