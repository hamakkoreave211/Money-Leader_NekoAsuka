Phase 6 staging: ML Kit success callback now serializes recognized text and line coordinates into an in-memory JSON result. Each standalone recognition has a UUID. Clear previous JSON on new recognition; serialization failure preserves legacy text output. No WebView delivery or external request ID mapping yet. No ledger changes. Android compilation and device tests pending.

WebView delivery helper and JS receiver added. Not wired into Activity; trusted local page and native request interface still required. Android compilation not performed.

Request ID policy added; standalone activity still generates its own ID. Trusted internal caller integration pending.

Added OcrRequestSession and standalone Java test; not yet wired to MainActivity or WebView.

- Replaced Set.of in session validation with switch for Android API 28 compatibility. Java 8 compilation and session assertions verified. MainActivity integration and Android build remain pending.

Standalone MainActivity now uses OcrRequestSession for recognition lifecycle. WebView request initiation and full Android build remain pending.

### WebView endpoint
Added OcrWebEndpoint to dispatch startOCR/cancelOCR on the UI thread with a local-page URL check. Not installed on a WebView yet. Installation must prevent all untrusted navigation and subframes; URL checking alone does not authenticate the calling frame. MainActivity handler, asset loader and actual ledger integration remain pending. Android compilation not verified.

### 2026-12-17: P187 Android integrated preview
- The native launcher hosts the exact P187-derived packaged page locally. Replaced the earlier uninstalled JavascriptInterface endpoint with an AndroidX WebMessageListener: trusted exact origin, main frame and page URL, with a restricted local asset loader and CSP.
- The existing ML Kit Activity is reused as a same-package activity-for-result, with request IDs, cancellation, result size validation and coordinates. Original raster file is transferred over a bounded, one-time local image endpoint, then kept in a Blob in the existing transient ledger review list; no automatic transaction insertion.
- JSON backup / restore uses the Android document picker plus existing validation and confirmation. Chrome and app storage are separate.
- Verification: Java request-session test passed (12 assertions); all six Java sources parsed by JDK compiler syntax parser. Node tests passed for bridge state, invalid/stale messages, cancellation, original image release, backup/restore, and P187 ledger integration with a mock DOM including balance parsing and storage key. No Android SDK or Gradle installed locally; this is not a compiled APK.
- PDF import / web OCR dependent features are deliberately excluded from the offline Android preview, and the browser P187 remains unchanged.

### 2026-12-17: actual Android build verification
- GitHub Actions branch phase6-android-preview, commit 5e145b24778fda57fefb34b9bbddb94b1274932d, run 49960150623.
- Fixed missing SDK command-line tools by explicitly provisioning Android 35 packages; fixed Kotlin stdlib duplicate classes with Kotlin BOM 1.8.22.
- Actual runner: bridge test, P187 mock UI test, 12 Java request-session assertions, compileDebugJavaWithJavac, checkDebugDuplicateClasses, packageDebug, assembleDebug all passed; BUILD SUCCESSFUL in 52s. No public APK upload.
- GitHub main P187 index blob remains 06f920d6239db534290b3fb1fbe1d541ecb5d69b. Local ZIP bundles the same compiled sources and build fixes. Real Android device testing and private APK delivery remain.

## P188（2026-12-17）
最新台帳HTMLを統合し、vendingモードに限り空OCR文字を許容して原画像を渡す。撮影・ファイル更新日メタデータをローカルで扱う。P187ビルド履歴は上記。P188のAPK再ビルドはGitHub Actions 49963285160で成功（JS回帰・Javaセッション検査・assembleDebug）。実機確認・安全なAPK配布は別途必要。

## P189（2026-12-17）
原本の入出金区分を優先した他行表記、全科目別収支、統合照合プルダウンを同梱HTMLに反映。Nodeのブリッジ・台帳・P189回帰テスト成功。振替は収支外で別掲し、資料の重複照合による増額を防止。Android実機でのOCRは未検証。
