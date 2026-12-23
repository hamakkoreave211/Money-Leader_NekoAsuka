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
    private static boolean linked(Context c){Uri u=selected(c);return separate(c,u)&&validStream(stream(c))&&ChatSyncLink.hasRead(c,u);}
    private static final class Document {
        final String raw,id;
        Document(String raw,String id){this.raw=raw;this.id=id;}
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
        return new Document(raw,id);
    }
    static synchronized JSONObject status(Context c)throws Exception{
        boolean ok=linked(c);
        return new JSONObject().put("linked",ok).put("streamId",ok?stream(c):"");
    }
    static JSONObject connect(Context c,Uri uri)throws Exception{
        Document d=document(c,uri);
        synchronized(ItemEvidenceLink.class){
            if(!separate(c,uri))throw new IllegalArgumentException("wrong document");
            Uri old=selected(c);boolean existing=ChatSyncLink.hasRead(c,uri);
            if(!existing)c.getContentResolver().takePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if(!ChatSyncLink.hasRead(c,uri))throw new IllegalStateException("grant");
            if(!prefs(c).edit().putString("uri",uri.toString()).putString("streamId",d.id).commit()){
                if(!existing)release(c,uri);throw new IllegalStateException("save");
            }
            generation++;
            if(old!=null&&!old.equals(uri))release(c,old);
            return status(c);
        }
    }
    static JSONObject read(Context c)throws Exception{
        Uri uri;String id;long token;
        synchronized(ItemEvidenceLink.class){
            if(!linked(c))throw new IllegalStateException("not linked");
            uri=selected(c);id=stream(c);token=generation;
        }
        Document d=document(c,uri);
        synchronized(ItemEvidenceLink.class){
            if(token!=generation||!uri.equals(selected(c))||!id.equals(stream(c))||!id.equals(d.id)||!linked(c))throw new IllegalArgumentException("source changed");
            return status(c).put("raw",d.raw);
        }
    }
    static synchronized JSONObject disconnect(Context c)throws Exception{
        Uri old=selected(c);
        if(!prefs(c).edit().clear().commit())throw new IllegalStateException("save");
        generation++;
        if(old!=null)release(c,old);
        return status(c);
    }
    private static void release(Context c,Uri uri){
        if(!separate(c,uri))return;
        try{c.getContentResolver().releasePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);}catch(RuntimeException ignored){}
    }
    private ItemEvidenceLink(){}
}
