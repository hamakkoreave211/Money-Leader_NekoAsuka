# Local Java/UI build with verified native libraries

Ver.1.0.167 changes Java/UI code only. The four native libraries are reused byte-for-byte from the verified Ver.1.0.166 CI unsigned APK (SHA-256 18d00f2a803ce0a06335652874502728567f17046673cacff4c4047fe7288311, commit 55ada4700e55ad71607876dbbed5d5e370786b42). The release font bytes are also retained.

`gradle :app:assembleRelease -PledgerPrebuiltNative` uses `app/src/prebuilt/jniLibs` and does not require NDK/Rust recompilation. The original full native build remains the default; compile Rust using tools/build-rust-android.sh before running it.

This build mode preserves the four existing ABIs. Native hashes are checked against both the previous and new APK. No financial data, password or private signing key belongs in this source package.
