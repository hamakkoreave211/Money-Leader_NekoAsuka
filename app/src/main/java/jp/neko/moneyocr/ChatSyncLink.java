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

/** Read-only, user-selected document link. This phase accepts only empty probes. */
final class ChatSyncLink {
    private static final int MAX_BYTES=4096;
    private static SharedPreferences prefs(Context c){return c.getSharedPreferences("ledger_chat_sync_v1",Context.MODE_PRIVATE);}
    static Uri selected(Context c){
        String raw=prefs(c).getString("uri","");
        return raw.isEmpty()?null:Uri.parse(raw);
    }
    static boolean hasRead(Context c,Uri uri){
        if(uri==null)return false;
        for(android.content.UriPermission p:c.getContentResolver().getPersistedUriPermissions())
            if(uri.equals(p.getUri())&&p.isReadPermission())return true;
        return false;
    }
    static JSONObject readProbe(Context c,Uri uri)throws Exception{
        if(uri==null||!"content".equals(uri.getScheme()))throw new IllegalArgumentException("document");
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
    static JSONObject connect(Context c,Uri uri)throws Exception{
        JSONObject probe=readProbe(c,uri); // Validate before storing the grant.
        Uri old=selected(c);
        boolean existing=hasRead(c,uri);
        if(!existing)c.getContentResolver().takePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);
        if(!hasRead(c,uri))throw new IllegalStateException("grant");
        if(!prefs(c).edit().putString("uri",uri.toString()).commit()){
            if(!existing)release(c,uri);
            throw new IllegalStateException("save");
        }
        if(old!=null&&!old.equals(uri))release(c,old);
        return probe;
    }
    static JSONObject check(Context c)throws Exception{
        Uri uri=selected(c);
        if(!hasRead(c,uri))return new JSONObject().put("linked",false);
        return readProbe(c,uri);
    }
    static JSONObject disconnect(Context c)throws Exception{
        Uri uri=selected(c);
        if(!prefs(c).edit().remove("uri").commit())throw new IllegalStateException("save");
        if(uri!=null)release(c,uri);
        return new JSONObject().put("linked",false);
    }
    private static void release(Context c,Uri uri){
        try{c.getContentResolver().releasePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);}
        catch(SecurityException ignored){}
    }
}
