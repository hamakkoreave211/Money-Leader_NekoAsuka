#include <jni.h>
#include "amount_parser.h"

extern "C" JNIEXPORT jlong JNICALL
Java_jp_neko_moneyocr_LedgerNative_parseAmountNative(JNIEnv* env, jclass, jstring input) {
    if (!input) return -1;
    const jsize count = env->GetStringLength(input);
    const jchar* chars = env->GetStringChars(input, nullptr);
    if (!chars) return -1; // a pending JVM allocation error propagates normally
    const int64_t result = ledger::parse_amount(chars, static_cast<size_t>(count));
    env->ReleaseStringChars(input, chars);
    return static_cast<jlong>(result);
}
