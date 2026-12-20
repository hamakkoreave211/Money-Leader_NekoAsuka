package jp.neko.moneyocr;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONException;

/** Private, device-local inbox. Separate from ledger balances and P version. */
final class ReceiptInbox {
    static final int LIMIT=500;
    private static final String PREFS="ledger_receipt_inbox_v1", ITEMS="items", SEEN="seen";
    static SharedPreferences prefs(Context c){return c.getSharedPreferences(PREFS,Context.MODE_PRIVATE);}
    static synchronized long enabledSince(Context c,String pkg){
        return ReceiptCandidate.SOURCES.containsKey(pkg)?prefs(c).getLong("enabled:"+pkg,0):0;
    }
    static synchronized boolean setEnabled(Context c,String pkg,boolean enabled){
        if(!ReceiptCandidate.SOURCES.containsKey(pkg))return false;
        return prefs(c).edit().putLong("enabled:"+pkg,enabled?System.currentTimeMillis():0L).commit();
    }
    private static JSONArray array(SharedPreferences p,String name)throws JSONException{return new JSONArray(p.getString(name,"[]"));}
    static synchronized JSONArray list(Context c)throws JSONException{return array(prefs(c),ITEMS);}
    enum Result{SAVED,DUPLICATE,FULL,ERROR,DISABLED}
    static synchronized Result add(Context c,ReceiptCandidate candidate,String identity,long time,String pkg){
        if(candidate==null)return Result.ERROR;
        if(pkg!=null&&(enabledSince(c,pkg)<=0||time<enabledSince(c,pkg)))return Result.DISABLED;
        try{
            SharedPreferences p=prefs(c);JSONArray items=array(p,ITEMS),seen=array(p,SEEN);
            String id=ReceiptCandidate.hash(identity+"\n"+candidate.fingerprint);
            for(int i=0;i<items.length();i++)if(id.equals(items.getJSONObject(i).optString("id")))return Result.DUPLICATE;
            for(int i=0;i<seen.length();i++)if(id.equals(seen.optString(i)))return Result.DUPLICATE;
            if(items.length()>=LIMIT){p.edit().putBoolean("full",true).apply();return Result.FULL;}
            JSONObject row=new JSONObject().put("id",id).put("service",candidate.service)
                .put("event",candidate.event).put("origin",candidate.origin).put("receivedAt",time)
                .put("amount",candidate.amount==null?JSONObject.NULL:candidate.amount);
            items.put(row);
            return p.edit().putString(ITEMS,items.toString()).commit()?Result.SAVED:Result.ERROR;
        }catch(JSONException|RuntimeException e){return Result.ERROR;}
    }
    static synchronized boolean remove(Context c,String id){
        try{
            SharedPreferences p=prefs(c);JSONArray old=array(p,ITEMS),kept=new JSONArray(),seen=array(p,SEEN);
            boolean found=false;
            for(int i=0;i<old.length();i++){
                JSONObject item=old.getJSONObject(i);if(id.equals(item.optString("id"))){seen.put(id);found=true;}else kept.put(item);
            }
            if(!found)return false;
            JSONArray nextSeen=new JSONArray();for(int i=Math.max(0,seen.length()-2000);i<seen.length();i++)nextSeen.put(seen.getString(i));
            return p.edit().putString(ITEMS,kept.toString()).putString(SEEN,nextSeen.toString()).commit();
        }catch(JSONException|RuntimeException e){return false;}
    }
    static synchronized boolean clear(Context c){
        try{
            SharedPreferences p=prefs(c);JSONArray old=array(p,ITEMS),seen=array(p,SEEN);
            for(int i=0;i<old.length();i++)seen.put(old.getJSONObject(i).getString("id"));
            JSONArray nextSeen=new JSONArray();for(int i=Math.max(0,seen.length()-2000);i<seen.length();i++)nextSeen.put(seen.getString(i));
            return p.edit().putString(ITEMS,"[]").putString(SEEN,nextSeen.toString()).putBoolean("full",false).commit();
        }catch(JSONException|RuntimeException e){return false;}
    }
    static boolean missedBecauseFull(Context c){return prefs(c).getBoolean("full",false);}
    static void acknowledgeFull(Context c){prefs(c).edit().putBoolean("full",false).apply();}
}
