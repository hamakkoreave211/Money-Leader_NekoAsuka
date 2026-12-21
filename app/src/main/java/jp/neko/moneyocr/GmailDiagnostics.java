package jp.neko.moneyocr;

/** Only fixed, non-personal diagnoses are permitted to leave the native Gmail client. */
final class GmailDiagnostics {
    static String stage(String code){
        switch(code){
            case "auth":return "Google認可";
            case "profile":return "アカウント確認";
            case "list":return "取引メール検索";
            case "message":return "明細の取得";
            case "body":return "対象メール本文の解析";
            case "save":return "明細保存";
            case "schedule":return "定期取得";
            default:return "Gmail連携";
        }
    }
    static String reason(String raw){
        if(raw==null)return "";
        switch(raw){
            case "SERVICE_DISABLED":case "accessNotConfigured":return "api_disabled";
            case "ACCESS_TOKEN_SCOPE_INSUFFICIENT":case "insufficientPermissions":case "insufficientAuthenticationScopes":return "scope";
            case "authError":case "UNAUTHENTICATED":case "invalidCredentials":return "auth";
            case "rateLimitExceeded":case "userRateLimitExceeded":case "dailyLimitExceeded":case "RESOURCE_EXHAUSTED":case "quotaExceeded":return "quota";
            case "domainPolicy":case "ORG_RESTRICTION_VIOLATION":return "policy";
            case "invalidArgument":case "badRequest":case "INVALID_ARGUMENT":return "invalid";
            case "failedPrecondition":case "FAILED_PRECONDITION":return "precondition";
            default:return "";
        }
    }
    static String outcome(int status,String reason){
        if("api_disabled".equals(reason)||"policy".equals(reason)||"precondition".equals(reason))return "api_error";
        if(status==401||"auth".equals(reason)||"scope".equals(reason))return "reauth";
        if(status==429||status>=500||"quota".equals(reason))return "retry";
        if(status==403||status==400||status==404||status==405)return "api_error";
        return "retry";
    }
    static String http(String stage,int code,String reason){
        String detail;
        switch(reason){
            case "api_disabled":detail="Google CloudでGmail APIが無効、または反映待ちです。";break;
            case "scope":detail="Gmailの読み取り専用権限が不足しています。";break;
            case "auth":detail="Googleの認可が無効です。再認証が必要です。";break;
            case "quota":detail="Google側の利用制限です。時間をおいて再試行します。";break;
            case "policy":detail="Googleアカウントの組織ポリシーで制限されています。";break;
            case "precondition":detail="Gmailアカウントの利用条件を満たしていません。";break;
            case "invalid":detail="Google APIが取得要求を受理できませんでした。";break;
            default:detail=code==400?"取得要求が不正です。":code==401?"認可が無効です。":code==403?"アクセスが拒否されました。":code==404?"対象のAPIまたはアカウントが見つかりません。":code==429?"アクセス回数の上限です。":code>=500?"Google側で一時的な障害が発生しています。":"APIから正常な応答がありません。";
        }
        return stage(stage)+"：HTTP "+(code>=100&&code<=599?code:0)+" ／ "+detail;
    }
    static String failure(String stage,String category){
        String detail;
        switch(category){
            case "dns":detail="Googleの接続先を名前解決できません。";break;
            case "tls":detail="安全な通信の確立に失敗しました。";break;
            case "timeout":detail="通信がタイムアウトしました。";break;
            case "network":detail="ネットワーク通信に失敗しました。";break;
            case "json":detail="Googleの応答形式を読み取れません。";break;
            case "scope":detail="Gmail読み取り権限が許可されていません。";break;
            case "account":detail="Googleアカウントを確認できません。";break;
            case "storage":detail="端末に明細を保存できません。既存データは保持しています。";break;
            case "cursor":detail="検索の続き情報を再設定しました。再試行してください。";break;
            case "cancel":detail="認可を中止しました。";break;
            case "job":detail="Androidが定期処理を中断しました。";break;
            default:detail="処理を完了できませんでした。";
        }
        return stage(stage)+"："+detail;
    }
}
