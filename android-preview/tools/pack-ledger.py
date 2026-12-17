from pathlib import Path
import argparse
parser=argparse.ArgumentParser(description='Package the P188 browser ledger for the Phase 6 Android host.')
parser.add_argument('source',type=Path)
parser.add_argument('--output',type=Path,default=Path(__file__).resolve().parents[1]/'app/src/main/assets/index.html')
args=parser.parse_args()
src=args.source.read_text(encoding='utf-8')
s=src
def once(a,b):
 global s
 assert s.count(a)==1,(a[:80],s.count(a))
 s=s.replace(a,b,1)
once('<head>','''<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">''')
once('P188 正式版 総合会計・電子決済統合・高速高精細OCR','P188 第6工程 Android統合検証版')
once('<script>\n\'use strict\';','<script src="neko-native-ocr-bridge.js"></script><script>\n\'use strict\';')
once('データはこのブラウザ内に保存されます。端末変更・サイトデータ削除前にバックアップしてください。','本アプリの端末内保存領域を使用します。Chrome版とは別の保存領域です。初回はChrome版でJSONバックアップを作り、こちらでJSON復元してください。変更やアンインストール前に必ずバックアップしてください。')
once('端末OCRの文字を取り込む</button>','端末OCRで読み取る</button>')
once('：撮影する・画像を選ぶ・端末OCRの文字を取り込む、から追加してください。','：撮影する・画像を選ぶ・端末OCRで読み取る、から追加してください。')
once('読み取りは自動で最適な解像度を選択し、結果が不足したときだけ高精細や互換方式で再試行します。初回モデル取得には通信が必要ですが、画像の認識処理は端末内で行います。画像の向きや分割、読み取り対象は各画像の「画像設定」から修正できます。高精細も元画像を拡大せず、長辺16384px・最大1200万画素以内で処理します。撮影・取り込みした画像は登録確認まで保持します。','Google ML Kit日本語同梱モデルによる端末内OCRです。1ページずつ撮影・選択してください。原画像は最大32MBまで、認識時は通常長辺2800px・600万画素、通帳3600px・900万画素以内。認識文字と原画像を確認し、保存後に解放してください。赤青色分離・画像分割・再認識はこの検証版では未対応です。')
once('<summary>引き継ぎメッセージ</summary>','<summary>引き継ぎメッセージ</summary><p>第6工程Android統合検証版：P188をローカルWebViewに搭載し、ML Kitから認識文字・座標・確認用原画像を直接受け取る。原画像は登録・照合後に手動解放。端末保存キー・JSON復元検証は既存のまま、Chromeとは別の保存領域。Amazon PDF、赤青色分離・分割等は未対応。P187のAPKビルドは成功済み。P188更新版のAndroid実機確認は未実施。</p>')
once("if(x.text||x.error){const retry=", "if(!x.nativeOCR&&(x.text||x.error)){const retry=")
once("  const settings=el('details');settings.append(el('summary','画像設定'));", "  if(!x.nativeOCR){const settings=el('details');settings.append(el('summary','画像設定'));")
once('  card.append(settings);\n }','  card.append(settings);}\n }')
once("  if(x.ink?.length){const color=", """  if(x.nativeRawText&&x.nativeRawText!==x.text){const raw=el('details');raw.append(el('summary','ML Kitの未整列認識文字（参考）'));const field=el('textarea');field.value=x.nativeRawText;field.readOnly=true;raw.append(field);details.append(raw);}
  if(x.ink?.length){const color=""")
# Packaged edition has no outbound network, so PDF and dedicated web OCR UI cannot work.
once("function documentImportPanel(){let d=el('details',undefined,'card'),pdf=", """function documentImportPanel(){if(window.nekoOCR?.available()){
 const d=el('details',undefined,'card');d.append(el('summary','Amazon・Paidy明細取り込み'),el('p','Paidy画像・購入明細画像は端末OCRで読み取れます。Amazon PDF直接解析はこの検証版では未対応です。Chrome版で取り込み、JSONで移行してください。','muted'),button('購入・Paidy明細画像を読み取る',()=>goCaptureSource('receipt')));return d;
 }let d=el('details',undefined,'card'),pdf=""")
# Install from the end of the existing script, after all P188 handlers are defined.
once("$('noteBank').onclick=noteBankPanel;window.addEventListener('pagehide',stopCamera);drawImages();switchTab('home');","""$('noteBank').onclick=noteBankPanel;window.addEventListener('pagehide',stopCamera);drawImages();switchTab('home');
function nativeLedgerText(type,result){
 const items=result.lines.map(l=>({text:l.text,bounds:{x:l.left,x2:l.right,y:(l.top+l.bottom)/2,h:l.bottom-l.top}}));
 if(['resona','jp'].includes(type)){
  // Coordinates retain columns; raw text is always separately available for correction.
  return items.length?passbookOCRText(items):result.text.split(/\\r?\\n/).filter(Boolean).map(l=>'【要確認・行位置不明】 '+l).join('\\n');
 }
 return result.text;
}
async function runNativeLedgerOCR(action){
 if(busy||shotPending||cameraPending)return;
 const type=$('captureType').value;
 busy=true;drawImages();$('ocrStatus').textContent='端末内OCRで読み取り中…';
 try{
  const result=await window.nekoOCR.recognize(type,action);
  busy=false;
  const value=nativeLedgerText(type,result);
  // Store only in the existing transient image list; ledger registration remains a separate user action.
  if(!value.trim()&&type!=='vending')throw Error('認識文字が空です。');
  const url=URL.createObjectURL(result.blob);
  let x;
  try{
   x={id:++serial,sourceType:type,mode:'whole',name:'ML Kit '+serial,blob:result.blob,url,text:value,parts:[value],ink:[],
      ocrEngine:'ML Kit（端末内）',ocrInputSize:result.width+'×'+result.height+'px',ocrSeconds:result.seconds??undefined,
      nativeOCR:true,nativeRawText:result.text};
   images.push(x);rememberPhotoDate(x,result.captured===true||action==='camera',result.fileModified);
  }catch(e){URL.revokeObjectURL(url);throw e;}
  drawImages();review();$('ocrStatus').textContent='認識完了。原画像と明細候補を確認してください。';
 }catch(e){$('ocrStatus').textContent=String(e?.message||e);}
 finally{busy=false;drawImages();}
}
function installNativeLedger(){
 if(!window.nekoOCR?.available())return;
 $('camStart').onclick=()=>runNativeLedgerOCR('camera');
 $('pickImages').onclick=()=>runNativeLedgerOCR('gallery');
 $('deviceOCRText').onclick=()=>runNativeLedgerOCR('choose');
 $('ocrAll').hidden=true;$('ocrOptions').hidden=true;
 $('export').onclick=async()=>{try{await window.nekoOCR.backup(JSON.stringify(state,null,2));status('JSONバックアップを保存しました。')}catch(e){status(String(e?.message||e))}};
 $('restore').onclick=async()=>{try{
  const raw=await window.nekoOCR.restore(),data=JSON.parse(raw);
  if(!valid(data))throw Error('バックアップ形式が不正です。');
  if(confirm('現在のデータをバックアップ内容で置き換えますか？'))commit(data,true);
 }catch(e){status(String(e?.message||e))}};
}
installNativeLedger();""")
args.output.write_text(s,encoding='utf-8')
