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
        if(LogoBranchStyle.colors("モノタロウ")[1]!=0xfffff2c7||LogoBranchStyle.colors("Yahoo!フリマ")[0]!=0xffc90823||LogoBranchStyle.colors("Yahooショッピング")[0]!=0xffc90823)throw new AssertionError("palette");
        if(LogoBranchStyle.matrix("Yahoo!フリマ").length!=20||LogoBranchStyle.matrix("モノタロウ").length!=20||LogoBranchStyle.matrix("マクドナルド")!=null)throw new AssertionError("matrix");
        PdfBadgeLayout single=new PdfBadgeLayout(72f,false,false),caption=new PdfBadgeLayout(72f,true,false);
        if(single.height!=18f||caption.height!=25.875f||single.artHeight!=caption.artHeight||single.artWidth!=caption.artWidth)throw new AssertionError("fixed art size");
        if(caption.fontSize!=6.1875f||caption.border!=.5625f||caption.radius!=1.6875f||Math.abs(caption.stroke-.05625f)>.00001f)throw new AssertionError("text and border scale");
        if(PdfBadgeLayout.tableColumn(4f)!=84f||caption.scaleX(20f)!=1.08f||caption.scaleX(150f)>=1f)throw new AssertionError("column/caption fit");
        for(float w:new float[]{36f,52f,72f,128f}){
            PdfBadgeLayout g=new PdfBadgeLayout(w,true,false);
            if(Math.abs(g.artHeight/w-30f/128f)>.0001f||Math.abs(g.height/w-46f/128f)>.0001f)throw new AssertionError("scale");
        }
        PdfBadgeLayout detail=new PdfBadgeLayout(72f*72/128,true,true);
        if(detail.height!=15.1875f||detail.fontSize!=3.9375f||detail.stroke!=0)throw new AssertionError("inline layout");
        System.out.println("PASS: PDF badge dimensions, caption width, same artwork with/without caption and fixed column width");
        System.out.println("PASS: 14 merchant cases, caption punctuation, Yahoo/Monotaro palettes and matrix");
    }
}
