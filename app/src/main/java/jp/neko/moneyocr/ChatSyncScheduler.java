package jp.neko.moneyocr;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;

/** Separate from Gmail and notification jobs; reads only the authorized document. */
final class ChatSyncScheduler {
    static final int DAILY_JOB=73103, TEST_JOB=73104;
    private static JobScheduler scheduler(Context c){return (JobScheduler)c.getSystemService(Context.JOB_SCHEDULER_SERVICE);}
    static boolean ensure(Context c){
        JobScheduler s=scheduler(c);if(s==null)return false;
        try{
            if(!ChatSyncLink.enabled(c)){cancel(c);return false;}
            JobInfo job=s.getPendingJob(DAILY_JOB);
            if(job!=null&&job.isPeriodic()&&job.isPersisted()&&job.getIntervalMillis()==ChatSyncPolicy.DAY_MILLIS)return true;
            return s.schedule(new JobInfo.Builder(DAILY_JOB,new ComponentName(c,ChatSyncJobService.class))
                .setPeriodic(ChatSyncPolicy.DAY_MILLIS).setPersisted(true)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setBackoffCriteria(60_000L,JobInfo.BACKOFF_POLICY_EXPONENTIAL).build())==JobScheduler.RESULT_SUCCESS;
        }catch(RuntimeException e){return false;}
    }
    static boolean test(Context c){
        JobScheduler s=scheduler(c);if(s==null||!ChatSyncLink.enabled(c))return false;
        try{
            if(s.getPendingJob(TEST_JOB)!=null)return true;
            return s.schedule(new JobInfo.Builder(TEST_JOB,new ComponentName(c,ChatSyncJobService.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setMinimumLatency(0).setBackoffCriteria(60_000L,JobInfo.BACKOFF_POLICY_EXPONENTIAL).build())==JobScheduler.RESULT_SUCCESS;
        }catch(RuntimeException e){return false;}
    }
    static boolean pending(Context c,int id){
        try{JobScheduler s=scheduler(c);return s!=null&&s.getPendingJob(id)!=null;}
        catch(RuntimeException e){return false;}
    }
    static void cancel(Context c){
        try{JobScheduler s=scheduler(c);if(s!=null){s.cancel(DAILY_JOB);s.cancel(TEST_JOB);}}
        catch(RuntimeException ignored){}
    }
}
