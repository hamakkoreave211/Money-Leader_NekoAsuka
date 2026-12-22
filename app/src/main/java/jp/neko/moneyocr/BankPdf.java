package jp.neko.moneyocr;

import com.tom_roush.pdfbox.pdmodel.PDDocument;
import com.tom_roush.pdfbox.pdmodel.PDPage;
import com.tom_roush.pdfbox.text.PDFTextStripper;
import com.tom_roush.pdfbox.text.TextPosition;
import java.io.IOException;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** In-memory text extraction for the verified bank statement layout. */
final class BankPdf extends PDFTextStripper {
    private final JSONArray pages = new JSONArray();
    private JSONArray page;
    private float width,height;
    private boolean overflow;
    BankPdf() throws IOException { setSortByPosition(true); }
    @Override protected void startPage(PDPage p) throws IOException {
        super.startPage(p);
        width=p.getCropBox().getWidth();height=p.getCropBox().getHeight();
        if(width<=0 || height<=0 || p.getRotation()!=0) throw new IOException("layout");
        page=new JSONArray();pages.put(page);
    }
    // Let PDFBox resolve overprinted glyphs and layout before collecting text.
    @Override protected void writeString(String text, List<TextPosition> positions) throws IOException {
        for (TextPosition p : positions) appendPosition(p);
    }
    private void appendPosition(TextPosition p) {
        if(page==null || page.length()>=18000){overflow=true;return;}
        String t=p.getUnicode();
        if(t==null||t.isEmpty()||t.length()>16) return;
        float x=p.getXDirAdj()*595f/width,y=p.getYDirAdj()*841f/height;
        if(!Float.isFinite(x)||!Float.isFinite(y)||x<0||x>595||y<0||y>841)return;
        // Text is returned to the trusted in-app parser only, and discarded after review.
        try { page.put(new JSONArray().put(Math.round(x*10)/10.0).put(Math.round(y*10)/10.0).put(t)); }
        catch(JSONException e){overflow=true;}
    }
    static JSONObject read(byte[] bytes) throws IOException, JSONException {
        try(PDDocument doc=PDDocument.load(bytes)){
            int n=doc.getNumberOfPages();if(n<1||n>60||doc.isEncrypted())throw new IOException("pages");
            BankPdf strip=new BankPdf();strip.getText(doc);
            if(strip.overflow||strip.pages.length()!=n)throw new IOException("text limit");
            return new JSONObject().put("kind","bankpdf").put("pages",strip.pages);
        }
    }
}
