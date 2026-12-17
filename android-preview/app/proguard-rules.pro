# Preserve the existing activity/launcher shortcut component names across updates.
-keepnames class jp.neko.moneyocr.LedgerActivity
-keepnames class jp.neko.moneyocr.MainActivity
# Keep ML Kit OCR components and JNI entry points conservatively: do not trade
# bundled Japanese recognition behavior for smaller DEX bytecode.
-keep class com.google.mlkit.** { *; }
-keep class com.google.android.gms.internal.mlkit_vision_** { *; }
-keepclasseswithmembernames,includedescriptorclasses class * {
    native <methods>;
}
