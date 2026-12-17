package jp.neko.moneyocr;

import android.graphics.Rect;
import com.google.mlkit.vision.text.Text;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONException;

/** Serializes recognized lines in decoded-image pixel coordinates, without image bytes. */
final class OcrResultJson {
    private OcrResultJson() {}
    static String encode(String id, Text result, int width, int height) throws JSONException {
        JSONObject out = new JSONObject();
        out.put("id", id).put("text", result.getText()).put("width", width).put("height", height);
        JSONArray lines = new JSONArray();
        for (Text.TextBlock block : result.getTextBlocks()) {
            for (Text.Line line : block.getLines()) {
                Rect r = line.getBoundingBox();
                if (r == null) continue;
                lines.put(new JSONObject().put("text", line.getText()).put("left", r.left)
                    .put("top", r.top).put("right", r.right).put("bottom", r.bottom));
            }
        }
        return out.put("lines", lines).toString();
    }
}
