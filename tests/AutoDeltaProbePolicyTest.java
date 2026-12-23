package jp.neko.moneyocr;
public final class AutoDeltaProbePolicyTest {
    private static void eq(String actual,String expected){if(!expected.equals(actual))throw new AssertionError(actual+" != "+expected);}
    public static void main(String[] args){
        String a="a".repeat(64), b="b".repeat(64);
        eq(AutoDeltaProbePolicy.compare(-1,"",0,a),"connection_seed");
        eq(AutoDeltaProbePolicy.compare(-1,"",1,a),"new_candidate");
        eq(AutoDeltaProbePolicy.compare(0,a,1,b),"new_candidate");
        eq(AutoDeltaProbePolicy.compare(4,a,4,a),"same_candidate");
        eq(AutoDeltaProbePolicy.compare(4,a,4,b),"changed_candidate");
        eq(AutoDeltaProbePolicy.compare(4,a,3,b),"older_candidate");
        eq(AutoDeltaProbePolicy.compare(4,a,0,b),"older_candidate");
        eq(AutoDeltaProbePolicy.compare(-1,"",-1,a),"invalid");
        eq(AutoDeltaProbePolicy.compare(3,"bad",4,a),"invalid");
        eq(AutoDeltaProbePolicy.compare(3,a,4,"bad"),"invalid");
        if(!AutoDeltaProbePolicy.advance("new_candidate")||!AutoDeltaProbePolicy.advance("connection_seed")||AutoDeltaProbePolicy.advance("older_candidate")||AutoDeltaProbePolicy.advance("changed_candidate"))throw new AssertionError("observation high-water");
        if(!AutoDeltaProbePolicy.retry("read_error")||AutoDeltaProbePolicy.retry("invalid")||AutoDeltaProbePolicy.retry("changed_candidate"))throw new AssertionError("retry");
        if(AutoDeltaProbePolicy.INTERVAL_MILLIS!=3600000L)throw new AssertionError("interval");
        System.out.println("PASS: seed, new/same/changed/older header, invalid, high-water, retry, hourly interval");
    }
}
