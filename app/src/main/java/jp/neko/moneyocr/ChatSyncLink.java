package jp.neko.moneyocr;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.function.BooleanSupplier;

/** Read-only, user-selected document link. This phase accepts only empty probes. */
final class ChatSyncLink {
    private static final int MAX_BYTES=4096;
    private static final Object LOCK=new Object();
    private static long generation;
    private static SharedPreferences prefs(Context c){return c.getSharedPreferences("ledger_chat_sync_v1",Context.MODE_PRIVATE);}
    static Uri selected(Context c){
        String raw=prefs(c).getString("uri","");
        return raw.isEmpty()?null:Uri.parse(raw);
    }
    private static boolean separate(Context c,Uri uri){return uri!=null&&!uri.equals(AutoDeltaLink.selected(c))&&!uri.equals(AutoBackupLink.selected(c))&&!uri.equals(ItemEvidenceLink.selected(c));}
    private static boolean linked(Context c){Uri uri=selected(c);return separate(c,uri)&&hasRead(c,uri);}
    static boolean hasRead(Context c,Uri uri){
        if(uri==null)return false;
        for(android.content.UriPermission p:c.getContentResolver().getPersistedUriPermissions())
            if(uri.equals(p.getUri())&&p.isReadPermission())return true;
        return false;
    }
    static JSONObject readProbe(Context c,Uri uri)throws Exception{
        if(!separate(c,uri)||!"content".equals(uri.getScheme()))throw new IllegalArgumentException("document");
        byte[] bytes;
        try(InputStream in=c.getContentResolver().openInputStream(uri); ByteArrayOutputStream out=new ByteArrayOutputStream()){
            if(in==null)throw new IllegalArgumentException("document");
            byte[] buffer=new byte[1024];int n;
            while((n=in.read(buffer))!=-1){
                if(out.size()+n>MAX_BYTES)throw new IllegalArgumentException("size");
                out.write(buffer,0,n);
            }
            bytes=out.toByteArray();
        }
        String raw=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
        JSONObject o=new JSONObject(raw);
        Object rev=o.opt("revision"),code=o.opt("challenge");
        if(o.length()!=5||!"aurelia-ledger-sync-v1".equals(o.opt("schema"))
          ||!"connection-test".equals(o.opt("kind"))
          ||!(rev instanceof Integer)||((Integer)rev)<1
          ||!(code instanceof String)||!((String)code).matches("[a-f0-9]{32}")
          ||o.optJSONArray("rows")==null||o.optJSONArray("rows").length()!=0)
            throw new IllegalArgumentException("probe");
        return new JSONObject().put("linked",true).put("revision",rev).put("challenge",code);
    }
    static boolean enabled(Context c){
        return prefs(c).getBoolean("dailyEnabled",true)&&linked(c);
    }
    private static void clearStatus(SharedPreferences.Editor e){
        for(String k:new String[]{"revision","challenge","lastAttempt","lastSuccess","result","source",
            "backgroundAttempt","backgroundSuccess","backgroundRevision","backgroundChallenge","backgroundResult","backgroundSource"})e.remove(k);
    }
    private static void record(SharedPreferences.Editor e,JSONObject probe,String result,String source,long now)throws Exception{
        e.putLong("lastAttempt",now).putString("result",result).putString("source",source);
        boolean background=!"manual".equals(source);
        if(background)e.putLong("backgroundAttempt",now).putString("backgroundResult",result).putString("backgroundSource",source);
        if(ChatSyncPolicy.accepted(result)){
            int rev=probe.getInt("revision");String code=probe.getString("challenge");
            e.putInt("revision",rev).putString("challenge",code).putLong("lastSuccess",now);
            if(background)e.putLong("backgroundSuccess",now).putInt("backgroundRevision",rev).putString("backgroundChallenge",code);
        }
    }
    static JSONObject connect(Context c,Uri uri)throws Exception{
        JSONObject probe=readProbe(c,uri);
        synchronized(LOCK){
            if(!separate(c,uri))throw new IllegalArgumentException("wrong document");
            Uri old=selected(c);
            boolean existing=hasRead(c,uri);
            SharedPreferences p=prefs(c);boolean same=uri.equals(old);
            String result=ChatSyncPolicy.compare(same?p.getInt("revision",0):0,same?p.getString("challenge",""):"",
                probe.getInt("revision"),probe.getString("challenge"));
            if(!ChatSyncPolicy.accepted(result))throw new IllegalArgumentException("stale or conflicting probe");
            if(!existing)c.getContentResolver().takePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if(!hasRead(c,uri))throw new IllegalStateException("grant");
            SharedPreferences.Editor edit=p.edit();
            if(!same)clearStatus(edit);
            edit.putString("uri",uri.toString());
            // A new document requires an explicit selection; retain an existing pause.
            if(old==null)edit.putBoolean("dailyEnabled",true);
            record(edit,probe,result,"manual",System.currentTimeMillis());
            if(!edit.commit()){if(!existing)release(c,uri);throw new IllegalStateException("save");}
            generation++;
            if(old!=null&&!same)release(c,old);
        }
        ChatSyncScheduler.ensure(c);
        return snapshot(c);
    }
    static JSONObject check(Context c)throws Exception{return check(c,"manual",()->true);}
    static JSONObject check(Context c,String source,BooleanSupplier active)throws Exception{
        Uri uri;long token;
        synchronized(LOCK){
            uri=selected(c);token=generation;
            if(!active.getAsBoolean()||!separate(c,uri)||!hasRead(c,uri)||(!"manual".equals(source)&&!enabled(c)))return snapshot(c);
        }
        JSONObject probe=null;String result="read_error";
        try{probe=readProbe(c,uri);}catch(IllegalArgumentException|org.json.JSONException e){result="invalid";}
        catch(Exception ignored){}
        synchronized(LOCK){
            if(!active.getAsBoolean()||token!=generation||!uri.equals(selected(c))||!separate(c,uri)||!hasRead(c,uri)||(!"manual".equals(source)&&!enabled(c)))return snapshot(c);
            SharedPreferences p=prefs(c);
            if(probe!=null)result=ChatSyncPolicy.compare(p.getInt("revision",0),p.getString("challenge",""),probe.getInt("revision"),probe.getString("challenge"));
            SharedPreferences.Editor e=p.edit();record(e,probe,result,source,System.currentTimeMillis());
            if(!e.commit())throw new IllegalStateException("save");
        }
        return snapshot(c);
    }
    static JSONObject configure(Context c,boolean enabled)throws Exception{
        synchronized(LOCK){
            if(enabled&&!linked(c))throw new IllegalStateException("grant");
            if(!prefs(c).edit().putBoolean("dailyEnabled",enabled).commit())throw new IllegalStateException("save");
            generation++;
        }
        if(enabled)ChatSyncScheduler.ensure(c);else ChatSyncScheduler.cancel(c);
        return snapshot(c);
    }
    static JSONObject snapshot(Context c)throws Exception{
        synchronized(LOCK){
            SharedPreferences p=prefs(c);boolean linked=linked(c),enabled=enabled(c);
            int revision=linked?p.getInt("revision",0):0,backgroundRevision=linked?p.getInt("backgroundRevision",0):0;
            return new JSONObject().put("linked",linked).put("enabled",enabled)
                .put("scheduled",enabled&&ChatSyncScheduler.pending(c,ChatSyncScheduler.DAILY_JOB))
                .put("queued",enabled&&ChatSyncScheduler.pending(c,ChatSyncScheduler.TEST_JOB))
                .put("revision",revision).put("challenge",revision>0?p.getString("challenge",""):"")
                .put("lastAttempt",linked?p.getLong("lastAttempt",0):0).put("lastSuccess",linked?p.getLong("lastSuccess",0):0)
                .put("result",linked?p.getString("result","not_checked"):"not_checked")
                .put("source",linked?p.getString("source","manual"):"manual")
                .put("backgroundAttempt",linked?p.getLong("backgroundAttempt",0):0)
                .put("backgroundSuccess",linked?p.getLong("backgroundSuccess",0):0)
                .put("backgroundRevision",backgroundRevision).put("backgroundChallenge",backgroundRevision>0?p.getString("backgroundChallenge",""):"")
                .put("backgroundResult",linked?p.getString("backgroundResult","not_checked"):"not_checked")
                .put("backgroundSource",linked?p.getString("backgroundSource","daily"):"daily");
        }
    }
    static JSONObject disconnect(Context c)throws Exception{
        synchronized(LOCK){
            Uri uri=selected(c);SharedPreferences.Editor edit=prefs(c).edit().remove("uri").remove("dailyEnabled");
            clearStatus(edit);
            if(!edit.commit())throw new IllegalStateException("save");
            generation++;
            if(uri!=null)release(c,uri);
        }
        ChatSyncScheduler.cancel(c);
        return snapshot(c);
    }
    private static void release(Context c,Uri uri){
        if(!separate(c,uri))return;
        try{c.getContentResolver().releasePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);}
        catch(SecurityException ignored){}
    }
}
