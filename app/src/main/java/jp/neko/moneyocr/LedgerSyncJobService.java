package jp.neko.moneyocr;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** Android schedules this local health check. It never opens a website or fabricates a sync. */
public final class LedgerSyncJobService extends JobService {
    @Override public boolean onStartJob(JobParameters params){
        AutoSyncCoordinator.checkNotification(this,false);
        if(!AutoSyncPolicy.schedule(AutoSyncCoordinator.minutes(this),ReceiptNotificationService.allowed(this)))
            AutoSyncCoordinator.ensureScheduled(this);
        return false;
    }
    @Override public boolean onStopJob(JobParameters params){return false;}
}
