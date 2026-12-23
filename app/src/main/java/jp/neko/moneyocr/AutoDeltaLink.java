package jp.neko.moneyocr;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import org.json.JSONObject;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.function.BooleanSupplier;

/** Separate read-only SAF link for an explicitly authorized private delta stream.
 * The native layer only reads. WebView owns financial state and atomic commit. */
final class AutoDeltaLink {
    static final int MAX_BYTES=512*1024;
    private static long generation;
    private static SharedPreferences prefs(Context c){return c.getSharedPreferences("ledger_auto_delta_v1",Context.MODE_PRIVATE);}
    static Uri selected(Context c){String u=prefs(c).getString("uri","");return u.isEmpty()?null:Uri.parse(u);}
    private static String binding(Context c){return prefs(c).getString("streamId","");}
    private static boolean separate(Context c,Uri uri){return uri!=null&&!uri.equals(ChatSyncLink.selected(c))&&!uri.equals(AutoBackupLink.selected(c))&&!uri.equals(ItemEvidenceLink.selected(c));}
    private static boolean validStream(String s){return s!=null&&s.matches("[a-f0-9]{32}")&&!s.matches("0{32}");}
    private static final class Document {
        final String raw,stream,fingerprint;final int revision;
        Document(String raw,String stream,int revision,String fingerprint){this.raw=raw;this.stream=stream;this.revision=revision;this.fingerprint=fingerprint;}
    }
    private static Document document(Context c,Uri uri)throws Exception{
        if(!separate(c,uri)||!"content".equals(uri.getScheme()))throw new IllegalArgumentException("wrong document");
        byte[] bytes;
        try(InputStream in=c.getContentResolver().openInputStream(uri);ByteArrayOutputStream out=new ByteArrayOutputStream()){
            if(in==null)throw new IllegalArgumentException("document");
            byte[] buffer=new byte[8192];int n;
            while((n=in.read(buffer))!=-1){
                if(out.size()+n>MAX_BYTES)throw new IllegalArgumentException("size");
                out.write(buffer,0,n);
            }
            bytes=out.toByteArray();
        }
        String raw=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
        JSONObject o=new JSONObject(raw);
        String s=o.optString("streamId","");
        Object revision=o.opt("revision");
        boolean seed="connection".equals(o.opt("kind")),delta="delta".equals(o.opt("kind"));
        if(!"aurelia-ledger-auto-delta-v1".equals(o.opt("schema"))||!validStream(s)||!(revision instanceof Integer)
                ||!(seed&&o.length()==4&&((Integer)revision)==0||delta&&o.length()==8&&((Integer)revision)>0))
            throw new IllegalArgumentException("not an auto delta");
        byte[] digest=MessageDigest.getInstance("SHA-256").digest(bytes);
        StringBuilder fingerprint=new StringBuilder(64);
        for(byte b:digest)fingerprint.append(Character.forDigit((b&255)>>>4,16)).append(Character.forDigit(b&15,16));
        return new Document(raw,s,(Integer)revision,fingerprint.toString());
    }
    static synchronized boolean linked(Context c){
        Uri uri=selected(c);
        return validStream(binding(c))&&ChatSyncLink.hasRead(c,uri)&&separate(c,uri);
    }
    static synchronized JSONObject status(Context c)throws Exception{
        boolean linked=linked(c);SharedPreferences p=prefs(c);
        return new JSONObject().put("linked",linked).put("streamId",linked?binding(c):"")
            .put("backgroundScheduled",linked&&AutoDeltaScheduler.scheduled(c))
            .put("backgroundAttempt",linked?p.getLong("probeAttempt",0L):0L)
            .put("backgroundRead",linked?p.getLong("probeRead",0L):0L)
            .put("backgroundRevision",linked?p.getInt("probeSeenRevision",-1):-1)
            .put("backgroundResult",linked?p.getString("probeResult","not_checked"):"not_checked");
    }
    static JSONObject connect(Context c,Uri uri)throws Exception{
        Document doc=document(c,uri);
        synchronized(AutoDeltaLink.class){
            if(!separate(c,uri))throw new IllegalArgumentException("wrong document");
            Uri old=selected(c);
            boolean existing=ChatSyncLink.hasRead(c,uri);
            if(!existing)c.getContentResolver().takePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if(!ChatSyncLink.hasRead(c,uri))throw new IllegalStateException("grant");
            SharedPreferences.Editor edit=prefs(c).edit();
            if(!uri.equals(old)||!doc.stream.equals(binding(c)))edit.clear();
            if(!edit.putString("uri",uri.toString()).putString("streamId",doc.stream).commit()){
                if(!existing)release(c,uri);throw new IllegalStateException("save");
            }
            generation++;
            if(old!=null&&!old.equals(uri))release(c,old);
        }
        AutoDeltaScheduler.ensure(c);
        return status(c);
    }
    private static boolean current(Context c,Uri uri,String stream,long token){
        return token==generation&&uri.equals(selected(c))&&stream.equals(binding(c))&&linked(c);
    }
    static JSONObject read(Context c)throws Exception{
        Uri uri;String stream;long token;
        synchronized(AutoDeltaLink.class){
            if(!linked(c))throw new IllegalStateException("not linked");
            uri=selected(c);stream=binding(c);token=generation;
        }
        // Provider I/O must not hold the monitor needed by UI status/stop.
        Document doc=document(c,uri);
        synchronized(AutoDeltaLink.class){
            if(!current(c,uri,stream,token)||!stream.equals(doc.stream))throw new IllegalArgumentException("stream changed");
            return status(c).put("raw",doc.raw);
        }
    }
    static boolean probe(Context c,BooleanSupplier active)throws Exception{
        Uri uri;String stream;long token;
        synchronized(AutoDeltaLink.class){
            if(!active.getAsBoolean()||!linked(c))return false;
            uri=selected(c);stream=binding(c);token=generation;
            if(!prefs(c).edit().putLong("probeAttempt",System.currentTimeMillis()).putString("probeResult","checking").commit())return true;
        }
        Document doc=null;String result="read_error";
        try{doc=document(c,uri);if(!stream.equals(doc.stream)){doc=null;result="invalid";}}
        catch(IllegalArgumentException|org.json.JSONException|java.nio.charset.CharacterCodingException e){result="invalid";}
        catch(Exception ignored){}
        synchronized(AutoDeltaLink.class){
            if(!active.getAsBoolean()||!current(c,uri,stream,token))return false;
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
        synchronized(AutoDeltaLink.class){
            Uri old=selected(c);
            if(!prefs(c).edit().clear().commit())throw new IllegalStateException("save");
            generation++;
            if(old!=null)release(c,old);
        }
        AutoDeltaScheduler.ensure(c);
        return status(c);
    }
    private static void release(Context c,Uri uri){
        if(!separate(c,uri))return;
        try{c.getContentResolver().releasePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);}catch(RuntimeException ignored){}
    }
    private AutoDeltaLink(){}
}
