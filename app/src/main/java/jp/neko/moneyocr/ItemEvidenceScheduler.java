package jp.neko.moneyocr;

import android.content.Context;

/** Separate reservation: ordinary delta and item supplements never share a job ID. */
final class ItemEvidenceScheduler {
    static final int JOB_ID=73106;
    static boolean ensure(Context c){return AutoDeltaScheduler.ensure(c,JOB_ID,ItemEvidenceProbeJobService.class,()->ItemEvidenceLink.linked(c));}
    static boolean scheduled(Context c){return AutoDeltaScheduler.scheduled(c,JOB_ID);}
    private ItemEvidenceScheduler(){}
}
