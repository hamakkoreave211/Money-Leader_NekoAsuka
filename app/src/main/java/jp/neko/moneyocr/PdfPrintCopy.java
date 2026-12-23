package jp.neko.moneyocr;

import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;
import java.io.OutputStream;
import java.util.function.BooleanSupplier;

/** Copy the original, already verified document without rasterizing its pages. */
final class PdfPrintCopy {
    private PdfPrintCopy() {}
    static void copy(InputStream in, OutputStream out, BooleanSupplier cancelled) throws IOException {
        byte[] buffer = new byte[32768];
        while (true) {
            if (cancelled.getAsBoolean()) throw new InterruptedIOException("Print cancelled");
            int n = in.read(buffer);
            if (n == -1) break;
            if (cancelled.getAsBoolean()) throw new InterruptedIOException("Print cancelled");
            out.write(buffer, 0, n);
        }
        if (cancelled.getAsBoolean()) throw new InterruptedIOException("Print cancelled");
        out.flush();
    }
}
