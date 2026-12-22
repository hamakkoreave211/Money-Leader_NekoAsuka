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

def verify(apk, mapping):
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
        if not {'org/bouncycastle/x509/CertPathReviewerMessages.properties',
                'org/bouncycastle/x509/CertPathReviewerMessages_de.properties'} <= names:
            raise ValueError('general-purpose cryptographic resources missing')
        dex = [n for n in names if re.fullmatch(r'classes\d*\.dex', n)]
        if not dex:
            raise ValueError('no release DEX')
        for n in dex + [n for n in names if n.startswith('META-INF/services/') and not n.endswith('/')]:
            if any(t in z.read(n) for t in TOKENS):
                raise ValueError('retained DEX/service resource or provider reference: '+n)
        if any(t in n.encode() for t in TOKENS for n in names):
            raise ValueError('unexpected remaining PQC resource')
    print('PASS: exact unused PQC resource gate; original class mapping, DEX/services and retained general crypto resources checked; APK bytes:', Path(apk).stat().st_size)

if __name__=='__main__':
    verify(sys.argv[1], sys.argv[2])
