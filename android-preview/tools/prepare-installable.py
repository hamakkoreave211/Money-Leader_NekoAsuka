"""Create an installable offline Android asset from the exact web master.
Only the packaged Android page omits the hardcoded legacy migration candidates.
The master and user JSON data are not changed.
"""
from pathlib import Path
import argparse, re, subprocess, sys
parser = argparse.ArgumentParser()
parser.add_argument("source", type=Path)
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
target = root / "app/src/main/assets/index.html"
subprocess.run([sys.executable, str(root / "tools/pack-ledger.py"), str(args.source), "--output", str(target)], check=True)
s = target.read_text(encoding="utf-8")
def once(a,b):
 global s
 assert s.count(a)==1, (a[:80],s.count(a))
 s=s.replace(a,b,1)
# Eliminate actual receipt/order migration candidates, including any future data added in that block.
a=s.index("const receivedOrders=")
b=s.index("function receiptAlreadyRecorded",a)
assert "const receivedReceipts=" in s[a:b] and "receivedReceipts.push(" in s[a:b]
s=s[:a]+"const receivedOrders=[],receivedReceipts=[];\n"+s[b:]
a=s.index("function receivedPanel(){")
b=s.index("\n\nwindow.addEventListener('pagehide',stopCamera)",a)
s=s[:a]+"""function receivedPanel(){return el('p','旧版の移行候補は、Chrome版で必要な明細を確認・保存してからJSONバックアップで移行してください。アプリには個人明細を同梱しません。','muted')}"""+s[b:]
once('<p class="muted">P189 第6工程 Android統合検証版</p>',
     '<p class="muted">P192 Androidアプリ版（超軽量・端末内OCR）</p><button type="button" id="pinHomeShortcut" style="margin-bottom:8px">ホーム画面に追加</button><p id="pinHomeStatus" class="muted" role="status" hidden></p>')
once("installNativeLedger();", """installNativeLedger();
const pinHomeButton=$('pinHomeShortcut'), pinHomeStatus=$('pinHomeStatus');
pinHomeButton.onclick=async()=>{
  pinHomeButton.disabled=true; pinHomeStatus.hidden=false;
  pinHomeStatus.textContent='ホーム画面への追加を申請中…';
  const fallback='アプリ一覧で「ネコ飛鳥流金銭管理台帳」を長押しし、ホーム画面に移動してください。';
  try{
    if(typeof window.nekoOCR?.pinShortcut!=='function') {pinHomeStatus.textContent=fallback;return}
    const status=await window.nekoOCR.pinShortcut();
    pinHomeStatus.textContent=status==='requested'
      ?'追加の確認画面が表示されたら承認してください。表示されない場合はホーム画面を確認し、必要に応じてアプリ一覧から追加してください。'
      :'お使いのホームアプリは自動追加に対応していません。'+fallback;
  }catch(e){pinHomeStatus.textContent='追加を申請できませんでした。'+fallback}
  finally{pinHomeButton.disabled=false}
};""")
once("P188のAPKビルドは成功済み。P189更新版のAndroid実機確認は未実施。","P192：日本語OCRの初回モデル取得はGoogle Play開発者サービス経由。画像認識は取得後に端末内で実行。公式明細ファイル取り込み・照合、既存の保存領域を維持。Android実機確認は未実施。")
once('<script src="neko-native-ocr-bridge.js"></script>','<script src="neko-native-ocr-bridge.js"></script><script src="statement-import.js"></script>')
once("['note','手書きのノート']];","['note','手書きのノート'],['statement','公式明細（CSV・PDF・履歴）']];")
once("if(mode.value==='note'){content.append", "if(mode.value==='statement'){window.statementImportPanel(content);return}\n  if(mode.value==='note'){content.append")
once("function bankOCRPanel(a,type,selectedAccounts,selectedImage,documentType){","function bankOCRPanel(a,type,selectedAccounts,selectedImage,documentType,statementRows=null){")
once("['bankApp','口座アプリ画像']","['bankApp','口座アプリ画像・公式明細']")
once("const app=docType.value==='bankApp',scan=bankScanRows(app?bankAppText(t.value,era.value):t.value,era.value,!app&&!!type,prior);","const app=docType.value==='bankApp',scan=statementRows?{rows:statementRows,snapshots:[],skipped:[]}:bankScanRows(app?bankAppText(t.value,era.value):t.value,era.value,!app&&!!type,prior);")
once("use.checked=!duplicate&&!!r.kind&&!r.reviewReason;","use.checked=!statementRows&&!duplicate&&!!r.kind&&!r.reviewReason;")
assert not re.search(r"\b\d{3}-\d{7}-\d{7}\b",s), "actual order ID in APK page"
assert not re.search(r"received-20\d{2}-\d{2}-\d{2}-\d+",s), "legacy receipt identity in APK page"
assert "let state={version:1,opening:0,entries:[]}" in s
assert "const receivedOrders=[],receivedReceipts=[];" in s
target.write_text(s,encoding="utf-8")
print("Installable asset: empty initial ledger, no legacy migration records, no real order numbers.")
