package jp.neko.moneyocr;

import android.graphics.Canvas;
import android.content.res.AssetManager;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.pdf.PdfDocument;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONException;
import java.io.OutputStream;
import java.io.IOException;
import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Private, local A4 monthly statement. All figures come from the existing accounting calculation. */
final class ReportPdf {
    private static final int W=595,H=842, M=40;
    private static final int INK=0xff352622, WINE=0xff520f1b, GOLD=0xffb99658, PAPER=0xfffffdfa;
    private static final int BLUE=0xff1759b5, RED=0xffb91c1c, GRAY=0xffe7dfcf, RULE=0xffbcab8b;
    private static final float BOOK_SIZE=10.5f, BOOK_LINE=13.5f, CELL_PAD=5f;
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
        new Brand("その他電子決済","¥",0xffedf0f2,0xff35414b,0xff566579)
    };
    private static final int[] PALETTE={0xffa93341,0xffbb9351,0xff526f6b,0xff7c6e99,0xffb77952,0xff667b96,0xffa3a093};
    private final Typeface ITALIC, BOLD;
    private static final int GREEN=0xff167257;
    private final JSONArray books;
    static final class Row {
        final String label; final long amount; final boolean income;
        Row(String l,long a,boolean i){label=l;amount=a;income=i;}
    }
    final String month, period;
    final long income, expense, orderAmount, held;
    final List<Row> incomeRows, expenseRows, spending;
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
    private ReportPdf(JSONObject data,AssetManager assets) throws JSONException {
        ITALIC=Typeface.createFromAsset(assets,"ledger-pen-ja.ttf"); BOLD=ITALIC;
        books=data.getJSONArray("books");if(books.length()>128)throw new JSONException("books");
        month=data.getString("month");
        if(!month.matches("[0-9]{4}-(0[1-9]|1[0-2])"))throw new JSONException("month");
        period=month.substring(0,4)+"年"+Integer.parseInt(month.substring(5))+"月";
        incomeRows=rows(data.getJSONArray("incomeRows"),true);expenseRows=rows(data.getJSONArray("expenseRows"),false);
        income=sum(incomeRows);expense=sum(expenseRows);
        if(income!=amount(data,"income")||expense!=amount(data,"expense"))throw new JSONException("totals");
        orderAmount=amount(data,"orders");held=amount(data,"held");
        spending=new ArrayList<>();
        for(int i=0;i<Math.min(6,expenseRows.size());i++)spending.add(expenseRows.get(i));
        if(expenseRows.size()>6){long other=0;for(int i=6;i<expenseRows.size();i++)other=Math.addExact(other,expenseRows.get(i).amount);spending.add(new Row("その他の勘定科目",other,false));}
    }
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
            JSONObject item=a.getJSONObject(i);String label=item.getString("name");
            if(label.length()>512)throw new JSONException("label");
            rows.add(new Row(label.replace('\n',' ').replace('\r',' '),amount(item,"amount"),inc));
        }
        return rows;
    }
    private static long sum(List<Row> rows){long n=0;for(Row r:rows)n=Math.addExact(n,r.amount);return n;}
    private String currency(long value){return (value<0?"▲":"")+"¥"+NumberFormat.getIntegerInstance(Locale.US).format(Math.abs(value));}
    private void text(Canvas c,String value,float x,float y,float size,int color,boolean bold,Paint.Align align){
        paint.setStyle(Paint.Style.FILL);paint.setColor(color);paint.setTypeface(bold?BOLD:ITALIC);paint.setTextSize(size);paint.setTextAlign(align);c.drawText(value,x,y,paint);
    }
    private void title(Canvas c,String value,float x,float y,float size){
        paint.setStyle(Paint.Style.FILL);paint.setColor(WINE);paint.setTypeface(Typeface.create("serif",Typeface.BOLD_ITALIC));
        paint.setTextSize(size);paint.setTextAlign(Paint.Align.CENTER);c.drawText(value,x,y,paint);
    }
    private void line(Canvas c,float x,float y,float to,float yy,int color,float width){paint.setColor(color);paint.setStrokeWidth(width);paint.setStyle(Paint.Style.STROKE);c.drawLine(x,y,to,yy,paint);paint.setStyle(Paint.Style.FILL);}
    private void panel(Canvas c,float x,float y,float w,float h){panel(c,x,y,w,h,PAPER);}
    private void panel(Canvas c,float x,float y,float w,float h,int fill){RectF r=new RectF(x,y,x+w,y+h);paint.setStyle(Paint.Style.FILL);paint.setColor(fill);c.drawRoundRect(r,6,6,paint);paint.setColor(RULE);paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(1);c.drawRoundRect(r,6,6,paint);paint.setStyle(Paint.Style.FILL);}
    private void heading(Canvas c,int page,String title){
        c.drawColor(PAPER);
        title(c,"Aurelia Ledger",W/2f,47,28);
        line(c,M,61,W-M,61,GOLD,1.3f);
        title(c,title,W/2f,83,18);
        text(c,period,W/2f,104,14,WINE,false,Paint.Align.CENTER);
        line(c,M,H-42,W-M,H-42,GOLD,.8f);
        text(c,String.valueOf(page),W/2f,H-25,10,INK,false,Paint.Align.CENTER);
    }
    private void kpi(Canvas c,float x,String title,long value,int color){
        panel(c,x,121,164,63);
        text(c,title,x+82,141,13,INK,false,Paint.Align.CENTER);
        String s=currency(value);float size=21;
        paint.setTypeface(BOLD);paint.setTextSize(size);
        while(size>11&&paint.measureText(s)>150){size--;paint.setTextSize(size);}
        text(c,s,x+82,169,size,color,true,Paint.Align.CENTER);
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
        paint.setTypeface(ITALIC);paint.setTextSize(size);return paint.measureText(value);
    }
    private float fitSize(String value,float size,float width){
        float measured=measure(value,size);return measured<=width||measured==0?size:Math.max(1f,size*width/measured);
    }
    private void fitted(Canvas c,String value,float x,float y,float size,float width,int color,boolean bold,Paint.Align align){
        text(c,value,x,y,fitSize(value,size,width),color,bold,align);
    }
    private Brand brandOf(String value){
        for(Brand b:BRANDS)if(value.equals(b.name)||value.startsWith(b.name)&&value.substring(b.name.length()).matches("(?:[ 　]*[（(].*[）)]|残高|未照合予定（参考）)"))return b;
        return null;
    }
    private String brandWord(Brand b){return b.name.equals("Amazon")?"amazon":b.name;}
    private boolean amazonBrand(Brand b){return b.name.equals("Amazon");}
    private float badgeWidth(Brand b,float size){
        if(amazonBrand(b))return Math.max(size*4.0f,measure(brandWord(b),size*1.05f)+size*.8f);
        return measure(brandWord(b),size)+size+9;
    }
    private float labelWidth(String value,float size){
        Brand b=brandOf(value);
        if(b==null)return measure(value,size);
        String suffix=value.substring(b.name.length());
        return badgeWidth(b,size)+(suffix.isEmpty()?0:measure(suffix,size)+2);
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
        Brand b=brandOf(value);
        if(b==null){fitted(c,value,centered?x+available/2:x,baseline,size,available,color,true,centered?Paint.Align.CENTER:Paint.Align.LEFT);return;}
        String suffix=value.substring(b.name.length());
        size=brandFitSize(value,size,available);
        if(centered)x+=Math.max(0,(available-labelWidth(value,size))/2);
        float badgeW=badgeWidth(b,size),top=baseline-size-1,bottom=baseline+2;
        paint.setStyle(Paint.Style.FILL);paint.setColor(b.bg);c.drawRoundRect(new RectF(x,top,x+badgeW,bottom),3,3,paint);
        if(amazonBrand(b))drawAmazonWordmark(c,b,x,baseline,badgeW,size);
        else{
            float gx=x+3,gw=size;
            paint.setColor(b.mark);c.drawRoundRect(new RectF(gx,top+1,gx+gw,bottom-1),2.5f,2.5f,paint);
            if(b.name.equals("PayPay")){paint.setColor(Color.WHITE);paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(.7f);c.drawRoundRect(new RectF(gx,top+1,gx+gw,bottom-1),2.5f,2.5f,paint);paint.setStyle(Paint.Style.FILL);}
            fitted(c,b.glyph,gx+gw/2,baseline-.4f,size*.85f,Math.max(.5f,gw-1),Color.WHITE,true,Paint.Align.CENTER);
            text(c,brandWord(b),gx+gw+3,baseline,size,b.ink,true,Paint.Align.LEFT);
        }
        if(!suffix.isEmpty())text(c,suffix,x+badgeW+2,baseline,size,color,true,Paint.Align.LEFT);
    }
    private String shortened(String label,float width,float size){
        paint.setTypeface(ITALIC);paint.setTextSize(size);
        if(paint.measureText(label)<=width)return label;
        int n=paint.breakText(label,true,Math.max(0,width-10),null);if(n>0&&n<label.length()&&Character.isHighSurrogate(label.charAt(n-1)))n--;
        return label.substring(0,Math.max(0,n))+"…";
    }
    private void legend(Canvas c,float x,float y,float width,String label,long value,long total,int color){
        String money=currency(value),percentage=total==0?"0%":String.format(Locale.US,"%.1f%%",100d*value/total);
        float right=x+width,pctW=40,moneyW=Math.min(92,Math.max(53,measure(money,10)+3)),labelW=width-pctW-moneyW-22;
        paint.setColor(color);c.drawRoundRect(new RectF(x,y-8,x+8,y),2,2,paint);
        if(brandOf(label)!=null)brandLabel(c,label,x+13,y,9.4f,labelW,INK);
        else text(c,shortened(label,labelW,10),x+13,y,10,INK,false,Paint.Align.LEFT);
        fitted(c,money,right-pctW-5,y,10,moneyW,INK,true,Paint.Align.RIGHT);
        fitted(c,percentage,right,y,9.5f,pctW-2,INK,false,Paint.Align.RIGHT);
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
    private void tableHead(Canvas c,float y){
        text(c,"勘定科目別収支",M,y,16,WINE,true,Paint.Align.LEFT);
        float a=y+13;line(c,M,a,W-M,a,GOLD,1);text(c,"勘定科目",M+5,a+15,12,INK,true,Paint.Align.LEFT);
        text(c,"収入",412,a+15,12,BLUE,true,Paint.Align.RIGHT);text(c,"支出",W-M-5,a+15,12,RED,true,Paint.Align.RIGHT);
        line(c,M,a+23,W-M,a+23,RULE,.8f);
    }
    private List<String> wrap(String name,float width){return wrap(name,width,12);}
    private List<String> wrap(String name,float width,float size){
        List<String> lines=new ArrayList<>();paint.setTypeface(ITALIC);paint.setTextSize(size);
        for(String part:name.split("\\r?\\n",-1)){
            String rest=part;if(rest.isEmpty()){lines.add("");continue;}
            while(!rest.isEmpty()){
                int n=Math.max(1,paint.breakText(rest,true,width,null));
                if(n<rest.length()&&Character.isHighSurrogate(rest.charAt(n-1)))n++;
                // Avoid a hanging closing bracket when the line has room for the preceding glyph.
                if(n>1&&n<rest.length()&&"）】)、。".indexOf(rest.charAt(n))>=0)n--;
                if(n<rest.length()&&Character.isHighSurrogate(rest.charAt(n-1)))n++;
                lines.add(rest.substring(0,n));rest=rest.substring(n);
            }
        }
        return lines;
    }
    private void row(Canvas c,Row r,List<String> labels,float y){
        if(brandOf(r.label)!=null)brandLabel(c,r.label,M+5,y+15,12,295,INK,true);
        else for(int j=0;j<labels.size();j++)text(c,labels.get(j),M+5+295/2f,y+15+j*14,12,INK,false,Paint.Align.CENTER);
        fitted(c,currency(r.amount),r.income?412:W-M-5,y+15,12,118,r.income?BLUE:RED,true,Paint.Align.RIGHT);
        line(c,M,y+labels.size()*14+7,W-M,y+labels.size()*14+7,RULE,.55f);
    }
    private static boolean numeric(String h){return h.equals("収入")||h.equals("入金")||h.equals("支出")||h.equals("出金")||h.equals("合計")||h.contains("残高")||h.contains("注文額");}
    private static boolean inflow(String h){return h.equals("収入")||h.equals("入金");}
    private static boolean outflow(String h){return h.equals("支出")||h.equals("出金")||h.contains("注文額");}
    private int bookColor(String kind,String header,String value){
        if(kind.equals("net"))return numeric(header)?(value.startsWith("▲")?RED:BLUE):INK;
        if(kind.equals("total"))return header.equals("合計")?(value.startsWith("▲")?RED:BLUE):inflow(header)?BLUE:outflow(header)?RED:INK;
        if(kind.equals("reward"))return GREEN;
        if(kind.equals("income"))return BLUE;
        if(kind.equals("expense"))return RED;
        return INK;
    }
    private static boolean serviceHeader(String h){return h.equals("科目")||h.equals("勘定科目")||h.equals("口座")||h.equals("決済サービス");}
    private float minWidth(String h){
        if(h.equals("内訳"))return 155;
        if(h.equals("日付"))return 70;
        if(numeric(h))return h.contains("残高")?76:57;
        if(h.equals("照合"))return 68;
        if(serviceHeader(h))return 75;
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
            JSONArray values=rows.getJSONObject(r).getJSONArray("values");
            if(values.length()!=n)throw new JSONException("book columns");
            for(int i=0;i<n;i++){
                String v=values.getString(i);if(v.length()>8192)throw new JSONException("book cell");
                if(i==memo)continue;
                float want=0;
                for(String part:v.split("\\r?\\n",-1))want=Math.max(want,serviceHeader(headers[i])?labelWidth(part,BOOK_SIZE):measure(part,BOOK_SIZE));
                widths[i]=Math.min(preferredCap(headers[i]),Math.max(widths[i],want+2*CELL_PAD+2));
            }
        }
        float total=0,minTotal=0;for(int i=0;i<n;i++){total+=widths[i];minTotal+=mins[i];}
        if(total>available){
            float excess=total-available,flex=total-minTotal;
            if(flex>0)for(int i=0;i<n;i++)widths[i]-=Math.min(1f,excess/flex)*(widths[i]-mins[i]);
        }
        total=0;for(float w:widths)total+=w;
        if(total>available)for(int i=0;i<n;i++)widths[i]*=available/total;
        else if(memo>=0)widths[memo]+=available-total;
        else for(int i=0;i<n;i++)widths[i]+=(available-total)/n;
        return widths;
    }
    private List<String> cellLines(String header,String value,float width){
        if(header.equals("日付")&&!value.contains("\n"))return java.util.Collections.singletonList(value);
        if(serviceHeader(header)&&brandOf(value)!=null)return java.util.Collections.singletonList(value);
        if(numeric(header)&&!value.contains("（")&&!value.contains("\n"))return java.util.Collections.singletonList(value);
        // Balance annotations may be long; preserve full amounts and all annotations.
        if(header.contains("残高"))value=value.replace("（","\n（");
        return wrap(value,width,BOOK_SIZE);
    }
    private float bookHeading(Canvas c,int page,String heading,String note,String[] headers,float[] widths){
        int w=H,h=W;c.drawColor(PAPER);
        title(c,"Monthly Statement",w/2f,31,22);
        text(c,period,w/2f,49,12,WINE,true,Paint.Align.CENTER);
        line(c,M,57,w-M,57,GOLD,1.1f);
        String divider=" — ";int pos=heading.indexOf(divider);
        if(pos>0&&brandOf(heading.substring(pos+divider.length()))!=null){
            String prefix=heading.substring(0,pos+divider.length()),service=heading.substring(pos+divider.length());
            text(c,prefix,M,75,15,WINE,true,Paint.Align.LEFT);
            brandLabel(c,service,M+measure(prefix,15),75,12,w-2*M-measure(prefix,15),WINE);
        }else fitted(c,heading,M,75,15,w-2*M,WINE,true,Paint.Align.LEFT);
        float y=90;
        for(String ln:wrap(note,w-2*M-12,9.5f)){text(c,ln,M,y,9.5f,INK,false,Paint.Align.LEFT);y+=12;}
        y+=5;float x=M;
        paint.setColor(0xfff1ebdf);paint.setStyle(Paint.Style.FILL);c.drawRect(M,y,w-M,y+20,paint);
        line(c,M,y,w-M,y,GOLD,1.2f);
        for(int i=0;i<headers.length;i++){
            fitted(c,headers[i],x+widths[i]/2,y+13,BOOK_SIZE,widths[i]-8,INK,true,Paint.Align.CENTER);x+=widths[i];
        }
        y+=20;line(c,M,y,w-M,y,RULE,.8f);
        line(c,M,h-28,w-M,h-28,GOLD,.8f);text(c,String.valueOf(page),w/2f,h-12,9,INK,false,Paint.Align.CENTER);
        return y;
    }
    private int writeBook(PdfDocument pdf,JSONObject book,int number) throws JSONException {
        JSONArray hs=book.getJSONArray("headers"),rs=book.getJSONArray("rows");
        int n=hs.length();if(n<1||n>8||rs.length()>10000)throw new JSONException("book size");
        String heading=book.getString("title"),note=book.optString("note","");
        if(heading.length()>256||note.length()>1000)throw new JSONException("book title");
        String[] headers=new String[n];for(int i=0;i<n;i++)headers[i]=hs.getString(i);
        float[] widths=columnWidths(headers,rs);
        PdfDocument.Page page=pdf.startPage(new PdfDocument.PageInfo.Builder(H,W,++number).create());
        Canvas c=page.getCanvas();float y=bookHeading(c,number,heading,note,headers,widths);
        final float firstY=y, bottom=W-36, rowPad=5;
        if(rs.length()==0)text(c,"対象月の明細はありません。",M+5,y+18,12,INK,false,Paint.Align.LEFT);
        for(int r=0;r<rs.length();r++){
            JSONObject row=rs.getJSONObject(r);String kind=row.getString("kind");JSONArray values=row.getJSONArray("values");
            List<List<String>> lines=new ArrayList<>();String[] original=new String[n];int count=1;
            for(int i=0;i<n;i++){original[i]=values.getString(i);List<String> l=cellLines(headers[i],original[i],widths[i]-2*CELL_PAD);lines.add(l);count=Math.max(count,l.size());}
            int offset=0;
            while(offset<count){
                int remaining=(int)((bottom-y-rowPad)/BOOK_LINE),pageCapacity=(int)((bottom-firstY-rowPad)/BOOK_LINE);
                if(remaining<1||(offset==0&&count<=pageCapacity&&count>remaining)){
                    pdf.finishPage(page);page=pdf.startPage(new PdfDocument.PageInfo.Builder(H,W,++number).create());
                    c=page.getCanvas();y=bookHeading(c,number,heading,note,headers,widths);remaining=Math.max(1,(int)((bottom-y-rowPad)/BOOK_LINE));
                }
                int take=Math.min(count-offset,remaining);float x=M,height=take*BOOK_LINE+rowPad;
                if(kind.equals("total")||kind.equals("net")){paint.setColor(0xfff2ede3);paint.setStyle(Paint.Style.FILL);c.drawRect(M,y,H-M,y+height,paint);}
                for(int i=0;i<n;i++){
                    boolean num=numeric(headers[i]),center=headers[i].equals("日付")||headers[i].equals("科目")||headers[i].equals("勘定科目")||headers[i].equals("店名")||headers[i].equals("購入サイト");Paint.Align align=num?Paint.Align.RIGHT:center?Paint.Align.CENTER:Paint.Align.LEFT;
                    float tx=num?x+widths[i]-CELL_PAD:center?x+widths[i]/2:x+CELL_PAD;List<String> l=lines.get(i);
                    int color=bookColor(kind,headers[i],original[i]);
                    for(int j=0;j<take&&offset+j<l.size();j++){
                        String value=l.get(offset+j);float baseline=y+13+j*BOOK_LINE;
                        if(serviceHeader(headers[i])&&brandOf(value)!=null)brandLabel(c,value,x+CELL_PAD,baseline,BOOK_SIZE,widths[i]-2*CELL_PAD,color,true);
                        else fitted(c,value,tx,baseline,BOOK_SIZE,widths[i]-2*CELL_PAD,color,true,align);
                    }
                    line(c,x,y,x,y+height,RULE,.4f);x+=widths[i];
                }
                line(c,H-M,y,H-M,y+height,RULE,.4f);y+=height;line(c,M,y,H-M,y,RULE,.6f);offset+=take;
            }
        }
        pdf.finishPage(page);return number;
    }
    void write(OutputStream out) throws IOException {
        List<Row> rows=new ArrayList<>(incomeRows);rows.addAll(expenseRows);
        PdfDocument pdf=new PdfDocument();
        try{
            int number=1;
            PdfDocument.Page page=pdf.startPage(new PdfDocument.PageInfo.Builder(W,H,number).create());
            Canvas c=page.getCanvas();heading(c,number,"Monthly Statement");kpi(c,40,"収入",income,BLUE);kpi(c,215,"支出",expense,RED);kpi(c,390,"最終収支",income-expense,income<expense?RED:BLUE);charts(c);
            tableHead(c,522);float y=558;
            for(Row r:rows){
                List<String> labels=wrap(r.label,295);float height=labels.size()*14+7;
                if(y+height+48>H-54){pdf.finishPage(page);page=pdf.startPage(new PdfDocument.PageInfo.Builder(W,H,++number).create());c=page.getCanvas();heading(c,number,"Monthly Statement");tableHead(c,130);y=166;}
                row(c,r,labels,y);y+=height;
            }
            if(y+49>H-54){pdf.finishPage(page);page=pdf.startPage(new PdfDocument.PageInfo.Builder(W,H,++number).create());c=page.getCanvas();heading(c,number,"Monthly Statement");tableHead(c,130);y=166;}
            line(c,M,y,W-M,y,GOLD,1.2f);text(c,"合計",M+5,y+17,13,INK,true,Paint.Align.LEFT);text(c,currency(income),412,y+17,13,BLUE,true,Paint.Align.RIGHT);text(c,currency(expense),W-M-5,y+17,13,RED,true,Paint.Align.RIGHT);
            text(c,"最終収支",M+5,y+36,13,INK,true,Paint.Align.LEFT);text(c,currency(income-expense),W-M-5,y+36,13,income<expense?RED:BLUE,true,Paint.Align.RIGHT);
            pdf.finishPage(page);
            for(int i=0;i<books.length();i++)number=writeBook(pdf,books.getJSONObject(i),number);
            pdf.writeTo(out);
        }catch(JSONException e){throw new IOException("明細形式が不正です。",e);}finally{pdf.close();}
    }
}
