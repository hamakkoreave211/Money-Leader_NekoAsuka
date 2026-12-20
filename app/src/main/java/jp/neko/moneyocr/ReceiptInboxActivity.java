package jp.neko.moneyocr;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;
import java.text.DateFormat;
import java.text.NumberFormat;
import java.util.Date;
import java.util.Locale;

/** Consent, capture controls and review only. No ledger mutation or network access. */
public final class ReceiptInboxActivity extends Activity {
    private static final int INK=0xff30251f,WINE=0xff591522,GOLD=0xffb5a17b,PAPER=0xfffffdf7,CREAM=0xfff6f0e4;
    private LinearLayout root,review;
    private TextView permission;
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        getWindow().setStatusBarColor(WINE);
        getWindow().setNavigationBarColor(WINE);
        ScrollView scroll=new ScrollView(this);
        scroll.setFillViewport(true);
        root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setPadding(dp(14),dp(16),dp(14),dp(24));root.setBackgroundColor(CREAM);
        scroll.addView(root);setContentView(scroll);
        Button back=button("台帳に戻る",()->finish());add(root,back);
        TextView title=text("通知・領収メール",24);title.setTypeface(Typeface.DEFAULT,Typeface.BOLD);title.setTextColor(WINE);add(root,title);
        TextView lead=text("記帳候補を端末内で受け取ります。注文・請求・チャージなどは収支に登録されません。",15);add(root,lead);
        LinearLayout settings=card(root,"通知の自動取得");
        permission=text("",15);add(settings,permission);
        add(settings,text("Androidの通知アクセスは他の通知も閲覧できる権限です。このアプリでは下で選んだサービスの新着通知だけを処理し、取引通知の種類・金額候補・受信日時などを保存します。本文・認証コード・メールアドレスは保存しません。",14));
        add(settings,button("通知アクセスの設定",()->new AlertDialog.Builder(this)
            .setTitle("通知アクセス（任意）")
            .setMessage("端末の設定が開きます。Aurelia Ledgerへの通知アクセスを許可すると、選択したアプリの新着通知から取引候補を取得します。すべての通知を閲覧できるOS権限ですが、選択外の通知は本文を読みません。外部送信・自動記帳はありません。不要になったらここから解除できます。")
            .setNegativeButton("取消",null)
            .setPositiveButton("端末の設定を開く",(d,w)->{
                try{startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));}catch(RuntimeException e){toast("通知アクセスの設定を開けませんでした。");}
            }).show()));
        for(ReceiptCandidate.Source source:ReceiptCandidate.SOURCES.values()){
            CheckBox check=new CheckBox(this);check.setText(source.label);check.setTextColor(INK);check.setTextSize(16);
            check.setChecked(ReceiptInbox.enabledSince(this,source.pkg)>0);
            check.setOnCheckedChangeListener((b,on)->{
                if(!ReceiptInbox.setEnabled(this,source.pkg,on)){
                    b.setOnCheckedChangeListener(null);b.setChecked(!on);toast("設定を保存できませんでした。開き直してください。");b.setEnabled(false);
                }
            });
            add(settings,check);
        }
        add(settings,text("Gmail・Yahoo!メールは差出人表示と通知に表示された範囲だけを判定します。受信箱の全文・過去メール・添付ファイルは取得しません。通知が省略されている場合は手動取込で補ってください。",14));
        LinearLayout manual=card(root,"領収メールの手動取込");
        add(manual,text("メール本文をコピーして貼り付けるか、対応アプリの共有メニューから受け取れます。",14));
        add(manual,button("メール本文を貼り付ける",()->showManual("")));
        review=card(root,"受信した記帳候補");
        refresh();
        Intent incoming=getIntent();
        if(state==null&&incoming!=null&&Intent.ACTION_SEND.equals(incoming.getAction())&&"text/plain".equals(incoming.getType())){
            try{
                CharSequence value=incoming.getCharSequenceExtra(Intent.EXTRA_TEXT);
                CharSequence subject=incoming.getCharSequenceExtra(Intent.EXTRA_SUBJECT);
                if(value!=null){
                    String data=(subject==null?"":bounded(subject,1000)+"\n")+bounded(value,11000);
                    showManual(data);
                }
            }catch(RuntimeException e){toast("共有された文字を読み込めませんでした。");}
            // Do not keep the received text in the activity intent.
            setIntent(new Intent(this,ReceiptInboxActivity.class));
        }
    }
    @Override protected void onResume(){super.onResume();if(review!=null)refresh();}
    private boolean allowed(){
        NotificationManager manager=(NotificationManager)getSystemService(NOTIFICATION_SERVICE);
        return manager!=null&&manager.isNotificationListenerAccessGranted(new ComponentName(this,ReceiptNotificationService.class));
    }
    private void refresh(){
        permission.setText(allowed()?"通知アクセス：許可済み（選択したサービスのみ取得）":"通知アクセス：未許可");
        permission.setTextColor(allowed()?0xff226047:WINE);
        review.removeAllViews();
        TextView heading=text("受信した記帳候補",19);heading.setTypeface(Typeface.DEFAULT,Typeface.BOLD);add(review,heading);
        add(review,button("最新の候補を表示",this::refresh));
        try{
            JSONArray rows=ReceiptInbox.list(this);
            add(review,text(rows.length()+" / "+ReceiptInbox.LIMIT+" 件　未記帳・原本照合待ち",15));
            if(ReceiptInbox.missedBecauseFull(this)){
                TextView caution=text("候補の上限に達したため保存できなかった通知があります。原本の履歴も確認してください。",14);caution.setTextColor(WINE);add(review,caution);
                if(rows.length()<ReceiptInbox.LIMIT)add(review,button("確認済みとして表示を閉じる",()->{ReceiptInbox.acknowledgeFull(this);refresh();}));
            }
            if(rows.length()==0){add(review,text("まだ記帳候補はありません。",15));return;}
            add(review,button("全候補を削除",()->new AlertDialog.Builder(this).setTitle("記帳候補だけを削除しますか？")
                .setMessage("保存済みの帳簿・残高・バックアップは変更しません。")
                .setNegativeButton("取消",null).setPositiveButton("削除",(d,w)->{if(!ReceiptInbox.clear(this))toast("削除できませんでした。");refresh();}).show()));
            for(int i=rows.length()-1;i>=0;i--){
                JSONObject row=rows.optJSONObject(i);if(row==null)continue;
                LinearLayout item=card(review,row.optString("service")+" ／ "+row.optString("event"));
                Long amount=row.isNull("amount")?null:row.optLong("amount");
                TextView money=text(amount==null?"金額要確認":NumberFormat.getCurrencyInstance(Locale.JAPAN).format(amount),21);
                money.setTextColor(WINE);add(item,money);
                add(item,text("受信 "+DateFormat.getDateTimeInstance(DateFormat.MEDIUM,DateFormat.SHORT,Locale.JAPAN).format(new Date(row.optLong("receivedAt"))),14));
                add(item,text(row.optString("origin")+"　（取引日時・金額は原本で確認）",14));
                String id=row.optString("id");
                add(item,button("この候補を削除",()->new AlertDialog.Builder(this).setTitle("この候補を削除しますか？")
                    .setNegativeButton("取消",null).setPositiveButton("削除",(d,w)->{if(!ReceiptInbox.remove(this,id))toast("削除できませんでした。");refresh();}).show()));
            }
        }catch(Exception e){add(review,text("候補を読み込めませんでした。既存データは保持しています。",15));}
    }
    private void showManual(String initial){
        LinearLayout form=new LinearLayout(this);form.setOrientation(LinearLayout.VERTICAL);form.setPadding(dp(18),dp(6),dp(18),dp(12));
        add(form,text("サービスを選び、領収書・注文確認の本文を貼り付けてください。金額が複数の場合は未確認として保存します。本文そのものは保存しません。",14));
        Spinner service=new Spinner(this);ArrayAdapter<String> adapter=new ArrayAdapter<>(this,android.R.layout.simple_spinner_dropdown_item,ReceiptCandidate.SERVICES);service.setAdapter(adapter);service.setSelection(ReceiptCandidate.SERVICES.length-1);add(form,service);
        EditText input=new EditText(this);input.setTextColor(INK);input.setTextSize(15);input.setGravity(android.view.Gravity.TOP);input.setMinLines(4);input.setMaxLines(8);input.setHint("領収メールの本文");input.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(12000)});input.setText(initial);
        input.setSaveEnabled(false);add(form,input);
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle("領収・注文メールの確認").setView(form)
            .setNegativeButton("取消",null).setPositiveButton("候補を確認",null).create();
        dialog.setOnShowListener(d->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String selected=String.valueOf(service.getSelectedItem()),body=input.getText().toString();
            ReceiptCandidate candidate=ReceiptCandidate.fromText(selected,body);
            if(candidate==null){input.setError("取引内容を確認してください。認証情報や広告・取消通知は取り込みません。");return;}
            String amount=candidate.amount==null?"金額要確認":NumberFormat.getCurrencyInstance(Locale.JAPAN).format(candidate.amount);
            new AlertDialog.Builder(this).setTitle("候補を保存しますか？")
                .setMessage(candidate.service+" ／ "+candidate.event+"\n"+amount+"\n帳簿・残高には反映しません。")
                .setNegativeButton("戻る",null).setPositiveButton("候補を保存",(a,w)->{
                    ReceiptInbox.Result result=ReceiptInbox.add(this,candidate,"manual:"+selected,System.currentTimeMillis(),null);
                    if(result==ReceiptInbox.Result.SAVED||result==ReceiptInbox.Result.DUPLICATE){
                        input.setText("");dialog.dismiss();refresh();toast(result==ReceiptInbox.Result.SAVED?"候補を保存しました。":"同じ内容の候補は取得済みです。");
                    }else toast(result==ReceiptInbox.Result.FULL?"候補が上限に達しました。不要な候補を整理してください。":"保存できませんでした。");
                }).show();
        }));
        dialog.show();
    }
    private static String bounded(CharSequence s,int limit){return s.subSequence(0,Math.min(s.length(),limit)).toString();}
    private int dp(float size){return Math.round(size*getResources().getDisplayMetrics().density);}
    private TextView text(String value,float size){TextView t=new TextView(this);t.setText(value);t.setTextColor(INK);t.setTextSize(size);t.setLineSpacing(dp(2),1f);return t;}
    private GradientDrawable bg(int color,int stroke,int radius){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));d.setStroke(dp(1),stroke);return d;}
    private void add(LinearLayout parent,View view){LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.WRAP_CONTENT);lp.setMargins(0,dp(4),0,dp(4));parent.addView(view,lp);}
    private Button button(String label,Runnable run){Button b=new Button(this);b.setText(label);b.setAllCaps(false);b.setTextColor(WINE);b.setTextSize(15);b.setMinHeight(dp(48));b.setBackground(bg(PAPER,GOLD,9));b.setOnClickListener(v->run.run());return b;}
    private LinearLayout card(LinearLayout parent,String label){LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);box.setPadding(dp(12),dp(9),dp(12),dp(10));box.setBackground(bg(PAPER,GOLD,12));add(parent,box);TextView heading=text(label,19);heading.setTypeface(Typeface.DEFAULT,Typeface.BOLD);heading.setTextColor(WINE);add(box,heading);return box;}
    private void toast(String message){Toast.makeText(this,message,Toast.LENGTH_SHORT).show();}
}
