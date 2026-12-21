package jp.neko.moneyocr;
/** Fixed read-only task brief. Not an agent invocation or account credential. */
final class ChatHandoff {
    static final String PACKAGE="com.openai.chatgpt";
    static final String PROMPT=
        "Aurelia Ledgerの取引取得・全帳簿照合を依頼します。\n"+
        "対象は2026年10月1日以降（日本時間）。本人が利用するりそな銀行・ゆうちょ銀行、PayPay、Amazon、Paidy、メルペイ、メルカリ、楽天ペイ、Uber Eats、Google Playの公式履歴、許可済みメール・通知・取引ファイルを読み取り専用で確認してください。\n"+
        "既に許可済みのコネクタや公式サイトを利用し、認証やサイト許可が必要なら本人に安全な操作を依頼してください。パスワード・認証コードはチャットに入力させないでください。購入・送金・決済・契約・設定変更は行わないでください。取得できないサイトは明示し、公式明細の提供を依頼してください。\n"+
        "本人の最新版の非公開バックアップを照合基準とし、実支払・返金と注文・チャージ・振替・ポイント・予定を区別してください。取引IDを優先し、日付・金額だけで同一と断定せず、未確認や相違は保留してください。既存記帳の二重計上・手動修正の上書きを禁止します。\n"+
        "既存の承認済み差分反映手順に適合する明細のみを提案し、既存の定期配信タスクの唯一の書込先・配信者・連番・バックアップ基準を維持してください。別経路では書き込まず、未接続なら差分案と確認手順を提示してください。\n"+
        "保存後の最新版バックアップまたはアプリの反映結果が確認できる場合に限り、現金出納帳、預金出納帳、電子決済帳、購入履歴、総勘定元帳、収支計算書の整合性確認を行い、取得・照合・反映・要確認件数と未検証箇所を報告してください。反映結果が未取得なら完了と報告しないでください。";
    static String normalizeTarget(Object raw){
        if(!(raw instanceof String))return null;
        String v=((String)raw).trim();
        if(v.isEmpty()||v.length()>256)return null;
        java.util.regex.Matcher m=java.util.regex.Pattern.compile("^https://chatgpt\\.com(/(?:g/g-[A-Za-z0-9_-]{1,100}/)?c/[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})/?(?:[?#][^\\s]*)?$").matcher(v);
        return m.matches()?"https://chatgpt.com"+m.group(1):null;
    }
    private ChatHandoff(){}
}
