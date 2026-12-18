package jp.neko.ledger.privatesigner;

import android.app.Activity;
import android.os.Bundle;
import android.content.Intent;
import android.net.Uri;
import android.text.Editable;
import android.text.InputType;
import android.view.View;
import android.view.WindowManager;
import android.widget.*;
import java.io.*;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class SignerActivity extends Activity {
 private static final int PICK_KEY=10, SAVE_APK=11;
 private static final String OUT_NAME="ネコ飛鳥流金銭管理台帳_Ver.1.0.10.apk";
 private final ExecutorService worker=Executors.newSingleThreadExecutor();
 private Uri keyUri;
 private EditText password;
 private TextView status;
 private Button pick,sign,save;
 private File input,output;
 private boolean busy=false,verified=false;

 @Override public void onCreate(Bundle state){
  super.onCreate(state);
  getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
  input=new File(getCacheDir(),"ledger-unsigned.apk");
  output=new File(getCacheDir(),"ledger-signed.apk");
  input.delete();output.delete();
  ScrollView scroll=new ScrollView(this);
  LinearLayout layout=new LinearLayout(this); layout.setOrientation(LinearLayout.VERTICAL);
  int pad=(int)(24*getResources().getDisplayMetrics().density); layout.setPadding(pad,pad,pad,pad);
  layout.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
  TextView title=new TextView(this);title.setText("金銭管理台帳 専用署名");title.setTextSize(24);layout.addView(title);
  TextView description=new TextView(this);description.setText("Ver.1.0.10（台帳P194）専用\n通信なし・既存署名鍵との一致を検証\n暗号化された .p12 鍵を選んでください。");description.setTextSize(16);layout.addView(description);
  pick=new Button(this);pick.setText("1. 署名鍵（.p12）を選択");layout.addView(pick);
  password=new EditText(this);password.setSingleLine(true);password.setHint("2. 鍵のパスワード");password.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);password.setSaveEnabled(false);password.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);layout.addView(password);
  sign=new Button(this);sign.setText("3. 署名と検証");layout.addView(sign);
  save=new Button(this);save.setText("4. 署名済みAPKを保存");layout.addView(save);
  status=new TextView(this);status.setTextSize(16);status.setText("署名鍵を選択してください。");layout.addView(status);
  scroll.addView(layout);setContentView(scroll);
  pick.setOnClickListener(v->{Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);i.addCategory(Intent.CATEGORY_OPENABLE);i.setType("*/*");i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);startActivityForResult(i,PICK_KEY);});
  sign.setOnClickListener(v->runSigning());
  save.setOnClickListener(v->{if(!verified)return;Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT);i.addCategory(Intent.CATEGORY_OPENABLE);i.setType("application/vnd.android.package-archive");i.putExtra(Intent.EXTRA_TITLE,OUT_NAME);startActivityForResult(i,SAVE_APK);});
  controls();
 }
 private void controls(){pick.setEnabled(!busy);password.setEnabled(!busy);sign.setEnabled(!busy&&keyUri!=null);save.setEnabled(!busy&&verified);}
 private void finishStatus(String text,boolean ok){runOnUiThread(()->{busy=false;verified=ok;status.setText(text);controls();});}
 @Override protected void onActivityResult(int request,int result,Intent data){
  super.onActivityResult(request,result,data);
  if(result!=RESULT_OK||data==null||data.getData()==null)return;
  if(request==PICK_KEY){keyUri=data.getData();status.setText("鍵を選択しました。パスワードを入力してください。");controls();}
  else if(request==SAVE_APK){saveTo(data.getData());}
 }
 private static void copy(InputStream in,OutputStream out) throws IOException {
  byte[] buf=new byte[8192];int n;while((n=in.read(buf))!=-1)out.write(buf,0,n);
 }
 private static byte[] readKey(InputStream in) throws IOException {
  ByteArrayOutputStream b=new ByteArrayOutputStream();byte[] chunk=new byte[4096];int n,total=0;
  while((n=in.read(chunk))!=-1){total+=n;if(total>131072)throw new IOException("key too large");b.write(chunk,0,n);}
  Arrays.fill(chunk,(byte)0);return b.toByteArray();
 }
 private void runSigning(){
  if(busy||keyUri==null)return;
  final Uri selected=keyUri;Editable e=password.getText();char[] chars=new char[e.length()];e.getChars(0,e.length(),chars,0);e.clear();
  busy=true;verified=false;controls();status.setText("署名と証明書の照合中…");
  worker.execute(()->{
   byte[] kb=null;
   try{
    output.delete();
    try(InputStream in=getAssets().open("ledger-unsigned.apk");OutputStream out=new FileOutputStream(input)){copy(in,out);}
    try(InputStream in=getContentResolver().openInputStream(selected)){if(in==null)throw new IOException();kb=readKey(in);}
    SigningCore.sign(input,output,kb,chars,SigningCore.LEDGER_SIGNER,SigningCore.LEDGER_UNSIGNED);
    finishStatus("署名成功！ 既存の証明書と一致しました。\n4のボタンからAPKを保存してください。",true);
   }catch(SigningCore.KeyFailure failure){output.delete();finishStatus(failure.getMessage(),false);}
    catch(Exception failure){output.delete();finishStatus("署名・検証に失敗しました。鍵を確認してください。元のアプリは変更していません。",false);}
   finally{Arrays.fill(chars,'\0');if(kb!=null)Arrays.fill(kb,(byte)0);input.delete();}
  });
 }
 private void saveTo(Uri uri){
  if(!verified||busy)return;busy=true;controls();status.setText("APKを保存・確認中…");
  worker.execute(()->{
   try{
    String expected=SigningCore.fileHash(output);
    try(InputStream in=new FileInputStream(output);OutputStream out=getContentResolver().openOutputStream(uri,"w")){if(out==null)throw new IOException();copy(in,out);}
    try(InputStream in=getContentResolver().openInputStream(uri)){if(in==null||!expected.equals(SigningCore.digest(in)))throw new IOException();}
    output.delete();keyUri=null;
    finishStatus("保存・確認完了！\nFilesアプリから保存したAPKを開き、既存の金銭管理台帳に上書きインストールしてください。\n署名鍵とこの専用ツールは、一時ファイルとして削除できます。",false);
   }catch(Exception failure){finishStatus("保存確認に失敗しました。保存先を確認して再度お試しください。",output.exists());}
  });
 }
 @Override protected void onDestroy(){super.onDestroy();worker.shutdown();if(!busy){input.delete();output.delete();}}
}
