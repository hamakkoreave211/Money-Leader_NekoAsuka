import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
from verify_unused_pqc import verify, EXACT

with TemporaryDirectory() as t:
    apk=Path(t)/'app.apk';mapping=Path(t)/'mapping.txt'
    good='\n'.join('jp.neko.moneyocr.Test%d -> a%d:'%(i,i) for i in range(20))+'\n'
    retain=('org/bouncycastle/x509/CertPathReviewerMessages.properties','org/bouncycastle/x509/CertPathReviewerMessages_de.properties')
    def sample(extra=None,dex=b'dex\n',base=True):
        with ZipFile(apk,'w') as z:
            z.writestr('classes.dex',dex)
            if base:
                for name in retain:z.writestr(name,b'messages')
            if extra:z.writestr(extra,b'org.bouncycastle.pqc.crypto.sike')
    def refused():
        try:verify(apk,mapping)
        except ValueError:return
        raise AssertionError('unsafe APK admitted')
    mapping.write_text(good);sample();verify(apk,mapping)
    mapping.write_text(good+'org.bouncycastle.pqc.crypto.sike.SIKEEngine -> x:\n');refused()
    mapping.write_text(good);sample(dex=b'dex\nlowmc.properties');refused()
    sample(EXACT[0]);refused()
    sample('META-INF/services/test');refused()
    sample(base=False);refused()
    sample();mapping.write_text('');refused()
    mapping.write_text(good);sample(base=False);verify(apk,mapping,True)
    for item in (retain[0], 'com/tom_roush/pdfbox/resources/test'):
        sample(item,base=False)
        try:verify(apk,mapping,True)
        except ValueError:pass
        else:raise AssertionError('unexpected runtime library admitted')
    sample(base=False,dex=b'dex\nLcom/tom_roush/pdfbox/PDDocument;')
    try:verify(apk,mapping,True)
    except ValueError:pass
    else:raise AssertionError('unexpected PDF library code admitted')
print('PASS: fail-closed gate rejects retained class, DEX reference, packaged resource, Java service reference, missing general crypto and incomplete mapping')
