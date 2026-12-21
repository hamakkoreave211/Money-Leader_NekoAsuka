package jp.neko.moneyocr;

import android.app.Notification;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/** Capture selected transaction metadata even while the ledger screen is closed. */
public final class ReceiptNotificationService extends NotificationListenerService {
    private long since=Long.MAX_VALUE;
    static volatile boolean connected;
    // Android invokes listener, activity and JobService callbacks on the main thread.
    private static ReceiptNotificationService current;
    static boolean rescanActive(android.content.Context c){
        ReceiptNotificationService listener=current;
        return listener!=null&&connected&&allowed(c)&&listener.scanActive();
    }
    private boolean scanActive(){
        if(!connected||!allowed(this))return false;
        try{
            StatusBarNotification[] active=getActiveNotifications();
            if(active==null)return false;
            for(StatusBarNotification sbn:active)capture(sbn);
            return true;
        }catch(RuntimeException ignored){return false;}
    }
    static boolean allowed(android.content.Context c){
        NotificationManager m=(NotificationManager)c.getSystemService(NOTIFICATION_SERVICE);
        return m!=null&&m.isNotificationListenerAccessGranted(new ComponentName(c,ReceiptNotificationService.class));
    }
    @Override public void onListenerConnected(){
        super.onListenerConnected();
        if(!allowed(this)){connected=false;current=null;return;}
        since=ReceiptInbox.activate(this);connected=since!=Long.MAX_VALUE;if(!connected)return;
        current=this;
        // Recover still-active notifications posted since the first consent, not old notification history.
        scanActive();
    }
    @Override public void onListenerDisconnected(){
        since=Long.MAX_VALUE;if(current==this){current=null;connected=false;}
        if(!allowed(this))ReceiptInbox.deactivate(this);
        super.onListenerDisconnected();
    }
    @Override public void onDestroy(){if(current==this){current=null;connected=false;}since=Long.MAX_VALUE;super.onDestroy();}
    @Override public void onNotificationPosted(StatusBarNotification sbn){capture(sbn);}
    private void capture(StatusBarNotification sbn){
        if(sbn==null||!connected||!allowed(this))return;
        try{
            String pkg=sbn.getPackageName();long time=sbn.getPostTime();
            // System-provided package, not a name claimed in the notification.
            // Broader scanning requires the explicit in-app scope setting.
            boolean allApps=ReceiptInbox.allApps(this);
            if(time<since||getPackageName().equals(pkg)||!ReceiptCandidate.eligibleSource(pkg,allApps))return;
            Notification n=sbn.getNotification();
            if(n==null||(n.flags&(Notification.FLAG_GROUP_SUMMARY|Notification.FLAG_ONGOING_EVENT))!=0||n.extras==null)return;
            // Authentication, messaging and other private categories are never processed.
            // Known mail clients use their pre-existing receipt filter.
            if(Notification.CATEGORY_MESSAGE.equals(n.category)||Notification.CATEGORY_CALL.equals(n.category)
                ||Notification.CATEGORY_SYSTEM.equals(n.category)||Notification.CATEGORY_ERROR.equals(n.category)
                ||Notification.VISIBILITY_SECRET==n.visibility)return;
            Bundle extra=n.extras;
            if(extra.containsKey(Notification.EXTRA_MESSAGES))return;
            CharSequence title=extra.getCharSequence(Notification.EXTRA_TITLE);
            if(!ReceiptCandidate.activeSource(pkg)&&!ReceiptCandidate.unknownTitle(title==null?null:title.toString()))return;
            CharSequence body=extra.getCharSequence(Notification.EXTRA_BIG_TEXT);
            if(body==null)body=extra.getCharSequence(Notification.EXTRA_TEXT);
            ReceiptCandidate candidate=ReceiptCandidate.fromDeviceNotification(pkg,title==null?"":title.toString(),body==null?"":body.toString(),allApps);
            if(candidate!=null)ReceiptInbox.add(this,candidate,pkg+"\n"+sbn.getKey()+"\n"+time,time,pkg);
        }catch(RuntimeException ignored){/* no raw notification logging */}
    }
}
