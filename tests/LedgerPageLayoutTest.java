package jp.neko.moneyocr;

import java.util.Arrays;
import java.util.List;
import java.util.ArrayList;

public class LedgerPageLayoutTest {
    private static void eq(int actual,int want){if(actual!=want)throw new AssertionError(actual+" != "+want);}
    public static void main(String[] args){
        List<Float> h=Arrays.asList(15f,15f,15f,15f,15f,15f);
        boolean[] j=new boolean[6],f={false,false,false,false,true,true};
        eq(LedgerPageLayout.end(0,h,j,f,60),3);
        eq(LedgerPageLayout.end(3,h,j,f,60),6);
        eq(LedgerPageLayout.end(0,h,j,f,90),6);
        eq(LedgerPageLayout.end(3,h,j,f,30),3);
        List<Float> longBook=new ArrayList<>();for(int i=0;i<23;i++)longBook.add(16f);
        boolean[] jf=new boolean[23],ff=new boolean[23];ff[21]=ff[22]=true;
        eq(LedgerPageLayout.end(0,longBook,jf,ff,336),20);
        eq(LedgerPageLayout.end(20,longBook,jf,ff,336),23);
        j[1]=j[2]=j[3]=true;eq(LedgerPageLayout.end(0,h,j,f,45),3);eq(LedgerPageLayout.end(3,h,j,f,45),6);
        System.out.println("PASS: page break retains last detail with totals, group overflow, prefix capacity, exact fit");
    }
}
