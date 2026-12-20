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
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Locale;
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
    private static Runnable completion;
    static SharedPreferences prefs(Context c){return c.getSharedPreferences("ledger_gmail_connection_v1",Context.MODE_PRIVATE);}
    private static AuthorizationRequest request(){return AuthorizationRequest.builder().setRequestedScopes(Collections.singletonList(new Scope(SCOPE))).build();}
    private static synchronized boolean current(long g){return generation==g&&running;}
    private static synchronized long begin(){if(running)return -1;running=true;return ++generation;}
    private static synchronized void finish(Context c,long g,String status,Runnable done){
        if(!current(g))return;
        running=false;awaitingConsent=false;jobGeneration=-1;completion=null;prefs(c).edit().putString("status",status).apply();if(done!=null)done.run();
    }
    static synchronized boolean schedule(Context c){
        JobScheduler s=(JobScheduler)c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if(s==null)return false;
        int minutes=AutoSyncCoordinator.minutes(c);
        if(!prefs(c).getBoolean("enabled",false)||minutes==0){s.cancel(JOB);return false;}
        try{
            JobInfo old=s.getPendingJob(JOB);
            if(old!=null&&old.getIntervalMillis()==minutes*60000L)return true;
            return s.schedule(new JobInfo.Builder(JOB,new ComponentName(c,GmailSyncJobService.class)).setPeriodic(minutes*60000L)
                .setPersisted(true).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setRequiresBatteryNotLow(true).build())==JobScheduler.RESULT_SUCCESS;
        }catch(RuntimeException e){return false;}
    }
    static synchronized JSONObject snapshot(Context c)throws JSONException{
        SharedPreferences p=prefs(c);boolean enabled=p.getBoolean("enabled",false);
        return new JSONObject().put("enabled",enabled).put("linked",enabled&&!p.getString("accountHash","").isEmpty())
            .put("status",running?"syncing":p.getString("status","off")).put("lastSuccess",p.getLong("lastSuccess",0))
            .put("scheduled",schedule(c)).put("rows",enabled?ReceiptInbox.gmailList(c):new JSONArray());
    }
    static void connect(Activity a){
        long g=begin();if(g<0)return;
        Context c=a.getApplicationContext();
        try{
            Identity.getAuthorizationClient(a).authorize(request()).addOnSuccessListener(r->{
                if(!current(g))return;
                if(r.hasResolution()){
                    try{synchronized(GmailConnector.class){if(!current(g))return;awaitingConsent=true;}a.startIntentSenderForResult(r.getPendingIntent().getIntentSender(),REQUEST,null,0,0,0);}
                    catch(Exception e){finish(c,g,"reauth",null);}
                }else receive(c,g,r,true,null);
            }).addOnFailureListener(e->finish(c,g,"reauth",null));
        }catch(RuntimeException e){finish(c,g,"reauth",null);}
    }
    static void activityResult(Activity a,int result,Intent data){
        long g; synchronized(GmailConnector.class){g=generation;if(!running||!awaitingConsent)return;awaitingConsent=false;}
        if(result!=Activity.RESULT_OK||data==null){finish(a,g,"cancelled",null);return;}
        try{receive(a.getApplicationContext(),g,Identity.getAuthorizationClient(a).getAuthorizationResultFromIntent(data),true,null);}
        catch(ApiException|RuntimeException e){finish(a,g,"reauth",null);}
    }
    static synchronized void disconnect(Context c){
        generation++;running=false;awaitingConsent=false;jobGeneration=-1;Runnable done=completion;completion=null;if(done!=null)done.run();
        // Retain the account pin and staged records so a different account cannot mix transactions.
        prefs(c).edit().putBoolean("enabled",false).putString("status","off").commit();schedule(c);
    }
    static void stopJob(Context c){synchronized(GmailConnector.class){if(running&&jobGeneration==generation){generation++;running=false;jobGeneration=-1;completion=null;prefs(c).edit().putString("status","retry").apply();}}}
    static boolean silent(Context context,boolean force,Runnable done){
        Context c=context.getApplicationContext();SharedPreferences p=prefs(c);
        if(!p.getBoolean("enabled",false)||AutoSyncCoordinator.minutes(c)==0||(!force&&System.currentTimeMillis()-p.getLong("lastAttempt",0)<5*60000L))return false;
        long g=begin();if(g<0)return false;
        synchronized(GmailConnector.class){if(!current(g))return false;if(done!=null){jobGeneration=g;completion=done;}}
        p.edit().putLong("lastAttempt",System.currentTimeMillis()).apply();
        try{
            Identity.getAuthorizationClient(c).authorize(request()).addOnSuccessListener(r->{
                if(!current(g))return;
                if(r.hasResolution())finish(c,g,"reauth",done);
                else receive(c,g,r,false,done);
            }).addOnFailureListener(e->finish(c,g,"reauth",done));
        }catch(RuntimeException e){finish(c,g,"retry",done);}
        return true;
    }
    private static void receive(Context c,long g,AuthorizationResult result,boolean interactive,Runnable done){
        String token=result.getAccessToken();
        if(token==null||token.isEmpty()||!result.getGrantedScopes().contains(SCOPE)){finish(c,g,"reauth",done);return;}
        new Thread(()->{
            String status="retry";
            try{status=fetch(c,g,token,interactive);}
            catch(HttpFailure e){status=(e.code==401||e.code==403)?"reauth":"retry";}
            catch(Exception ignored){}
            finish(c,g,status,done);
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
            if(interactive&&!p.edit().putBoolean("enabled",true).putString("accountHash",pin).putLong("lastAttempt",System.currentTimeMillis()).commit())return "retry";
            if(!p.getBoolean("enabled",false))return "off";
            schedule(c);
            anchor=p.getLong("scanAnchor",0);start=p.getLong("scanStart",0);page=p.getString("page","");
            if(anchor<=0||start<=0){anchor=System.currentTimeMillis();long completed=p.getLong("completedAnchor",0);start=completed<=0?anchor-30*DAY:Math.max(anchor-30*DAY,completed-DAY);page="";}
            if(!p.edit().putLong("scanAnchor",anchor).putLong("scanStart",start).putString("page",page).commit())return "retry";
        }
        // Process one bounded page per run; fixed window and persisted cursor avoid starving old messages.
        long after=start/1000;
        String query=GmailReceipt.QUERY+" after:"+after+" before:"+(anchor/1000+1);
        JSONObject list;
        try{list=get("messages?maxResults=25&fields=messages(id),nextPageToken&includeSpamTrash=false&q="+enc(query)+(page.isEmpty()?"":"&pageToken="+enc(page)),token);}
        catch(HttpFailure e){if(e.code==400&&!page.isEmpty()){synchronized(GmailConnector.class){if(current(g))p.edit().putString("page","").commit();}return "retry";}throw e;}
        JSONArray rows=list.optJSONArray("messages");if(rows==null)rows=new JSONArray();
        if(rows.length()>25)return "retry";
        for(int i=0;i<rows.length();i++){
            if(!current(g))return "off";
            String id=rows.getJSONObject(i).getString("id");if(!id.matches("[A-Za-z0-9_-]{1,128}"))return "retry";
            JSONObject msg;
            try{msg=get("messages/"+id+"?format=metadata&metadataHeaders=From&metadataHeaders=Subject&fields=internalDate,snippet,payload(headers)",token);}
            catch(HttpFailure e){if(e.code==404)continue;throw e;}
            JSONObject payload=msg.optJSONObject("payload");if(payload==null)continue;
            JSONArray headers=payload.optJSONArray("headers");if(headers==null)continue;
            String from="",subject="";
            for(int j=0;j<headers.length();j++){JSONObject h=headers.getJSONObject(j);String n=h.optString("name");if("From".equalsIgnoreCase(n))from=h.optString("value");if("Subject".equalsIgnoreCase(n))subject=h.optString("value");}
            ReceiptCandidate r=GmailReceipt.parse(from,subject,msg.optString("snippet",""));
            if(r==null)continue;
            long time=msg.optLong("internalDate",0);if(time<=0||time>System.currentTimeMillis()+DAY)continue;
            synchronized(GmailConnector.class){
                if(!current(g))return "off";
                ReceiptInbox.Result saved=ReceiptInbox.addGmail(c,r,"gmail:"+pin+":"+id,time);
                if(saved==ReceiptInbox.Result.FULL)return "full";
                if(saved!=ReceiptInbox.Result.SAVED&&saved!=ReceiptInbox.Result.DUPLICATE)return "retry";
            }
        }
        String next=list.optString("nextPageToken","");
        synchronized(GmailConnector.class){
            if(!current(g))return "off";
            SharedPreferences.Editor edit=p.edit().putLong("scanAnchor",next.isEmpty()?0:anchor).putString("page",next).putLong("lastSuccess",System.currentTimeMillis());
            if(next.isEmpty())edit.putLong("completedAnchor",anchor).remove("scanStart");
            if(next.length()>4096||!edit.commit())return "retry";
        }
        return next.isEmpty()?"ready":"more";
    }
    private static String enc(String s)throws Exception{return URLEncoder.encode(s,"UTF-8");}
    private static final class HttpFailure extends IOException {final int code;HttpFailure(int code){this.code=code;}}
    private static JSONObject get(String path,String token)throws Exception{
        HttpsURLConnection c=(HttpsURLConnection)new URL(ROOT+path).openConnection();
        try{
            c.setInstanceFollowRedirects(false);c.setConnectTimeout(10000);c.setReadTimeout(12000);
            c.setRequestMethod("GET");c.setRequestProperty("Authorization","Bearer "+token);c.setRequestProperty("Accept","application/json");
            int code=c.getResponseCode();if(code!=200)throw new HttpFailure(code);
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] b=new byte[8192];int n;while((n=in.read(b))!=-1){if(out.size()+n>1024*1024)throw new IOException();out.write(b,0,n);}
                return new JSONObject(out.toString("UTF-8"));
            }
        }finally{c.disconnect();}
    }
}
