"""Create a compact, offline Klee One Semibold for both WebView and Android PDF."""
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont
import sys
source,dest=sys.argv[1:]
chars=set(range(32,127)) | set(range(0x3000,0x3100)) | set(range(0xff00,0xffef))
chars.update(map(ord,"¥￥▲△→➡←―—−…・％　"))
for lead in range(0xb0,0xd0):
    for trail in range(0xa1,0xff):
        try: chars.update(map(ord,bytes([lead,trail]).decode("euc_jp")))
        except UnicodeDecodeError: pass
for p in Path("app/src/main").rglob("*"):
    if p.suffix in (".js",".html",".java"):
        chars.update(ord(c) for c in p.read_text(encoding="utf-8") if ord(c)>127)
font=TTFont(source)
options=subset.Options();options.name_IDs=["*"];options.name_legacy=True;options.name_languages=["*"]
subsetter=subset.Subsetter(options=options)
subsetter.populate(unicodes=chars);subsetter.subset(font)
font.save(dest)
print("Bundled handwriting font:",Path(dest).stat().st_size,"bytes")
