package jp.neko.moneyocr;

import java.nio.ByteBuffer;
import java.nio.charset.*;
import java.util.Base64;
import java.util.Locale;
import java.util.regex.*;

/** In-memory text decoding. Does not fetch URLs or render active HTML. */
final class GmailBodyText {
    static final int MAX_BYTES=131072;
    private static final Pattern CHARSET=Pattern.compile("charset\\s*=\\s*[\"']?([a-zA-Z0-9_-]+)",Pattern.CASE_INSENSITIVE);
    private static final Pattern ENTITY=Pattern.compile("&(?:#(?:x[0-9a-fA-F]{1,6}|[0-9]{1,7})|[a-zA-Z]{2,8});");
    static String decode(String data,int declared,String contentType,boolean html){
        if(data==null||data.isEmpty()||declared<=0||declared>MAX_BYTES||data.length()>((MAX_BYTES+2)/3)*4+4)return null;
        try{
            byte[] bytes=Base64.getUrlDecoder().decode(data);
            if(bytes.length!=declared||bytes.length>MAX_BYTES)return null;
            Matcher matcher=CHARSET.matcher(contentType==null?"":contentType);
            String charset=matcher.find()?matcher.group(1).toLowerCase(Locale.ROOT):"utf-8";
            if(!charset.matches("utf-8|utf8|us-ascii|ascii|shift_jis|shift-jis|windows-31j|cp932|iso-2022-jp|euc-jp"))return null;
            Charset cs=Charset.forName(charset);
            String text=cs.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
            if(html)text=htmlText(text);
            if(text.length()>GmailDetails.MAX_TEXT)return null;
            text=GmailDetails.normal(text).trim();
            return text.isEmpty()?null:text;
        }catch(IllegalArgumentException|CharacterCodingException e){return null;}
    }
    static String htmlText(String html){
        // Bounded input, ignore executable/style/quoted-content blocks; strip all attributes.
        String s=html.replaceAll("(?is)<!--.*?-->"," ")
            .replaceAll("(?is)<(head|script|style|noscript|blockquote)(?:\\s[^>]*)?>.*?</\\1\\s*>"," ")
            .replaceAll("(?is)<(?:br|hr)(?:\\s[^>]*)?/?>|</(?:td|th|tr|p|div|li|h[1-6])\\s*>","\n")
            .replaceAll("(?s)<[^>]*>"," ");
        Matcher m=ENTITY.matcher(s);StringBuffer b=new StringBuffer();
        while(m.find()){
            String v=m.group();String decoded=" ";
            try{
                if(v.startsWith("&#")){
                    int k=v.startsWith("&#x")?Integer.parseInt(v.substring(3,v.length()-1),16):Integer.parseInt(v.substring(2,v.length()-1));
                    if(Character.isValidCodePoint(k)&&!(k>=0xd800&&k<=0xdfff))decoded=new String(Character.toChars(k));
                }else{
                    switch(v.toLowerCase(Locale.ROOT)){
                        case "&nbsp;":decoded=" ";break;
                        case "&yen;":decoded="¥";break;
                        case "&amp;":decoded="&";break;
                        case "&lt;":decoded="<";break;
                        case "&gt;":decoded=">";break;
                        case "&quot;":decoded="\"";break;
                        case "&apos;":decoded="'";break;
                    }
                }
            }catch(RuntimeException ignored){}
            m.appendReplacement(b,Matcher.quoteReplacement(decoded));
        }
        m.appendTail(b);return b.toString();
    }
}
