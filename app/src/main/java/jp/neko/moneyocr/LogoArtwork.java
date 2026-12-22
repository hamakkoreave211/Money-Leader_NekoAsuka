package jp.neko.moneyocr;

/** Original artwork remains unchanged; shared crop/key profiles mirror ledger-logo-artwork.js. */
final class LogoArtwork {
    private LogoArtwork(){}
    static final class Profile {
        final int left,top,right,bottom;final String mode;
        Profile(int l,int t,int r,int b,String m){left=l;top=t;right=r;bottom=b;mode=m;}
    }
    static Profile profile(String slug){
        switch(slug){
            case "abcmart":return new Profile(12,12,500,148,"yellow");
            case "amazon":return new Profile(70,9,454,113,"yellow");
            case "au":return new Profile(16,14,496,130,"red");
            case "bookoff":return new Profile(14,13,500,145,"yellow");
            case "dpay":return new Profile(17,12,496,132,"red");
            case "edy":return new Profile(12,10,500,113,"light");
            case "evangelion":return new Profile(13,11,500,147,"purple");
            case "famipay":return new Profile(16,10,496,113,"light");
            case "googleplay":return new Profile(12,8,500,87,"light");
            case "icoca":return new Profile(13,10,499,112,"light");
            case "id":return new Profile(30,10,482,112,"dark");
            case "joshin":return new Profile(13,12,499,146,"red");
            case "kato":return new Profile(25,10,489,151,"kato");
            case "katoonline":return new Profile(25,8,489,151,"kato");
            case "kfc":return new Profile(98,8,427,152,"light");
            case "mcdonalds":return new Profile(12,11,500,149,"red");
            case "mercari":return new Profile(17,8,496,80,"red");
            case "merpay":return new Profile(16,11,496,122,"light");
            case "monotaro":return new Profile(15,13,497,147,"light");
            case "nanaco":return new Profile(52,9,460,101,"dark");
            case "other":return new Profile(15,12,499,146,"yellow");
            case "paidy":return new Profile(16,13,496,120,"light");
            case "pasmo":return new Profile(70,11,470,74,"light");
            case "paypay":return new Profile(16,10,496,102,"red");
            case "quicpay":return new Profile(14,10,498,112,"light");
            case "rakuten":return new Profile(14,12,498,132,"light");
            case "resona":return new Profile(12,9,500,113,"light");
            case "seveneleven":return new Profile(15,13,497,147,"light");
            case "suica":return new Profile(35,9,477,108,"suica");
            case "surugaya":return new Profile(14,12,498,146,"light");
            case "tagarts":return new Profile(17,14,495,144,"tag");
            case "tohoseiko":return new Profile(17,14,495,144,"blue");
            case "ubereats":return new Profile(15,8,497,79,"dark");
            case "waon":return new Profile(45,10,467,65,"light");
            case "yahoo":return new Profile(14,12,498,148,"yahoo");
            case "yahooflea":return new Profile(14,12,498,148,"yahoo");
            case "yucho":return new Profile(15,9,497,106,"green");
            default:return null;
        }
    }
    static int alpha(String mode,int r,int g,int b){
        int min=Math.min(r,Math.min(g,b)),max=Math.max(r,Math.max(g,b));double v=0;
        switch(mode){
            case "light":case "yahoo":v=(188-min)*255.0/45;break;
            case "yellow":v=(174-Math.min(r,g))*255.0/45;break;
            case "red":v=(Math.max(g,b)-100)*255.0/48;break;
            case "purple":v=(g-105)*255.0/48;break;
            case "kato":case "green":v=(r-104)*255.0/45;break;
            case "dark":v=(150-max)*255.0/45;break;
            case "blue":v=(114-r)*255.0/48;break;
            case "tag":v=Math.max((155-g)*255.0/45,(r-g-6)*255.0/30);break;
            case "suica":v=Math.max((105-max)*255.0/35,(min-206)*255.0/32);break;
        }
        return (int)Math.round(Math.max(0,Math.min(255,v)));
    }
    private static final double[] LINEAR=new double[256];
    static {for(int i=0;i<256;i++){double x=i/255.0;LINEAR[i]=x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);}}
    private static double luminance(int r,int g,int b){return .2126*LINEAR[r]+.7152*LINEAR[g]+.0722*LINEAR[b];}
    static double contrast(int color,int bg){
        double a=luminance(color>>>16&255,color>>>8&255,color&255),z=luminance(bg>>>16&255,bg>>>8&255,bg&255);
        return (Math.max(a,z)+.05)/(Math.min(a,z)+.05);
    }
    static int readableInk(int argb,int bg){
        if(contrast(argb,bg)>=3.6)return argb;
        int r=argb>>>16&255,g=argb>>>8&255,b=argb&255,target=luminance(bg>>>16&255,bg>>>8&255,bg&255)>.28?0:255;
        double low=0,high=1;
        for(int i=0;i<9;i++){
            double t=(low+high)/2;int trial=0xff000000|((int)Math.round(r+(target-r)*t)<<16)|((int)Math.round(g+(target-g)*t)<<8)|(int)Math.round(b+(target-b)*t);
            if(contrast(trial,bg)>=3.6)high=t;else low=t;
        }
        return (argb&0xff000000)|((int)Math.round(r+(target-r)*high)<<16)|((int)Math.round(g+(target-g)*high)<<8)|(int)Math.round(b+(target-b)*high);
    }
    private static int lightCut(String slug){
        switch(slug){case "icoca":case "quicpay":return 132;case "resona":return 143;case "merpay":return 159;case "rakuten":return 160;case "paidy":return 170;case "surugaya":return 166;case "googleplay":return 162;default:return 0;}
    }
    static int keyedAlpha(String slug,String mode,int r,int g,int b){
        int cut=lightCut(slug);return cut==0?alpha(mode,r,g,b):(int)Math.round(Math.max(0,Math.min(255,(cut-Math.min(r,Math.min(g,b)))*255.0/45)));
    }
    static double weight(String slug){
        switch(slug){case "nanaco":case "googleplay":case "pasmo":case "yahoo":case "yahooflea":case "mercari":case "ubereats":return .74;
        case "kato":case "katoonline":case "waon":case "surugaya":case "id":return 1.15;default:return .92;}
    }
    static float heightFactor(String slug){
        switch(slug){case "waon":case "pasmo":case "yahoo":case "yahooflea":case "mercari":case "ubereats":case "googleplay":case "nanaco":return 1.22f;default:return 1f;}
    }
    static int foreground(String slug,String mode,int argb,int bg){
        int r=argb>>>16&255,g=argb>>>8&255,b=argb&255,key=keyedAlpha(slug,mode,r,g,b);
        if(key==0)return 0;
        int pixel=foreground(mode,argb),a=(int)Math.round((argb>>>24)*Math.pow(key/255.0,weight(slug)));
        return (readableInk(pixel,bg)&0x00ffffff)|(a<<24);
    }
    static int foreground(String mode,int argb){
        int r=(argb>>>16)&255,g=(argb>>>8)&255,b=argb&255;
        int a=(int)Math.round((argb>>>24)*alpha(mode,r,g,b)/255.0);
        if(mode.equals("yahoo")){r=Math.min(255,Math.max(r,232)+9);g=(int)Math.round(g*.64);b=(int)Math.round(b*.68);}
        return (a<<24)|(r<<16)|(g<<8)|b;
    }
}
