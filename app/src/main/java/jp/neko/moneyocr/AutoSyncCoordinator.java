package jp.neko.moneyocr;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.service.notification.NotificationListenerService;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Periodically checks only the already-authorized notification listener.
 * Direct website/API synchronization remains off until an actual provider grant exists.
 */
final class AutoSyncCoordinator {
    static final int JOB_ID=73101;
    private static SharedPreferences prefs(Context c){return c.getSharedPreferences("ledger_periodic_sync",Context.MODE_PRIVATE);}
    static int minutes(Context c){int m=prefs(c).getInt("minutes",AutoSyncPolicy.DEFAULT_MINUTES);return AutoSyncPolicy.valid(m)?m:AutoSyncPolicy.DEFAULT_MINUTES;}
    static synchronized boolean configure(Context c,String raw){
        int m=AutoSyncPolicy.interval(raw);
        if(!prefs(c).edit().putInt("minutes",m).commit())return false;
        ensureScheduled(c);return true;
    }
    static synchronized boolean ensureScheduled(Context c) {
        JobScheduler scheduler=(JobScheduler)c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if(scheduler==null)return false;
        int m=minutes(c);
        try{
            if(!AutoSyncPolicy.schedule(m,ReceiptNotificationService.allowed(c))){scheduler.cancel(JOB_ID);return false;}
            JobInfo existing=scheduler.getPendingJob(JOB_ID);
            if(existing!=null&&existing.isPeriodic()&&existing.getIntervalMillis()==AutoSyncPolicy.millis(m)&&existing.isPersisted())return true;
            JobInfo job=new JobInfo.Builder(JOB_ID,new ComponentName(c,LedgerSyncJobService.class))
                .setPeriodic(AutoSyncPolicy.millis(m)).setPersisted(true).setRequiresBatteryNotLow(true).build();
            return scheduler.schedule(job)==JobScheduler.RESULT_SUCCESS;
        }catch(RuntimeException e){return false;}
    }
    static synchronized void checkNotification(Context c,boolean force){
        if(!AutoSyncPolicy.schedule(minutes(c),ReceiptNotificationService.allowed(c)))return;
        SharedPreferences p=prefs(c);long now=System.currentTimeMillis();
        if(!AutoSyncPolicy.due(now,p.getLong("lastHealthCheck",0L),force))return;
        boolean connected=ReceiptNotificationService.connected,requested=false;
        boolean scanned=connected&&ReceiptNotificationService.rescanActive(c);
        if(!scanned){
            try{NotificationListenerService.requestRebind(new ComponentName(c,ReceiptNotificationService.class));requested=true;}catch(RuntimeException ignored){}
        }
        p.edit().putLong("lastHealthCheck",now).putString("lastHealthResult",scanned?"active_scanned":requested?"rebind_requested":"not_connected").apply();
    }
    static JSONObject snapshot(Context c) throws JSONException{
        JSONObject result=new JSONObject().put("minutes",minutes(c)).put("scheduled",ensureScheduled(c))
            .put("allowed",ReceiptNotificationService.allowed(c)).put("listenerConnected",ReceiptNotificationService.connected)
            .put("lastHealthCheck",prefs(c).getLong("lastHealthCheck",0L))
            .put("lastHealthResult",prefs(c).getString("lastHealthResult","not_checked"))
            .put("authorizedApiCount",AutoSyncPolicy.authorizedApiCount());
        JSONArray sites=new JSONArray();
        for(OfficialConnections.Site s:OfficialConnections.SITES){
            String host=s.url.isEmpty()?"":java.net.URI.create(s.url).getHost();
            sites.put(new JSONObject().put("id",s.id).put("name",s.name).put("kind",s.kind).put("mode",s.mode)
                .put("host",host).put("openable",OfficialConnections.openable(s)).put("api",s.api));
        }
        return result.put("sites",sites);
    }
}
