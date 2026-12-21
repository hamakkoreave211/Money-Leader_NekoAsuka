# Ver.1.0.92 自動反映
- Google Driveの非公開の自動反映専用JSONを明示的に選択する。接続確認用・全データバックアップJSONとは別の読み取り専用SAF権限。ストリームIDを固定し、ファイルの更新番号は連番。ファイルIDを維持して同じファイルを更新する。
- アプリ前面で起動時・復帰時・60秒ごとに読み取り。端末のバックアップや手動操作と競合した場合は保留。バックグラウンドで帳簿を書き換えない。
- 現在の帳簿のdataRevisionと正規化JSON全体のSHA-256が一致している場合にのみ、既存の差分登録処理で一括保存。取引データやチェックポイントは同一保存。再読込・重複候補・支払情報の矛盾・別ストリーム・旧番号・欠番は自動重複計上しない。
- cash: 実際の現金決済の証拠。bank: 口座IDと公式銀行明細・残高。paypay: 公式CSVの明細IDを既存Rust判定でも確認。order/purchase/yahoo-mail-reference: 参考・購入・注文記録で、決済証拠なしに支出を追加しない。取引実在と資金移動は確定、科目だけ不明ならその他（要確認）。支払元や金額の相違は一括保留。手動編集機能は維持。
- 元帳・現金・銀行・電子決済・購入履歴・収支・PDFは既存の共通データ投影を使用。直接APIのないサービスのデータ取得そのものは未実装。この仕組みは公式データを照合した差分を受け取るものであり、ファイルに記載の根拠種別は公式事業者の署名を意味しない。
- 形式: seed = {"schema":"aurelia-ledger-auto-delta-v1","kind":"connection","streamId":"32桁の小文字hex","revision":0}。本番差分は kind:"delta", revision, baseRevision, baseHash, packet (neko-money-delta-v1), evidence。evidenceは各rowの順番に対応する {id,eventHash,status,funding,category,channels}。eventHashは実際の取引の安定した証拠IDのSHA-256（PayPayは公式CSVから算出した既存ID）。status=settled/reference, funding=cash/bank/paypay/reference, category=confirmed/review/reference。channels=official-csv/official-pdf/official-screen/bank-statement/receipt/handwritten-note/gmail/yahoo-mail/notification。最大100明細、512KiB。
- 生成ツール: node tools/create_auto_delta.cjs 最新バックアップ.json 照合済み明細差分.json 根拠.json STREAM_ID 新規出力.json。実データ・秘密鍵・個人情報をGitHubに登録しない。アプリ側は独立に検証する。バックアップが変わったら再照合。実取引の照合・ファイル更新には本人管理の最新版バックアップと取得済みデータが必要。
