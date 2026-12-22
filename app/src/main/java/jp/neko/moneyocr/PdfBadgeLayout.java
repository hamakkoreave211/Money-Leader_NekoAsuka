package jp.neko.moneyocr;

/** PDF points are a uniform scale of the WebView badge's CSS-pixel geometry.
 *  The art and caption are separate rows, never stretched as a combined image. */
final class PdfBadgeLayout {
    static final float TABLE_WIDTH=72f, GUTTER=4f;
    final float width, height, artWidth, artHeight, captionHeight, border, radius, fontSize, stroke, captionInset;
    PdfBadgeLayout(float width,boolean caption,boolean detail){
        float s=width/(detail?72f:128f);
        this.width=width;
        border=s;radius=(detail?2f:3f)*s;
        artWidth=width-2*border;artHeight=(detail?16f:30f)*s;
        captionHeight=caption?(detail?9f:14f)*s:0f;
        height=2*border+artHeight+captionHeight;
        fontSize=(detail?7f:11f)*s;stroke=detail?0:.10f*s;captionInset=8f*s;
    }
    float scaleX(float measured){return Math.min(1.08f,(artWidth-captionInset)/Math.max(.1f,measured));}
    static float tableColumn(float padding){return TABLE_WIDTH+GUTTER+2*padding;}
    static float tableHeight(boolean caption){return new PdfBadgeLayout(TABLE_WIDTH,caption,false).height;}
}
