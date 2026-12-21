package jp.neko.moneyocr;

import java.util.regex.Pattern;

/** Small, optional C++ numerical parser; Java fallback preserves the same grammar and limits. */
final class LedgerNative {
    private static final Pattern YEN = Pattern.compile("(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)");
    private static volatile boolean nativeAvailable = load();
    private static boolean load() {
        try { System.loadLibrary("ledger_native"); return true; }
        catch (LinkageError | SecurityException e) { return false; }
    }
    private static native long parseAmountNative(String input);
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
