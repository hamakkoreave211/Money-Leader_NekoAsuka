package jp.neko.moneyocr;

public class LogoBranchStyleTest {
    public static void main(String[] args) {
        String[][] samples={
            {"KATO","ホビーセンターカトー","オンライン"},
            {"KATO【オンライン】","ホビーセンターカトー","オンライン"},
            {"ホビーセンターカトー 東京店","ホビーセンターカトー","東京店"},
            {"Google Play","Google Play","オンライン"},
            {"モノタロウ","モノタロウ","オンライン"},
            {"Yahoo!ショッピング","Yahooショッピング","オンライン"},
            {"Yahoo！フリマ","Yahoo!フリマ","オンライン"},
            {"マクドナルド【北野田駅東口店】","マクドナルド","北野田駅東口店"},
            {"マクドナルド","マクドナルド","マクドナルド"},
            {"ABC MARTオンラインストア","ABC-MART","オンライン"},
            {"セブン-イレブン　南海天下茶屋駅","セブンイレブン","南海天下茶屋駅店"},
            {"東豊精工Yahoo!ショップ","東豊精工","オンライン"},
            {"駿河屋","駿河屋","駿河屋"},
            {"不明店舗","",""},
        };
        for(String[] v:samples){
            String name=LogoBranchStyle.name(v[0]),branch=LogoBranchStyle.branch(v[0],name);
            if(!name.equals(v[1])||!branch.equals(v[2]))throw new AssertionError(v[0]+": "+name+" / "+branch);
        }
        if(!LogoBranchStyle.caption("オンライン").equals("【オンライン】"))throw new AssertionError("caption");
        if(LogoBranchStyle.colors("モノタロウ")[1]!=0xfffff2c7||LogoBranchStyle.colors("Yahoo!フリマ")[0]!=0xffef1630||LogoBranchStyle.colors("Yahooショッピング")[0]!=0xffef1630)throw new AssertionError("palette");
        if(LogoBranchStyle.matrix("Yahoo!フリマ").length!=20||LogoBranchStyle.matrix("モノタロウ").length!=20||LogoBranchStyle.matrix("マクドナルド")!=null)throw new AssertionError("matrix");
        System.out.println("PASS: 14 merchant cases, caption punctuation, Yahoo/Monotaro palettes and matrix");
    }
}
