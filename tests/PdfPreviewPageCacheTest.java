package jp.neko.moneyocr;

final class PdfPreviewPageCacheTest {
    static final class Image {
        final long bytes;
        Image(long bytes){this.bytes=bytes;}
    }
    static void check(boolean result,String message){if(!result)throw new AssertionError(message);}
    public static void main(String[] args){
        long mib=1024L*1024;
        PdfPreviewPageCache<Image> cache=new PdfPreviewPageCache<>(16*mib,i->i.bytes);
        Image lowA=new Image(mib),lowB=new Image(mib),a=new Image(12*mib),b=new Image(12*mib),c=new Image(12*mib);
        cache.setVisible(1,2);cache.put(1,lowA);cache.put(2,lowB);
        cache.put(1,a);check(cache.getVisible(1)==a&&cache.getVisible(2)==lowB,"upgrade must not remove adjacent page");
        cache.put(2,b);check(cache.getVisible(1)==a&&cache.getVisible(2)==b,"both 12 MiB pages stay pinned");
        for(int i=3;i<30;i++)cache.put(i,new Image(12*mib));
        check(cache.getVisible(1)==a&&cache.getVisible(2)==b&&cache.offscreenBytes()<=16*mib,"offscreen churn cannot evict visible pages");
        cache.setVisible(2,3);cache.put(3,c);
        check(cache.getVisible(2)==b&&cache.getVisible(3)==c,"scroll retains boundary page");
        cache.setVisible(1,2);
        check(cache.getVisible(1)==a&&cache.getVisible(2)==b,"promote returning page before demoting departing page");
        cache.clear();check(cache.getVisible(1)==null&&cache.offscreenBytes()==0,"cleanup");
        for(int count=1;count<=12;count++){
            int w=PdfPreviewPageCache.targetWidth(2400,595,842,count,true);
            double pixels=(double)w*w*842/595;
            check(w<=2400&&pixels<=3_200_000d&&pixels*count*4<=24d*mib+1,"visible budget "+count);
            check(PdfPreviewPageCache.targetWidth(2400,595,842,count,false)<=640,"defer large render");
        }
        check(PdfPreviewPageCache.targetWidth(1100,842,595,2,true)>PdfPreviewPageCache.targetWidth(1100,842,595,2,false),"refinement increases resolution");
        System.out.println("PASS: visible PDF pages survive high-resolution replacements, offscreen eviction and scroll; render budget and deferred refinement");
    }
}
