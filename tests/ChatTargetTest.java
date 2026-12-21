package jp.neko.moneyocr;
public class ChatTargetTest {
    public static void main(String[] args) {
        String id="11111111-2222-3333-4444-555555555555";
        String url="https://chatgpt.com/c/"+id;
        String custom="https://chatgpt.com/g/g-A1-b_2/c/"+id;
        for(String input:new String[]{url," "+url+"/?locale=ja#fragment ",custom})
            if(!ChatHandoff.normalizeTarget(input).equals(input.startsWith("https://chatgpt.com/g/")?custom:url))throw new AssertionError("valid target");
        for(Object input:new Object[]{null,123,true,"", "http://chatgpt.com/c/"+id,"https://evil.test/c/"+id,"https://chatgpt.com.evil.test/c/"+id,"https://chatgpt.com@evil.test/c/"+id,"https://chatgpt.com/share/"+id,"https://chatgpt.com/c/short","https://chatgpt.com/c/"+id+"/extra","https://chatgpt.com/c/"+id+"\nhttps://evil.test","javascript:alert(1)"})
            if(ChatHandoff.normalizeTarget(input)!=null)throw new AssertionError("bad target accepted");
        System.out.println("PASS: original ChatGPT conversation only; native URL allowlist, canonical path and rejected shared/malicious input");
    }
}
