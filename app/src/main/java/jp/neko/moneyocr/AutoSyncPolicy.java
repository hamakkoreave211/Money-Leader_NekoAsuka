package jp.neko.moneyocr;

/** Pure scheduling policy, no authenticated connector is enabled in this release. */
final class AutoSyncPolicy {
    static final int DEFAULT_MINUTES=60;
    static final int[] INTERVALS={0,15,30,60,1440};
    static boolean valid(int n){for(int v:INTERVALS)if(n==v)return true;return false;}
    static int interval(String raw){for(int v:INTERVALS)if(Integer.toString(v).equals(raw))return v;throw new IllegalArgumentException("interval");}
    static boolean schedule(int minutes,boolean consent){return valid(minutes)&&minutes>0&&consent;}
    static long millis(int minutes){if(!valid(minutes)||minutes==0)throw new IllegalArgumentException("interval");return minutes*60_000L;}
    static boolean due(long now,long last,boolean force){return force||last<=0||now<last||now-last>=60_000L;}
    // Fail closed until a provider supplies an explicitly authorized read-only connector.
    static int authorizedApiCount(){return 0;}
}
