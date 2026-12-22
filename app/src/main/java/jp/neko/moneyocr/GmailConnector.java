package jp.neko.moneyocr;

import android.app.Activity;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.Scope;
import com.google.android.gms.common.api.ApiException;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONException;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.IOException;
import java.net.URL;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import javax.net.ssl.SSLException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Locale;
import java.util.Set;
import javax.net.ssl.HttpsURLConnection;

/** Google manages account consent and cached tokens. No token or raw message is persisted. */
final class GmailConnector {
    static final int REQUEST=208, JOB=73102;
    // Android client registration is selected by package and signing certificate, not a server client ID.
    static final String ANDROID_CLIENT_ID="183039159176-voh7gufjfkomkkanjb6pvkjn5b6q0r0h.apps.googleusercontent.com";
    static final String SCOPE="https://www.googleapis.com/auth/gmail.readonly";
    private static final String ROOT="https://gmail.googleapis.com/gmail/v1/users/me/";
    private static final long DAY=86400000L;
    private static boolean running;
    private static long generation;
    private static long jobGeneration=-1;
    private static boolean awaitingConsent;
    private static volatile String activeStage="auth";
    private static Runnable completion;
    static SharedPreferences prefs(Context c){return c.getSharedPreferences("ledger_gmail_connection_v1",Context.MODE_PRIVATE);}
    private static AuthorizationRequest request(){return AuthorizationRequest.builder().setRequestedScopes(Collections.singletonList(new Scope(SCOPE))).build();}
    private static synchronized boolean current(long g){return generation==g&&running;}
    private static synchronized long begin(){if(running)return -1;running=true;activeStage="auth";return ++generation;}
    private static synchronized void progress(Context c,long g,String stage){
        if(current(g)){activeStage=stage;prefs(c).edit().putString("diagnostic",GmailDiagnostics.stage(stage)+"：処理中").apply();}
    }
    private static synchronized void finish(Context c,long g,String status,String diagnostic,Runnable done){
        if(!current(g))return;
        running=false;awaitingConsent=false;jobGeneration=-1;completion=null;
        prefs(c).edit().putString("status",status).putString("diagnostic",diagnostic).putLong("lastAttempt",System.currentTimeMillis()).apply();
        schedule(c);
        if(done!=null)done.run();
    }
    private static void authFailed(Context c,long g,Exception e,Runnable done){
        int code=e instanceof ApiException?((ApiException)e).getStatusCode():0;
        finish(c,g,"reauth","Google認可：認可処理に失敗"+(code!=0?"（コード "+code+"）":"")+"。",done);
    }
    static synchronized boolean schedule(Context c){
        JobScheduler s=(JobScheduler)c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if(s==null)return false;
        int minutes=AutoSyncCoordinator.minutes(c);
        if(!prefs(c).getBoolean("enabled",false)||minutes==0||blocked(prefs(c).getString("status","off"))){s.cancel(JOB);return false;}
        try{
            JobInfo old=s.getPendingJob(JOB);
            if(old!=null&&old.getIntervalMillis()==minutes*60000L)return true;
            return s.schedule(new JobInfo.Builder(JOB,new ComponentName(c,GmailSyncJobService.class)).setPeriodic(minutes*60000L)
                .setPersisted(true).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setRequiresBatteryNotLow(true).build())==JobScheduler.RESULT_SUCCESS;
        }catch(RuntimeException e){return false;}
    }
    private static boolean blocked(String status){return "reauth".equals(status)||"api_error".equals(status)||"account_mismatch".equals(status)||"storage_error".equals(status);}
    static synchronized JSONObject snapshot(Context c)throws JSONException{
        SharedPreferences p=prefs(c);boolean enabled=p.getBoolean("enabled",false);
        String persisted=p.getString("status","off");
        if(!running&&"syncing".equals(persisted))persisted="retry";
        return new JSONObject().put("enabled",enabled).put("linked",enabled&&!p.getString("accountHash","").isEmpty())
            .put("status",running?"syncing":persisted).put("lastSuccess",p.getLong("lastSuccess",0))
            .put("diagnostic",p.getString("diagnostic","")).put("lastAttempt",p.getLong("lastAttempt",0))
            .put("scanned",p.getInt("scanCount",0)).put("matched",p.getInt("matchCount",0)).put("saved",p.getInt("saveCount",0)).put("bodyRead",p.getInt("bodyCount",0))
            .put("scheduled",schedule(c)).put("rows",enabled?ReceiptInbox.gmailList(c):new JSONArray());
    }
    static void connect(Activity a){
        long g=begin();if(g<0)return;
        Context c=a.getApplicationContext();
        progress(c,g,"auth");
        try{
            Identity.getAuthorizationClient(a).authorize(request()).addOnSuccessListener(r->{
                if(!current(g))return;
                if(r.hasResolution()){
                    try{synchronized(GmailConnector.class){if(!current(g))return;awaitingConsent=true;}a.startIntentSenderForResult(r.getPendingIntent().getIntentSender(),REQUEST,null,0,0,0);}
                    catch(Exception e){authFailed(c,g,e,null);}
                }else receive(c,g,r,true,null);
            }).addOnFailureListener(e->authFailed(c,g,e,null));
        }catch(RuntimeException e){authFailed(c,g,e,null);}
    }
    static void activityResult(Activity a,int result,Intent data){
        long g; synchronized(GmailConnector.class){g=generation;if(!running||!awaitingConsent)return;awaitingConsent=false;}
        if(result!=Activity.RESULT_OK||data==null){finish(a,g,"cancelled",GmailDiagnostics.failure("auth","cancel"),null);return;}
        try{receive(a.getApplicationContext(),g,Identity.getAuthorizationClient(a).getAuthorizationResultFromIntent(data),true,null);}
        catch(ApiException|RuntimeException e){authFailed(a,g,e,null);}
    }
    static synchronized boolean disconnect(Context c){
        generation++;running=false;awaitingConsent=false;jobGeneration=-1;Runnable done=completion;completion=null;if(done!=null)done.run();
        // Retain the account pin and staged records so a different account cannot mix transactions.
        // Do not report a durable stop if persistence failed.
        boolean saved=prefs(c).edit().putBoolean("enabled",false).putString("status","off").remove("diagnostic").commit();
        schedule(c);return saved;
    }
    static void stopJob(Context c){synchronized(GmailConnector.class){if(running&&jobGeneration==generation){generation++;running=false;jobGeneration=-1;completion=null;prefs(c).edit().putString("status","retry").putString("diagnostic",GmailDiagnostics.failure("schedule","job")).apply();}}}
    static boolean silent(Context context,boolean force,Runnable done){
        Context c=context.getApplicationContext();SharedPreferences p=prefs(c);
        if(!p.getBoolean("enabled",false)||AutoSyncCoordinator.minutes(c)==0||blocked(p.getString("status","off"))||(!force&&p.getInt("queryVersion",0)==GmailReceipt.QUERY_VERSION&&System.currentTimeMillis()>=p.getLong("lastAttempt",0)&&System.currentTimeMillis()-p.getLong("lastAttempt",0)<5*60000L))return false;
        long g=begin();if(g<0)return false;
        synchronized(GmailConnector.class){if(!current(g))return false;if(done!=null){jobGeneration=g;completion=done;}}
        p.edit().putLong("lastAttempt",System.currentTimeMillis()).apply();progress(c,g,"auth");
        try{
            Identity.getAuthorizationClient(c).authorize(request()).addOnSuccessListener(r->{
                if(!current(g))return;
                if(r.hasResolution())finish(c,g,"reauth","Google認可：本人による再認証が必要です。",done);
                else receive(c,g,r,false,done);
            }).addOnFailureListener(e->authFailed(c,g,e,done));
        }catch(RuntimeException e){authFailed(c,g,e,done);}
        return true;
    }
    // Continue bounded pages and recover after the ledger drains a full inbox.
    // No consent prompt or repeated fetch while the pending queue remains full.
    static void continueIfMore(Context c){
        SharedPreferences p=prefs(c);String status=p.getString("status","");
        if(!p.getBoolean("enabled",false)||AutoSyncCoordinator.minutes(c)==0||(System.currentTimeMillis()>=p.getLong("lastAttempt",0)&&System.currentTimeMillis()-p.getLong("lastAttempt",0)<3000L))return;
        if("more".equals(status)){silent(c,true,null);return;}
        if("full".equals(status)){
            try{if(ReceiptInbox.gmailList(c).length()<ReceiptInbox.LIMIT)silent(c,true,null);}
            catch(JSONException ignored){/* Retain the queue; snapshot reports the storage error. */}
        }
    }
    private static void receive(Context c,long g,AuthorizationResult result,boolean interactive,Runnable done){
        String token=result.getAccessToken();
        if(token==null||token.isEmpty()||result.getGrantedScopes()==null||!result.getGrantedScopes().contains(SCOPE)){
            finish(c,g,"reauth",GmailDiagnostics.failure("auth","scope"),done);return;
        }
        progress(c,g,"profile");
        new Thread(()->{
            String status="retry",diagnostic="";
            try{
                status=fetch(c,g,token,interactive);
                if("ready".equals(status)||"more".equals(status))diagnostic="Google認可・Gmail API通信成功。"+("more".equals(status)?(prefs(c).getInt("queryVersion",0)!=GmailReceipt.QUERY_VERSION?"旧版の未保存候補を保存後、再検索します。":"検索の続きがあります。"):"検索完了。");
                else if("account_mismatch".equals(status))diagnostic="最初に連携したGoogleアカウントと異なります。";
                else if("reauth".equals(status))diagnostic=GmailDiagnostics.failure(activeStage,"account");
                else if("full".equals(status))diagnostic="未保存明細の受信上限に達しました。";
                else if("storage_error".equals(status))diagnostic=GmailDiagnostics.failure(activeStage,"storage");
                else if("cursor_retry".equals(status)){status="retry";diagnostic=GmailDiagnostics.failure(activeStage,"cursor");}
                else if(!"off".equals(status))diagnostic=GmailDiagnostics.failure(activeStage,"json");
            }catch(HttpFailure e){
                status=GmailDiagnostics.outcome(e.code,e.reason);diagnostic=GmailDiagnostics.http(activeStage,e.code,e.reason);
                // Older Play services auth does not expose ClearTokenRequest.
                // Stop automatic sync; require the user to renew or revoke the grant explicitly.
            }catch(UnknownHostException e){diagnostic=GmailDiagnostics.failure(activeStage,"dns");}
            catch(SocketTimeoutException e){diagnostic=GmailDiagnostics.failure(activeStage,"timeout");}
            catch(SSLException e){diagnostic=GmailDiagnostics.failure(activeStage,"tls");}
            catch(JSONException e){diagnostic=GmailDiagnostics.failure(activeStage,"json");}
            catch(IOException e){diagnostic=GmailDiagnostics.failure(activeStage,"network");}
            catch(Exception e){diagnostic=GmailDiagnostics.failure(activeStage,"other");}
            finish(c,g,status,diagnostic,done);
        },"ledger-gmail-read").start();
    }
    private static String fetch(Context c,long g,String token,boolean interactive)throws Exception{
        if(!current(g))return "off";
        String mail=get("profile?fields=emailAddress",token).optString("emailAddress","").trim().toLowerCase(Locale.ROOT);
        if(mail.isEmpty()||!mail.contains("@"))return "reauth";
        String pin=ReceiptCandidate.hash("gmail-account:"+mail);SharedPreferences p=prefs(c);
        long anchor,start;String page;
        synchronized(GmailConnector.class){
            if(!current(g))return "off";
            String old=p.getString("accountHash","");
            if(!old.isEmpty()&&!old.equals(pin))return "account_mismatch";
            if(interactive&&!p.edit().putBoolean("enabled",true).putString("accountHash",pin).putString("status","syncing").putLong("lastAttempt",System.currentTimeMillis()).commit())return "storage_error";
            if(!p.getBoolean("enabled",false))return "off";
            // Recheck the agreed history once, keeping the original account pin,
            // queued records and stable message identities intact across upgrades.
            if(p.getInt("queryVersion",0)!=GmailReceipt.QUERY_VERSION){
                if(ReceiptInbox.hasLegacyGmailPending(c))return "more";
                if(!p.edit().putInt("queryVersion",GmailReceipt.QUERY_VERSION).remove("scanAnchor").remove("scanStart").remove("page").remove("completedAnchor")
                    .remove("scanCount").remove("matchCount").remove("saveCount").remove("bodyCount").commit())return "storage_error";
            }
            schedule(c);
            anchor=p.getLong("scanAnchor",0);start=p.getLong("scanStart",0);page=p.getString("page","");
            if(anchor<=0||start<=0||start>anchor){anchor=System.currentTimeMillis();if(anchor<GmailReceipt.HISTORY_START)return "retry";long completed=p.getLong("completedAnchor",0);start=GmailReceipt.scanStart(anchor,completed);page="";}
            SharedPreferences.Editor window=p.edit().putLong("scanAnchor",anchor).putLong("scanStart",start).putString("page",page);
            if(p.getLong("scanAnchor",0)<=0)window.putInt("scanCount",0).putInt("matchCount",0).putInt("saveCount",0).putInt("bodyCount",0);
            if(!window.commit())return "storage_error";
        }
        // Process one bounded page per run; fixed window and persisted cursor avoid starving old messages.
        long after=start/1000-1; // Include the exact first second; validate internalDate below.
        String query=GmailReceipt.QUERY+" after:"+after+" before:"+(anchor/1000+1);
        JSONObject list;progress(c,g,"list");
        // The list response contains only IDs; avoid optional partial-response field masks.
        try{list=get("messages?maxResults=25&includeSpamTrash=false&q="+enc(query)+(page.isEmpty()?"":"&pageToken="+enc(page)),token);}
        catch(HttpFailure e){if(e.code==400&&!page.isEmpty()){synchronized(GmailConnector.class){if(!current(g))return "off";if(!p.edit().putString("page","").commit())return "storage_error";}return "cursor_retry";}throw e;}
        JSONArray rows=list.optJSONArray("messages");
        // No messages field is a valid empty search. A present but non-array
        // value or malformed page cursor must not silently advance the window.
        if(rows==null){if(list.has("messages"))throw new JSONException("messages");rows=new JSONArray();}
        if(rows.length()>25)throw new JSONException("messages");
        Object nextValue=list.opt("nextPageToken");
        if(list.has("nextPageToken")&&(!(nextValue instanceof String)||((String)nextValue).length()>4096))throw new JSONException("cursor");
        String next=nextValue instanceof String?(String)nextValue:"";
        if(!page.isEmpty()&&page.equals(next)){
            synchronized(GmailConnector.class){if(!current(g))return "off";if(!p.edit().putString("page","").commit())return "storage_error";}
            return "cursor_retry";
        }
        int matched=0,savedCount=0,bodyCount=0;
        Set<String> known=ReceiptInbox.knownGmail(c);
        for(int i=0;i<rows.length();i++){
            if(!current(g))return "off";
            String id=rows.getJSONObject(i).getString("id");if(!id.matches("[A-Za-z0-9_-]{1,128}"))return "retry";
            if(known.contains(ReceiptCandidate.hash("gmail:"+pin+":"+id))){matched++;continue;}
            JSONObject msg;progress(c,g,"message");
            // First classify using only metadata. The second read is strictly candidate-gated.
            try{msg=get("messages/"+id+"?format=metadata&metadataHeaders=From&metadataHeaders=Subject",token);}
            catch(HttpFailure e){if(e.code==404)continue;throw e;}
            JSONObject payload=msg.optJSONObject("payload");if(payload==null)throw new JSONException("metadata payload");
            JSONArray headers=payload.optJSONArray("headers");if(headers==null)throw new JSONException("metadata headers");
            String from="",subject="";
            for(int j=0;j<headers.length();j++){JSONObject h=headers.getJSONObject(j);String n=h.optString("name");if("From".equalsIgnoreCase(n))from=h.optString("value");if("Subject".equalsIgnoreCase(n))subject=h.optString("value");}
            ReceiptCandidate r=GmailReceipt.parse(from,subject,msg.optString("snippet",""));
            if(r==null)continue;
            long time=msg.optLong("internalDate",0);if(time<=0||time>System.currentTimeMillis()+DAY)throw new JSONException("internal date");
            if(!GmailReceipt.inWindow(time,start,anchor))continue;
            if(GmailReceipt.needsBody(r)&&current(g)){
                progress(c,g,"body");
                try{
                    // Full response may include inline MIME data. Keep it only in memory, never
                    // decode non-text parts or follow attachment IDs/URLs. Bound the response.
                    JSONObject full=get("messages/"+id+"?format=full",token);
                    if(!current(g))return "off";
                    String content=GmailMessageBody.read(full.optJSONObject("payload"));
                    if(content!=null){bodyCount++;r=GmailReceipt.withBody(r,content);}
                }catch(ResponseTooLarge e){/* Keep the metadata candidate. */}
                catch(HttpFailure e){if(e.code==404)continue;if(e.code!=400&&e.code!=413)throw e;}
                if(r==null)continue;
            }
            if(!GmailReceipt.accepted(r))continue;
            synchronized(GmailConnector.class){
                if(!current(g))return "off";
                ReceiptInbox.Result saved=ReceiptInbox.addGmail(c,r,"gmail:"+pin+":"+id,time);
                if(saved==ReceiptInbox.Result.FULL)return "full";
                matched++;if(saved==ReceiptInbox.Result.SAVED)savedCount++;
                if(saved!=ReceiptInbox.Result.SAVED&&saved!=ReceiptInbox.Result.DUPLICATE){progress(c,g,"save");return "storage_error";}
            }
        }
        synchronized(GmailConnector.class){
            if(!current(g))return "off";
            SharedPreferences.Editor edit=p.edit().putLong("scanAnchor",next.isEmpty()?0:anchor).putString("page",next).putLong("lastSuccess",System.currentTimeMillis())
                .putInt("scanCount",p.getInt("scanCount",0)+rows.length()).putInt("matchCount",p.getInt("matchCount",0)+matched).putInt("saveCount",p.getInt("saveCount",0)+savedCount).putInt("bodyCount",p.getInt("bodyCount",0)+bodyCount);
            if(next.isEmpty())edit.putLong("completedAnchor",anchor).remove("scanStart");
            if(!edit.commit()){progress(c,g,"save");return "storage_error";}
        }
        return next.isEmpty()?"ready":"more";
    }
    private static String enc(String s)throws Exception{return URLEncoder.encode(s,"UTF-8");}
    private static final class ResponseTooLarge extends IOException {}
    private static final class HttpFailure extends IOException {
        final int code;final String reason;
        HttpFailure(int code,String reason){this.code=code;this.reason=reason;}
    }
    // Read only a bounded error response; keep only allowlisted machine reasons,
    // never API error messages, email addresses, request URLs or access tokens.
    private static String errorReason(InputStream stream){
        if(stream==null)return "";
        try(InputStream in=stream;ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] b=new byte[2048];int n;
            while((n=in.read(b))!=-1){if(out.size()+n>32768)return "";out.write(b,0,n);}
            JSONObject err=new JSONObject(out.toString("UTF-8")).optJSONObject("error");
            if(err==null)return "";
            for(String key:new String[]{"details","errors"}){
                JSONArray list=err.optJSONArray(key);if(list==null)continue;
                for(int i=0;i<Math.min(list.length(),32);i++){
                    JSONObject item=list.optJSONObject(i);if(item==null)continue;
                    String reason=GmailDiagnostics.reason(item.optString("reason"));if(!reason.isEmpty())return reason;
                }
            }
            return GmailDiagnostics.reason(err.optString("status"));
        }catch(Exception e){return "";}
    }
    private static JSONObject get(String path,String token)throws Exception{
        HttpsURLConnection c=(HttpsURLConnection)new URL(ROOT+path).openConnection();
        try{
            c.setInstanceFollowRedirects(false);c.setUseCaches(false);c.setConnectTimeout(10000);c.setReadTimeout(12000);
            c.setRequestMethod("GET");c.setRequestProperty("Authorization","Bearer "+token);c.setRequestProperty("Accept","application/json");
            int code=c.getResponseCode();if(code!=200)throw new HttpFailure(code,errorReason(c.getErrorStream()));
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] b=new byte[8192];int n;while((n=in.read(b))!=-1){if(out.size()+n>1024*1024)throw new ResponseTooLarge();out.write(b,0,n);}
                return new JSONObject(out.toString("UTF-8"));
            }
        }finally{c.disconnect();}
    }
}
