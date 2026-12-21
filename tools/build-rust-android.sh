#!/usr/bin/env bash
# Install the four rustup targets first. Compile outside Gradle so the native
# compiler and each imported archive are explicit and reproducible.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
ndk="${ANDROID_HOME:?Set ANDROID_HOME}/ndk/27.2.12479018"
case "$(uname -s)" in
    Linux) host=linux-x86_64;;
    Darwin) host=darwin-x86_64;;
    *) echo "Use Linux CI or a supported Unix Android NDK host." >&2; exit 1;;
esac
bin="$ndk/toolchains/llvm/prebuilt/$host/bin"
test -d "$bin"
for pair in aarch64-linux-android:aarch64-linux-android armv7-linux-androideabi:armv7a-linux-androideabi i686-linux-android:i686-linux-android x86_64-linux-android:x86_64-linux-android; do
    target="${pair%%:*}"
    clang="${pair##*:}"
    envkey="CARGO_TARGET_$(printf '%s' "$target" | tr '[:lower:]-' '[:upper:]_')_LINKER"
    test -x "$bin/${clang}28-clang"
    env "$envkey=$bin/${clang}28-clang" cargo +1.85.1 build --locked --release --target "$target" --manifest-path "$root/app/src/main/rust/Cargo.toml" --target-dir "$root/app/src/main/rust/target"
    test -s "$root/app/src/main/rust/target/$target/release/libledger_amount.a"
done
