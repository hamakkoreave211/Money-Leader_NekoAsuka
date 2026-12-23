package jp.neko.moneyocr;

/** Header observation only; never authorizes financial posting. */
final class AutoDeltaProbePolicy {
    static final long INTERVAL_MILLIS=60L*60*1000;
    static boolean fingerprint(String value){return value!=null&&value.matches("[a-f0-9]{64}");}
    static String compare(int previous,String previousFingerprint,int revision,String fingerprint){
        if(previous< -1||revision<0||!fingerprint(fingerprint)||(previous>=0&&!fingerprint(previousFingerprint)))return "invalid";
        if(revision<previous)return "older_candidate";
        if(revision==previous)return fingerprint.equals(previousFingerprint)?"same_candidate":"changed_candidate";
        return revision==0?"connection_seed":"new_candidate";
    }
    static boolean advance(String result){return "connection_seed".equals(result)||"new_candidate".equals(result);}
    static boolean retry(String result){return "read_error".equals(result);}
    private AutoDeltaProbePolicy(){}
}
