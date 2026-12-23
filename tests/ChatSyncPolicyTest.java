package jp.neko.moneyocr;
public final class ChatSyncPolicyTest {
    private static void assertEq(String actual,String expected){if(!expected.equals(actual))throw new AssertionError(actual+" != "+expected);}
    public static void main(String[] args){
        String a="a".repeat(32),b="b".repeat(32);
        assertEq(ChatSyncPolicy.compare(0,"",1,a),"updated");
        assertEq(ChatSyncPolicy.compare(3,a,4,b),"updated");
        assertEq(ChatSyncPolicy.compare(3,a,3,a),"unchanged");
        assertEq(ChatSyncPolicy.compare(3,a,2,a),"stale");
        assertEq(ChatSyncPolicy.compare(3,a,3,b),"conflict");
        assertEq(ChatSyncPolicy.compare(3,a,4,"bad"),"invalid");
        assertEq(ChatSyncPolicy.compare(0,"",0,a),"invalid");
        if(ChatSyncPolicy.accepted("stale")||ChatSyncPolicy.accepted("conflict")||ChatSyncPolicy.accepted("invalid"))throw new AssertionError("unsafe accept");
        if(!ChatSyncPolicy.retry("read_error")||ChatSyncPolicy.retry("invalid")||ChatSyncPolicy.retry("stale")||ChatSyncPolicy.retry("conflict"))throw new AssertionError("retry");
        if(ChatSyncPolicy.DAY_MILLIS!=86400000L)throw new AssertionError("daily");
        System.out.println("PASS: monotonic revision, exact replay, stale/conflicting rejection, invalid format, daily interval");
    }
}
