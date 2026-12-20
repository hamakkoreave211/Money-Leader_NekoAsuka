package jp.neko.moneyocr;
import android.app.job.JobService;
import android.app.job.JobParameters;
public final class GmailSyncJobService extends JobService {
    @Override public boolean onStartJob(JobParameters params){return GmailConnector.silent(this,true,()->new android.os.Handler(getMainLooper()).post(()->jobFinished(params,false)));}
    @Override public boolean onStopJob(JobParameters params){GmailConnector.stopJob(this);return true;}
}
