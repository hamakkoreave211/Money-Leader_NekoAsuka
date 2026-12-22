package jp.neko.moneyocr;

import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.ToLongFunction;

/** Keep visible page images pinned independently of the bounded off-screen LRU.
 * A larger render replaces an existing image atomically; it cannot evict a
 * different visible page. All accesses are on the UI thread. */
final class PdfPreviewPageCache<T> {
    private final Map<Integer,T> visible=new HashMap<>();
    private final LinkedHashMap<Integer,T> spare=new LinkedHashMap<>(8,.75f,true);
    private final long spareLimit;
    private final ToLongFunction<T> bytes;
    private long spareBytes;
    private int first=0,last=-1;
    PdfPreviewPageCache(long spareLimit,ToLongFunction<T> bytes){
        this.spareLimit=spareLimit;this.bytes=bytes;
    }
    private boolean isVisible(int page){return page>=first&&page<=last;}
    void setVisible(int from,int to){
        if(first==from&&last==to)return;
        first=from;last=to;
        // Promote pages first so off-screen eviction cannot remove an incoming
        // page before it is reused in the current viewport.
        for(int i=from;i<=to;i++){
            T image=spare.remove(i);
            if(image!=null){spareBytes-=bytes.applyAsLong(image);visible.put(i,image);}
        }
        Iterator<Map.Entry<Integer,T>> it=visible.entrySet().iterator();
        while(it.hasNext()){
            Map.Entry<Integer,T> e=it.next();
            if(!isVisible(e.getKey())){int key=e.getKey();T image=e.getValue();it.remove();stash(key,image);}
        }
    }
    T getVisible(int page){return visible.get(page);}
    void put(int page,T image){if(isVisible(page))visible.put(page,image);else stash(page,image);}
    private void stash(int page,T image){
        T previous=spare.remove(page);if(previous!=null)spareBytes-=bytes.applyAsLong(previous);
        long n=bytes.applyAsLong(image);if(n>spareLimit)return;
        spare.put(page,image);spareBytes+=n;
        Iterator<Map.Entry<Integer,T>> it=spare.entrySet().iterator();
        while(spareBytes>spareLimit&&it.hasNext()){
            spareBytes-=bytes.applyAsLong(it.next().getValue());it.remove();
        }
    }
    long offscreenBytes(){return spareBytes;}
    void clear(){visible.clear();spare.clear();spareBytes=0;first=0;last=-1;}

    // Match the renderer's per-page cap and distribute a 24 MiB working
    // pixel budget among the current visible pages. The previous image remains
    // usable even if this target changes during scrolling or zoom.
    static int targetWidth(float screenWidth,int pageWidth,int pageHeight,int visiblePages,boolean refining){
        double budget=Math.min(3_200_000d,(24d*1024*1024/4)/Math.max(1,visiblePages));
        double cap=Math.min(budget,Math.sqrt(budget*Math.max(1,pageWidth)/Math.max(1,pageHeight)));
        int desired=Math.max(320,(int)Math.ceil(screenWidth/128d)*128);
        if(!refining)desired=Math.min(640,desired);
        return Math.max(1,(int)Math.floor(Math.min(Math.min(2400,desired),cap)));
    }
}
