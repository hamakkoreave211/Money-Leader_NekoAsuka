package jp.neko.ledger.privatesigner;

import org.junit.Test;
import org.junit.Rule;
import org.junit.rules.TemporaryFolder;
import java.io.*;
import java.nio.file.Files;
import java.security.KeyStore;
import java.security.cert.X509Certificate;
import java.util.Arrays;
import static org.junit.Assert.*;

public class SigningCoreTest {
 @Rule public TemporaryFolder temp=new TemporaryFolder();
 @Test public void signsAndRejectsWrongKeyOrPassword() throws Exception {
  File input=new File(System.getProperty("test.apk"));
  File key=new File(System.getProperty("test.key"));
  char[] pass="test-only".toCharArray();
  byte[] bytes=Files.readAllBytes(key.toPath());
  KeyStore store=KeyStore.getInstance("PKCS12");
  store.load(new ByteArrayInputStream(bytes),pass);
  String cert=SigningCore.fingerprint((X509Certificate)store.getCertificate("test"));
  File out=temp.newFile("signed.apk");
  assertEquals(SigningCore.LEDGER_UNSIGNED,SigningCore.fileHash(input));
  SigningCore.sign(input,out,bytes,pass,cert,SigningCore.LEDGER_UNSIGNED);
  assertTrue(out.length()>input.length());
  try { SigningCore.loadKey(bytes,"bad".toCharArray(),cert);fail("wrong password accepted"); }catch(SigningCore.KeyFailure expected){}
  try { SigningCore.loadKey(bytes,pass,SigningCore.LEDGER_SIGNER);fail("wrong certificate accepted"); }catch(SigningCore.KeyFailure expected){}
  try { SigningCore.sign(input,out,bytes,pass,cert,"bad");fail("wrong APK accepted"); }catch(SecurityException expected){}
  Arrays.fill(pass,'\0');Arrays.fill(bytes,(byte)0);
 }
}
