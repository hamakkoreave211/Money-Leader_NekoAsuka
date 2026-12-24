package jp.neko.moneyocr;

import android.app.job.JobParameters;
import android.app.job.JobService;
import android.os.Handler;
import android.os.Looper;
import java.util.concurrent.atomic.AtomicBoolean;

/** Background preflight reads only the chosen document, never writes the ledger. */
public class AutoDeltaProbeJobService extends JobService {
    private final Handler main=new Handler(Looper.getMainLooper());
    private Run current;
    private static final class Run {
        final AtomicBoolean active=new AtomicBoolean(true);
        Thread worker;
    }
    protected int jobId(){return AutoDeltaScheduler.JOB_ID;}
    protected boolean linked(){return AutoDeltaLink.linked(this);}
    protected void ensureScheduled(){AutoDeltaScheduler.ensure(this);}
    protected boolean probe(java.util.function.BooleanSupplier active)throws Exception{return AutoDeltaLink.probe(this,active);}
    @Override public boolean onStartJob(JobParameters params){
        if(params.getJobId()!=jobId())return false;
        if(!linked()){ensureScheduled();return false;}
        stopCurrent();
        Run run=new Run();current=run;
        run.worker=new Thread(()->{
            boolean retry=false;
            try{retry=probe(run.active::get);}
            catch(Exception ignored){retry=true;}
            final boolean again=retry;
            main.post(()->{if(current==run){current=null;if(run.active.getAndSet(false))jobFinished(params,again&&linked());}});
        },"ledger-delta-probe");
        run.worker.start();return true;
    }
    private void stopCurrent(){
        Run run=current;current=null;
        if(run!=null){run.active.set(false);if(run.worker!=null)run.worker.interrupt();}
    }
    @Override public boolean onStopJob(JobParameters params){stopCurrent();return linked();}
    @Override public void onDestroy(){stopCurrent();super.onDestroy();}
}
