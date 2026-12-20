package jp.neko.moneyocr;
public final class GmailDiagnosticsTest {
    public static void main(String[] args){
        if(!"api_error".equals(GmailDiagnostics.outcome(403,GmailDiagnostics.reason("SERVICE_DISABLED"))))throw new AssertionError("API disabled");
        if(!"reauth".equals(GmailDiagnostics.outcome(403,GmailDiagnostics.reason("insufficientPermissions"))))throw new AssertionError("scope");
        if(!"reauth".equals(GmailDiagnostics.outcome(401,"")))throw new AssertionError("401");
        if(!"retry".equals(GmailDiagnostics.outcome(403,GmailDiagnostics.reason("rateLimitExceeded"))))throw new AssertionError("quota");
        if(!"api_error".equals(GmailDiagnostics.outcome(400,"")))throw new AssertionError("400");
        if(!GmailDiagnostics.http("list",400,"").contains("Amazonメール検索：HTTP 400"))throw new AssertionError("stage");
        if(!GmailDiagnostics.failure("profile","timeout").contains("タイムアウト"))throw new AssertionError("timeout");
        String secret="my-email@example.test bearer secret";
        if(!GmailDiagnostics.reason(secret).isEmpty()||GmailDiagnostics.http(secret,400,secret).contains(secret)||GmailDiagnostics.failure(secret,secret).contains(secret))throw new AssertionError("private info");
        System.out.println("PASS: Gmail HTTP status, known Google reasons, safe stage/diagnostics, privacy");
    }
}
