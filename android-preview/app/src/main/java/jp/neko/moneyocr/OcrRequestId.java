package jp.neko.moneyocr;

/** Shared request ID policy. Pass a trusted internal request ID only. */
final class OcrRequestId {
    private OcrRequestId() {}
    static String resolve(String internalId) {
        if (internalId == null) return java.util.UUID.randomUUID().toString();
        if (!internalId.matches("[A-Za-z0-9_-]{1,80}")) throw new IllegalArgumentException("Invalid OCR request ID");
        return internalId;
    }
}
