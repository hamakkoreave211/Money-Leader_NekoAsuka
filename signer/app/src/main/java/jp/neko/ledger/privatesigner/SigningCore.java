package jp.neko.ledger.privatesigner;

import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import java.io.*;
import java.security.*;
import java.security.cert.Certificate;
import java.security.cert.X509Certificate;
import java.util.*;

final class SigningCore {
 static final String LEDGER_SIGNER = "40468359af7fe1e5f6ac5288c490894880bd05d7ca3b755d147021c0c0286631";
 static final String LEDGER_UNSIGNED = "6e0f8fb4883010bd83d5e9d6a370ac6c334bb951607f32d9520c5464eafccf7e";

 static String hex(byte[] b) {
  StringBuilder s=new StringBuilder(b.length*2);
  for (byte n:b) s.append(Character.forDigit((n>>>4)&15,16)).append(Character.forDigit(n&15,16));
  return s.toString();
 }
 static String digest(InputStream in) throws Exception {
  MessageDigest md=MessageDigest.getInstance("SHA-256");
  byte[] buf=new byte[8192]; int n;
  while((n=in.read(buf))!=-1) md.update(buf,0,n);
  return hex(md.digest());
 }
 static String fileHash(File f) throws Exception {
  try(InputStream in=new FileInputStream(f)){return digest(in);}
 }
 static String fingerprint(X509Certificate c) throws Exception {
  return hex(MessageDigest.getInstance("SHA-256").digest(c.getEncoded()));
 }
 static final class KeyFailure extends Exception {
  KeyFailure(String reason){super(reason);}
 }
 static final class SigningKey {
  final PrivateKey key; final List<X509Certificate> certs;
  SigningKey(PrivateKey k,List<X509Certificate> c){key=k;certs=c;}
 }

 // Platform provider first; isolated BC fallback for modern PKCS#12 encryption.
 static SigningKey loadKey(byte[] keyBytes,char[] password,String expected) throws Exception {
  boolean opened=false;
  for(int attempt=0;attempt<2;attempt++){
   try {
    KeyStore ks=attempt==0?KeyStore.getInstance("PKCS12"):KeyStore.getInstance("PKCS12",new BouncyCastleProvider());
    ks.load(new ByteArrayInputStream(keyBytes),password); opened=true;
    for(Enumeration<String> aliases=ks.aliases();aliases.hasMoreElements();){
     String alias=aliases.nextElement();
     if(!ks.isKeyEntry(alias))continue;
     Certificate c=ks.getCertificate(alias);
     if(!(c instanceof X509Certificate)||!expected.equals(fingerprint((X509Certificate)c)))continue;
     Key k=ks.getKey(alias,password);
     if(!(k instanceof PrivateKey))continue;
     Certificate[] chain=ks.getCertificateChain(alias);
     List<X509Certificate> certs=new ArrayList<>();
     if(chain!=null)for(Certificate cert:chain)certs.add((X509Certificate)cert);
     if(certs.isEmpty())certs.add((X509Certificate)c);
     return new SigningKey((PrivateKey)k,certs);
    }
   }catch(Exception ignored){/* Never expose credentials or provider diagnostics. */}
  }
  throw new KeyFailure(opened?"既存の金銭管理台帳の署名鍵と一致しません。":"鍵ファイルまたはパスワードを確認してください。");
 }
 static void sign(File in,File out,byte[] keyBytes,char[] password,String expectedCert,String expectedApk) throws Exception {
  if(!expectedApk.equals(fileHash(in)))throw new SecurityException("APKの内容が一致しません。");
  SigningKey k=loadKey(keyBytes,password,expectedCert);
  ApkSigner.SignerConfig cfg=new ApkSigner.SignerConfig.Builder("ledger",k.key,k.certs).build();
  new ApkSigner.Builder(Collections.singletonList(cfg))
   .setInputApk(in).setOutputApk(out).setMinSdkVersion(28)
   .setV1SigningEnabled(false).setV2SigningEnabled(true).setV3SigningEnabled(true)
   .setV4SigningEnabled(false).build().sign();
  ApkVerifier.Result v=new ApkVerifier.Builder(out).setMinCheckedPlatformVersion(28).build().verify();
  if(!v.isVerified()||v.getSignerCertificates().size()!=1||!expectedCert.equals(fingerprint(v.getSignerCertificates().get(0)))) {
   out.delete();
   throw new SecurityException("署名の検証に失敗しました。");
  }
 }
}
