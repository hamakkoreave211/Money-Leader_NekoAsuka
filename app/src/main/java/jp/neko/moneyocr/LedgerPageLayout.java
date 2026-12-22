package jp.neko.moneyocr;

import java.util.List;

/** Pure pagination policy: keep a final detail with consecutive totals when it fits. */
final class LedgerPageLayout {
    static int end(int start,List<Float> heights,boolean[] joins,boolean[] footer,float available) {
        int n=heights.size(),end=start;float used=0;
        while(end<n){
            int next=end+1;
            while(next<n&&joins[next])next++;
            // Treat a final detail and all immediately following totals as one block.
            int groupEnd=next;
            while(next<n&&footer[next])next++;
            float group=0;for(int i=end;i<next;i++)group+=heights.get(i);
            if(used+group<=available){used+=group;end=next;continue;}
            if(used>0)break;
            // An oversized group can be split, but keep its last detail with totals
            // on the next page whenever the current page cannot fit the block.
            if(groupEnd<next){
                float last=heights.get(groupEnd-1);
                for(int i=groupEnd;i<next;i++)last+=heights.get(i);
                if(last<=available&&groupEnd-1>start){
                    while(end<groupEnd-1&&used+heights.get(end)<=available){used+=heights.get(end++);}
                    break;
                }
                // The caller can move an intact block past an introductory balance table.
                if(last>available)break;
            }
            while(end<next&&used+heights.get(end)<=available){used+=heights.get(end++);}
            break;
        }
        return end;
    }
}
