package jp.neko.moneyocr;

/** Reuses the cancellable read-only probe lifecycle, with a separate document. */
public final class ItemEvidenceProbeJobService extends AutoDeltaProbeJobService {
    @Override protected int jobId(){return ItemEvidenceScheduler.JOB_ID;}
    @Override protected boolean linked(){return ItemEvidenceLink.linked(this);}
    @Override protected void ensureScheduled(){ItemEvidenceScheduler.ensure(this);}
    @Override protected boolean probe(java.util.function.BooleanSupplier active)throws Exception{return ItemEvidenceLink.probe(this,active);}
}
