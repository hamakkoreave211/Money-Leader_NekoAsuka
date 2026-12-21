package jp.neko.moneyocr;
import java.io.*;
import java.util.*;
import java.util.zip.*;
import java.nio.charset.StandardCharsets;
public final class OfficialExportZipTest {
    static byte[] zip(Map<String,byte[]> members)throws IOException{
        ByteArrayOutputStream b=new ByteArrayOutputStream();
        try(ZipOutputStream z=new ZipOutputStream(b)){
            for(Map.Entry<String,byte[]> e:members.entrySet()){
                z.putNextEntry(new ZipEntry(e.getKey()));z.write(e.getValue());z.closeEntry();
            }
        }
        return b.toByteArray();
    }
    static void reject(Map<String,byte[]> entries)throws IOException{
        try{OfficialExportZip.uber(new ByteArrayInputStream(zip(entries)));throw new AssertionError("expected rejection");}
        catch(IOException expected){}
    }
    static void rejectGoogle(Map<String,byte[]> entries)throws IOException{
        try{OfficialExportZip.google(new ByteArrayInputStream(zip(entries)));throw new AssertionError("expected Google rejection");}
        catch(IOException expected){}
    }
    public static void main(String[] args)throws IOException{
        String key="Uber Data/Eats/eats_order_details-0.csv";
        byte[] csv="synthetic,only".getBytes(StandardCharsets.UTF_8);
        Map<String,byte[]> entries=Map.of(key,csv,"Uber Data/account.csv",new byte[]{1},"../"+key,new byte[]{2});
        Map<String,byte[]> result=OfficialExportZip.uber(new ByteArrayInputStream(zip(entries)));
        if(result.size()!=1||!Arrays.equals(result.get(key),csv))throw new AssertionError("selected members");
        reject(Map.of("account.csv",csv));
        reject(Map.of(key,new byte[0]));
        reject(Map.of(key,new byte[5*1024*1024+1]));
        reject(Map.of(key,csv,"other.dat",new byte[20*1024*1024]));
        String order="Takeout/Google Play Store/Order History.json",purchase="Takeout/Google Play Store/Purchase History.json";
        Map<String,byte[]> google=OfficialExportZip.google(new ByteArrayInputStream(zip(Map.of(order,csv,purchase,csv,"Takeout/Google Play Store/Devices.json",new byte[]{7},"somewhere/Order History.json",new byte[]{8}))));
        if(!google.keySet().equals(Set.of("Order History.json","Purchase History.json"))||!Arrays.equals(google.get("Order History.json"),csv))throw new AssertionError("Google allowlist");
        if(!OfficialExportZip.google(new ByteArrayInputStream(zip(Map.of("Takeout/Google Play ストア/Purchase History.json",csv)))).containsKey("Purchase History.json"))throw new AssertionError("localized split archive");
        rejectGoogle(Map.of("unrelated/Order History.json",csv,"../Order History.json",csv));
        rejectGoogle(Map.of(order,csv,"Order History.json",csv));
        rejectGoogle(Map.of(order,new byte[0]));
        rejectGoogle(Map.of(order,new byte[5*1024*1024+1]));
        rejectGoogle(Map.of(order,csv,"unrelated.dat",new byte[64*1024*1024]));
        System.out.println("PASS: Google ZIP member allowlist, localized folder, duplicate, invalid path, empty and expansion limits");
        System.out.println("PASS: Uber ZIP selection, ignored personal and traversal paths, empty and oversized member rejection");
    }
}
