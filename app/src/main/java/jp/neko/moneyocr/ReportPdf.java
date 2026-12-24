package jp.neko.moneyocr;

import android.graphics.Canvas;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import java.util.HashMap;
import java.util.Map;
import android.content.res.AssetManager;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.graphics.pdf.PdfDocument;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONException;
import java.io.OutputStream;
import java.io.IOException;
import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/** Private, local A4 monthly statement. All figures come from the existing accounting calculation. */
final class ReportPdf {
    private static final int W=595,H=842, M=40;
    private static final int INK=0xff352622, WINE=0xff520f1b, GOLD=0xffb99658, PAPER=0xfffffdfa;
    private static final int BLUE=0xff1759b5, RED=0xffb91c1c, GRAY=0xffe7dfcf, RULE=0xffbcab8b;
    private static final float BOOK_SIZE=10.5f, BOOK_LINE=12.6f, CELL_PAD=4f;
    // The table logo scale is fixed across account, category and store columns.
    private static final float LOGO_WIDTH=PdfBadgeLayout.TABLE_WIDTH;
    private static final int FOOT_FILL=0xfff2ede3;
    private static final float FOOT_RULE=.65f, FOOT_DOUBLE_GAP=1.8f, FOOT_GOLD_RULE=.8f;
    // Lightweight vector identifiers, matching the app's locally drawn brand-inspired badges.
    private static final class Brand {
        final String name,glyph; final int bg,ink,mark;
        Brand(String n,String g,int b,int i,int m){name=n;glyph=g;bg=b;ink=i;mark=m;}
    }
    private static final Brand[] BRANDS={
        new Brand("PayPay","P",0xffe50038,0xffffffff,0xffe50038),
        new Brand("Amazon","",0xfffff0d7,0xff232f3e,0xffff9900),
        new Brand("Paidy","p",0xfffde7f3,0xffcf0878,0xffe6007e),
        new Brand("Uber Eats","U",0xffe1f4e8,0xff14552c,0xff237c42),
        new Brand("Google Play","G",0xffe8f2ec,0xff34413e,0xff347d59),
        new Brand("メルペイ","m",0xffe4f4f7,0xff17667b,0xfff34b57),
        new Brand("楽天ペイ","R",0xfffce6e9,0xffa90020,0xffb90024),
        new Brand("d払い","d",0xfffce7ed,0xffac1533,0xffb80f32),
        new Brand("au PAY","a",0xfffff0db,0xffb84b08,0xffe85a14),
        new Brand("Suica","S",0xffebf5db,0xff345b20,0xff448c28),
        new Brand("ICOCA","I",0xffe6effe,0xff155baf,0xff155baf),
        new Brand("PASMO","P",0xfffde7f1,0xffb91461,0xffd3166a),
        new Brand("WAON","W",0xffe3f4fc,0xff146394,0xff1677b5),
        new Brand("nanaco","n",0xfff2f7da,0xff394835,0xff4c8a39),
        new Brand("楽天Edy","R",0xffe4edfc,0xff1766a5,0xffb50021),
        new Brand("FamiPay","F",0xffe5f6e9,0xff13703c,0xff168245),
        new Brand("QUICPay","Q",0xffe8efff,0xff1856a1,0xff295aaa),
        new Brand("iD","iD",0xfffff4c9,0xff685816,0xff7a641b),
        new Brand("その他電子決済","¥",0xffedf0f2,0xff35414b,0xff566579),
        new Brand("りそな銀行","",0xfff2f8dc,0xff246f23,0xff73a534),
        new Brand("ゆうちょ銀行","",0xff188332,0xffffffff,0xff15764a)
    };
    private static final int[] PALETTE={0xffa93341,0xffbb9351,0xff526f6b,0xff7c6e99,0xffb77952,0xff667b96,0xffa3a093};
    private final Typeface ITALIC, BOLD, KATO_LABEL;
    private static final int GREEN=0xff167257, REPORT_BLUE=0xff103f98, REPORT_RED=0xffa20c26, RATIO=0xffe51c36, MARKER=0xfffff176;
    private final JSONArray books;
    private final Map<String,Bitmap> logos=new HashMap<>();
    private final java.util.Set<String> customLogos=new java.util.HashSet<>();
    // The same bundled WebP artwork used in WebView; existing user overrides remain intact.
    private void loadBuiltInLogos(AssetManager assets){
        try(java.io.InputStream in=assets.open("logos/manifest.json")){
            java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();
            byte[] buf=new byte[4096];for(int n;(n=in.read(buf))!=-1;)out.write(buf,0,n);
            JSONObject manifest=new JSONObject(out.toString("UTF-8"));
            for(java.util.Iterator<String> it=manifest.keys();it.hasNext();){
                String key=it.next(),slug=manifest.getString(key);
                if(!slug.matches("[a-z]+"))continue;
                try(java.io.InputStream image=assets.open("logos/"+slug+".webp")){
                    Bitmap bitmap=BitmapFactory.decodeStream(image);
                    if(bitmap!=null&&bitmap.getWidth()<=512&&bitmap.getHeight()<=160)logos.put(key,flatArtwork(bitmap,slug,LogoBranchStyle.colors(key)[1]));
                }catch(IOException ignored){}
            }
        }catch(IOException|JSONException ignored){}
        try(java.io.InputStream in=assets.open("logos/katoonline.webp")){
            Bitmap online=BitmapFactory.decodeStream(in);if(online!=null)logos.put("KATO-online",flatArtwork(online,"katoonline",LogoBranchStyle.colors("ホビーセンターカトー")[1]));
        }catch(IOException ignored){}
    }
    private void loadLogos(JSONObject values){
        if(values==null)return;
        for(java.util.Iterator<String> it=values.keys();it.hasNext();){
            String key=it.next(),src=values.optString(key,"");
            if(src.length()>180000||!src.startsWith("data:image/png;base64,"))continue;
            try{
                byte[] raw=Base64.decode(src.substring(22),Base64.DEFAULT);
                BitmapFactory.Options opt=new BitmapFactory.Options();opt.inJustDecodeBounds=true;
                BitmapFactory.decodeByteArray(raw,0,raw.length,opt);
                if(opt.outWidth<1||opt.outHeight<1||opt.outWidth>512||opt.outHeight>160)continue;
                Bitmap image=BitmapFactory.decodeByteArray(raw,0,raw.length);
                if(image!=null){logos.put(key,image);customLogos.add(key);}
            }catch(IllegalArgumentException ignored){}
        }
    }
    private String retailerName(String value){String canonical=LogoBranchStyle.canonical(value);return logos.containsKey(canonical)?canonical:LogoBranchStyle.name(value);}
    private String retailerBranch(String value,String name){return LogoBranchStyle.branch(value,name);}
    private Bitmap flatArtwork(Bitmap source,String slug,int bg){
        LogoArtwork.Profile p=LogoArtwork.profile(slug);if(p==null)return source;
        int w=Math.min(p.right,source.getWidth())-p.left,h=Math.min(p.bottom,source.getHeight())-p.top;
        if(w<1||h<1)return source;
        int[] pixels=new int[w*h];source.getPixels(pixels,0,w,p.left,p.top,w,h);int count=0;
        for(int i=0;i<pixels.length;i++){int original=pixels[i];pixels[i]=LogoArtwork.foreground(slug,p.mode,pixels[i],bg);if(LogoArtwork.keyedAlpha(slug,p.mode,(original>>>16)&255,(original>>>8)&255,original&255)>150)count++;}
        if(count<w*h*.025||count>w*h*.9)return source;
        Bitmap result=Bitmap.createBitmap(source.getWidth(),source.getHeight(),Bitmap.Config.ARGB_8888);
        int newH=Math.min(source.getHeight()-12,Math.round(h*LogoArtwork.heightFactor(slug)));
        int left=Math.round((source.getWidth()-w)/2f),top=Math.round((source.getHeight()-newH)/2f);
        if(newH==h)result.setPixels(pixels,0,w,left,top,w,h);
        else {Bitmap ink=Bitmap.createBitmap(pixels,w,h,Bitmap.Config.ARGB_8888);Paint scalePaint=new Paint(Paint.FILTER_BITMAP_FLAG);new Canvas(result).drawBitmap(ink,null,new RectF(left,top,left+w,top+newH),scalePaint);ink.recycle();}
        source.recycle();return result;
    }
    private final Map<String,String> logoCaptions=new HashMap<>();
    private String captionRef="",captionSlot="",captionLegacySlot="";
    private static String captionKey(String ref,String slot,String name,String original){
        return new JSONArray().put(ref).put(slot).put(name).put(original).toString();
    }
    private void loadLogoCaptions(JSONArray values){
        if(values==null)return;
        for(int i=0;i<Math.min(50000,values.length());i++){
            JSONObject v=values.optJSONObject(i);if(v==null)continue;
            String caption=v.optString("caption","");if(caption.isEmpty()||caption.codePointCount(0,caption.length())>28||caption.contains("【")||caption.contains("】"))continue;
            logoCaptions.put(captionKey(v.optString("ref"),v.optString("slot"),v.optString("name"),v.optString("original")),caption);
        }
    }
    private String captionFor(String name,String original){
        String fallback=logoCaptions.getOrDefault(captionKey("","",name,original),original);
        if(captionRef.isEmpty())return fallback;
        if(!captionLegacySlot.isEmpty())fallback=logoCaptions.getOrDefault(captionKey(captionRef,captionLegacySlot,name,original),fallback);
        return logoCaptions.getOrDefault(captionKey(captionRef,captionSlot,name,original),fallback);
    }
    private void storeBadgeAt(Canvas c,String name,String branch,float x,float cy,float width){
        storeBadgeAt(c,name,branch,x,cy,width,LOGO_WIDTH,false);
    }
    private void storeBadgeAt(Canvas c,String name,String branch,float x,float cy,float width,float maxWidth,boolean detail){
        Bitmap im=logos.get(name);
        if(name.equals("ホビーセンターカトー")&&branch.equals("オンライン")&&!customLogos.contains(name)&&logos.containsKey("KATO-online"))im=logos.get("KATO-online");
        branch=captionFor(name,branch);
        if(im==null){fittedAt(c,name+(branch.isEmpty()?"":LogoBranchStyle.caption(branch)),x+width/2,cy,BOOK_SIZE,width,INK,true,Paint.Align.CENTER);return;}
        float w=Math.min(maxWidth,Math.max(.5f,width-PdfBadgeLayout.GUTTER)),cx=x+width/2;
        PdfBadgeLayout g=new PdfBadgeLayout(w,!branch.isEmpty(),detail);
        float top=cy-g.height/2;
        RectF bounds=new RectF(cx-w/2,top,cx+w/2,top+g.height);int[] colors=LogoBranchStyle.colors(name);
        paint.setColor(colors[1]);paint.setStyle(Paint.Style.FILL);c.drawRoundRect(bounds,g.radius,g.radius,paint);
        c.save();Path border=new Path();border.addRoundRect(bounds,g.radius,g.radius,Path.Direction.CW);c.clipPath(border);
        paint.setColor(Color.WHITE);paint.setFilterBitmap(true);
        float imgW=g.artWidth,imgH=g.artHeight;
        if(customLogos.contains(name)){float scale=Math.min(imgW/im.getWidth(),imgH/im.getHeight());imgW=im.getWidth()*scale;imgH=im.getHeight()*scale;}
        float imgY=top+g.border+g.artHeight/2;
        c.drawBitmap(im,null,new RectF(cx-imgW/2,imgY-imgH/2,cx+imgW/2,imgY+imgH/2),paint);
        if(!branch.isEmpty()){
            String label=LogoBranchStyle.caption(branch);
            // Same bundled Japanese font, nominal 700 weight and tiny CSS stroke.
            // Do not synthesize a second bold pass over the already semibold face.
            paint.setFakeBoldText(false);paint.setTextScaleX(1f);
            float base=inkBaseline(label,top+g.border+g.artHeight+g.captionHeight/2,g.fontSize,BOLD);
            paint.setTypeface(BOLD);paint.setTextSize(g.fontSize);paint.setTextAlign(Paint.Align.CENTER);
            paint.setTextScaleX(g.scaleX(paint.measureText(label)));paint.setColor(colors[0]);
            paint.setStyle(g.stroke>0?Paint.Style.FILL_AND_STROKE:Paint.Style.FILL);paint.setStrokeWidth(g.stroke);
            c.drawText(label,cx,base,paint);paint.setStyle(Paint.Style.FILL);paint.setTextScaleX(1f);
        }
        c.restore();paint.setColor(colors[0]);paint.setStrokeWidth(g.border);paint.setStyle(Paint.Style.STROKE);
        RectF stroke=new RectF(bounds);stroke.inset(g.border/2,g.border/2);
        c.drawRoundRect(stroke,g.radius-g.border/2,g.radius-g.border/2,paint);paint.setStyle(Paint.Style.FILL);
    }
    private float imageWidth(Bitmap im,float size){return Math.min(size*8f, size*1.12f*im.getWidth()/im.getHeight());}
    private void imageLabel(Canvas c,Bitmap im,float x,float baseline,float size,float width){
        float w=Math.min(width,imageWidth(im,size)),h=w*im.getHeight()/im.getWidth();
        paint.setColor(Color.WHITE);paint.setStyle(Paint.Style.FILL);paint.setFilterBitmap(true);
        c.drawBitmap(im,null,new RectF(x,baseline-size*.35f-h/2,x+w,baseline-size*.35f+h/2),paint);
    }
    private void plainBadge(Canvas c,String value,float x,float baseline,float size,float width,boolean center){
        plainBadgeAt(c,value,x,baseline-size*.35f,size,width,center,LOGO_WIDTH);
    }
    // The rectangle and its ink are centered independently of the font's baseline.
    private void plainBadgeAt(Canvas c,String value,float x,float cy,float size,float width,boolean center,float maxWidth){
        Bitmap im=logos.get(value);float full=im==null?measure(value,size)+8:maxWidth+PdfBadgeLayout.GUTTER;
        float fitted=Math.min(width,full),left=center?x+(width-fitted)/2:x;
        if(im!=null){
            storeBadgeAt(c,value,retailerBranch(value,value),left,cy,fitted,maxWidth,false);return;
        }
        float half=(size+2f)/2;
        RectF bounds=new RectF(left,cy-half,left+fitted,cy+half);
        paint.setColor(0xfff5eddf);paint.setStyle(Paint.Style.FILL);c.drawRoundRect(bounds,3,3,paint);
        for(float yy=bounds.top+2;yy<bounds.bottom-1;yy+=2.8f)line(c,left+2,yy,left+fitted-2,yy,0xfff9f5ea,.55f);
        paint.setColor(RULE);paint.setStrokeWidth(.5f);paint.setStyle(Paint.Style.STROKE);c.drawRoundRect(bounds,3,3,paint);paint.setStyle(Paint.Style.FILL);
        fittedAt(c,value,left+fitted/2,cy,size,fitted-5,INK,true,Paint.Align.CENTER);
    }
    static final class Row {
        final String label; final long amount; final boolean income;
        Row(String l,long a,boolean i){label=l;amount=a;income=i;}
    }
    final String month, endMonth, period, fromDate, toDate;
    final long income, expense, orderAmount, held;
    final boolean compact, cashElectronicExpense, selfManagedExpense;
    final long planWeekly,planWeeks,planTotal,planLife,planHair,planCount,planActual,planActualCount;
    final String planSummary;
    static final class SupportMonth {
        final String month;final long income,expense,life,count,actual,actualCount;
        SupportMonth(String m,long i,long e,long l,long n,long a,long ac){month=m;income=i;expense=e;life=l;count=n;actual=a;actualCount=ac;}
        long net(){return income-expense;}
    }
    final List<SupportMonth> supportMonths=new ArrayList<>();
    final SupportMonth selectedSupport;final String selectedSupportLabel;
    final List<Row> incomeRows, expenseRows, spending;
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
    private ReportPdf(JSONObject data,AssetManager assets) throws JSONException {
        ITALIC=Typeface.createFromAsset(assets,"ledger-pen-ja.ttf"); BOLD=ITALIC; KATO_LABEL=Typeface.createFromAsset(assets,"kato-label.otf");
        loadBuiltInLogos(assets);loadLogos(data.optJSONObject("logos"));loadLogoCaptions(data.optJSONArray("logoCaptions"));books=data.getJSONArray("books");if(books.length()>128)throw new JSONException("books");
        month=data.getString("month");
        if(!month.matches("[0-9]{4}-(0[1-9]|1[0-2])"))throw new JSONException("month");
        endMonth=data.optString("endMonth",month);
        if(!endMonth.matches("[0-9]{4}-(0[1-9]|1[0-2])")||endMonth.compareTo(month)<0)throw new JSONException("endMonth");
        int span=(Integer.parseInt(endMonth.substring(0,4))-Integer.parseInt(month.substring(0,4)))*12+Integer.parseInt(endMonth.substring(5))-Integer.parseInt(month.substring(5));
        if(span>=12)throw new JSONException("period");
        fromDate=data.optString("fromDate","");toDate=data.optString("toDate","");
        if(!fromDate.isEmpty()||!toDate.isEmpty()){
            try{java.time.LocalDate a=java.time.LocalDate.parse(fromDate),b=java.time.LocalDate.parse(toDate);
                if(a.isAfter(b)||!fromDate.startsWith(month+"-")||!toDate.startsWith(endMonth+"-"))throw new JSONException("date range");
                period=dateLabel(a)+" ～ "+dateLabel(b);
            }catch(java.time.DateTimeException e){throw new JSONException("date range");}
        }else period=month.substring(0,4)+"年"+Integer.parseInt(month.substring(5))+"月"+(month.equals(endMonth)?"":" ～ "+endMonth.substring(0,4)+"年"+Integer.parseInt(endMonth.substring(5))+"月");
        incomeRows=rows(data.getJSONArray("incomeRows"),true);expenseRows=rows(data.getJSONArray("expenseRows"),false);
        income=sum(incomeRows);expense=sum(expenseRows);
        if(income!=amount(data,"income")||expense!=amount(data,"expense"))throw new JSONException("totals");
        orderAmount=amount(data,"orders");held=amount(data,"held");
        compact="compact-v105".equals(data.optString("layout"));
        cashElectronicExpense="cash-electronic".equals(data.optString("expenseScope"));
        selfManagedExpense="self-managed".equals(data.optString("expenseScope"));
        JSONObject plan=compact?data.getJSONObject("plan"):null;
        planWeekly=compact?amount(plan,"weekly"):0;planWeeks=compact?amount(plan,"weeks"):0;
        planTotal=compact?amount(plan,"total"):0;planLife=compact?amount(plan,"life"):0;planHair=compact?amount(plan,"hair"):0;planCount=compact?amount(plan,"count"):0;
        planActual=compact?plan.optLong("actual",0):0;planActualCount=compact?plan.optLong("actualCount",0):0;
        if(compact&&(planWeekly<1||planWeeks<1||planWeeks>52||planActualCount<0||planActualCount>planCount||Math.abs((double)planActual)>9007199254740991d))throw new JSONException("support plan");
        JSONArray items=compact?plan.optJSONArray("items"):null;
        if(items!=null){long total=0,life=0,hair=0;StringBuilder summary=new StringBuilder();
            for(int i=0;i<items.length();i++){JSONObject item=items.getJSONObject(i);String category=item.getString("category");long value=amount(item,"amount");total=Math.addExact(total,value);if(category.equals("生活費"))life=Math.addExact(life,value);if(category.equals("散髪代"))hair=Math.addExact(hair,value);if(i>0)summary.append(" ／ ");summary.append(category).append(" ").append(currency(value));}
            if(total!=planTotal||life!=planLife||hair!=planHair)throw new JSONException("support items");planSummary=summary.toString();
        }else{if(compact&&planTotal!=Math.addExact(planLife,planHair))throw new JSONException("support plan");planSummary="生活費 "+currency(planLife)+" ／ 散髪代 "+currency(planHair);}

        if(compact){
            JSONArray list=data.getJSONArray("monthlyComparison");
            if(list.length()!=span+1)throw new JSONException("support months");
            long inc=0,exp=0,life=0,count=0,actual=0,actualCount=0;int first=Integer.parseInt(month.substring(0,4))*12+Integer.parseInt(month.substring(5))-1;
            for(int j=0;j<list.length();j++){
                JSONObject r=list.getJSONObject(j);String m=r.getString("month");
                if(!m.matches("[0-9]{4}-(0[1-9]|1[0-2])")||Integer.parseInt(m.substring(0,4))*12+Integer.parseInt(m.substring(5))-1!=first+j)throw new JSONException("support month");
                SupportMonth row=new SupportMonth(m,amount(r,"income"),amount(r,"expense"),amount(r,"life"),amount(r,"count"),r.optLong("actual",0),r.optLong("actualCount",0));
                if(row.net()!=r.getLong("net")||(row.count==0&&row.life!=0)||row.actualCount<0||row.actualCount>row.count||Math.abs((double)row.actual)>9007199254740991d)throw new JSONException("support values");
                inc=Math.addExact(inc,row.income);exp=Math.addExact(exp,row.expense);life=Math.addExact(life,row.life);count=Math.addExact(count,row.count);actual=Math.addExact(actual,row.actual);actualCount=Math.addExact(actualCount,row.actualCount);supportMonths.add(row);
            }
            if(inc!=income||exp!=expense||life!=planLife||count!=planCount||actual!=planActual||actualCount!=planActualCount)throw new JSONException("support totals");
        }
        JSONObject selected=compact?data.optJSONObject("selectedSupport"):null;
        if(selected!=null){
            long count=amount(selected,"count"),actualCount=amount(selected,"actualCount"),life=amount(selected,"life"),actual=selected.getLong("actual");
            String start=selected.getString("start"),end=selected.getString("end"),through=selected.getString("through");long days=amount(selected,"days");
            if(count>1||actualCount>count||Math.abs((double)actual)>9007199254740991d||(count==0&&(life!=0||actual!=0||!start.isEmpty()||!end.isEmpty()||!through.isEmpty()||days!=0))||(actualCount==0&&(actual!=0||!through.isEmpty())))throw new JSONException("selected support");
            try{if(count==1){
                java.time.LocalDate a=java.time.LocalDate.parse(start),b=end.isEmpty()?null:java.time.LocalDate.parse(end),t=through.isEmpty()?null:java.time.LocalDate.parse(through);
                if(b!=null&&(b.isBefore(a)||days!=java.time.temporal.ChronoUnit.DAYS.between(a,b)+1)||b==null&&days!=0||actualCount==1&&(t==null||t.isBefore(a)||b!=null&&t.isAfter(b)))throw new JSONException("selected support period");
            }}catch(java.time.DateTimeException e){throw new JSONException("selected support period");}
            selectedSupport=new SupportMonth("",0,0,life,count,actual,actualCount);
            selectedSupportLabel=count==0?"支援期間：未登録":start+" ～ "+(end.isEmpty()?"未定":end)+(days>0?"（"+days+"日間）":"");
        }else{selectedSupport=null;selectedSupportLabel="";}
        spending=new ArrayList<>();
        int limit=compact&&expenseRows.size()>6?5:Math.min(6,expenseRows.size());
        for(int i=0;i<limit;i++)spending.add(expenseRows.get(i));
        if(expenseRows.size()>limit){long other=0;for(int i=limit;i<expenseRows.size();i++)other=Math.addExact(other,expenseRows.get(i).amount);spending.add(new Row("その他の勘定科目",other,false));}
    }
    private static String dateLabel(java.time.LocalDate d){return d.getYear()+"年"+d.getMonthValue()+"月"+d.getDayOfMonth()+"日";}
    static ReportPdf parse(String data,AssetManager assets) throws JSONException {
        if(data==null||data.length()>5*1024*1024)throw new JSONException("size");
        return new ReportPdf(new JSONObject(data),assets);
    }
    private static long amount(JSONObject o,String key) throws JSONException {
        long n=o.getLong(key);if(n<0||n>9007199254740991L)throw new JSONException("amount");return n;
    }
    private static List<Row> rows(JSONArray a,boolean inc) throws JSONException {
        if(a.length()>2048)throw new JSONException("too many categories");
        List<Row> rows=new ArrayList<>();
        for(int i=0;i<a.length();i++){
            JSONObject item=a.getJSONObject(i);String label=displayLabel(item.getString("name"));
            if(label.length()>512)throw new JSONException("label");
            rows.add(new Row(label.replace('\n',' ').replace('\r',' '),amount(item,"amount"),inc));
        }
        return rows;
    }
    private static long sum(List<Row> rows){long n=0;for(Row r:rows)n=Math.addExact(n,r.amount);return n;}
    private String currency(long value){return (value<0?"▲":"")+"¥"+NumberFormat.getIntegerInstance(Locale.US).format(Math.abs(value));}
    private void text(Canvas c,String value,float x,float y,float size,int color,boolean bold,Paint.Align align){
        paint.setStyle(Paint.Style.FILL);paint.setColor(color);paint.setTypeface(bold?BOLD:ITALIC);
        paint.setTextSkewX(0);paint.setTextScaleX(1f);paint.setSubpixelText(true);
        paint.setTextSize(size);paint.setTextAlign(align);c.drawText(value.replace('\u2192','➡'),x,y,paint);
    }
    // Fractional outline bounds, rather than integer-rounded text bounds.
    private RectF inkBounds(String value,float size,Typeface font){
        paint.setTypeface(font);paint.setTextSize(size);paint.setTextAlign(Paint.Align.LEFT);
        paint.setTextSkewX(0);paint.setTextScaleX(1f);paint.setSubpixelText(true);
        Path glyphs=new Path();paint.getTextPath(value,0,value.length(),0,0,glyphs);
        RectF bounds=new RectF();glyphs.computeBounds(bounds,true);
        if(bounds.height()>0)return bounds;
        Rect fallback=new Rect();paint.getTextBounds(value,0,value.length(),fallback);
        return new RectF(fallback);
    }
    private float inkBaseline(String value,float center,float size,Typeface font){
        // Commas extend below the digit body. Center the monetary figures without
        // allowing that small punctuation mark to pull the digits visually upward.
        String body=value.matches("▲?¥[0-9,]+")?value.replace(",",""):value;
        RectF bounds=inkBounds(body,size,font);
        if(bounds.height()>0)return center-bounds.centerY();
        Paint.FontMetrics fm=paint.getFontMetrics();return center-(fm.ascent+fm.descent)/2;
    }
    private void fittedAt(Canvas c,String value,float x,float cy,float size,float width,int color,boolean bold,Paint.Align align){
        if(value.isEmpty())return;
        float actual=fitSize(value,size,width);
        Typeface font=bold?BOLD:ITALIC;
        float baseline=inkBaseline(value,cy,actual,font);
        if(align==Paint.Align.CENTER){
            RectF bounds=inkBounds(value,actual,font);
            x+=paint.measureText(value)/2f-bounds.centerX();
        }
        text(c,value,x,baseline,actual,color,bold,align);
    }
    // The first footer row starts inside the lower stroke of the double rule.
    // All later rows are bounded by equal single strokes. Use visible inner
    // edges for both labels and amounts so their midpoints match exactly.
    private static float footerContentTop(float top,boolean first){
        return top+(first?FOOT_DOUBLE_GAP+FOOT_GOLD_RULE/2f:FOOT_RULE/2f);
    }
    private static float footerContentBottom(float bottom){return bottom-FOOT_RULE/2f;}
    private static float footerCenter(float top,float bottom,boolean first){
        return (footerContentTop(top,first)+footerContentBottom(bottom))/2f;
    }
    private void footerLabel(Canvas c,String value,float x,float cy,float width){
        fittedAt(c,value,x,cy,BOOK_SIZE,width,INK,true,Paint.Align.LEFT);
    }
    private void footerFill(Canvas c,float left,float top,float right,float bottom){
        paint.setColor(FOOT_FILL);paint.setStyle(Paint.Style.FILL);c.drawRect(left,top,right,bottom,paint);
    }
    private void footerRule(Canvas c,float right,float y){
        line(c,M,y,right,y,RULE,FOOT_RULE);
    }
    private void footerStart(Canvas c,float right,float y){
        footerStartAt(c,M,right,y);
    }
    private void footerStartAt(Canvas c,float left,float right,float y){
        line(c,left,y,right,y,GOLD,FOOT_GOLD_RULE);
        line(c,left,y+FOOT_DOUBLE_GAP,right,y+FOOT_DOUBLE_GAP,GOLD,FOOT_GOLD_RULE);
    }
    private void title(Canvas c,String value,float x,float y,float size){
        paint.setStyle(Paint.Style.FILL);paint.setColor(WINE);paint.setTypeface(Typeface.create("serif",Typeface.BOLD_ITALIC));
        paint.setTextSize(size);paint.setTextAlign(Paint.Align.CENTER);c.drawText(value.replace('\u2192','➡'),x,y,paint);
    }
    private void line(Canvas c,float x,float y,float to,float yy,int color,float width){paint.setColor(color);paint.setStrokeWidth(width);paint.setStyle(Paint.Style.STROKE);c.drawLine(x,y,to,yy,paint);paint.setStyle(Paint.Style.FILL);}
    private void panel(Canvas c,float x,float y,float w,float h){panel(c,x,y,w,h,PAPER);}
    private void panel(Canvas c,float x,float y,float w,float h,int fill){RectF r=new RectF(x,y,x+w,y+h);paint.setStyle(Paint.Style.FILL);paint.setColor(fill);c.drawRoundRect(r,6,6,paint);paint.setColor(RULE);paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(1);c.drawRoundRect(r,6,6,paint);paint.setStyle(Paint.Style.FILL);}
    private void heading(Canvas c,int page,String title){
        c.drawColor(PAPER);
        boolean financial=compact&&"Financial Report".equals(title);
        title(c,"Aurelia Ledger",W/2f,financial?35:47,financial?23:28);
        line(c,M,financial?46:61,W-M,financial?46:61,GOLD,1.3f);
        if(financial){
            title(c,title,W/2f,82,40);text(c,"―収支レポート―",W/2f,102,15,WINE,true,Paint.Align.CENTER);
        }
        else title(c,title,W/2f,83,18);
        fitted(c,period,W/2f,compact&&"Financial Report".equals(title)?118:104,12,W-2*M,WINE,false,Paint.Align.CENTER);
        line(c,M,H-42,W-M,H-42,GOLD,.8f);
        text(c,String.valueOf(page),W/2f,H-25,10,INK,false,Paint.Align.CENTER);
    }
    private void kpi(Canvas c,float x,String title,long value,int color){
        if(!compact)panel(c,x,121,164,63);
        paint.setFakeBoldText(compact);text(c,title,x+82,141,13,compact?color:INK,compact,Paint.Align.CENTER);
        String s=currency(value);float size=21;
        paint.setTypeface(BOLD);paint.setTextSize(size);
        while(size>11&&paint.measureText(s)>(compact?140:150)){size--;paint.setTextSize(size);}
        if(compact)paint.setFakeBoldText(true);
        text(c,s,x+82,169,size,color,true,Paint.Align.CENTER);paint.setFakeBoldText(false);
    }
    private void circle(Canvas c,float cx,float cy,float radius,long[] amounts,int[] colors){
        RectF bounds=new RectF(cx-radius,cy-radius,cx+radius,cy+radius);
        long total=0;for(long a:amounts)total=Math.addExact(total,a);
        paint.setStyle(Paint.Style.FILL);paint.setColor(GRAY);c.drawCircle(cx,cy,radius,paint);
        float start=-90;
        if(total>0)for(int i=0;i<amounts.length;i++){if(amounts[i]<=0)continue;float angle=(float)(360d*amounts[i]/total);paint.setColor(colors[i]);c.drawArc(bounds,start,angle,true,paint);start+=angle;}
        paint.setColor(PAPER);c.drawCircle(cx,cy,radius*.49f,paint);
        paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(.9f);paint.setColor(GOLD);c.drawCircle(cx,cy,radius,paint);c.drawCircle(cx,cy,radius*.49f,paint);paint.setStyle(Paint.Style.FILL);
    }
    private float measure(String value,float size){
        paint.setTypeface(ITALIC);paint.setTextSize(size);return paint.measureText(value.replace('\u2192','➡'));
    }
    private float fitSize(String value,float size,float width){
        float measured=measure(value,size);return measured<=width||measured==0?size:Math.max(1f,size*width/measured);
    }
    private void fitted(Canvas c,String value,float x,float y,float size,float width,int color,boolean bold,Paint.Align align){
        text(c,value,x,y,fitSize(value,size,width),color,bold,align);
    }
    private static String displayLabel(String value){return value.replaceAll("PayPay[ 　]*[（(]生計費[）)]","PayPay").replaceFirst("^Paidy未照合予定（参考）$","Paidy");}
    private Brand brandOf(String value){
        value=displayLabel(value);
        for(Brand b:BRANDS)if(value.equals(b.name)||value.startsWith(b.name)&&value.substring(b.name.length()).matches("(?:[ 　]*[（(].*[）)]|残高(?:（.*）)?|未照合予定（参考）|帳簿|注文帳(?:（.*）)?|[ 　]*／.*)"))return b;
        return null;
    }
    private String brandWord(Brand b){return b.name.equals("Amazon")?"amazon":b.name;}
    private boolean amazonBrand(Brand b){return b.name.equals("Amazon");}
    private float badgeWidth(Brand b,float size){
        if(amazonBrand(b))return Math.max(size*4.0f,measure(brandWord(b),size*1.05f)+size*.8f);
        return measure(brandWord(b),size)+size+9;
    }
    private float labelWidth(String value,float size){
        value=displayLabel(value);
        Brand b=brandOf(value);
        if(b==null)return logos.containsKey(retailerName(value))?LOGO_WIDTH+PdfBadgeLayout.GUTTER:measure(value,size);
        String suffix=value.substring(b.name.length());
        Bitmap im=logos.get(b.name);return (im==null?measure(b.name,size)+8:LOGO_WIDTH+4)+(suffix.isEmpty()?0:measure(suffix,size)+3);
    }
    private float brandFitSize(String value,float size,float available){
        float full=labelWidth(value,size);
        if(full>available){size=Math.max(.5f,size*available/full);while(size>.5f&&labelWidth(value,size)>available)size=Math.max(.5f,size-.1f);}
        return size;
    }
    // Match the in-app Amazon badge: lowercase wordmark, cream field and orange smile,
    // with no separate letter icon. The local handwriting font is also used in the app.
    private void drawAmazonWordmark(Canvas c,Brand b,float x,float baseline,float badgeW,float size){
        float cx=x+badgeW/2, wordSize=size*1.05f,wordW=measure("amazon",wordSize);
        float wordBaseline=baseline-size*.18f;
        text(c,"amazon",cx,wordBaseline,wordSize,b.ink,true,Paint.Align.CENTER);
        float left=cx-wordW*.36f,right=cx+wordW*.39f;
        float y=baseline-size*.09f, endY=baseline-size*.16f;
        Path smile=new Path();smile.moveTo(left,y);
        smile.cubicTo(cx-wordW*.11f,baseline+size*.25f,cx+wordW*.22f,baseline+size*.18f,right,endY);
        paint.setColor(b.mark);paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(size*.115f);
        paint.setStrokeCap(Paint.Cap.ROUND);paint.setStrokeJoin(Paint.Join.ROUND);
        c.drawPath(smile,paint);
        Path arrow=new Path();
        arrow.moveTo(right-size*.24f,endY-size*.035f);arrow.lineTo(right,endY);
        arrow.lineTo(right-size*.045f,endY+size*.225f);
        c.drawPath(arrow,paint);
        paint.setStrokeCap(Paint.Cap.BUTT);paint.setStrokeJoin(Paint.Join.MITER);paint.setStyle(Paint.Style.FILL);
    }
    private void brandLabel(Canvas c,String value,float x,float baseline,float size,float available,int color){
        brandLabel(c,value,x,baseline,size,available,color,false);
    }
    private void brandLabel(Canvas c,String value,float x,float baseline,float size,float available,int color,boolean centered){
        brandLabelAt(c,value,x,baseline-size*.35f,size,available,color,centered,36f);
    }
    private void brandLabelAt(Canvas c,String value,float x,float cy,float size,float available,int color,boolean centered){
        brandLabelAt(c,value,x,cy,size,available,color,centered,LOGO_WIDTH);
    }
    private void brandLabelAt(Canvas c,String value,float x,float cy,float size,float available,int color,boolean centered,float maxWidth){
        value=displayLabel(value);
        Brand b=brandOf(value);
        if(b==null){
            String n=retailerName(value);
            if(logos.containsKey(n)){
                float width=Math.min(available,maxWidth+PdfBadgeLayout.GUTTER);
                storeBadgeAt(c,n,retailerBranch(value,n),centered?x+(available-width)/2:x,cy,width,maxWidth,false);
            }else fittedAt(c,value,centered?x+available/2:x,cy,size,available,color,true,centered?Paint.Align.CENTER:Paint.Align.LEFT);
            return;
        }
        String suffix=value.substring(b.name.length());
        Bitmap im=logos.get(b.name);float labelW=im==null?measure(b.name,size)+8:maxWidth+PdfBadgeLayout.GUTTER;
        float suffixW=suffix.isEmpty()?0:measure(suffix,size)+3;
        // Reserve the fixed badge before fitting the suffix. Table cells wrap
        // a suffix to its own centered line whenever they lack normal space.
        float suffixReserve=suffix.isEmpty()?0:Math.min(12f,suffixW);
        labelW=Math.min(labelW,Math.max(1,available-suffixReserve));
        suffixW=Math.min(suffixW,Math.max(0,available-labelW));
        if(centered)x+=Math.max(0,(available-labelW-suffixW)/2);
        plainBadgeAt(c,b.name,x,cy,size,labelW,false,maxWidth);
        if(!suffix.isEmpty())fittedAt(c,suffix,x+labelW+3,cy,size,Math.max(1,suffixW-3),color,true,Paint.Align.LEFT);
    }

    private String shortened(String label,float width,float size){
        paint.setTypeface(ITALIC);paint.setTextSize(size);
        if(paint.measureText(label)<=width)return label;
        int n=paint.breakText(label,true,Math.max(0,width-10),null);if(n>0&&n<label.length()&&Character.isHighSurrogate(label.charAt(n-1)))n--;
        return label.substring(0,Math.max(0,n))+"…";
    }
    private void legend(Canvas c,float x,float y,float width,String label,long value,long total,int color){
        String money=currency(value),percentage=total==0?"0%":String.format(Locale.US,"%.1f%%",100d*value/total);
        float pctW=45,moneyW=Math.min(104,Math.max(65,measure(money,12)+5)),labelW=Math.min(width-pctW-moneyW-22,Math.max(36,labelWidth(label,12)+4));
        paint.setColor(color);c.drawRoundRect(new RectF(x,y-9,x+9,y),2,2,paint);
        paint.setFakeBoldText(true);
        if(cellHasBadge("口座",label,null))brandLabel(c,label,x+13,y,11,labelW,INK);
        else fitted(c,label,x+13,y,12,labelW,INK,true,Paint.Align.LEFT);
        fitted(c,money,x+17+labelW,y,12,moneyW,INK,true,Paint.Align.LEFT);
        fitted(c,percentage,x+21+labelW+moneyW,y,11,pctW,INK,true,Paint.Align.LEFT);
        paint.setFakeBoldText(false);
    }
    private void charts(Canvas c){
        float gap=10,cardW=(W-2*M-gap)/2f,lx=M,rx=M+cardW+gap,lc=lx+cardW/2,rc=rx+cardW/2;
        panel(c,lx,196,cardW,259,0xfff8f5ed);
        panel(c,rx,196,cardW,259,0xfffbf0f0);
        text(c,"収入・支出",lc,218,15,WINE,true,Paint.Align.CENTER);
        text(c,"支出の内訳",rc,218,15,WINE,true,Paint.Align.CENTER);
        circle(c,lc,281,52,new long[]{income,expense},new int[]{BLUE,RED});
        text(c,"合計",lc,279,10,INK,false,Paint.Align.CENTER);
        fitted(c,currency(income+expense),lc,292,9.5f,48,INK,true,Paint.Align.CENTER);
        long[] values=new long[spending.size()];for(int i=0;i<values.length;i++)values[i]=spending.get(i).amount;
        circle(c,rc,281,52,values,PALETTE);
        text(c,"支出",rc,279,10,INK,false,Paint.Align.CENTER);
        fitted(c,currency(expense),rc,292,9.5f,48,INK,true,Paint.Align.CENTER);
        legend(c,lx+10,350,cardW-20,"収入",income,income+expense,BLUE);
        legend(c,lx+10,364,cardW-20,"支出",expense,income+expense,RED);
        if(orderAmount>0){brandLabel(c,"Amazon",lx+10,389,10,64,INK);text(c,"注文額（別集計）",lx+79,389,10,INK,false,Paint.Align.LEFT);fitted(c,currency(orderAmount),lx+cardW-10,389,10,77,INK,true,Paint.Align.RIGHT);}
        if(held>0)fitted(c,"PayPay重複候補・計上保留："+held,lx+10,409,10,cardW-20,INK,false,Paint.Align.LEFT);
        if(spending.isEmpty())text(c,"対象月の支出はありません。",rx+10,350,10,INK,false,Paint.Align.LEFT);
        for(int i=0;i<spending.size();i++){Row r=spending.get(i);legend(c,rx+10,350+i*15,cardW-20,r.label,r.amount,expense,PALETTE[i]);}
        line(c,M,468,W-M,468,GOLD,1);
        text(c,"振替・還元は収支対象外。Paidyは購入時に計上。",M,484,10,INK,false,Paint.Align.LEFT);
        text(c,"Amazon注文額は決済済み支出と別集計。",M,498,10,INK,false,Paint.Align.LEFT);
    }
    private static long supportSpend(SupportMonth r){return Math.max(0,-r.actual);}
    private void comparisonBar(Canvas c,float y,String label,long value,long plot,boolean missing,long hi,int color){
        float margin=Math.max(145,99),x=M+margin,right=W-M-margin,w=right-x;
        text(c,label,M+8,y+10,11,INK,true,Paint.Align.LEFT);
        fitted(c,missing?"未登録":currency(value),W-M-3,y+10,11,92,color,true,Paint.Align.RIGHT);
        double span=Math.max(1d,hi);
        paint.setStyle(Paint.Style.FILL);paint.setColor(0xffede5d6);c.drawRect(x,y,right,y+12,paint);
        if(!missing&&plot>0){paint.setColor(color);c.drawRect(x,y+1,x+(float)(plot/span)*w,y+11,paint);}
    }
    private static String supportRatioText(SupportMonth r){
        if(r.actualCount==0)return "収支割合  未登録";
        long spend=supportSpend(r);boolean over=spend>r.life;String label=over?"収支割合（予算超過）":"収支割合";
        if(r.life==0)return label+"  算出不可";
        return label+"  "+(over?"+":"")+String.format(Locale.US,"%.1f%%",100d*spend/r.life);
    }
    private void supportComparison(Canvas c,float top,SupportMonth r,long hi,String periodLabel){
        String m=periodLabel!=null?periodLabel:r.month.isEmpty()?"対象期間合計":r.month.substring(0,4)+"年"+Integer.parseInt(r.month.substring(5))+"月";
        fitted(c,m,M+8,top+14,12,W-2*M-16,WINE,true,Paint.Align.LEFT);
        comparisonBar(c,top+25,"設定生活費",r.life,r.life,r.count==0,hi,REPORT_BLUE);
        comparisonBar(c,top+47,"実際の収支",r.actual,supportSpend(r),r.actualCount==0,hi,REPORT_RED);
        String ratio=supportRatioText(r);
        boolean within=r.actualCount>0&&supportSpend(r)<=r.life;
        float trackCenter=(M+W-M)/2f,ratioW=Math.min(W-2*M-16,measure(ratio,16)+22);
        paint.setColor(within?0xffd8f3d5:MARKER);paint.setStyle(Paint.Style.FILL);
        c.drawRect(trackCenter-ratioW/2,top+68,trackCenter+ratioW/2,top+88,paint);
        paint.setFakeBoldText(true);
        fitted(c,ratio,trackCenter,top+83,16,ratioW-8,within?0xff155b32:RATIO,true,Paint.Align.CENTER);
        paint.setFakeBoldText(false);
    }
    private void compactCharts(Canvas c){
        float left=M+71,legendX=M+147,legendW=W-M-legendX-10;
        line(c,M,196,W-M,196,RULE,.65f);
        text(c,"収支のバランス",M+8,216,15,WINE,true,Paint.Align.LEFT);
        circle(c,left,271,44,new long[]{income,expense},new int[]{REPORT_BLUE,REPORT_RED});
        text(c,"収支合計",left,269,9,INK,false,Paint.Align.CENTER);
        fitted(c,currency(income+expense),left,282,9,46,INK,true,Paint.Align.CENTER);
        legend(c,legendX,263,legendW,"収入",income,income+expense,REPORT_BLUE);
        legend(c,legendX,286,legendW,"支出",expense,income+expense,REPORT_RED);
        line(c,M,327,W-M,327,RULE,.65f);
        text(c,"支出の内訳",M+8,347,15,WINE,true,Paint.Align.LEFT);
        long[] values=new long[spending.size()];for(int j=0;j<values.length;j++)values[j]=spending.get(j).amount;
        int[] colors=Arrays.copyOf(PALETTE,values.length);
        if(expenseRows.size()>6)colors[colors.length-1]=PALETTE[6];
        circle(c,left,408,47,values,colors);
        text(c,"支出",left,406,9,INK,false,Paint.Align.CENTER);
        fitted(c,currency(expense),left,419,9,49,INK,true,Paint.Align.CENTER);
        if(spending.isEmpty())text(c,"対象期間の支出はありません。",legendX,373,10,INK,false,Paint.Align.LEFT);
        float cellW=legendW/3f;
        for(int j=0;j<spending.size();j++){
            Row r=spending.get(j);float x=legendX+(j%3)*cellW,y=380+(j/3)*43;
            paint.setColor(colors[j]);c.drawRoundRect(new RectF(x,y-8,x+8,y),2,2,paint);
            if(cellHasBadge("口座",r.label,null))brandLabel(c,r.label,x+11,y,9,cellW-15,INK);
            else fitted(c,r.label,x+11,y,9,cellW-15,INK,false,Paint.Align.LEFT);
            fitted(c,currency(r.amount),x+11,y+14,9,cellW-15,INK,true,Paint.Align.LEFT);
            text(c,expense==0?"0%":String.format(Locale.US,"%.1f%%",100d*r.amount/expense),x+11,y+26,8.5f,INK,false,Paint.Align.LEFT);
        }
        line(c,M,472,W-M,472,RULE,.65f);
        panel(c,M,482,W-2*M,181,0xfff8f5ed);
        text(c,"生活費・支援予定（実績とは別集計）",M+8,501,14,WINE,true,Paint.Align.LEFT);
        fitted(c,"生活費設定：週 "+currency(planWeekly)+" × "+planWeeks+"週",M+8,521,11,W-2*M-16,INK,false,Paint.Align.LEFT);
        fitted(c,"登録済み予定 "+planCount+"件： "+(planCount==0?"未登録":currency(planTotal)+"（"+planSummary+"）"),M+8,540,11,W-2*M-16,INK,false,Paint.Align.LEFT);
        SupportMonth aggregate=new SupportMonth("",income,expense,planLife,planCount,planActual,planActualCount);
        SupportMonth chosen=selectedSupport!=null?selectedSupport:aggregate;
        supportComparison(c,548,chosen,Math.max(chosen.life,supportSpend(chosen)),selectedSupport!=null?selectedSupportLabel:null);
        text(c,"生活費予定は実績に加算しません。",M+8,651,10,INK,false,Paint.Align.LEFT);
        line(c,M,669,W-M,669,RULE,.65f);
        fitted(c,cashElectronicExpense?"支出：現金・電子決済のみ／預金出金・振替・ポイント獲得・重複・参考・予定：集計外":selfManagedExpense?"自己管理の預金・現金・電子決済のみ／社協管理口座・振替・還元・重複・参考・予定：集計外":"振替・重複・参考・予定：集計外",M,690,10,W-2*M,INK,false,Paint.Align.LEFT);
        if(held>0)fitted(c,"PayPay重複候補・計上保留： "+held+"件",M,709,10,W-2*M,INK,false,Paint.Align.LEFT);
    }
    private int writeSupportMonths(PdfDocument pdf,int number){
        if(selectedSupport!=null||supportMonths.size()<=1)return number;
        long hi=0;for(SupportMonth r:supportMonths){hi=Math.max(hi,Math.max(r.life,supportSpend(r)));}
        for(int i=0;i<supportMonths.size();){
            PdfDocument.Page page=pdf.startPage(new PdfDocument.PageInfo.Builder(W,H,++number).create());
            Canvas c=page.getCanvas();heading(c,number,"生活費・支援予定（月別）");
            float y=127;
            for(;i<supportMonths.size()&&y+104<H-54;i++,y+=108){
                supportComparison(c,y,supportMonths.get(i),hi,null);line(c,M,y+98,W-M,y+98,RULE,.55f);
            }
            pdf.finishPage(page);
        }
        return number;
    }
    private static final float SUMMARY_COL1=M+295, SUMMARY_COL2=M+405;
    private void summaryGrid(Canvas c,float top,float bottom,boolean mergeLabel){
        line(c,M,top,M,bottom,RULE,.55f);
        if(!mergeLabel)line(c,SUMMARY_COL1,top,SUMMARY_COL1,bottom,RULE,.55f);
        line(c,SUMMARY_COL2,top,SUMMARY_COL2,bottom,RULE,.55f);
        line(c,W-M,top,W-M,bottom,RULE,.55f);
    }
    private void tableHead(Canvas c,float y){
        text(c,"勘定科目別収支",M,y,16,WINE,true,Paint.Align.LEFT);
        float a=y+13;line(c,M,a,W-M,a,GOLD,1);
        text(c,"勘定科目",(M+SUMMARY_COL1)/2,a+15,12,INK,true,Paint.Align.CENTER);
        text(c,"収入",(SUMMARY_COL1+SUMMARY_COL2)/2,a+15,12,BLUE,true,Paint.Align.CENTER);
        text(c,"支出",(SUMMARY_COL2+W-M)/2,a+15,12,RED,true,Paint.Align.CENTER);
        summaryGrid(c,a,a+23,false);line(c,M,a+23,W-M,a+23,RULE,.8f);
    }
    private static boolean isAsciiWord(char ch){return ch>='A'&&ch<='Z'||ch>='a'&&ch<='z'||ch>='0'&&ch<='9'||ch=='-';}
    private List<String> wrap(String name,float width){return wrap(name,width,12);}
    private List<String> wrap(String name,float width,float size){
        List<String> lines=new ArrayList<>();paint.setTypeface(ITALIC);paint.setTextSize(size);
        for(String part:name.split("\\r?\\n",-1)){
            String rest=part;if(rest.isEmpty()){lines.add("");continue;}
            while(!rest.isEmpty()){
                int n=Math.max(1,paint.breakText(rest,true,width,null));
                if(n<rest.length()&&Character.isHighSurrogate(rest.charAt(n-1)))n++;
                // Fill the available cell width. Only avoid a dangling closing glyph or breaking
                // a short Latin word near the edge; explicit product newlines are preserved.
                if(n>1&&n<rest.length()&&"）】)、。・".indexOf(rest.charAt(n))>=0)n--;
                if(n<rest.length()&&n>1&&isAsciiWord(rest.charAt(n-1))&&isAsciiWord(rest.charAt(n))){
                    int k=n-1;while(k>0&&isAsciiWord(rest.charAt(k-1)))k--;
                    if(k>=n-4&&k>0)n=k;
                }
                if(n<rest.length()&&Character.isHighSurrogate(rest.charAt(n-1)))n++;
                lines.add(rest.substring(0,n));rest=rest.substring(n);
            }
        }
        return lines;
    }
    private void row(Canvas c,Row r,List<String> labels,float y){
        float height=Math.max(labels.size()*14,cellBadgeHeight("口座",r.label,null))+7,cy=y+height/2,first=cy-(labels.size()-1)*7;
        if(cellHasBadge("口座",r.label,null))brandLabelAt(c,r.label,M+5,cy,12,285,INK,true);
        else for(int j=0;j<labels.size();j++)fittedAt(c,labels.get(j),(M+SUMMARY_COL1)/2,first+j*14,12,285,INK,false,Paint.Align.CENTER);
        fittedAt(c,currency(r.amount),r.income?SUMMARY_COL2-5:W-M-5,cy,12,100,r.income?BLUE:RED,true,Paint.Align.RIGHT);
        summaryGrid(c,y,y+height,false);line(c,M,y+height,W-M,y+height,RULE,.55f);
    }
    private static boolean numeric(String h){return h.equals("金額")||h.equals("収入")||h.equals("入金")||h.equals("支出")||h.equals("出金")||h.equals("合計")||h.contains("残高")||h.contains("注文額");}
    private static boolean inflow(String h){return h.equals("収入")||h.equals("入金");}
    private static boolean outflow(String h){return h.equals("支出")||h.equals("出金")||h.contains("注文額");}
    private int bookColor(String kind,String header,String value,boolean excluded){
        if(header.contains("残高")&&value.startsWith("−"))return RED;
        if(excluded)return GREEN;
        if(kind.equals("net"))return numeric(header)?(value.startsWith("▲")||value.startsWith("−")||outflow(header)?RED:BLUE):INK;
        if(kind.equals("total"))return header.equals("合計")?(value.startsWith("▲")?RED:BLUE):inflow(header)?BLUE:outflow(header)?RED:INK;
        if(kind.equals("reward"))return GREEN;
        if(kind.equals("category"))return inflow(header)?BLUE:outflow(header)?RED:INK;
        if(kind.equals("income"))return BLUE;
        if(kind.equals("expense"))return RED;
        return INK;
    }
    private static boolean categoryHeader(String h){return h.equals("科目")||h.equals("勘定科目");}
    private static boolean serviceHeader(String h){return h.equals("購入サイト");}
    private static boolean textCenteredHeader(String h){return h.equals("日付")||categoryHeader(h)||h.equals("口座")||h.equals("決済サービス")||h.equals("店名")||serviceHeader(h);}
    private String categoryArtworkName(JSONObject row){return row.optString("summaryCategoryLogo",row.optString("selectedCategoryLogo"));}
    private boolean summaryArtwork(JSONObject row,String header){return categoryHeader(header)&&logos.containsKey(categoryArtworkName(row));}
    private float summaryArtworkHeight(JSONObject row,float width,List<String> lines){String name=categoryArtworkName(row);return new PdfBadgeLayout(Math.min(LOGO_WIDTH,Math.max(.5f,width-2*CELL_PAD-PdfBadgeLayout.GUTTER)),!captionFor(name,retailerBranch(name,name)).isEmpty(),false).height;}
    private boolean accountArtwork(JSONObject row,String header){return header.equals("口座")&&logos.containsKey(row.optString("accountLogo"));}
    private float accountArtHeight(JSONObject row,float width){
        String name=row.optString("accountLogo"),branch=row.optString("accountLogoBranch");
        return new PdfBadgeLayout(Math.min(LOGO_WIDTH,Math.max(.5f,width-2*CELL_PAD-PdfBadgeLayout.GUTTER)),!captionFor(name,branch).isEmpty(),false).height;
    }
    private boolean detailArtwork(JSONObject row,String header){return header.equals("内訳")&&logos.containsKey(row.optString("detailLogo"));}
    private String detailCaptionSlot(JSONObject row){return row.optString("detailLogoSlot","内訳");}
    private void setRowCaption(JSONObject row,String header,String value){
        captionRef=row.optString("editRef","");
        captionLegacySlot=categoryHeader(header)?"category:"+value:header.equals("内訳")?row.optString("detailLogoLegacySlot","内訳"):header;
        captionSlot=categoryHeader(header)?row.optString("categoryLogoSlot",captionLegacySlot):header.equals("口座")?row.optString("accountLogoSlot","口座"):header.equals("内訳")?detailCaptionSlot(row):header;
    }
    private void resetRowCaption(){captionRef="";captionSlot="";captionLegacySlot="";}
    private float detailArtWidth(float width){return Math.min(LOGO_WIDTH,Math.max(24,width-2*CELL_PAD-PdfBadgeLayout.GUTTER));}
    private boolean detailInline(float width){return width>=LOGO_WIDTH+2*CELL_PAD+PdfBadgeLayout.GUTTER+65;}
    private float detailTextWidth(float width){return Math.max(10,width-2*CELL_PAD-(detailInline(width)?detailArtWidth(width)+PdfBadgeLayout.GUTTER+4:0));}
    private float detailArtHeight(JSONObject row,float width){
        String name=row.optString("detailLogo"),branch=row.optString("detailLogoBranch");
        return new PdfBadgeLayout(detailArtWidth(width),!captionFor(name,branch).isEmpty(),false).height;
    }
    private float detailArtworkHeight(JSONObject row,List<String> lines,float width){
        float art=detailArtHeight(row,width),words=lines.size()*BOOK_LINE;
        return detailInline(width)?Math.max(art,words):art+2+words;
    }
    private void drawDetailArtwork(Canvas c,JSONObject row,List<String> lines,float x,float y,float width,float height,int color){
        float artW=detailArtWidth(width),artH=detailArtHeight(row,width),groupH=detailArtworkHeight(row,lines,width),top=y+(height-groupH)/2;
        boolean inline=detailInline(width);
        float left=x+CELL_PAD,artY=inline?top+groupH/2:top+artH/2;
        storeBadgeAt(c,row.optString("detailLogo"),row.optString("detailLogoBranch"),left,artY,artW+PdfBadgeLayout.GUTTER,artW,false);
        float tx=inline?left+artW+PdfBadgeLayout.GUTTER+4:left,ty=inline?top+(groupH-lines.size()*BOOK_LINE)/2:top+artH+2;
        for(int j=0;j<lines.size();j++)fittedAt(c,lines.get(j),tx,ty+(j+.5f)*BOOK_LINE,BOOK_SIZE,detailTextWidth(width),color,true,Paint.Align.LEFT);
    }
    private float minWidth(String h){
        if(h.equals("内訳"))return 35;
        if(h.equals("日付"))return 60;
        if(numeric(h))return 36;
        if(h.equals("照合"))return 68;
        if(serviceHeader(h))return PdfBadgeLayout.tableColumn(CELL_PAD);
        if(categoryHeader(h))return 82;
        return 70;
    }
    private float preferredCap(String h){
        if(h.equals("内訳"))return 410;
        if(h.equals("日付"))return 120;
        if(numeric(h))return h.contains("残高")?125:105;
        if(h.equals("照合"))return 118;
        return 142;
    }
    private float[] columnWidths(String[] headers,JSONArray rows) throws JSONException {
        int n=headers.length,memo=-1;float[] widths=new float[n],mins=new float[n];float available=H-2*M;
        for(int i=0;i<n;i++){
            mins[i]=minWidth(headers[i]);widths[i]=Math.max(mins[i],measure(headers[i],BOOK_SIZE)+2*CELL_PAD);
            if(headers[i].equals("内訳"))memo=i;
        }
        for(int r=0;r<rows.length();r++){
            JSONObject row=rows.getJSONObject(r);JSONArray values=row.getJSONArray("values");
            int merged=row.optString("kind").matches("total|net")?footerSpan(headers):0;
            if(values.length()!=n)throw new JSONException("book columns");
            for(int i=0;i<n;i++){
                String v=values.getString(i);if(v.length()>8192)throw new JSONException("book cell");
                if(i<merged)continue;
                float want=0;
                if(detailArtwork(row,headers[i]))want=LOGO_WIDTH+PdfBadgeLayout.GUTTER+65;
                if(accountArtwork(row,headers[i]))want=LOGO_WIDTH+PdfBadgeLayout.GUTTER;
                for(String part:v.split("\\r?\\n",-1))want=Math.max(want,serviceHeader(headers[i])?labelWidth(part,BOOK_SIZE):measure(part,BOOK_SIZE));
                widths[i]=Math.min(preferredCap(headers[i]),Math.max(widths[i],want+2*CELL_PAD+2));
            }
        }
        float total=0,minTotal=0;for(int i=0;i<n;i++){total+=widths[i];minTotal+=mins[i];}
        if(total>available){
            float excess=total-available,flex=total-minTotal;
            if(memo>=0){float shrink=Math.min(excess,Math.max(0,widths[memo]-120));widths[memo]-=shrink;excess-=shrink;flex-=shrink;}
            if(flex>0&&excess>0)for(int i=0;i<n;i++)widths[i]-=Math.min(1f,excess/flex)*(widths[i]-mins[i]);
        }
        total=0;for(float w:widths)total+=w;
        if(total>available)for(int i=0;i<n;i++)widths[i]*=available/total;

        return widths;
    }
    private List<String> cellLines(String header,String value,float width){
        value=value.replace('\u2192','➡');
        if(serviceHeader(header)||categoryHeader(header)||header.equals("口座")||header.equals("決済サービス"))value=displayLabel(value);
        if(header.contains("残高")&&value.startsWith("−"))value=value.substring(1);
        if(header.equals("日付"))return java.util.Arrays.asList(value.split("\\r?\\n",-1));
        if(header.equals("購入サイト")){
            String name=retailerName(value);if(!name.isEmpty()){
                if(logos.containsKey(name))return java.util.Collections.singletonList(value);
            }
        }
        if(serviceHeader(header)&&brandOf(value)==null&&logos.containsKey(retailerName(value)))return java.util.Collections.singletonList(value);
        if(serviceHeader(header)&&brandOf(value)!=null){
            Brand b=brandOf(value);String suffix=value.substring(b.name.length());
            if(!suffix.isEmpty()&&labelWidth(value,BOOK_SIZE)>width){
                List<String> l=new ArrayList<>();l.add(b.name);l.addAll(wrap(suffix.trim(),width,BOOK_SIZE));return l;
            }
            return java.util.Collections.singletonList(value);
        }
        if(categoryHeader(header)){
            java.util.regex.Matcher m=java.util.regex.Pattern.compile("^(.*?)[ 　]*([（(][^（）()]+[）)])$").matcher(value);
            if(m.matches()&&!m.group(1).isEmpty()){List<String> l=new ArrayList<>();l.addAll(wrap(m.group(1),width,BOOK_SIZE));l.addAll(wrap(m.group(2),width,BOOK_SIZE));return l;}
        }
        if(numeric(header)&&!value.contains("（")&&!value.contains("\n"))return java.util.Collections.singletonList(value);
        if(header.contains("残高"))value=value.replace("（","\n（");
        return wrap(value,width,BOOK_SIZE);
    }
    private static String groupKey(String h){return h.equals("日付")?"dateGroup":h.equals("口座")?"accountGroup":categoryHeader(h)?"dayCategoryGroup":h.equals("店名")?"group":"";}
    private boolean sameGroup(JSONObject a,JSONObject b,String key){return !key.isEmpty()&&a.has(key)&&a.optString(key).equals(b.optString(key));}
    private static int footerSpan(String[] headers){for(int i=1;i<headers.length;i++)if(numeric(headers[i]))return i;return 1;}
    private boolean cellHasBadge(String header,String value,String categoryLogo){
        if(categoryHeader(header)||header.equals("口座")||header.equals("決済サービス")||header.equals("店名"))return false;
        if(!serviceHeader(header))return false;
        Brand b=brandOf(value);
        return (b!=null&&logos.containsKey(b.name))||logos.containsKey(retailerName(value));
    }
    private float cellBadgeHeight(String header,String value,String categoryLogo){
        if(!cellHasBadge(header,value,categoryLogo))return 0;
        String name,branch;
        if(categoryHeader(header)&&categoryLogo!=null){name=categoryLogo;branch=retailerBranch(name,name);}
        else{
            Brand b=header.equals("店名")||header.equals("購入サイト")?null:brandOf(value);
            if(b!=null){name=b.name;branch=retailerBranch(name,name);}
            else{name=retailerName(value);branch=retailerBranch(value,name);}
        }
        return PdfBadgeLayout.tableHeight(!captionFor(name,branch).isEmpty());
    }
    private float rowCellHeight(JSONObject row,String header,String value,List<String> lines,String categoryLogo){
        String oldRef=captionRef,oldSlot=captionSlot,oldLegacy=captionLegacySlot;
        setRowCaption(row,header,value);
        try{return cellContentHeight(header,value,lines,categoryLogo);}
        finally{captionRef=oldRef;captionSlot=oldSlot;captionLegacySlot=oldLegacy;}
    }
    private float cellContentHeight(String header,String value,List<String> lines,String categoryLogo){
        if(lines.isEmpty())return 0;
        // Reserve the exact 32px or 46px format after applying the row's
        // caption override. A wrapped suffix consumes its own text line.
        float badgeHeight=cellBadgeHeight(header,value,categoryLogo);
        if(badgeHeight>0)return badgeHeight+(lines.size()-1)*BOOK_LINE;
        if(header.equals("内訳")&&!customLogos.isEmpty()){
            float h=0;for(String v:lines)h+=detailLogoName(v).isEmpty()?BOOK_LINE:Math.max(BOOK_LINE,new PdfBadgeLayout(LOGO_WIDTH*72/128,true,true).height);
            return h;
        }
        return lines.size()*BOOK_LINE;
    }
    private String detailLogoName(String v){
        if(!v.endsWith("】")||v.lastIndexOf("【")<0)return "";
        String shop=v.substring(v.lastIndexOf("【")+1,v.length()-1);int sep=shop.lastIndexOf(" ／ ");if(sep>=0)shop=shop.substring(sep+3);
        String name=retailerName(shop);return customLogos.contains(name)?name:"";
    }
    private void drawCell(Canvas c,String header,String original,List<String> lines,float x,float y,float width,float height,int color){
        drawCell(c,header,original,lines,x,y,width,height,color,null);
    }
    private void drawCell(Canvas c,String header,String original,List<String> lines,float x,float y,float width,float height,int color,String categoryLogo){
        boolean num=numeric(header),center=textCenteredHeader(header);
        float tx=num?x+width-CELL_PAD:center?x+width/2:x+CELL_PAD;
        Paint.Align align=num?Paint.Align.RIGHT:center?Paint.Align.CENTER:Paint.Align.LEFT;
        // The badge and all branch-name lines form one vertically centered group.
        float badgeHeight=cellBadgeHeight(header,original,categoryLogo);
        float cursor=y+(height-cellContentHeight(header,original,lines,categoryLogo))/2;
        for(int j=0;j<lines.size();j++){
            String v=lines.get(j);float lineHeight=j==0&&badgeHeight>0?badgeHeight:header.equals("内訳")&&!detailLogoName(v).isEmpty()?Math.max(BOOK_LINE,new PdfBadgeLayout(LOGO_WIDTH*72/128,true,true).height):BOOK_LINE;
            float cy=cursor+lineHeight/2;cursor+=lineHeight;
            float yy=inkBaseline(v,cy,BOOK_SIZE,BOLD);
            if(j==0&&(header.equals("購入サイト")||serviceHeader(header)&&brandOf(original)==null)&&!retailerName(original).isEmpty()&&logos.containsKey(retailerName(original))){
                String name=retailerName(original);
                String branch=retailerBranch(original,name);
                storeBadgeAt(c,name,branch,x+CELL_PAD,cy,width-2*CELL_PAD);
            }
            else if(j==0&&serviceHeader(header)&&brandOf(v)!=null)brandLabelAt(c,v,x+CELL_PAD,cy,BOOK_SIZE,width-2*CELL_PAD,color,true);
            else if(header.equals("内訳")&&v.endsWith("】")&&v.lastIndexOf("【")>=0){
                int q=v.lastIndexOf("【");String shop=v.substring(q+1,v.length()-1),name=retailerName(shop);
                int sep=shop.lastIndexOf(" ／ ");if(sep>=0){q+=sep+3;shop=shop.substring(sep+3);name=retailerName(shop);}
                Bitmap im=customLogos.contains(name)?logos.get(name):null;
                if(im!=null){
                    String prefix=v.substring(0,q+1),suffix="】",branch=retailerBranch(shop,name);float available=width-2*CELL_PAD;
                    float size=BOOK_SIZE,imgW=LOGO_WIDTH*72/128,full=measure(prefix,size)+imgW+measure(suffix,size)+4;
                    if(full>available){float factor=available/full;size*=factor;imgW*=factor;}
                    yy=inkBaseline(v,cy,size,BOLD);
                    text(c,prefix,tx,yy,size,color,true,Paint.Align.LEFT);float ix=tx+measure(prefix,size)+1;
                    storeBadgeAt(c,name,branch,ix-2,cy,imgW+4,imgW,true);text(c,suffix,ix+imgW+1,yy,size,color,true,Paint.Align.LEFT);
                }else fittedAt(c,v,tx,cy,BOOK_SIZE,width-2*CELL_PAD,color,true,align);
            }else fittedAt(c,v,tx,cy,BOOK_SIZE,width-2*CELL_PAD,color,true,align);
        }
    }
    private static float tableWidth(float[] widths){float total=0;for(float w:widths)total+=w;return total;}
    private static float tableLeft(float[] widths){return (H-tableWidth(widths))/2f;}
    private void bookPageFrame(Canvas c,int page){
        c.drawColor(PAPER);title(c,"Financial Report",H/2f,31,22);
        text(c,period,H/2f,49,12,WINE,true,Paint.Align.CENTER);
        line(c,M,57,H-M,57,GOLD,1.1f);
        line(c,M,W-28,H-M,W-28,GOLD,.8f);text(c,String.valueOf(page),H/2f,W-12,9,INK,false,Paint.Align.CENTER);
    }
    private float bookHeading(Canvas c,String heading,String note,String[] headers,float[] widths,float top){
        float left=tableLeft(widths),right=H-left;
        String divider=" — ";int pos=heading.indexOf(divider);
        if(pos>0&&brandOf(heading.substring(pos+divider.length()))!=null){
            String prefix=heading.substring(0,pos+divider.length()),service=heading.substring(pos+divider.length());
            text(c,prefix,M,top+18,15,WINE,true,Paint.Align.LEFT);
            brandLabel(c,service,M+measure(prefix,15),top+18,12,H-2*M-measure(prefix,15),WINE);
        }else fitted(c,heading,H/2f,top+18,15,H-2*M,WINE,true,Paint.Align.CENTER);
        float y=top+33;
        if(!note.isEmpty())for(String ln:wrap(note,H-2*M-12,9.5f)){text(c,ln,H/2f,y,9.5f,INK,false,Paint.Align.CENTER);y+=12;}
        y+=5;float x=left;
        paint.setColor(0xfff1ebdf);paint.setStyle(Paint.Style.FILL);c.drawRect(left,y,right,y+20,paint);
        line(c,left,y,right,y,GOLD,1.2f);
        for(int i=0;i<headers.length;i++){
            line(c,x,y,x,y+20,RULE,.4f);fitted(c,headers[i],x+widths[i]/2,y+13,BOOK_SIZE,widths[i]-8,INK,true,Paint.Align.CENTER);x+=widths[i];
        }
        line(c,right,y,right,y+20,RULE,.4f);y+=20;line(c,left,y,right,y,RULE,.8f);
        return y;
    }
    private float drawBalanceBook(Canvas c,JSONObject balance) throws JSONException {
        String[] headers={"口座","金額"};JSONArray rows=balance.getJSONArray("rows");float[] widths=columnWidths(headers,rows);
        float left=tableLeft(widths),right=H-left;
        float y=bookHeading(c,"預金残高",balance.optString("note",""),headers,widths,57);
        for(int r=0;r<rows.length();r++){
            JSONArray vals=rows.getJSONObject(r).getJSONArray("values");float x=left,h=Math.max(BOOK_LINE,cellContentHeight("口座",vals.getString(0),java.util.Collections.singletonList(vals.getString(0)),null))+4;
            for(int i=0;i<2;i++){
                String value=vals.getString(i);drawCell(c,headers[i],value,java.util.Collections.singletonList(value),x,y,widths[i],h,bookColor("balance",headers[i],value,false));line(c,x,y,x,y+h,RULE,.4f);x+=widths[i];
            }
            line(c,right,y,right,y+h,RULE,.4f);line(c,left,y+h,right,y+h,RULE,.6f);y+=h;
        }
        return y+10;
    }
    private int writeBook(PdfDocument pdf,JSONObject book,int number) throws JSONException {
        return writeBook(pdf,book,number,null);
    }
    private int writeBook(PdfDocument pdf,JSONObject book,int number,JSONObject balance) throws JSONException {
        JSONArray hs=book.getJSONArray("headers"),rs=book.getJSONArray("rows");
        int n=hs.length();if(n<1||n>8||rs.length()>10000)throw new JSONException("book size");
        String heading=book.getString("title"),note=book.optString("note","");
        if(heading.length()>256||note.length()>1000)throw new JSONException("book title");
        String[] headers=new String[n];for(int i=0;i<n;i++)headers[i]=hs.getString(i);
        float[] widths=columnWidths(headers,rs);
        final float bottom=W-36,rowPad=3,left=tableLeft(widths),right=H-left;
        // Precompute rows. Group metadata is generated only from the same original transaction.
        List<JSONObject> meta=new ArrayList<>();List<List<List<String>>> cells=new ArrayList<>();List<Float> heights=new ArrayList<>();
        for(int r=0;r<rs.length();r++){
            JSONObject item=rs.getJSONObject(r);JSONArray vals=item.getJSONArray("values");
            List<List<String>> ll=new ArrayList<>();int count=1;
            boolean foot=item.optString("kind").equals("total")||item.optString("kind").equals("net");
            float contentHeight=BOOK_LINE;
            int span=foot?footerSpan(headers):0;
            for(int i=0;i<n;i++){
                boolean badge=detailArtwork(item,headers[i]),accountBadge=accountArtwork(item,headers[i]),categoryBadge=summaryArtwork(item,headers[i]);
                List<String> l=accountBadge?java.util.Collections.singletonList(""):badge?wrap(item.optString("detailText","（"+vals.getString(i)+"）"),detailTextWidth(widths[i]),BOOK_SIZE):cellLines(headers[i],headers[i].equals("内訳")?item.optString("detailDisplay",vals.getString(i)):categoryHeader(headers[i])?item.optString("categoryDisplay",vals.getString(i)):vals.getString(i),widths[i]-2*CELL_PAD);ll.add(l);
                int lineCount=l.size();
                if(i>=span){
                    float h;
                    if(badge){
                        setRowCaption(item,headers[i],vals.getString(i));
                        try{h=detailArtworkHeight(item,l,widths[i]);}finally{resetRowCaption();}
                    }else if(summaryArtwork(item,headers[i])){setRowCaption(item,headers[i],vals.getString(i));try{h=summaryArtworkHeight(item,widths[i],l);}finally{resetRowCaption();}
                    }else if(accountBadge){
                        setRowCaption(item,headers[i],vals.getString(i));
                        try{h=accountArtHeight(item,widths[i]);}finally{resetRowCaption();}
                    }else h=rowCellHeight(item,headers[i],vals.getString(i),l,null);
                    if(!item.has(groupKey(headers[i]))||badge||accountBadge||categoryBadge||cellHasBadge(headers[i],vals.getString(i),null))contentHeight=Math.max(contentHeight,h);
                    if(!item.has(groupKey(headers[i])))count=Math.max(count,lineCount);
                }
            }
            // A single exceptionally long detail is split over pages, never truncated.
            if(!foot&&count>23){
                for(int off=0;off<count;off+=23){
                    List<List<String>> piece=new ArrayList<>();
                    for(int i=0;i<n;i++){List<String> line=ll.get(i);piece.add(new ArrayList<>(line.subList(Math.min(off,line.size()),Math.min(off+23,line.size()))));}
                    JSONObject copy=new JSONObject(item.toString()).put("group", "long-"+r+"-"+off).put("dateGroup","long-"+r+"-"+off).put("accountGroup","long-"+r+"-"+off).put("dayCategoryGroup","long-"+r+"-"+off);if(off>0){copy.remove("categoryLogo");copy.remove("selectedCategoryLogo");copy.remove("detailLogo");copy.remove("accountLogo");}meta.add(copy);
                    cells.add(piece);heights.add(Math.min(23,count-off)*BOOK_LINE+PdfBadgeLayout.tableHeight(true)+rowPad+2);
                }
            }else{meta.add(item);cells.add(ll);heights.add(contentHeight+rowPad);}
        }
        // Ensure a merged store/category has enough height for its own contents.
        for(int r=0;r<meta.size();r++)for(int i=0;i<n;i++){
            String key=groupKey(headers[i]);if(key.isEmpty()||!meta.get(r).has(key)||r>0&&sameGroup(meta.get(r-1),meta.get(r),key))continue;
            int e=r+1;while(e<meta.size()&&sameGroup(meta.get(r),meta.get(e),key))e++;
            float h=0;for(int k=r;k<e;k++)h+=heights.get(k);
            float extra=rowCellHeight(meta.get(r),headers[i],meta.get(r).getJSONArray("values").getString(i),cells.get(r).get(i),null)+rowPad-h;if(extra>0)heights.set(r,heights.get(r)+extra);
        }
        boolean[] joins=new boolean[meta.size()],footers=new boolean[meta.size()];
        for(int i=0;i<meta.size();i++){footers[i]=meta.get(i).optString("kind").matches("total|net");if(i>0)joins[i]=sameGroup(meta.get(i-1),meta.get(i),"group");}
        int start=0;boolean first=true;
        while(first||start<meta.size()){
            boolean withBalance=first&&balance!=null;first=false;
            PdfDocument.Page page=pdf.startPage(new PdfDocument.PageInfo.Builder(H,W,++number).create());Canvas c=page.getCanvas();
            bookPageFrame(c,number);
            float sectionTop=withBalance?drawBalanceBook(c,balance):57;
            float headingHeight=58+(note.isEmpty()?0:12*wrap(note,H-2*M-12,9.5f).size());
            int end=LedgerPageLayout.end(start,heights,joins,footers,bottom-sectionTop-headingHeight);
            // Do not draw an orphan ledger heading below a large balance table.
            if(withBalance&&(sectionTop+headingHeight+18>bottom||start<meta.size()&&end==start)){pdf.finishPage(page);if(meta.isEmpty())first=true;balance=null;continue;}
            float y=bookHeading(c,heading,note,headers,widths,sectionTop);
            if(meta.isEmpty())text(c,"対象期間の明細はありません。",left+5,y+18,12,INK,false,Paint.Align.LEFT);
            if(end==start&&start<meta.size())end++;
            float[] ys=new float[end-start+1];ys[0]=y;for(int k=start;k<end;k++)ys[k-start+1]=ys[k-start]+heights.get(k);
            // Paint every footer background before any border, preserving the entire
            // thickness of the shared boundary between adjacent filled rows.
            for(int r=start;r<end;r++){
                if(meta.get(r).getString("kind").matches("total|net"))
                    footerFill(c,left,ys[r-start],right,ys[r-start+1]);
            }
            for(int r=start;r<end;r++){
                JSONObject row=meta.get(r);String kind=row.getString("kind");JSONArray vals=row.getJSONArray("values");
                float top=ys[r-start],bt=ys[r-start+1],x=left;boolean foot=kind.equals("total")||kind.equals("net");
                if(foot){
                    int span=footerSpan(headers);float w=0;StringBuilder label=new StringBuilder();
                    for(int i=0;i<span;i++){w+=widths[i];String v=vals.getString(i);if(!v.isEmpty()){if(label.length()>0)label.append(" ");label.append(v);}}
                    boolean firstFooter=r==start||!meta.get(r-1).getString("kind").matches("total|net");
                    float contentTop=footerContentTop(top,firstFooter), contentBottom=footerContentBottom(bt);
                    footerLabel(c,label.toString(),x+CELL_PAD,footerCenter(top,bt,firstFooter),w-2*CELL_PAD);
                    line(c,x,top,x,bt,RULE,.4f);x+=w;
                    for(int i=span;i<n;i++){drawCell(c,headers[i],vals.getString(i),cells.get(r).get(i),x,contentTop,widths[i],contentBottom-contentTop,bookColor(kind,headers[i],vals.getString(i),(row.optBoolean("excluded",false)||row.optBoolean("green",false))));line(c,x,top,x,bt,RULE,.4f);x+=widths[i];}
                    line(c,right,top,right,bt,RULE,.4f);
                    continue;
                }
                for(int i=0;i<n;i++){
                    String key=groupKey(headers[i]);boolean continuation=r>start&&sameGroup(meta.get(r-1),row,key);
                    line(c,x,top,x,bt,RULE,.4f);
                    if(!continuation){
                        int last=r+1;while(last<end&&sameGroup(row,meta.get(last),key))last++;
                        float cellBottom=ys[last-start];
                        setRowCaption(row,headers[i],vals.getString(i));
                        try{
                            int color=bookColor(kind,headers[i],vals.getString(i),(row.optBoolean("excluded",false)||row.optBoolean("green",false)));
                            if(detailArtwork(row,headers[i])){drawDetailArtwork(c,row,cells.get(r).get(i),x,top,widths[i],cellBottom-top,color);}
                            else if((headers[i].equals("口座")||categoryHeader(headers[i]))&&last>r+1){
                                boolean cat=categoryHeader(headers[i]);
                                // Same day/account is one cell even for different individually selected marks.
                                java.util.Set<String> seen=new java.util.HashSet<>();
                                java.util.List<Integer> marks=new java.util.ArrayList<>();
                                boolean mixed=false;String flow=row.optString("accountGroupColor");
                                for(int k=r;k<last;k++){
                                    JSONObject part=meta.get(k);String name=cat?categoryArtworkName(part):part.optString("accountLogo"),branch=cat?retailerBranch(name,name):part.optString("accountLogoBranch");
                                    setRowCaption(part,headers[i],vals.getString(i));
                                    String identity=logos.containsKey(name)?name+"\n"+captionFor(name,branch):"";
                                    if(seen.add(identity))marks.add(k);
                                    if(!flow.equals(part.optString("accountGroupColor")))mixed=true;
                                }
                                if(marks.size()==1){
                                    JSONObject part=meta.get(marks.get(0));setRowCaption(part,headers[i],vals.getString(i));
                                    String name=cat?categoryArtworkName(part):part.optString("accountLogo"),branch=cat?retailerBranch(name,name):part.optString("accountLogoBranch");
                                    if(cat?summaryArtwork(part,headers[i]):accountArtwork(part,headers[i]))storeBadgeAt(c,name,branch,x+CELL_PAD,(top+cellBottom)/2,widths[i]-2*CELL_PAD);
                                    else drawCell(c,headers[i],vals.getString(i),cells.get(r).get(i),x,top,widths[i],cellBottom-top,mixed?INK:color,null);
                                }else{
                                    for(int k:marks){JSONObject part=meta.get(k);setRowCaption(part,headers[i],vals.getString(i));float partTop=ys[k-start],partBottom=ys[k-start+1];
                                        String name=cat?categoryArtworkName(part):part.optString("accountLogo"),branch=cat?retailerBranch(name,name):part.optString("accountLogoBranch");
                                        if(cat?summaryArtwork(part,headers[i]):accountArtwork(part,headers[i]))storeBadgeAt(c,name,branch,x+CELL_PAD,(partTop+partBottom)/2,widths[i]-2*CELL_PAD);
                                        else drawCell(c,headers[i],vals.getString(i),cells.get(k).get(i),x,partTop,widths[i],partBottom-partTop,mixed?INK:color,null);
                                    }
                                }
                            }else if(summaryArtwork(row,headers[i])){String name=categoryArtworkName(row),branch=retailerBranch(name,name);storeBadgeAt(c,name,branch,x+CELL_PAD,(top+cellBottom)/2,widths[i]-2*CELL_PAD);}
                            else if(accountArtwork(row,headers[i])){storeBadgeAt(c,row.optString("accountLogo"),row.optString("accountLogoBranch"),x+CELL_PAD,(top+cellBottom)/2,widths[i]-2*CELL_PAD);}
                            else drawCell(c,headers[i],vals.getString(i),cells.get(r).get(i),x,top,widths[i],cellBottom-top,color,null);
                        }
                        finally{resetRowCaption();}
                        line(c,x,cellBottom,x+widths[i],cellBottom,RULE,.6f);
                    }
                    x+=widths[i];
                }
                line(c,right,top,right,bt,RULE,.4f);
            }
            // Stroke all footer boundaries last, once each, at the actual row edge.
            for(int r=start;r<end;r++){
                if(!meta.get(r).getString("kind").matches("total|net"))continue;
                if(r==start||!meta.get(r-1).getString("kind").matches("total|net"))footerStartAt(c,left,right,ys[r-start]);
                line(c,left,ys[r-start+1],right,ys[r-start+1],RULE,FOOT_RULE);
            }
            pdf.finishPage(page);start=end;
        }
        return number;
    }
    void write(OutputStream out) throws IOException {
        List<Row> rows=new ArrayList<>(incomeRows);rows.addAll(expenseRows);
        PdfDocument pdf=new PdfDocument();
        try{
            int number=1;
            PdfDocument.Page page=pdf.startPage(new PdfDocument.PageInfo.Builder(W,H,number).create());
            Canvas c=page.getCanvas();heading(c,number,"Financial Report");kpi(c,40,"収入",income,compact?REPORT_BLUE:BLUE);kpi(c,215,"支出",expense,compact?REPORT_RED:RED);kpi(c,390,"最終収支",income-expense,income<expense?(compact?REPORT_RED:RED):(compact?GREEN:BLUE));
            if(compact){
                compactCharts(c);pdf.finishPage(page);number=writeSupportMonths(pdf,number);
                JSONObject balance=null;int bank=-1,balanceIndex=-1;
                for(int i=0;i<books.length();i++){JSONObject b=books.getJSONObject(i);if(b.optString("title").equals("預金残高")){balance=b;balanceIndex=i;}else if(b.optString("title").equals("預金出納帳"))bank=i;}
                if(balance!=null&&bank>=0&&balance.getJSONArray("rows").length()<=12){
                    for(int i=0;i<books.length();i++){
                        if(i==balanceIndex)continue;
                        number=i==bank?writeBook(pdf,books.getJSONObject(i),number,balance):writeBook(pdf,books.getJSONObject(i),number);
                    }
                }else for(int i=0;i<books.length();i++)number=writeBook(pdf,books.getJSONObject(i),number);
                pdf.writeTo(out);return;
            }
            charts(c);
            tableHead(c,522);float y=558;
            for(Row r:rows){
                List<String> labels=wrap(r.label,295);float height=Math.max(labels.size()*14,cellBadgeHeight("口座",r.label,null))+7;
                if(y+height+48>H-54){pdf.finishPage(page);page=pdf.startPage(new PdfDocument.PageInfo.Builder(W,H,++number).create());c=page.getCanvas();heading(c,number,"Financial Report");tableHead(c,130);y=166;}
                row(c,r,labels,y);y+=height;
            }
            if(y+49>H-54){pdf.finishPage(page);page=pdf.startPage(new PdfDocument.PageInfo.Builder(W,H,++number).create());c=page.getCanvas();heading(c,number,"Financial Report");tableHead(c,130);y=166;}
            // Same section fill and border weight as the detailed ledgers.
            float middle=y+22,bottom=middle+22;
            footerFill(c,M,y,W-M,bottom);
            float totalCy=footerCenter(y,middle,true),netCy=footerCenter(middle,bottom,false);
            footerLabel(c,"合計",M+5,totalCy,SUMMARY_COL1-M-10);
            fittedAt(c,currency(income),SUMMARY_COL2-5,totalCy,13,100,BLUE,true,Paint.Align.RIGHT);
            fittedAt(c,currency(expense),W-M-5,totalCy,13,100,RED,true,Paint.Align.RIGHT);
            footerLabel(c,"最終収支",M+5,netCy,SUMMARY_COL2-M-10);
            fittedAt(c,currency(income-expense),W-M-5,netCy,13,100,income<expense?RED:BLUE,true,Paint.Align.RIGHT);
            summaryGrid(c,y,middle,false);summaryGrid(c,middle,bottom,true);
            footerStart(c,W-M,y);footerRule(c,W-M,middle);footerRule(c,W-M,bottom);
            pdf.finishPage(page);
            for(int i=0;i<books.length();i++)number=writeBook(pdf,books.getJSONObject(i),number);
            pdf.writeTo(out);
        }catch(JSONException e){throw new IOException("明細形式が不正です。",e);}finally{pdf.close();}
    }
}
