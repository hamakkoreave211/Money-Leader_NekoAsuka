package jp.neko.moneyocr;

/** Pure acceptance policy: do not replace verified data with stale/conflicting probes. */
final class ChatSyncPolicy {
    static final long DAY_MILLIS=24L*60*60*1000;
    static boolean code(String value){return value!=null&&value.matches("[a-f0-9]{32}");}
    static String compare(int oldRevision,String oldCode,int nextRevision,String nextCode){
        if(nextRevision<1||!code(nextCode)||oldRevision<0||(oldRevision>0&&!code(oldCode)))return "invalid";
        if(nextRevision<oldRevision)return "stale";
        if(nextRevision==oldRevision)return nextCode.equals(oldCode)?"unchanged":"conflict";
        return "updated";
    }
    static boolean retry(String result){return "read_error".equals(result);}
    static boolean accepted(String result){return "updated".equals(result)||"unchanged".equals(result);}
}
