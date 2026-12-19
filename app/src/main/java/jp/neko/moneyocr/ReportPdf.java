package jp.neko.moneyocr;

import android.graphics.Canvas;
import android.content.res.AssetManager;
import android.graphics.Color;
import android.graphics.Paint;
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
    private void panel(Canvas c,float x,float y,float w,float h){RectF r=new RectF(x,y,x+w,y+h);paint.setStyle(Paint.Style.FILL);paint.setColor(PAPER);c.drawRoundRect(r,6,6,paint);paint.setColor(RULE);paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(1);c.drawRoundRect(r,6,6,paint);paint.setStyle(Paint.Style.FILL);}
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
    private String shortened(String label,float width,float size){
        paint.setTypeface(ITALIC);paint.setTextSize(size);
        if(paint.measureText(label)<=width)return label;
        int n=paint.breakText(label,true,width-10,null);return label.substring(0,Math.max(0,n))+"…";
    }
    private void legend(Canvas c,float x,float y,String label,long value,long total,int color){
        paint.setColor(color);c.drawRoundRect(new RectF(x,y-8,x+9,y+1),2,2,paint);
        text(c,shortened(label,118,11),x+14,y,11,INK,false,Paint.Align.LEFT);
        text(c,currency(value),x+211,y,11,INK,true,Paint.Align.RIGHT);
        text(c,total==0?"0%":String.format(Locale.US,"%.1f%%",100d*value/total),x+244,y,10,INK,false,Paint.Align.RIGHT);
    }
    private void charts(Canvas c){
        text(c,"収入・支出",166,211,16,WINE,true,Paint.Align.CENTER);
        text(c,"支出の内訳",429,211,16,WINE,true,Paint.Align.CENTER);
        circle(c,166,280,61,new long[]{income,expense},new int[]{BLUE,RED});
        text(c,"合計",166,277,11,INK,false,Paint.Align.CENTER);
        text(c,currency(income+expense),166,291,10,INK,true,Paint.Align.CENTER);
        long[] values=new long[spending.size()];for(int i=0;i<values.length;i++)values[i]=spending.get(i).amount;
        circle(c,429,280,61,values,PALETTE);
        text(c,"支出",429,277,11,INK,false,Paint.Align.CENTER);
        text(c,currency(expense),429,291,10,INK,true,Paint.Align.CENTER);
        legend(c,42,362,"収入",income,income+expense,BLUE);
        legend(c,42,377,"支出",expense,income+expense,RED);
        if(orderAmount>0){text(c,"Amazon注文額（別集計）",42,407,11,INK,false,Paint.Align.LEFT);text(c,currency(orderAmount),286,407,11,INK,true,Paint.Align.RIGHT);}
        if(held>0)text(c,"PayPay重複候補・計上保留："+held,42,423,11,INK,false,Paint.Align.LEFT);
        if(spending.isEmpty())text(c,"対象月の支出はありません。",306,362,11,INK,false,Paint.Align.LEFT);
        for(int i=0;i<spending.size();i++){Row r=spending.get(i);legend(c,306,362+i*15,r.label,r.amount,expense,PALETTE[i]);}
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
    private List<String> wrap(String name,float width){
        List<String> lines=new ArrayList<>();paint.setTypeface(ITALIC);paint.setTextSize(12);
        String rest=name.isEmpty()?" ":name;
        while(!rest.isEmpty()){int n=Math.max(1,paint.breakText(rest,true,width,null));if(n<rest.length()&&Character.isHighSurrogate(rest.charAt(n-1)))n++;lines.add(rest.substring(0,n));rest=rest.substring(n);}
        return lines;
    }
    private void row(Canvas c,Row r,List<String> labels,float y){
        for(int j=0;j<labels.size();j++)text(c,labels.get(j),M+5,y+15+j*14,12,INK,false,Paint.Align.LEFT);
        text(c,currency(r.amount),r.income?412:W-M-5,y+15,12,r.income?BLUE:RED,true,Paint.Align.RIGHT);
        line(c,M,y+labels.size()*14+7,W-M,y+labels.size()*14+7,RULE,.55f);
    }
    private static boolean numeric(String h){return h.equals("収入")||h.equals("入金")||h.equals("支出")||h.equals("出金")||h.contains("残高")||h.contains("注文額");}
    private static boolean inflow(String h){return h.equals("収入")||h.equals("入金");}
    private static boolean outflow(String h){return h.equals("支出")||h.equals("出金")||h.contains("注文額");}
    private int bookColor(String kind,String header,String value){
        if(kind.equals("net"))return numeric(header)?(value.startsWith("▲")?RED:BLUE):INK;
        if(kind.equals("total"))return inflow(header)?BLUE:outflow(header)?RED:INK;
        if(kind.equals("reward"))return GREEN;
        if(kind.equals("income"))return BLUE;
        if(kind.equals("expense"))return RED;
        return INK;
    }
    private float bookHeading(Canvas c,int page,String heading,String note,String[] headers,float[] widths){
        int w=H,h=W;c.drawColor(PAPER);
        title(c,"Monthly Statement",w/2f,35,23);
        text(c,period,w/2f,55,13,WINE,true,Paint.Align.CENTER);
        line(c,M,64,w-M,64,GOLD,1.1f);
        text(c,heading,M,84,17,WINE,true,Paint.Align.LEFT);
        float y=102;
        for(String ln:wrap(note,w-2*M-12)){text(c,ln,M,y,11,INK,false,Paint.Align.LEFT);y+=15;}
        y+=6;float x=M;
        int max=1;for(int i=0;i<headers.length;i++)max=Math.max(max,wrap(headers[i],widths[i]-10).size());
        line(c,M,y,w-M,y,GOLD,1.2f);
        for(int i=0;i<headers.length;i++){
            List<String> ls=wrap(headers[i],widths[i]-10);for(int j=0;j<ls.size();j++)text(c,ls.get(j),x+widths[i]/2,y+15+j*14,12,INK,true,Paint.Align.CENTER);
            x+=widths[i];
        }
        y+=max*14+8;line(c,M,y,w-M,y,RULE,.8f);
        line(c,M,h-34,w-M,h-34,GOLD,.8f);text(c,String.valueOf(page),w/2f,h-17,10,INK,false,Paint.Align.CENTER);
        return y;
    }
    private int writeBook(PdfDocument pdf,JSONObject book,int number) throws JSONException {
        JSONArray hs=book.getJSONArray("headers"),rs=book.getJSONArray("rows");
        int n=hs.length();if(n<1||n>8||rs.length()>10000)throw new JSONException("book size");
        String heading=book.getString("title"),note=book.optString("note","");
        if(heading.length()>256||note.length()>1000)throw new JSONException("book title");
        String[] headers=new String[n];float[] widths=new float[n];float sum=0;
        for(int i=0;i<n;i++){headers[i]=hs.getString(i);widths[i]=headers[i].equals("内訳")?2.6f:headers[i].equals("照合")?1.55f:headers[i].equals("日付")?1.2f:1.05f;sum+=widths[i];}
        for(int i=0;i<n;i++)widths[i]*=(H-2*M)/sum;
        PdfDocument.Page page=pdf.startPage(new PdfDocument.PageInfo.Builder(H,W,++number).create());
        Canvas c=page.getCanvas();float y=bookHeading(c,number,heading,note,headers,widths);
        if(rs.length()==0)text(c,"対象月の明細はありません。",M+5,y+18,12,INK,false,Paint.Align.LEFT);
        for(int r=0;r<rs.length();r++){
            JSONObject row=rs.getJSONObject(r);String kind=row.getString("kind");JSONArray values=row.getJSONArray("values");
            if(values.length()!=n)throw new JSONException("book columns");
            List<List<String>> lines=new ArrayList<>();String[] original=new String[n];int count=1;
            for(int i=0;i<n;i++){original[i]=values.getString(i);if(original[i].length()>8192)throw new JSONException("book cell");List<String> l=wrap(original[i],widths[i]-12);lines.add(l);count=Math.max(count,l.size());}
            int offset=0;
            while(offset<count){
                int remaining=(int)((W-47-y-8)/14);
                if(remaining<1||(offset==0&&count<=20&&count>remaining)){
                    pdf.finishPage(page);page=pdf.startPage(new PdfDocument.PageInfo.Builder(H,W,++number).create());
                    c=page.getCanvas();y=bookHeading(c,number,heading,note,headers,widths);remaining=Math.max(1,(int)((W-47-y-8)/14));
                }
                int take=Math.min(count-offset,remaining);float x=M,height=take*14+8;
                if(kind.equals("total")||kind.equals("net")){paint.setColor(0xfff2ede3);c.drawRect(M,y,H-M,y+height,paint);}
                for(int i=0;i<n;i++){
                    boolean num=numeric(headers[i]),date=headers[i].equals("日付");Paint.Align align=num?Paint.Align.RIGHT:date?Paint.Align.CENTER:Paint.Align.LEFT;
                    float tx=num?x+widths[i]-5:date?x+widths[i]/2:x+5;List<String> l=lines.get(i);
                    for(int j=0;j<take&&offset+j<l.size();j++)text(c,l.get(offset+j),tx,y+15+j*14,12,bookColor(kind,headers[i],original[i]),true,align);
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
