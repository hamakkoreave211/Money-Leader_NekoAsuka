package jp.neko.moneyocr;

import java.security.MessageDigest;

/** Pure policy: only the last verified bytes or an explicitly journaled write may be replaced. */
final class AutoBackupPolicy {
    private AutoBackupPolicy(){}
    static boolean hash(String v){return v!=null&&v.matches("[a-f0-9]{64}");}
    static String digest(byte[] data)throws Exception{
        byte[] hash=MessageDigest.getInstance("SHA-256").digest(data);
        StringBuilder s=new StringBuilder(64);
        for(byte b:hash){int n=b&255;s.append("0123456789abcdef".charAt(n>>>4)).append("0123456789abcdef".charAt(n&15));}
        return s.toString();
    }
    enum Decision { CONFLICT, VERIFIED, WRITE }
    static Decision decide(String remote,String confirmed,String pending,String next){
        if(!hash(remote)||!hash(confirmed)||!hash(next)||pending==null||(!pending.isEmpty()&&!hash(pending)))
            return Decision.CONFLICT;
        if(!remote.equals(confirmed)&&!remote.equals(pending))return Decision.CONFLICT;
        return remote.equals(next)?Decision.VERIFIED:Decision.WRITE;
    }
}
