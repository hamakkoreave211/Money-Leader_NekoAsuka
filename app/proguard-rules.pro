# Preserve existing launcher component for in-place updates.
-keepnames class jp.neko.moneyocr.LedgerActivity

# Preserve the OS notification access component across upgrades.
-keepnames class jp.neko.moneyocr.ReceiptNotificationService

# JNI names must remain stable in minified release builds.
-keep class jp.neko.moneyocr.LedgerNative { native <methods>; }

# Persisted JobScheduler components must keep their class names across upgrades.
-keepnames class jp.neko.moneyocr.AutoDeltaProbeJobService
-keepnames class jp.neko.moneyocr.ItemEvidenceProbeJobService
