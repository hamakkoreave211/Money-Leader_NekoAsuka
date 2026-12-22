package jp.neko.moneyocr;

/** Display-only merchant names, branch captions and palette; matches the WebView projection. */
final class LogoBranchStyle {
    private LogoBranchStyle(){}
    private static final String[] RETAILERS={"ホビーセンターカトー","ABC-MART","Yahoo!フリマ","Yahooショッピング","モノタロウ","セブンイレブン","マクドナルド","ケンタッキーフライドチキン","メルカリ","EVANGELION STORE","ブックオフ","駿河屋","タグアーツ","東豊精工","Joshin web"};
    private static final String[] ONLINE={"ホビーセンターカトー","モノタロウ","Amazon","Google Play","Yahooショッピング","Yahoo!フリマ","メルカリ","Joshin web","Uber Eats"};
    private static boolean includes(String[] names,String name){for(String n:names)if(n.equals(name))return true;return false;}
    static boolean online(String name){return includes(ONLINE,name);}
    static String canonical(String input){
        return input.trim().replaceFirst("(?i)^KATO(?=$|[ 　【（(]|オンライン)","ホビーセンターカトー").replaceFirst("(?i)^ABC[ 　-]*MART","ABC-MART").replaceFirst("(?i)^Yahoo[!！]?\\s*ショッピング|^ヤフーショッピング","Yahooショッピング").replaceFirst("(?i)^Yahoo[!！]?\\s*フリマ|^ヤフーフリマ","Yahoo!フリマ").replaceFirst("^セブン[－-]イレブン","セブンイレブン").replaceFirst("(?i)^BOOK[ 　-]*OFF","ブックオフ").replaceFirst("(?i)^エヴァンゲリオン[ 　]*ストア|^EVANGELION[ 　]+STORE","EVANGELION STORE").replaceFirst("(?i)^Joshin[ 　]+web","Joshin web");
    }
    static String name(String value){
        String v=canonical(value);
        for(String b:RETAILERS)if(v.startsWith(b))return b;
        for(String b:ONLINE)if(v.startsWith(b))return b;
        return "";
    }
    static String branch(String value,String name){
        if(name.isEmpty())return "";
        String b=canonical(value).substring(name.length()).replaceAll("^[\\s　]+|[\\s　]+$","");
        if(b.length()>=2&&((b.startsWith("【")&&b.endsWith("】"))||(b.startsWith("（")&&b.endsWith("）"))||(b.startsWith("(")&&b.endsWith(")"))))b=b.substring(1,b.length()-1).replaceAll("^[\\s　]+|[\\s　]+$","");
        if(b.equals("南海天下茶屋駅"))b+="店";
        if(b.matches("(?i)(?:オンライン(?:ストア|ショップ|購入|取引)?|ネット(?:通販|購入|ショップ)?|通販|公式(?:オンライン)?(?:サイト|ショップ)|Yahoo[!！]?(?:ショップ|ショッピング|フリマ))"))return "オンライン";
        return b.isEmpty()?(online(name)?"オンライン":includes(RETAILERS,name)?name:""):b;
    }
    static String caption(String branch){return "【"+branch+"】";}
    static int[] colors(String name){
        switch(name){
            case "ホビーセンターカトー":return new int[]{0xffffffff,0xff033701};
            case "モノタロウ":return new int[]{0xffb5121b,0xfffff2c7};
            case "Yahooショッピング":return new int[]{0xffc90823,0xffffffff};
            case "Yahoo!フリマ":return new int[]{0xffc90823,0xffffffff};
            case "マクドナルド":return new int[]{0xffffcb05,0xffb40804};
            case "セブンイレブン":return new int[]{0xff106a2e,0xffffffff};
            case "Google Play":return new int[]{0xff252525,0xffffffff};
            case "Amazon":return new int[]{0xff382416,0xfffff2c7};
            case "Uber Eats":return new int[]{0xff172014,0xff42bd25};
            case "メルカリ":return new int[]{0xffffffff,0xffbf2424};
            case "ABC-MART":return new int[]{0xffa51a18,0xfffce807};
            case "ケンタッキーフライドチキン":return new int[]{0xff171717,0xffffffff};
            case "EVANGELION STORE":return new int[]{0xffe8d6ff,0xff460076};
            case "ブックオフ":return new int[]{0xff174a93,0xffffe332};
            case "駿河屋":return new int[]{0xff183d9b,0xffffffff};
            case "タグアーツ":return new int[]{0xff59341b,0xffa4dfdc};
            case "東豊精工":return new int[]{0xff183d9b,0xffc8def5};
            case "Joshin web":return new int[]{0xffffffff,0xffbd1010};
            case "PayPay":return new int[]{0xffffffff,0xffcd1022};
            case "Paidy":return new int[]{0xffc10e49,0xfffce0e8};
            case "メルペイ":return new int[]{0xff006b70,0xfffff8e6};
            case "楽天ペイ":return new int[]{0xffb70017,0xfffce2dc};
            case "d払い":return new int[]{0xffffffff,0xffb90027};
            case "au PAY":return new int[]{0xffffffff,0xffbc3908};
            case "Suica":return new int[]{0xffffffff,0xff176b24};
            case "ICOCA":return new int[]{0xff154b9b,0xffdcf4fb};
            case "PASMO":return new int[]{0xffb90e53,0xfff3edf0};
            case "WAON":return new int[]{0xff193780,0xffdcf4fb};
            case "nanaco":return new int[]{0xff171717,0xfffff4b5};
            case "楽天Edy":return new int[]{0xff252525,0xffffffff};
            case "FamiPay":return new int[]{0xff006d37,0xffffffff};
            case "QUICPay":return new int[]{0xff182b8e,0xffd9f0ff};
            case "iD":return new int[]{0xff27211d,0xffffe641};
            case "りそな銀行":return new int[]{0xff17672a,0xfff1f9d0};
            case "ゆうちょ銀行":return new int[]{0xffffffff,0xff126b29};
            case "その他電子決済":return new int[]{0xff59341b,0xfffff3d9};
            default:return new int[]{0xff292929,0xffffffff};
        }
    }
    static float[] matrix(String name){
        if(name.equals("Yahooショッピング")||name.equals("Yahoo!フリマ"))return new float[]{1.5f,-.25f,-.25f,0,0,-.1f,.55f,.55f,0,0,-.1f,.55f,.55f,0,0,0,0,0,1,0};
        if(name.equals("モノタロウ"))return new float[]{1,0,0,0,0,0,.95f,0,0,0,0,0,.78f,0,0,0,0,0,1,0};
        return null;
    }
}
