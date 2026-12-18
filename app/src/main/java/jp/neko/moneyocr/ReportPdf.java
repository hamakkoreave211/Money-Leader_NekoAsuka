package jp.neko.moneyocr;

import android.graphics.Canvas;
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
import java.text.DateFormatSymbols;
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
    private static final Typeface ITALIC=Typeface.create("serif",Typeface.ITALIC), BOLD=Typeface.create("serif",Typeface.BOLD_ITALIC);
    static final class Row {
        final String label; final long amount; final boolean income;
        Row(String l,long a,boolean i){label=l;amount=a;income=i;}
    }
    final String month, period;
    final long income, expense, orderAmount, held;
    final List<Row> incomeRows, expenseRows, spending;
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
    private ReportPdf(JSONObject data) throws JSONException {
        month=data.getString("month");
        if(!month.matches("[0-9]{4}-(0[1-9]|1[0-2])"))throw new JSONException("month");
        period=new DateFormatSymbols(Locale.ENGLISH).getMonths()[Integer.parseInt(month.substring(5))-1]+" "+month.substring(0,4);
        incomeRows=rows(data.getJSONArray("incomeRows"),true);expenseRows=rows(data.getJSONArray("expenseRows"),false);
        income=sum(incomeRows);expense=sum(expenseRows);
        if(income!=amount(data,"income")||expense!=amount(data,"expense"))throw new JSONException("totals");
        orderAmount=amount(data,"orders");held=amount(data,"held");
        spending=new ArrayList<>();
        for(int i=0;i<Math.min(6,expenseRows.size());i++)spending.add(expenseRows.get(i));
        if(expenseRows.size()>6){long other=0;for(int i=6;i<expenseRows.size();i++)other=Math.addExact(other,expenseRows.get(i).amount);spending.add(new Row("Other categories",other,false));}
    }
    static ReportPdf parse(String data) throws JSONException {
        if(data==null||data.length()>1024*1024)throw new JSONException("size");
        return new ReportPdf(new JSONObject(data));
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
    private void line(Canvas c,float x,float y,float to,float yy,int color,float width){paint.setColor(color);paint.setStrokeWidth(width);paint.setStyle(Paint.Style.STROKE);c.drawLine(x,y,to,yy,paint);paint.setStyle(Paint.Style.FILL);}
    private void panel(Canvas c,float x,float y,float w,float h){RectF r=new RectF(x,y,x+w,y+h);paint.setStyle(Paint.Style.FILL);paint.setColor(PAPER);c.drawRoundRect(r,6,6,paint);paint.setColor(RULE);paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(1);c.drawRoundRect(r,6,6,paint);paint.setStyle(Paint.Style.FILL);}
    private void heading(Canvas c,int page,String title){
        c.drawColor(PAPER);
        text(c,"Aurelia Ledger",W/2f,47,28,WINE,true,Paint.Align.CENTER);
        line(c,M,61,W-M,61,GOLD,1.3f);
        text(c,title,W/2f,83,18,INK,true,Paint.Align.CENTER);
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
        text(c,"Income & Expenses",166,211,16,WINE,true,Paint.Align.CENTER);
        text(c,"Expense Breakdown",429,211,16,WINE,true,Paint.Align.CENTER);
        circle(c,166,280,61,new long[]{income,expense},new int[]{BLUE,RED});
        text(c,"Total",166,277,11,INK,false,Paint.Align.CENTER);
        text(c,currency(income+expense),166,291,10,INK,true,Paint.Align.CENTER);
        long[] values=new long[spending.size()];for(int i=0;i<values.length;i++)values[i]=spending.get(i).amount;
        circle(c,429,280,61,values,PALETTE);
        text(c,"Expenses",429,277,11,INK,false,Paint.Align.CENTER);
        text(c,currency(expense),429,291,10,INK,true,Paint.Align.CENTER);
        legend(c,42,362,"Income",income,income+expense,BLUE);
        legend(c,42,377,"Expenses",expense,income+expense,RED);
        if(orderAmount>0){text(c,"Amazon orders (separate)",42,407,11,INK,false,Paint.Align.LEFT);text(c,currency(orderAmount),286,407,11,INK,true,Paint.Align.RIGHT);}
        if(held>0)text(c,"PayPay duplicates held: "+held,42,423,11,INK,false,Paint.Align.LEFT);
        if(spending.isEmpty())text(c,"No recorded expenses.",306,362,11,INK,false,Paint.Align.LEFT);
        for(int i=0;i<spending.size();i++){Row r=spending.get(i);legend(c,306,362+i*15,r.label,r.amount,expense,PALETTE[i]);}
        line(c,M,468,W-M,468,GOLD,1);
        text(c,"Transfers and rewards excluded. Paidy is recorded at purchase.",M,484,10,INK,false,Paint.Align.LEFT);
        text(c,"Amazon orders are shown separately, not added to expenses.",M,498,10,INK,false,Paint.Align.LEFT);
    }
    private void tableHead(Canvas c,float y){
        text(c,"Category Details",M,y,16,WINE,true,Paint.Align.LEFT);
        float a=y+13;line(c,M,a,W-M,a,GOLD,1);text(c,"Category",M+5,a+15,12,INK,true,Paint.Align.LEFT);
        text(c,"Income",412,a+15,12,BLUE,true,Paint.Align.RIGHT);text(c,"Expenses",W-M-5,a+15,12,RED,true,Paint.Align.RIGHT);
        line(c,M,a+23,W-M,a+23,RULE,.8f);
    }
    private List<String> wrap(String name,float width){
        List<String> lines=new ArrayList<>();paint.setTypeface(ITALIC);paint.setTextSize(12);
        String rest=name.isEmpty()?"—":name;
        while(!rest.isEmpty()){int n=Math.max(1,paint.breakText(rest,true,width,null));if(n<rest.length()&&Character.isHighSurrogate(rest.charAt(n-1)))n++;lines.add(rest.substring(0,n));rest=rest.substring(n);}
        return lines;
    }
    private void row(Canvas c,Row r,List<String> labels,float y){
        for(int j=0;j<labels.size();j++)text(c,labels.get(j),M+5,y+15+j*14,12,INK,false,Paint.Align.LEFT);
        text(c,currency(r.amount),r.income?412:W-M-5,y+15,12,r.income?BLUE:RED,true,Paint.Align.RIGHT);
        line(c,M,y+labels.size()*14+7,W-M,y+labels.size()*14+7,RULE,.55f);
    }
    void write(OutputStream out) throws IOException {
        List<Row> rows=new ArrayList<>(incomeRows);rows.addAll(expenseRows);
        PdfDocument pdf=new PdfDocument();
        try{
            int number=1;
            PdfDocument.Page page=pdf.startPage(new PdfDocument.PageInfo.Builder(W,H,number).create());
            Canvas c=page.getCanvas();heading(c,number,"Monthly Statement");kpi(c,40,"Income",income,BLUE);kpi(c,215,"Expenses",expense,RED);kpi(c,390,"Net result",income-expense,income<expense?RED:BLUE);charts(c);
            tableHead(c,522);float y=558;
            for(Row r:rows){
                List<String> labels=wrap(r.label,295);float height=labels.size()*14+7;
                if(y+height+48>H-54){pdf.finishPage(page);page=pdf.startPage(new PdfDocument.PageInfo.Builder(W,H,++number).create());c=page.getCanvas();heading(c,number,"Monthly Statement — Details");tableHead(c,130);y=166;}
                row(c,r,labels,y);y+=height;
            }
            if(y+49>H-54){pdf.finishPage(page);page=pdf.startPage(new PdfDocument.PageInfo.Builder(W,H,++number).create());c=page.getCanvas();heading(c,number,"Monthly Statement — Details");tableHead(c,130);y=166;}
            line(c,M,y,W-M,y,GOLD,1.2f);text(c,"Total",M+5,y+17,13,INK,true,Paint.Align.LEFT);text(c,currency(income),412,y+17,13,BLUE,true,Paint.Align.RIGHT);text(c,currency(expense),W-M-5,y+17,13,RED,true,Paint.Align.RIGHT);
            text(c,"Net result",M+5,y+36,13,INK,true,Paint.Align.LEFT);text(c,currency(income-expense),W-M-5,y+36,13,income<expense?RED:BLUE,true,Paint.Align.RIGHT);
            pdf.finishPage(page);pdf.writeTo(out);
        }finally{pdf.close();}
    }
}
