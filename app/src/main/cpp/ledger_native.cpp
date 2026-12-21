#include <jni.h>
#include <stdint.h>
#include <stddef.h>

extern "C" int64_t ledger_parse_amount_utf16(const uint16_t*, size_t);

extern "C" JNIEXPORT jlong JNICALL
Java_jp_neko_moneyocr_LedgerNative_parseAmountNative(JNIEnv* env, jclass, jstring input) {
    if (!input) return -1;
    const jsize count = env->GetStringLength(input);
    const jchar* chars = env->GetStringChars(input, nullptr);
    if (!chars) return -1; // a pending JVM allocation error propagates normally
    const int64_t result = ledger_parse_amount_utf16(chars, static_cast<size_t>(count));
    env->ReleaseStringChars(input, chars);
    return static_cast<jlong>(result);
}

extern "C" int32_t ledger_reconcile_batch_v1(const uint8_t*, size_t, const uint8_t*, size_t, int32_t*, size_t);

extern "C" JNIEXPORT jintArray JNICALL
Java_jp_neko_moneyocr_LedgerNative_classifyBatchV1Native(JNIEnv* env, jclass, jbyteArray incoming, jbyteArray known) {
    constexpr jsize row = 116, maxIncoming = 1024, maxKnown = 20000;
    // Result format: status followed by two ints per incoming row on success.
    jint result[1 + maxIncoming * 2] = {};
    jsize resultLen = 1;
    if (!incoming || !known) result[0] = -1;
    else {
        const jsize n = env->GetArrayLength(incoming), k = env->GetArrayLength(known);
        if (n > maxIncoming * row || k > maxKnown * row) result[0] = -2;
        else if (n % row || k % row) result[0] = -1;
        else {
            jbyte* a = n ? env->GetByteArrayElements(incoming, nullptr) : nullptr;
            if (n && !a) return nullptr; // JVM allocation exception
            jbyte* b = k ? env->GetByteArrayElements(known, nullptr) : nullptr;
            if (k && !b) {
                if (a) env->ReleaseByteArrayElements(incoming, a, JNI_ABORT);
                return nullptr;
            }
            static_assert(sizeof(jint) == sizeof(int32_t));
            result[0] = ledger_reconcile_batch_v1(reinterpret_cast<const uint8_t*>(a), static_cast<size_t>(n),
                reinterpret_cast<const uint8_t*>(b), static_cast<size_t>(k), result + 1, static_cast<size_t>(n / row * 2));
            if (a) env->ReleaseByteArrayElements(incoming, a, JNI_ABORT);
            if (b) env->ReleaseByteArrayElements(known, b, JNI_ABORT);
            if (result[0] == 0) resultLen += n / row * 2;
        }
    }
    jintArray out = env->NewIntArray(resultLen);
    if (out) env->SetIntArrayRegion(out, 0, resultLen, result);
    return out;
}
