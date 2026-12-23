package jp.neko.moneyocr;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;

/** The authorized delta document is checked independently of the notification permission. */
final class AutoDeltaScheduler {
    static final int JOB_ID=73105;
    private static JobScheduler scheduler(Context c){return (JobScheduler)c.getSystemService(Context.JOB_SCHEDULER_SERVICE);}
    static boolean ensure(Context c){
        JobScheduler s=scheduler(c);if(s==null)return false;
        try{
            if(!AutoDeltaLink.linked(c)){s.cancel(JOB_ID);return false;}
            JobInfo j=s.getPendingJob(JOB_ID);
            if(j!=null&&j.isPeriodic()&&j.isPersisted()&&j.getIntervalMillis()==AutoDeltaProbePolicy.INTERVAL_MILLIS)return true;
            return s.schedule(new JobInfo.Builder(JOB_ID,new ComponentName(c,AutoDeltaProbeJobService.class))
                .setPeriodic(AutoDeltaProbePolicy.INTERVAL_MILLIS).setPersisted(true)
                .setRequiresBatteryNotLow(true).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setBackoffCriteria(60_000L,JobInfo.BACKOFF_POLICY_EXPONENTIAL).build())==JobScheduler.RESULT_SUCCESS;
        }catch(RuntimeException e){return false;}
    }
    static boolean scheduled(Context c){
        try{JobScheduler s=scheduler(c);return s!=null&&s.getPendingJob(JOB_ID)!=null;}catch(RuntimeException e){return false;}
    }
    private AutoDeltaScheduler(){}
}
