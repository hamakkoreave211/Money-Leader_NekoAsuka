package jp.neko.moneyocr;
public class OcrRequestSessionTest {
 public static void main(String[] args) {
  OcrRequestSession s=new OcrRequestSession();
  assert !s.begin(null,"jp"); assert !s.begin("bad!","jp"); assert !s.begin("1","bad");
  assert s.begin("1","jp"); assert !s.begin("2","receipt"); assert !s.finish("2");
  assert "1".equals(s.current()); assert s.finish("1"); assert !s.finish("1");
  assert s.begin("2","receipt"); assert s.finish("2"); assert s.current()==null;
  assert s.begin("vending1","vending"); assert s.finish("vending1");
  System.out.println("PASS: 14 session assertions");
 }
}
