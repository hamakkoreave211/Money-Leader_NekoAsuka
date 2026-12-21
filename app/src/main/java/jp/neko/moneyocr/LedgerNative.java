package jp.neko.moneyocr;

import java.util.regex.Pattern;

/** Rust core via a small JNI bridge; amount parsing retains its existing Java fallback. */
final class LedgerNative {
    private static final Pattern YEN = Pattern.compile("(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)");
    private static volatile boolean nativeAvailable = load();
    private static boolean load() {
        try { System.loadLibrary("ledger_native"); return true; }
        catch (LinkageError | SecurityException e) { return false; }
    }
    private static native long parseAmountNative(String input);
    private static native int[] classifyBatchV1Native(byte[] incoming, byte[] known);
    /** No automatic fallback to a different reconciliation algorithm. */
    static int[] classifyBatchV1(byte[] incoming, byte[] known) {
        if (!nativeAvailable) return new int[]{-4};
        try { return classifyBatchV1Native(incoming, known); }
        catch (LinkageError | SecurityException e) { return new int[]{-4}; }
    }
    static boolean available() { return nativeAvailable; }
    static long parseAmount(String input) {
        if (nativeAvailable) {
            try { return parseAmountNative(input); }
            catch (LinkageError | SecurityException e) { nativeAvailable = false; }
        }
        return parseAmountJava(input);
    }
    static long parseAmountJava(String input) {
        if (input == null || !YEN.matcher(input).matches()) return -1;
        try {
            long n = Long.parseLong(input.replace(",", ""));
            return n >= 0 && n <= 999999999L ? n : -1;
        } catch (NumberFormatException e) { return -1; }
    }
    private LedgerNative() {}
}
