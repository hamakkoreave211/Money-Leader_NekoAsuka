package jp.neko.moneyocr;

import org.json.JSONArray;
import org.json.JSONObject;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;

/** Walk only text MIME leaves; attached files and forwarded messages are ignored. */
final class GmailMessageBody {
    private final Set<String> plain=new LinkedHashSet<>(),html=new LinkedHashSet<>();
    private int parts=0;
    private boolean exceeded=false;
    static String read(JSONObject payload){
        GmailMessageBody collector=new GmailMessageBody();
        collector.visit(payload,0);
        if(collector.exceeded)return null;
        if(collector.plain.size()==1)return collector.plain.iterator().next();
        if(!collector.plain.isEmpty())return null; // distinct text parts are ambiguous
        return collector.html.size()==1?collector.html.iterator().next():null;
    }
    private void visit(JSONObject part,int depth){
        if(part==null)return;
        if(depth>6||++parts>48){exceeded=true;return;}
        String mime=part.optString("mimeType","").toLowerCase(Locale.ROOT);
        if(!part.optString("filename","").isEmpty())return;
        String disposition="",type="";
        JSONArray hs=part.optJSONArray("headers");
        if(hs!=null)for(int i=0;i<Math.min(hs.length(),80);i++){
            JSONObject h=hs.optJSONObject(i);if(h==null)continue;
            String name=h.optString("name","");
            if(name.equalsIgnoreCase("Content-Disposition"))disposition=h.optString("value","");
            if(name.equalsIgnoreCase("Content-Type"))type=h.optString("value","");
        }
        if(disposition.toLowerCase(Locale.ROOT).contains("attachment")||disposition.toLowerCase(Locale.ROOT).contains("filename="))return;
        if(mime.equals("multipart/alternative")||mime.equals("multipart/mixed")||mime.equals("multipart/related")){
            JSONArray children=part.optJSONArray("parts");
            if(children!=null)for(int i=0;i<children.length()&&!exceeded;i++)visit(children.optJSONObject(i),depth+1);
            return;
        }
        if(!mime.equals("text/plain")&&!mime.equals("text/html"))return;
        JSONObject body=part.optJSONObject("body");if(body==null||!body.optString("attachmentId","").isEmpty())return;
        String text=GmailBodyText.decode(body.optString("data",""),body.optInt("size",-1),type,mime.equals("text/html"));
        if(text!=null)(mime.equals("text/html")?html:plain).add(text);
    }
}
