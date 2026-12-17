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
     '<p class="muted">P194 Androidアプリ版（りそな銀行連携・日本語OCR内蔵）</p>')
once("P188のAPKビルドは成功済み。P189更新版のAndroid実機確認は未実施。","P194：りそなグループアプリ・公式マイゲート起動、明細画像・CSV・PDFの手動取込と照合。認証情報は取得・保存しない。日本語OCR内蔵、既存の保存領域を維持。Android実機確認は未実施。")
once('<script src="neko-native-ocr-bridge.js"></script>','<script src="neko-native-ocr-bridge.js"></script><script src="statement-import.js"></script>')
once("['note','手書きのノート']];","['note','手書きのノート'],['statement','公式明細（CSV・PDF・履歴）'],['resonaLink','りそな銀行連携']];")
once("if(mode.value==='note'){content.append", "if(mode.value==='resonaLink'){window.statementImportPanel(content,{resona:true});return}\n  if(mode.value==='statement'){window.statementImportPanel(content);return}\n  if(mode.value==='note'){content.append")
once("function bankOCRPanel(a,type,selectedAccounts,selectedImage,documentType){","function bankOCRPanel(a,type,selectedAccounts,selectedImage,documentType,statementRows=null){")
once("['bankApp','口座アプリ画像']","['bankApp','口座アプリ画像・公式明細']")
once("const app=docType.value==='bankApp',scan=bankScanRows(app?bankAppText(t.value,era.value):t.value,era.value,!app&&!!type,prior);","const app=docType.value==='bankApp',scan=statementRows?{rows:statementRows,snapshots:[],skipped:[]}:bankScanRows(app?bankAppText(t.value,era.value):t.value,era.value,!app&&!!type,prior);")
once("use.checked=!duplicate&&!!r.kind&&!r.reviewReason;","use.checked=!app&&!statementRows&&!duplicate&&!!r.kind&&!r.reviewReason;")
once("dataMatchType==='bankApp'?'bankApp':'passbook'","dataMatchType==='resonaLink'&&type==='resona'?'resonaLink':dataMatchType==='bankApp'?'bankApp':'passbook'")
once("if((type||documentType)&&t.value.trim())refresh();","if(statementRows||(type||documentType)&&t.value.trim())refresh();")
once("f.append(el('label','登録先口座'),account,el('label','資料種別（別資料は個別登録・照合）')","if(selectedImage?.url){const original=el('img');original.src=selectedImage.url;original.alt='照合する原画像';original.style.maxWidth='100%';f.append(original)}\n    f.append(el('label','登録先口座'),account,el('label','資料種別（別資料は個別登録・照合）')")
assert not re.search(r"\b\d{3}-\d{7}-\d{7}\b",s), "actual order ID in APK page"
assert not re.search(r"received-20\d{2}-\d{2}-\d{2}-\d+",s), "legacy receipt identity in APK page"
assert "let state={version:1,opening:0,entries:[]}" in s
assert "const receivedOrders=[],receivedReceipts=[];" in s
target.write_text(s,encoding="utf-8")
print("Installable asset: empty initial ledger, no legacy migration records, no real order numbers.")
