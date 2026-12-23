package jp.neko.moneyocr;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.provider.DocumentsContract;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.math.BigDecimal;
import java.util.Iterator;
import java.util.Arrays;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

/** Explicitly-selected full backup only; never opens or writes the delta or probe URI.
 * The local WebView remains the authoritative ledger. This is foreground-only SAF I/O;
 * a readback proves provider bytes, not remote server synchronization. */
final class AutoBackupLink {
    private static final String NAME="Aurelia Ledger【全データバックアップ】.json";
    private static final int RW=Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    private static SharedPreferences prefs(Context c){return c.getSharedPreferences("ledger_auto_backup_v1",Context.MODE_PRIVATE);}
    static Uri selected(Context c){String s=prefs(c).getString("uri","");return s.isEmpty()?null:Uri.parse(s);}
    private static boolean hasRW(Context c,Uri uri){
        if(uri==null)return false;
        for(UriPermission p:c.getContentResolver().getPersistedUriPermissions())
            if(uri.equals(p.getUri())&&p.isReadPermission()&&p.isWritePermission())return true;
        return false;
    }
    private static void checkDocument(Context c,Uri uri)throws Exception{
        if(uri==null||!"content".equals(uri.getScheme())||!DocumentsContract.isDocumentUri(c,uri)
                ||uri.equals(ChatSyncLink.selected(c))||uri.equals(AutoDeltaLink.selected(c))||uri.equals(ItemEvidenceLink.selected(c)))
            throw new IllegalArgumentException("wrong file");
        String mime=c.getContentResolver().getType(uri);
        if(!"application/json".equals(mime)&&!"application/octet-stream".equals(mime)&&!"text/plain".equals(mime))
            throw new IllegalArgumentException("wrong type");
        try(Cursor cur=c.getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){
            if(cur==null||!cur.moveToFirst()||!NAME.equals(cur.getString(0)))throw new IllegalArgumentException("wrong name");
        }
    }
    private static byte[] read(Context c,Uri uri)throws Exception{
        try(InputStream in=c.getContentResolver().openInputStream(uri);ByteArrayOutputStream out=new ByteArrayOutputStream()){
            if(in==null)throw new IllegalArgumentException("missing");
            byte[] b=new byte[65536];int n;
            while((n=in.read(b))!=-1){
                if(n<=0||n>BackupIntegrity.MAX_BYTES-out.size())throw new IllegalArgumentException("size");
                out.write(b,0,n);
            }
            if(out.size()==0)throw new IllegalArgumentException("empty");
            return out.toByteArray();
        }
    }
    private static JSONObject json(byte[] b)throws Exception{
        if(b.length==0||b.length>BackupIntegrity.MAX_BYTES)throw new IllegalArgumentException("size");
        String s=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(b)).toString();
        if(s.startsWith("\uFEFF"))s=s.substring(1);
        JSONTokener parser=new JSONTokener(s);Object value=parser.nextValue();
        if(!(value instanceof JSONObject)||parser.nextClean()!=0)throw new IllegalArgumentException("not JSON");
        JSONObject o=(JSONObject)value;
        if(!(o.opt("version") instanceof Number)||o.getInt("version")!=1||!(o.opt("opening") instanceof Number)
                ||!(o.opt("entries") instanceof JSONArray)||o.has("schema")||!validRevision(o))
            throw new IllegalArgumentException("not a complete backup");
        return o;
    }
    private static boolean validRevision(JSONObject o){
        Object v=o.opt("dataRevision");
        return v==null||v instanceof Number&&((Number)v).longValue()>=194&&((Number)v).longValue()<=9007199254740991L;
    }
    // Structural comparison; whitespace/key order may differ at first authorization.
    private static boolean same(Object a,Object b,int depth)throws Exception{
        if(depth>64)return false;
        if(a instanceof JSONObject&&b instanceof JSONObject){
            JSONObject x=(JSONObject)a,y=(JSONObject)b;if(x.length()!=y.length())return false;
            Iterator<String> keys=x.keys();while(keys.hasNext()){String k=keys.next();if(!y.has(k)||!same(x.get(k),y.get(k),depth+1))return false;}
            return true;
        }
        if(a instanceof JSONArray&&b instanceof JSONArray){
            JSONArray x=(JSONArray)a,y=(JSONArray)b;if(x.length()!=y.length())return false;
            for(int i=0;i<x.length();i++)if(!same(x.get(i),y.get(i),depth+1))return false;
            return true;
        }
        if(a instanceof Number&&b instanceof Number)return new BigDecimal(a.toString()).compareTo(new BigDecimal(b.toString()))==0;
        return a!=null&&b!=null&&a.getClass()==b.getClass()&&a.equals(b);
    }
    private static void release(Context c,Uri uri){
        if(uri==null||uri.equals(ChatSyncLink.selected(c))||uri.equals(AutoDeltaLink.selected(c))||uri.equals(ItemEvidenceLink.selected(c)))return;
        try{c.getContentResolver().releasePersistableUriPermission(uri,RW);}catch(RuntimeException ignored){}
    }
    private static void mark(Context c,String result)throws Exception{
        if(!prefs(c).edit().putString("result",result).commit())throw new IllegalStateException("journal");
    }
    private static void verified(Context c,String digest)throws Exception{
        if(!prefs(c).edit().putString("confirmed",digest).remove("pending").putString("result","verified")
                .putLong("lastVerified",System.currentTimeMillis()).commit())throw new IllegalStateException("journal");
    }
    static synchronized JSONObject status(Context c)throws Exception{
        Uri uri=selected(c);boolean linked=hasRW(c,uri)&&!uri.equals(ChatSyncLink.selected(c))&&!uri.equals(AutoDeltaLink.selected(c))&&!uri.equals(ItemEvidenceLink.selected(c))&&AutoBackupPolicy.hash(prefs(c).getString("confirmed",""));
        return new JSONObject().put("linked",linked).put("result",linked?prefs(c).getString("result","verified"):uri==null?"unlinked":"permission")
                .put("lastVerified",linked?prefs(c).getLong("lastVerified",0):0);
    }
    static synchronized JSONObject connect(Context c,Uri uri,String local)throws Exception{
        checkDocument(c,uri);
        byte[] bytes=local.getBytes(StandardCharsets.UTF_8),remote=read(c,uri);
        if(!same(json(bytes),json(remote),0))throw new IllegalArgumentException("backup differs");
        Uri old=selected(c);boolean existing=hasRW(c,uri);
        if(!existing)c.getContentResolver().takePersistableUriPermission(uri,RW);
        if(!hasRW(c,uri))throw new IllegalStateException("write consent");
        // Recheck after taking persistent permission; do not write during selection.
        try{
            checkDocument(c,uri);
            byte[] again=read(c,uri);if(!MessageDigestEqual(remote,again))throw new IllegalStateException("changed");
            if(!prefs(c).edit().clear().putString("uri",uri.toString()).putString("confirmed",AutoBackupPolicy.digest(remote))
                 .putString("result","verified").putLong("lastVerified",System.currentTimeMillis()).commit())
                throw new IllegalStateException("journal");
        }catch(Exception e){if(!existing&&!uri.equals(old))release(c,uri);throw e;}
        if(old!=null&&!old.equals(uri))release(c,old);
        return status(c);
    }
    private static boolean MessageDigestEqual(byte[] a,byte[] b)throws Exception{
        return AutoBackupPolicy.digest(a).equals(AutoBackupPolicy.digest(b));
    }
    /** Restore recovery: only the previously consented document, read-only.
     * Exact equality (including all ledger fields) is mandatory. The next write
     * still independently checks the newly recorded digest against provider bytes. */
    static synchronized JSONObject revalidate(Context c,String local)throws Exception{
        Uri uri=selected(c);if(!status(c).getBoolean("linked"))return status(c);
        try{
            byte[] next=local.getBytes(StandardCharsets.UTF_8);JSONObject incoming=json(next);
            checkDocument(c,uri);
            byte[] remote=read(c,uri);
            if(!Arrays.equals(next,remote)&&!same(incoming,json(remote),0)){
                mark(c,"conflict");return status(c);
            }
            if(!hasRW(c,uri))return status(c);
            verified(c,AutoBackupPolicy.digest(remote));
        }catch(Exception e){mark(c,"error");}
        return status(c);
    }
    static synchronized JSONObject sync(Context c,String local)throws Exception{
        Uri uri=selected(c);if(!status(c).getBoolean("linked"))return status(c);
        if("conflict".equals(prefs(c).getString("result","")))return status(c);
        byte[] next=local.getBytes(StandardCharsets.UTF_8);json(next);
        try{
            checkDocument(c,uri);
            byte[] remote=read(c,uri);
            String remoteHash=AutoBackupPolicy.digest(remote),nextHash=AutoBackupPolicy.digest(next);
            String confirmed=prefs(c).getString("confirmed",""),pending=prefs(c).getString("pending","");
            AutoBackupPolicy.Decision decision=AutoBackupPolicy.decide(remoteHash,confirmed,pending,nextHash);
            if(decision==AutoBackupPolicy.Decision.CONFLICT){mark(c,"conflict");return status(c);}
            // Repair the journal if a previous interrupted attempt actually reached the provider.
            if(decision==AutoBackupPolicy.Decision.VERIFIED){verified(c,remoteHash);return status(c);}
            // Exact last-known bytes only. A restored older external backup is not silently replaced.
            JSONObject prev=json(remote),incoming=json(next);
            if(incoming.optLong("dataRevision",194)<prev.optLong("dataRevision",194)){mark(c,"conflict");return status(c);}
            if(same(prev,incoming,0)){verified(c,remoteHash);return status(c);}
            checkDocument(c,uri);
            if(!AutoBackupPolicy.digest(read(c,uri)).equals(remoteHash)){mark(c,"conflict");return status(c);}
            // Durable intent before truncation, so a restart may recognize exactly the intended bytes.
            if(!prefs(c).edit().putString("confirmed",remoteHash).putString("pending",nextHash).putString("result","pending").commit())
                throw new IllegalStateException("journal");
            try(OutputStream out=c.getContentResolver().openOutputStream(uri,"rwt")){
                if(out==null)throw new IllegalStateException("write");
                out.write(next);out.flush();
            }
            checkDocument(c,uri);
            if(!AutoBackupPolicy.digest(read(c,uri)).equals(nextHash)){mark(c,"error");return status(c);}
            verified(c,nextHash);
        }catch(Exception e){mark(c,"error");}
        return status(c);
    }
    static synchronized JSONObject disconnect(Context c)throws Exception{
        Uri old=selected(c);
        if(!prefs(c).edit().clear().commit())throw new IllegalStateException("journal");
        release(c,old);return status(c);
    }
    private AutoBackupLink(){}
}
