package jp.neko.moneyocr;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/** Only newly posted notifications from specifically enabled receipt sources are processed. */
public final class ReceiptNotificationService extends NotificationListenerService {
    private long connectedAt=Long.MAX_VALUE;
    @Override public void onListenerConnected(){super.onListenerConnected();connectedAt=System.currentTimeMillis();}
    @Override public void onListenerDisconnected(){connectedAt=Long.MAX_VALUE;super.onListenerDisconnected();}
    @Override public void onNotificationPosted(StatusBarNotification sbn){
        if(sbn==null)return;
        try{
            String pkg=sbn.getPackageName();
            long enabled=ReceiptInbox.enabledSince(this,pkg),time=sbn.getPostTime();
            // Filter package and opt-in before touching message content. Never fetch notification history.
            if(enabled<=0||time<enabled||time<connectedAt)return;
            Notification n=sbn.getNotification();
            if(n==null||(n.flags&(Notification.FLAG_GROUP_SUMMARY|Notification.FLAG_ONGOING_EVENT))!=0||n.extras==null)return;
            Bundle extra=n.extras;
            CharSequence title=extra.getCharSequence(Notification.EXTRA_TITLE),body=extra.getCharSequence(Notification.EXTRA_BIG_TEXT);
            if(body==null)body=extra.getCharSequence(Notification.EXTRA_TEXT);
            ReceiptCandidate candidate=ReceiptCandidate.fromNotification(pkg, title==null?"":title.toString(), body==null?"":body.toString());
            if(candidate!=null)ReceiptInbox.add(this,candidate,pkg+"\n"+sbn.getKey()+"\n"+time,time,pkg);
        }catch(RuntimeException ignored){/* Do not log notification or personal data. */}
    }
}
