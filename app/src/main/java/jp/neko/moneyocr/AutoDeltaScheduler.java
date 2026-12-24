package jp.neko.moneyocr;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;

/** The authorized delta document is checked independently of the notification permission. */
final class AutoDeltaScheduler {
    static final int JOB_ID=73105;
    private static JobScheduler scheduler(Context c){return (JobScheduler)c.getSystemService(Context.JOB_SCHEDULER_SERVICE);}
    static boolean ensure(Context c){return ensure(c,JOB_ID,AutoDeltaProbeJobService.class,()->AutoDeltaLink.linked(c));}
    static boolean ensure(Context c,int jobId,Class<? extends android.app.job.JobService> service,java.util.function.BooleanSupplier linked){
        JobScheduler s=scheduler(c);if(s==null)return false;
        try{
            if(!linked.getAsBoolean()){s.cancel(jobId);return false;}
            JobInfo j=s.getPendingJob(jobId);
            if(j!=null&&j.isPeriodic()&&j.isPersisted()&&j.getIntervalMillis()==AutoDeltaProbePolicy.INTERVAL_MILLIS)return true;
            return s.schedule(new JobInfo.Builder(jobId,new ComponentName(c,service))
                .setPeriodic(AutoDeltaProbePolicy.INTERVAL_MILLIS).setPersisted(true)
                .setRequiresBatteryNotLow(true).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setBackoffCriteria(60_000L,JobInfo.BACKOFF_POLICY_EXPONENTIAL).build())==JobScheduler.RESULT_SUCCESS;
        }catch(RuntimeException e){return false;}
    }
    static boolean scheduled(Context c){return scheduled(c,JOB_ID);}
    static boolean scheduled(Context c,int jobId){
        try{JobScheduler s=scheduler(c);return s!=null&&s.getPendingJob(jobId)!=null;}catch(RuntimeException e){return false;}
    }
    private AutoDeltaScheduler(){}
}
