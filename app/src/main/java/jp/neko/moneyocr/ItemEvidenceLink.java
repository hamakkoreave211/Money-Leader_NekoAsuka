package jp.neko.moneyocr;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.provider.DocumentsContract;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.function.BooleanSupplier;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

/** Read-only, user-selected supplement; never writes a Drive file or the ledger. */
final class ItemEvidenceLink {
    private static final int MAX_BYTES=512*1024;
    private static final String SCHEMA="aurelia-ledger-item-evidence-v1";
    private static long generation;
    private static SharedPreferences prefs(Context c){return c.getSharedPreferences("ledger_item_evidence_v1",Context.MODE_PRIVATE);}
    static Uri selected(Context c){String u=prefs(c).getString("uri","");return u.isEmpty()?null:Uri.parse(u);}
    private static String stream(Context c){return prefs(c).getString("streamId","");}
    private static boolean validStream(String s){return s!=null&&s.matches("[a-f0-9]{32}")&&!s.matches("0{32}");}
    private static boolean separate(Context c,Uri uri){return uri!=null&&!uri.equals(AutoDeltaLink.selected(c))&&!uri.equals(AutoBackupLink.selected(c))&&!uri.equals(ChatSyncLink.selected(c));}
    static synchronized boolean linked(Context c){Uri u=selected(c);return separate(c,u)&&validStream(stream(c))&&ChatSyncLink.hasRead(c,u);}
    private static final class Document {
        final String raw,id,fingerprint;
        final int revision;
        Document(String raw,String id,int revision,String fingerprint){this.raw=raw;this.id=id;this.revision=revision;this.fingerprint=fingerprint;}
    }
    private static Document document(Context c,Uri uri)throws Exception{
        if(!separate(c,uri)||!"content".equals(uri.getScheme())||!DocumentsContract.isDocumentUri(c,uri))throw new IllegalArgumentException("wrong document");
        byte[] bytes;
        try(InputStream in=c.getContentResolver().openInputStream(uri);ByteArrayOutputStream out=new ByteArrayOutputStream()){
            if(in==null)throw new IllegalArgumentException("file");
            byte[] b=new byte[8192];int n;
            while((n=in.read(b))!=-1){if(n<=0||n>MAX_BYTES-out.size())throw new IllegalArgumentException("size");out.write(b,0,n);}
            bytes=out.toByteArray();
        }
        String raw=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
        JSONTokener parser=new JSONTokener(raw);
        Object value=parser.nextValue();
        if(!(value instanceof JSONObject)||parser.nextClean()!=0)throw new IllegalArgumentException("JSON");
        JSONObject o=(JSONObject)value;
        String id=o.optString("streamId","");
        Object rev=o.opt("revision"),records=o.opt("entries");
        if(o.length()!=4||!SCHEMA.equals(o.opt("schema"))||!validStream(id)||!(rev instanceof Integer)||((Integer)rev)<1||!(records instanceof JSONArray)||((JSONArray)records).length()>1000)throw new IllegalArgumentException("schema");
        byte[] digest=MessageDigest.getInstance("SHA-256").digest(bytes);
        StringBuilder fingerprint=new StringBuilder(64);
        for(byte b:digest)fingerprint.append(Character.forDigit((b&255)>>>4,16)).append(Character.forDigit(b&15,16));
        return new Document(raw,id,(Integer)rev,fingerprint.toString());
    }
    static synchronized JSONObject status(Context c)throws Exception{
        boolean ok=linked(c);
        SharedPreferences p=prefs(c);
        return new JSONObject().put("linked",ok).put("streamId",ok?stream(c):"")
            .put("backgroundScheduled",ok&&ItemEvidenceScheduler.scheduled(c))
            .put("backgroundAttempt",ok?p.getLong("probeAttempt",0L):0L)
            .put("backgroundRead",ok?p.getLong("probeRead",0L):0L)
            .put("backgroundRevision",ok?p.getInt("probeSeenRevision",-1):-1)
            .put("backgroundResult",ok?p.getString("probeResult","not_checked"):"not_checked");
    }
    static JSONObject connect(Context c,Uri uri)throws Exception{
        Document d=document(c,uri);
        synchronized(ItemEvidenceLink.class){
            if(!separate(c,uri))throw new IllegalArgumentException("wrong document");
            Uri old=selected(c);boolean existing=ChatSyncLink.hasRead(c,uri);
            if(!existing)c.getContentResolver().takePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if(!ChatSyncLink.hasRead(c,uri))throw new IllegalStateException("grant");
            SharedPreferences.Editor edit=prefs(c).edit();
            if(!uri.equals(old)||!d.id.equals(stream(c)))edit.clear();
            if(!edit.putString("uri",uri.toString()).putString("streamId",d.id).commit()){
                if(!existing)release(c,uri);throw new IllegalStateException("save");
            }
            generation++;
            if(old!=null&&!old.equals(uri))release(c,old);
        }
        ItemEvidenceScheduler.ensure(c);
        return status(c);
    }
    private static boolean current(Context c,Uri uri,String id,long token){
        return token==generation&&uri.equals(selected(c))&&id.equals(stream(c))&&linked(c);
    }
    static JSONObject read(Context c)throws Exception{
        Uri uri;String id;long token;
        synchronized(ItemEvidenceLink.class){
            if(!linked(c))throw new IllegalStateException("not linked");
            uri=selected(c);id=stream(c);token=generation;
        }
        Document d=document(c,uri);
        synchronized(ItemEvidenceLink.class){
            if(!current(c,uri,id,token)||!id.equals(d.id))throw new IllegalArgumentException("source changed");
            return status(c).put("raw",d.raw);
        }
    }
    /** A background observation is not a financial authorization or a receipt. */
    static boolean probe(Context c,BooleanSupplier active)throws Exception{
        Uri uri;String id;long token;
        synchronized(ItemEvidenceLink.class){
            if(!active.getAsBoolean()||!linked(c))return false;
            uri=selected(c);id=stream(c);token=generation;
            if(!prefs(c).edit().putLong("probeAttempt",System.currentTimeMillis()).putString("probeResult","checking").commit())return true;
        }
        Document doc=null;String result="read_error";
        try{doc=document(c,uri);if(!id.equals(doc.id)){doc=null;result="invalid";}}
        catch(IllegalArgumentException|org.json.JSONException|java.nio.charset.CharacterCodingException e){result="invalid";}
        catch(Exception ignored){}
        synchronized(ItemEvidenceLink.class){
            if(!active.getAsBoolean()||!current(c,uri,id,token))return false;
            SharedPreferences p=prefs(c);SharedPreferences.Editor edit=p.edit();
            if(doc!=null){
                result=AutoDeltaProbePolicy.compare(p.getInt("probeRevision",-1),p.getString("probeFingerprint",""),doc.revision,doc.fingerprint);
                edit.putLong("probeRead",System.currentTimeMillis()).putInt("probeSeenRevision",doc.revision);
                if(AutoDeltaProbePolicy.advance(result))edit.putInt("probeRevision",doc.revision).putString("probeFingerprint",doc.fingerprint);
            }
            if(!edit.putString("probeResult",result).commit())return true;
            return AutoDeltaProbePolicy.retry(result);
        }
    }
    static JSONObject disconnect(Context c)throws Exception{
        synchronized(ItemEvidenceLink.class){
            Uri old=selected(c);
            if(!prefs(c).edit().clear().commit())throw new IllegalStateException("save");
            generation++;
            if(old!=null)release(c,old);
        }
        ItemEvidenceScheduler.ensure(c);
        return status(c);
    }
    private static void release(Context c,Uri uri){
        if(!separate(c,uri))return;
        try{c.getContentResolver().releasePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);}catch(RuntimeException ignored){}
    }
    private ItemEvidenceLink(){}
}
