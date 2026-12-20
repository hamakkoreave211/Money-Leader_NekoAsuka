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
    static boolean allowed(android.content.Context c){
        NotificationManager m=(NotificationManager)c.getSystemService(NOTIFICATION_SERVICE);
        return m!=null&&m.isNotificationListenerAccessGranted(new ComponentName(c,ReceiptNotificationService.class));
    }
    @Override public void onListenerConnected(){
        super.onListenerConnected();
        if(!allowed(this))return;
        since=ReceiptInbox.activate(this);connected=since!=Long.MAX_VALUE;if(!connected)return;
        // Recover still-active notifications posted since the first consent, not old notification history.
        try{StatusBarNotification[] active=getActiveNotifications();if(active!=null)for(StatusBarNotification sbn:active)capture(sbn);}catch(RuntimeException ignored){}
    }
    @Override public void onListenerDisconnected(){
        since=Long.MAX_VALUE;connected=false;
        if(!allowed(this))ReceiptInbox.deactivate(this);
        super.onListenerDisconnected();
    }
    @Override public void onDestroy(){connected=false;since=Long.MAX_VALUE;super.onDestroy();}
    @Override public void onNotificationPosted(StatusBarNotification sbn){capture(sbn);}
    private void capture(StatusBarNotification sbn){
        if(sbn==null||!connected||!allowed(this))return;
        try{
            String pkg=sbn.getPackageName();long time=sbn.getPostTime();
            // Filter the fixed allowlist before accessing any message content.
            if(!ReceiptCandidate.SOURCES.containsKey(pkg)||time<since)return;
            Notification n=sbn.getNotification();
            if(n==null||(n.flags&(Notification.FLAG_GROUP_SUMMARY|Notification.FLAG_ONGOING_EVENT))!=0||n.extras==null)return;
            Bundle extra=n.extras;
            CharSequence title=extra.getCharSequence(Notification.EXTRA_TITLE),body=extra.getCharSequence(Notification.EXTRA_BIG_TEXT);
            if(body==null)body=extra.getCharSequence(Notification.EXTRA_TEXT);
            ReceiptCandidate candidate=ReceiptCandidate.fromNotification(pkg,title==null?"":title.toString(),body==null?"":body.toString());
            if(candidate!=null)ReceiptInbox.add(this,candidate,pkg+"\n"+sbn.getKey()+"\n"+time,time,pkg);
        }catch(RuntimeException ignored){/* no raw notification logging */}
    }
}
