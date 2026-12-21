# Preserve existing launcher component for in-place updates.
-keepnames class jp.neko.moneyocr.LedgerActivity
# PDFBox Android's optional JPEG2000 raster decoder is not used for text extraction.
-dontwarn com.gemalto.jp2.JP2Decoder

# Preserve the OS notification access component across upgrades.
-keepnames class jp.neko.moneyocr.ReceiptNotificationService

# JNI names must remain stable in minified release builds.
-keep class jp.neko.moneyocr.LedgerNative { native <methods>; }
