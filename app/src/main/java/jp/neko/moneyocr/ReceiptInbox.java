package jp.neko.moneyocr;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONException;
import java.util.HashSet;
import java.util.Set;

/** Device-local durable handoff. Dequeue only after the ledger's own save succeeds. */
final class ReceiptInbox {
    static final int LIMIT=500;
    // A wake-up carries no receipt contents; persistence remains the sole source of truth.
    private static volatile Runnable wakeup;
    static synchronized void setWakeup(Runnable listener){wakeup=listener;}
    static synchronized void clearWakeup(Runnable listener){if(wakeup==listener)wakeup=null;}
    private static void notifySaved(){
        Runnable listener=wakeup;
        if(listener!=null)try{listener.run();}catch(RuntimeException ignored){/* polling fallback */}
    }
    private static final String PREFS="ledger_receipt_inbox_v1", ITEMS="items", SEEN="seen", GMAIL_SEEN="gmail_seen_v10";
    static SharedPreferences prefs(Context c){return c.getSharedPreferences(PREFS,Context.MODE_PRIVATE);}
    static synchronized long activate(Context c){
        SharedPreferences p=prefs(c);
        long since=p.getLong("automaticSince",0);
        if(since>0)return since;
        long now=System.currentTimeMillis();
        return p.edit().putLong("automaticSince",now).commit()?now:Long.MAX_VALUE;
    }
    static boolean allApps(Context c){return prefs(c).getBoolean("allAppTransactionNotifications",false);}
    static synchronized boolean configureAllApps(Context c,boolean enabled){
        return prefs(c).edit().putBoolean("allAppTransactionNotifications",enabled).commit();
    }
    static synchronized void deactivate(Context c){prefs(c).edit().remove("automaticSince").commit();}
    private static JSONArray array(SharedPreferences p,String name)throws JSONException{return new JSONArray(p.getString(name,"[]"));}
    static synchronized JSONArray list(Context c)throws JSONException{return array(prefs(c),ITEMS);}
    static SharedPreferences gmailPrefs(Context c){return c.getSharedPreferences("ledger_gmail_inbox_v1",Context.MODE_PRIVATE);}
    static synchronized JSONArray gmailList(Context c)throws JSONException{return array(gmailPrefs(c),ITEMS);}
    // Separate receipt-parser epoch; original ledger IDs are unchanged.
    // Older queued rows are allowed to drain before the upgraded 30-day scan.
    static synchronized boolean hasLegacyGmailPending(Context c)throws JSONException{
        JSONArray items=gmailList(c);
        for(int i=0;i<items.length();i++)if(items.getJSONObject(i).optInt("gmailDetailVersion",0)!=GmailReceipt.QUERY_VERSION)return true;
        return false;
    }
    static synchronized Set<String> knownGmail(Context c)throws JSONException{
        SharedPreferences p=gmailPrefs(c);Set<String> ids=new HashSet<>();
        JSONArray seen=array(p,GMAIL_SEEN),items=array(p,ITEMS);
        for(int i=0;i<seen.length();i++)ids.add(seen.getString(i));
        for(int i=0;i<items.length();i++)ids.add(items.getJSONObject(i).getString("id"));
        return ids;
    }
    static synchronized Result addGmail(Context c,ReceiptCandidate candidate,String identity,long time){
        if(candidate==null||candidate.transactionHash!=null)return Result.ERROR;
        return store(gmailPrefs(c),candidate,identity,time,true,null);
    }
    enum Result{SAVED,DUPLICATE,FULL,ERROR,DISABLED}
    static synchronized Result add(Context c,ReceiptCandidate candidate,String identity,long time,String pkg){
        if(candidate==null)return Result.ERROR;
        long since=prefs(c).getLong("automaticSince",0);
        if(!ReceiptCandidate.eligibleSource(pkg,allApps(c))||since<=0||time<since)return Result.DISABLED;
        return store(prefs(c),candidate,identity,time,false,pkg);
    }
    private static Result store(SharedPreferences p,ReceiptCandidate candidate,String identity,long time,boolean stable,String pkg){
        try{
            JSONArray items=array(p,ITEMS),seen=array(p,stable?GMAIL_SEEN:SEEN);
            String id=ReceiptCandidate.hash(stable?identity:identity+"\n"+candidate.fingerprint);
            for(int i=0;i<items.length();i++)if(id.equals(items.getJSONObject(i).optString("id")))return Result.DUPLICATE;
            for(int i=0;i<seen.length();i++)if(id.equals(seen.optString(i)))return Result.DUPLICATE;
            if(items.length()>=LIMIT){p.edit().putBoolean("full",true).apply();return Result.FULL;}
            JSONObject row=new JSONObject().put("id",id).put("service",candidate.service)
                .put("event",candidate.event).put("origin",candidate.origin).put("receivedAt",time)
                .put("amount",candidate.amount==null?JSONObject.NULL:candidate.amount);
            if(stable)row.put("gmailDetailVersion",GmailReceipt.QUERY_VERSION);
            if(candidate.transactionHash!=null)row.put("proof",new JSONObject()
                .put("id",candidate.transactionHash).put("date",candidate.transactionDate)
                .put("time",candidate.transactionTime).put("merchant",candidate.merchant).put("method",candidate.method));
            if(candidate.transactionHash!=null&&candidate.afterBalance!=null)row.getJSONObject("proof").put("afterBalance",candidate.afterBalance);
            JSONObject details=new JSONObject();
            if(!stable&&ReceiptCandidate.validPackage(pkg))details.put("sourcePackage",pkg);
            if(candidate.detailDate!=null)details.put("date",candidate.detailDate).put("dateBasis",candidate.dateBasis);
            if(candidate.productName!=null)details.put("productName",candidate.productName);
            if(candidate.detailMerchant!=null)details.put("merchant",candidate.detailMerchant);
            if(candidate.referenceHash!=null)details.put("paypayHash",candidate.referenceHash);
            if(candidate.orderId!=null)details.put("amazonOrderId",candidate.orderId);
            if(candidate.purchaseHash!=null)details.put("purchaseHash",candidate.purchaseHash);
            if(candidate.gmailReceiptHash!=null){
                if(stable)details.put("gmailReceiptHash",candidate.gmailReceiptHash);
                else if(candidate.transactionHash==null)details.put("channelReceiptHash",candidate.gmailReceiptHash);
            }
            if(candidate.deliveryCarrier!=null)details.put("deliveryCarrier",candidate.deliveryCarrier);
            if(candidate.shippingFee!=null)details.put("shippingFee",candidate.shippingFee);
            if(candidate.codFee!=null)details.put("codFee",candidate.codFee);
            if(candidate.trackingHash!=null)details.put("trackingHash",candidate.trackingHash);
            if(candidate.codOrder)details.put("codOrder",true);
            if(details.length()>0)row.put("details",details);
            items.put(row);
            if(!p.edit().putString(ITEMS,items.toString()).commit())return Result.ERROR;
            notifySaved();
            return Result.SAVED;
        }catch(JSONException|RuntimeException e){return Result.ERROR;}
    }
    static synchronized boolean acknowledge(Context c,JSONArray ids){
        return acknowledge(prefs(c),ids,false);
    }
    static synchronized boolean acknowledgeGmail(Context c,JSONArray ids){return acknowledge(gmailPrefs(c),ids,true);}
    private static boolean acknowledge(SharedPreferences p,JSONArray ids,boolean gmail){
        if(ids==null||ids.length()>LIMIT)return false;
        try{
            Set<String> done=new HashSet<>();
            for(int i=0;i<ids.length();i++){String id=ids.getString(i);if(!id.matches("[a-f0-9]{64}"))return false;done.add(id);}
            JSONArray old=array(p,ITEMS),kept=new JSONArray(),seen=array(p,gmail?GMAIL_SEEN:SEEN);
            for(int i=0;i<old.length();i++){
                JSONObject item=old.getJSONObject(i);String id=item.getString("id");
                if(done.contains(id)){if(!gmail||item.optInt("gmailDetailVersion",0)==GmailReceipt.QUERY_VERSION)seen.put(id);}else kept.put(item);
            }
            JSONArray nextSeen=new JSONArray();for(int i=Math.max(0,seen.length()-2000);i<seen.length();i++)nextSeen.put(seen.getString(i));
            return p.edit().putString(ITEMS,kept.toString()).putString(gmail?GMAIL_SEEN:SEEN,nextSeen.toString()).commit();
        }catch(JSONException|RuntimeException e){return false;}
    }
    static boolean missedBecauseFull(Context c){return prefs(c).getBoolean("full",false);}
}
