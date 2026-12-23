package jp.neko.moneyocr;

import android.app.job.JobParameters;
import android.app.job.JobService;
import android.os.Handler;
import android.os.Looper;
import java.util.HashMap;
import java.util.concurrent.atomic.AtomicBoolean;

/** No WebView, ledger writes, or UI interaction in a background connection check. */
public final class ChatSyncJobService extends JobService {
    private final Handler main=new Handler(Looper.getMainLooper());
    private final HashMap<Integer,Run> runs=new HashMap<>();
    private static final class Run {
        final AtomicBoolean active=new AtomicBoolean(true);
        Thread worker;
    }
    @Override public boolean onStartJob(JobParameters params){
        int id=params.getJobId();
        if((id!=ChatSyncScheduler.DAILY_JOB&&id!=ChatSyncScheduler.TEST_JOB)||!ChatSyncLink.enabled(this))return false;
        Run previous=runs.remove(id);
        if(previous!=null){previous.active.set(false);previous.worker.interrupt();}
        Run run=new Run();
        runs.put(id,run);
        run.worker=new Thread(()->{
            boolean retry=false;
            try{org.json.JSONObject status=ChatSyncLink.check(this,id==ChatSyncScheduler.TEST_JOB?"test":"daily",run.active::get);
                retry=ChatSyncPolicy.retry(status.optString("backgroundResult"));}
            catch(Exception ignored){retry=true;}
            final boolean again=retry;
            main.post(()->{
                if(runs.get(id)==run){runs.remove(id);if(run.active.getAndSet(false))jobFinished(params,again&&ChatSyncLink.enabled(this));}
            });
        },"ledger-chat-sync-job");
        run.worker.start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters params){
        Run run=runs.remove(params.getJobId());
        if(run!=null){run.active.set(false);run.worker.interrupt();}
        return ChatSyncLink.enabled(this);
    }
    @Override public void onDestroy(){
        for(Run run:runs.values()){run.active.set(false);run.worker.interrupt();}
        runs.clear();super.onDestroy();
    }
}
