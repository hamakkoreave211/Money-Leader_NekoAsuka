"""Fail closed: no release when an exact excluded resource might be used."""
import re
import sys
from pathlib import Path
from zipfile import ZipFile

EXACT = (
    'org/bouncycastle/pqc/crypto/picnic/lowmc.properties',
    'org/bouncycastle/pqc/crypto/sike/p434.properties',
    'org/bouncycastle/pqc/crypto/sike/p503.properties',
    'org/bouncycastle/pqc/crypto/sike/p610.properties',
    'org/bouncycastle/pqc/crypto/sike/p751.properties',
)
TOKENS = tuple(x.rsplit('/', 1)[-1].encode() for x in EXACT) + (
    b'org/bouncycastle/pqc/', b'org.bouncycastle.pqc.',
    b'BouncyCastlePQCProvider',
)

def verify(apk, mapping, without_pdfbox=False):
    # R8 mapping is required rather than relying on obfuscated DEX names.
    raw = Path(mapping).read_bytes()
    classes = re.findall(rb'^([^\s]+) -> ([^\s]+):\r?$', raw, re.M)
    if len(classes) < 10 or not any(c.startswith(b'jp.neko.moneyocr.') for c, _ in classes):
        raise ValueError('missing or incomplete release R8 mapping')
    if any(t in raw for t in TOKENS):
        raise ValueError('retained/inlined PQC code or resource reference in R8 mapping')
    with ZipFile(apk) as z:
        names = set(z.namelist())
        if names.intersection(EXACT):
            raise ValueError('excluded resource still packaged')
        # Do not allow a broader cryptographic exclusion. At least the two
        # general-purpose CertPath messages must still be retained.
        if without_pdfbox:
            # v136: PDFBox is test-only, so no bundled BC/PDFBox package may
            # survive this migration. Fail closed rather than accepting a
            # broad resource exclusion while corresponding code remains.
            if any(n.startswith(('org/bouncycastle/', 'com/tom_roush/pdfbox/')) for n in names) or any(c.startswith((b'org.bouncycastle.', b'com.tom_roush.pdfbox.')) for c,_ in classes):
                raise ValueError('unexpected bundled PDFBox/BC after removal')
        elif not {'org/bouncycastle/x509/CertPathReviewerMessages.properties',
                'org/bouncycastle/x509/CertPathReviewerMessages_de.properties'} <= names:
            raise ValueError('general-purpose cryptographic resources missing')
        dex = [n for n in names if re.fullmatch(r'classes\d*\.dex', n)]
        if not dex:
            raise ValueError('no release DEX')
        for n in dex + [n for n in names if n.startswith('META-INF/services/') and not n.endswith('/')]:
            if any(t in z.read(n) for t in TOKENS+( (b'com/tom_roush/pdfbox/',b'com.tom_roush.pdfbox.',b'org/bouncycastle/',b'org.bouncycastle.') if without_pdfbox else () )):
                raise ValueError('retained DEX/service resource or provider reference: '+n)
        if any(t in n.encode() for t in TOKENS for n in names):
            raise ValueError('unexpected remaining PQC resource')
    print('PASS: exact unused PQC resource gate; original class mapping, DEX/services and retained general crypto resources checked; APK bytes:', Path(apk).stat().st_size)

if __name__=='__main__':
    verify(sys.argv[1], sys.argv[2], len(sys.argv)==4 and sys.argv[3]=='--without-pdfbox')
