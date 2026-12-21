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

/** Separate read-only SAF link for an explicitly authorized private delta stream.
 * The native layer only reads. WebView owns financial state and atomic commit. */
final class AutoDeltaLink {
    static final int MAX_BYTES=512*1024;
    private static SharedPreferences prefs(Context c){return c.getSharedPreferences("ledger_auto_delta_v1",Context.MODE_PRIVATE);}
    private static Uri selected(Context c){String u=prefs(c).getString("uri","");return u.isEmpty()?null:Uri.parse(u);}
    private static String binding(Context c){return prefs(c).getString("streamId","");}
    private static boolean validStream(String s){return s!=null&&s.matches("[a-f0-9]{32}")&&!s.matches("0{32}");}
    private static final class Document {
        final String raw,stream;
        Document(String raw,String stream){this.raw=raw;this.stream=stream;}
    }
    private static Document document(Context c,Uri uri)throws Exception{
        if(uri==null||!"content".equals(uri.getScheme())||uri.equals(ChatSyncLink.selected(c)))throw new IllegalArgumentException("wrong document");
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
        return new Document(raw,s);
    }
    static synchronized JSONObject status(Context c)throws Exception{
        Uri uri=selected(c);String s=binding(c);
        boolean linked=validStream(s)&&ChatSyncLink.hasRead(c,uri)&&!uri.equals(ChatSyncLink.selected(c));
        return new JSONObject().put("linked",linked).put("streamId",linked?s:"");
    }
    static synchronized JSONObject connect(Context c,Uri uri)throws Exception{
        Document doc=document(c,uri);
        Uri old=selected(c);
        boolean existing=ChatSyncLink.hasRead(c,uri);
        if(!existing)c.getContentResolver().takePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);
        if(!ChatSyncLink.hasRead(c,uri))throw new IllegalStateException("grant");
        if(!prefs(c).edit().putString("uri",uri.toString()).putString("streamId",doc.stream).commit()){
            if(!existing)release(c,uri);throw new IllegalStateException("save");
        }
        if(old!=null&&!old.equals(uri))release(c,old);
        return status(c);
    }
    static synchronized JSONObject read(Context c)throws Exception{
        Uri uri=selected(c);
        if(!status(c).getBoolean("linked"))throw new IllegalStateException("not linked");
        Document doc=document(c,uri);
        if(!binding(c).equals(doc.stream))throw new IllegalArgumentException("stream changed");
        return status(c).put("raw",doc.raw);
    }
    static synchronized JSONObject disconnect(Context c)throws Exception{
        Uri old=selected(c);
        if(!prefs(c).edit().clear().commit())throw new IllegalStateException("save");
        if(old!=null)release(c,old);
        return status(c);
    }
    private static void release(Context c,Uri uri){
        if(uri.equals(ChatSyncLink.selected(c)))return;
        try{c.getContentResolver().releasePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);}catch(RuntimeException ignored){}
    }
    private AutoDeltaLink(){}
}
