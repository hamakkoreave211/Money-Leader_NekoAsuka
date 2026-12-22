package jp.neko.moneyocr;
/** Fixed read-only task brief. Not an agent invocation or account credential. */
final class ChatHandoff {
    static final String PACKAGE="com.openai.chatgpt";
    static final String PROMPT=
        "チャッピーくん、Aurelia Ledgerの取引データ取得と全帳簿の照合、頼むにゃあ！✨(=^_^=)💕\n"+
        "2026年10月1日以降（日本時間）の本人のりそな銀行・ゆうちょ銀行、PayPay、Amazon、Paidy、メルペイ、メルカリ、楽天ペイ、Uber Eats、Google Playの公式履歴・許可済みメール・通知・明細を読み取り専用で確認してにゃ。\n"+
        "実支払・返金と注文・振替・チャージ・ポイント・予定を区別して、最新版の非公開バックアップと照合。取引IDを優先し、日付・金額だけで同一と断定しないでね。二重計上・確定済みの修正は禁止、相違は保留。オオサカガス→水道光熱費、KDDI→通信費（携帯代）、APソフトバンク→通信費（WiFi代）は摘要の部分一致の例だよ。正式な勘定科目名と登録済みルールを各帳簿に反映して、競合は要確認にゃ。\n"+
        "認証や許可が必要なら本人に安全な操作を依頼してね。パスワード・認証コードをチャットに入力させず、購入・送金・決済・契約・設定変更はしない。既存の定期配信タスクの唯一の差分書込先・配信者・連番・基準を維持し、未接続なら差分案のみ。\n"+
        "現金出納帳・預金出納帳・電子決済帳・購入履歴・総勘定元帳・収支計算書の取得・反映・要確認を報告。取得不能や反映結果の未確認を完了と報告しないでにゃ！";
    static final String CATEGORY_PROMPT="チャッピーくん、勘定科目の作成・登録、頼むにゃあ！✨(=^_^=)💕 本人の最新版明細を読み取り専用で確認して、店舗・購入品・摘要を分かりやすい科目にまとめてね。オオサカガス→水道光熱費、KDDI→通信費（携帯代）、APソフトバンク→通信費（WiFi代）は摘要の文字の部分一致例。競合や不明は要確認、確定済み科目・元の摘要・金額・日付は変更しないでにゃ。登録用JSONの形式： {\"schema\":\"aurelia-ledger-categories-v1\",\"categories\":{\"income\":[],\"expense\":[\"通信費（携帯代）\"]},\"rules\":[{\"kind\":\"expense\",\"match\":\"KDDI\",\"category\":\"通信費（携帯代）\"}]}。matchは部分一致用。僕が確認して正式な科目名に編集・登録できるように、お願いにゃ！";
    static final String LOGO_PROMPT="チャッピーくん、Aurelia Ledgerの企業ロゴ素材の作成、頼むにゃあ！✨(=^_^=)💕 本人提供・使用許諾のあるロゴで、企業名・シンボル・【実店舗名】または【オンライン】を枠内に中央配置。店舗名は同色の太字・横長、手書き風の質感とべた塗り、余計な装飾なし。KATOのレールなど既存資産は維持。未提供の素材は確認してね。画像を本人に渡してアプリで登録できるようにしてにゃ。取引データは変更しないでね！";
    static String normalizeTarget(Object raw){
        if(!(raw instanceof String))return null;
        String v=((String)raw).trim();
        if(v.isEmpty()||v.length()>256)return null;
        java.util.regex.Matcher m=java.util.regex.Pattern.compile("^https://chatgpt\\.com(/(?:g/g-[A-Za-z0-9_-]{1,100}/)?c/[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})/?(?:[?#][^\\s]*)?$").matcher(v);
        return m.matches()?"https://chatgpt.com"+m.group(1):null;
    }
    private ChatHandoff(){}
}
