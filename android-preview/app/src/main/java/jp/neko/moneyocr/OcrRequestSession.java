package jp.neko.moneyocr;

/** Single outstanding WebView OCR request; no ledger data is persisted here. */
final class OcrRequestSession {
    private String active;
    synchronized boolean begin(String id, String mode) {
        if (active != null || id == null || mode == null || !validMode(mode)) return false;
        try { active = OcrRequestId.resolve(id); return true; }
        catch (IllegalArgumentException e) { return false; }
    }
    static boolean validMode(String mode) {
        if(mode==null)return false;
        switch (mode) {
            case "vending": case "receipt": case "note": case "support": case "resona": case "jp": return true;
            default: return false;
        }
    }
    synchronized boolean finish(String id) {
        if (active == null || !active.equals(id)) return false;
        active = null; return true;
    }
    synchronized String current() { return active; }
}
