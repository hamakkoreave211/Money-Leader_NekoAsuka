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

## Ver.1.0.17 帳簿の文字・チャージ摘要
各帳簿の取引セル（現金・預金・電子決済・総勘定元帳・関連明細）を太字表示。チャージの摘要はチャージ【チャージ元➡決済サービス名】。原本の区分・名称が明らかな場合のみ表記し、チャージ元不明の場合は明示する。ポイント還元の科目・緑色・金額・収支処理は変更しない。表示変更のため保存データとP番号を変更しない。

## Ver.1.0.18 帳簿の色・店舗の区切り
支出の取引行は赤、収入は青、ポイント・残高還元は緑。PayPay（生計費）の支出科目・口座・内訳・金額も赤。チャージは出金側赤／入金側青とし、振替は収支に算入しない。総額は入出金別色、残高や見出しなどの中立情報は従来どおり。明細の店舗名にある - または － 区切りのみ全角空白1文字に揃える。商品名の型番・日付・取引番号と原本の店名・金額は変更せず、表示変更でP番号は進めない。

## Ver.1.0.19 集計ラベル・決済サービスのブランド表示
勘定科目別集計の全科目名・合計ラベルは通常色にし、金額のみ入金青・出金赤・還元緑。総勘定元帳の取引行の色は維持。電子決済のサービス欄は行色に影響されない独立したブランド風ワードマーク（CSS・文字のみ、外部画像なし）に変更。Amazon（未確認）の確認状態は維持し、決済未確定を確定済み扱いにしない。表示変更につきP番号・金額・原本データを維持。

## Ver.1.0.20 決済サービスのブランド風表示を洗練
PayPayの赤白マークと黒の文字、Amazonの小文字・橙の曲線、Paidyのピンク系配色など、公開ロゴ資料を参照して各サービスの識別用表記を調整。公式画像・登録ロゴをそのまま取り込まず、独自CSSと文字による軽量表現。未確認状態と取引色、データ・署名・P番号を維持。原画像、ネットワーク接続、追加外部フォントなし。

## Ver.1.0.21 PayPayの表示調整
PayPayの識別表示を赤背景・白文字・白マークの角丸ラベルに統一。その他のブランド表示、取引色、全保存データ、署名、P番号は変更しない。

## Ver.1.0.22 決済サービスラベルの統一
全決済サービスを幅132px、高さ28pxの角丸長方形で統一。PayPayの白いPは白い角丸正方形の枠で囲む。Amazonの黒文字・橙の曲線は淡いオレンジ背景、他サービスの既存ブランド表現は淡いグレー背景とする。未確認状態・取引方向色・保存データ・署名・P番号は維持。

## Ver.1.0.23 決済サービスの識別マーク・コンパクト化
ラベル幅112px、高さ28px、左右余白3px、ロゴとの間隔3pxを共通化。Amazonは従来のワードマーク、PayPayは従来の白P＋赤背景を維持。残る14の登録サービスにも前置識別マークとブランド風の配色を設定、未知のサービスは中立色と円マーク。公式画像なし・取引区分の色やデータには影響なし。

## Ver.1.0.24 サービス別電子決済帳簿
電子決済帳簿をサービスごとのドロップダウン・月別/年別切替へ統合。全帳簿共通の6列（日付、決済サービス、内訳、出金、入金、照合）、中央揃えバッジ。Amazon注文帳を会計欄から移し、Amazonの接尾辞を表示上削除、未確認額は実支払と分離。PayPay公式取引と登録済みの手入力取引を同じ表に表示、重複候補を保留し支払合計から除外。Paidy支払予定・照合、日付未確認注文、電子マネーの残高設定を保持。P番号・データ・署名変更なし。

## Ver.1.0.25 全帳簿の決済サービス統一
総勘定元帳・現金出納帳・預金出納帳・勘定科目別集計・会計表・電子決済帳簿で既存の共通ロゴを適用。用途等の接尾辞はロゴの外側に表示し、取引色を継承。科目名・口座名の文字列、内訳、金額、集計、P番号、署名は変更しない。

## Ver.1.0.26 日付・支出金額の表示統一
総勘定元帳の日付列を中央揃え。現金・預金出納帳、勘定科目別集計、収支計算書、総勘定元帳、電子決済、Paidy予定表の出金額と合計を赤字の▲付き表記に統一。数値・集計・他の色・データ版は維持。Amazon注文とPaidy予定の別集計も維持。

## Ver.1.0.27 最終収支の赤い▲
全帳簿の明細・支出合計は赤字の金額のみ。最終収支（収入－支出）が負の場合だけ赤い▲を表示し、ゼロ・正の収支には付けない。途中残高・資産などの負数は通常のマイナス記号。既存の色、集計、データ、P番号、日付中央揃え、署名を維持。

## Ver.1.0.29 最終収支のみ赤い▲（確定仕様）
支出明細・支出合計・注文額は赤字の金額だけ。収入から支出を差し引いた最終収支が負の場合だけ赤い▲。現金出納帳、集計・会計の勘定科目別表、電子決済明細にも独立した収支差額行を追加。PayPay等の明細収支は資金移動・還元を含むため会計収支と区別。集計・取引データ・保存キー・データP番号には変更なし。

## Ver.1.0.30 Amazon注文収支（参考）
Amazon注文帳の最終行は注文収支（参考）として注文合計の負額を表示する。支払合計は従来通り別集計、注文額を現金・預金・会計収支・資産に加算しない。注文ゼロは▲なし。他の帳簿、保存キー、データP番号は維持。

## Ver.1.0.31 電子決済の入金合計
入出金合計（注文除外）の行で出金合計と入金合計をそれぞれ赤字・青字の右揃えで表示する。入金合計は既存の明細収支と同じ集計値（チャージ・還元含む）を再利用。注文参考額・注文収支、他帳簿、保存データ、P番号は変更なし。

## Ver.1.0.32 全帳簿の入出金合計の明示
現金出納帳・預金出納帳・集計と会計の勘定科目別表・総勘定元帳・電子決済帳簿の入出金合計を明示し、入金青字・出金赤字・ゼロも表示・太字を共通化。収支計算書は収入合計と支出合計の別行、資産残高・注文参考額・支払予定は独立表示を維持。最終収支の赤字のみ▲。算出式・既存データ・保存キー・P番号は変更なし。

## Ver.1.0.33 正式アイコン
Household Ledger（深紅背景・白革表紙・金色装飾・黒イタリック体・黒罫線2本）の正式採用アイコンを384×384 WebPに軽量化し、drawable-nodpi/ic_ledger.webp に独立配置。元の原寸画像はAPK・ソースに含めない。パッケージ名・保存キー・取引データ・P番号・帳簿機能を維持。

### Ver.1.0.34
Notebook layout with centrally aligned English italic headings, contents, previous/next controls and title-only swipe navigation. Existing accounting, storage, icon and data revision remain unchanged.

### Ver.1.0.35
Handwritten italic UI throughout the notebook. Embedded SIL OFL font subsets (Caveat and Noto Serif CJK JP), with fallback for characters outside the subset. Brand wordmarks, data, ledger semantics, native application and P version are unchanged. Font notices are embedded in the HTML.

### Ver.1.0.36 — Aurelia Ledger
Illustrated payment identifiers, Monthly Statement with account-consistent monthly totals, income/expense pie and expense breakdown, and local native A4 PDF export via Android document picker. Package ID, signing identity, saved data and data revision are unchanged.

### Ver.1.0.37
Japanese monthly report, read-only cash/bank/general/electronic ledgers included in PDF. Klee One SemiBold (OFL), packaged locally from pinned Google Fonts source. Coloured service badges have brush-stroke texture and upright marks. Existing package, data, keys and calculations unchanged.

### Ver.1.0.38
メルペイを楽天ペイの直前に配置。電子決済ページの明細反映ショートカットと専用関数を削除。DataのJSONバックアップ・差分取り込み・確認登録は従来どおり。保存データ・会計集計・P番号・アプリID・署名同一。

### Ver.1.0.39
Reconcileページおよび専用連携先メニュー・イベント・CSSを削除。目次・戻る／進む・タイトルスワイプ・ページ数は9ページに統一。公式明細の取引間照合と帳簿反映データ作成はChatGPTで行い、Importで確認済み差分を取り込む。Settingsのバックアップ復元、既存手入力・照合記録、重複防止、会計計算、P番号、アプリID、署名を維持。

### Ver.1.0.40
Paidyの直後にUber Eatsの購入サービス帳簿と識別マークを追加。Uber Eatsのチャージ・残高を推定しない。月別PDFに角丸色付きグラフカード、金額と割合の分離、内容計測に基づく列幅、読みやすい行間、ブランド風サービスバッジを適用。総勘定元帳の未確認商品名と店舗名の改行は表示のみで原文・金額を保持する。データ・会計・P番号・署名を維持。
