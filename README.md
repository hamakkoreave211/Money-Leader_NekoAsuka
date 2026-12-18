# ネコ飛鳥流金銭管理台帳 Ver.1.0.15
P194からの更新。APK版番号と帳簿データ版番号を分離する。データ版はP194を起点とし、非公開明細差分の確認・登録成功時のみ1増やす。複数行でも差分1件につき1増やし、手入力・設定・表示・本体改修・重複・失敗では増やさない。バックアップ復元は保存されたデータ版を復元し、旧バックアップはP194を基準とする。旧版と共存する新しいアプリID（jp.neko.moneyledger.v2）を採用する。WebView起点、保存キー、JSONスキーマを維持し、旧アプリからJSONバックアップでデータを移行する。旧版の削除は移行確認後に本人が判断する。銀行連携は問い合わせの回答待ちで未接続。
- `app/src/main/assets/index.html`: 帳簿UIと会計処理
- `app/src/main/assets/ledger-data.js`: 独立した明細差分の検証・統合
- `app/src/main/assets/ledger-files.js`: AndroidのローカルJSONファイル管理
- `app/src/main/res/drawable/ic_ledger.xml`: 独立したアイコン資産
- `tests/test_p195.cjs`: 非実機のJavaScript回帰試験
データは端末内保存。画像や個人明細をリポジトリ、APK、共有リンクへ入れない。画像から読み取った明細はアプリ外で原本と確認し、非公開の差分JSONを作る。
## 差分ファイル仕様
UTF-8 JSON、最大5MiB、1ファイル2000行以下。型は `cash`、`bank`、`order`、`support`。全件確認後のみ登録。既存明細と完全同条件の取引は登録済み候補として追加しない。同日同額の別取引候補は要確認。差分IDは使い回さない。
基本構造:
```json
{"schema":"neko-money-delta-v1","batchId":"unique_batch_id","rows":[]}
```
rowsは空でない配列。各行に一意のid、typeを指定する。cash / bank: date (YYYY-MM-DD)、kind (expense/income)、category、memo、amount (正の整数)。bankは既存accountId、任意passbookBalance（整数）。cashは任意store、payment、items（name、amount、任意category）。order: orderId（Amazon注文番号型）、date、amount、summary、sources（amazon/paidyの配列）、schedule（date、amountの配列）、任意installments。support: date、life、hair、total（内訳合計）。口座IDはアプリの明細反映画面で確認する。
同一注文の既存情報は上書きせず、不足情報のみ補完する。矛盾は明細の再確認が必要。
## ビルド
Java 17、Gradle 8.9、Android SDK 35。 `node tests/test_p195.cjs`、`gradle :app:assembleRelease`。旧版のパスワード喪失により本人承認の新しい署名鍵を使用する。新しい署名証明書と署名を検証し、旧版と共存して復元できることを確認してから正式採用する。秘密鍵・パスワードはソースに入れない。

## Ver.1.0.12 連携先と公式PayPay明細
銀行・Paidy・PayPay連携は未接続。Amazon注文履歴とPayPay公式CSVをChatGPTで確認・編集し、非公開JSON差分で追加する。原本CSVをAPKやGitに入れない。PayPayには独立した正規化明細型 `paypay`（`record` にハッシュ化ID、日付・時刻・取引区分・入出金・摘要・決済内訳）を追加。既存電子決済取引と照合候補を表示し、未照合明細を現金・預金・総資産に重複計上しない。PayPay原本パーサーは開発補助 `tools/paypay-csv.cjs` に独立し、APKには含めない。

## Ver.1.0.13 記帳修正
保存済みPayPay公式明細を、重複登録せずに会計表・集計・総勘定元帳・電子決済へ反映。支払額（ポイント込み）は支出、チャージは資金移動、獲得は収支対象外、返金は返金収入として表示。同日同額の既存PayPay支払候補は追加計上保留。りそなチャージの一意候補は二重計上を抑制。Amazon注文額は決済確定まで支払額と別集計で表示。現金・預金、開始残高不明のPayPay残高は捏造しない。保存済みP195の明細は本体更新後に再描画するだけで反映され、P番号は変更しない。

## Ver.1.0.14 表示名修正
Androidのアプリ名から「（新版）」を廃止。既存のアプリID・署名鍵・保存キー・P番号を維持。P195は非公開明細差分の反映済みデータ版であり、未反映状態をP195と偽装せず、P194から差分登録した時に進む。

## Ver.1.0.15 ポイント還元
ポイント還元・残高還元・内訳未確認の還元を独立科目として緑色表示。収支対象外・保存データ・P番号維持。

## Ver.1.0.16 店舗付きの簡潔な内訳
購入内訳は商品名【店舗名】、PayPay公式明細で商品名が不明なら商品名未確認【店舗名】。還元はポイント還元【店舗名】等。Yahoo!ショッピングのみ表記をYahooショッピングに統一し、他店舗やYahoo!フリマは区別。入出金・資金移動・店舗不明の摘要は既存情報を維持。Amazon注文帳は支払と別集計のまま。
PayPayの差分の record に任意の productName（確認済み商品名、支払い限定、160文字以内、1行）を指定できる。既存のハッシュIDと公式明細の全基本項目が一致する場合に限って欠けた商品名を追加し、金額・照合記録・行数は変更しない。既存商品名と矛盾する場合は保留・再確認。差分では実際の追加・補完のみPを進め、表示変更では進めない。正常反映と全体バックアップ確認後に使用済み差分を整理する。
