package jp.neko.moneyocr;
import java.io.*;
import java.util.*;
import java.util.function.Function;
import java.util.zip.*;
/** Bounded in-memory extraction of allowlisted official order data only. */
final class OfficialExportZip {
    static Map<String,byte[]> uber(InputStream input)throws IOException{
        return read(input,name->name.matches("Uber Data/Eats/eats_order_details-[0-9]+\\.csv")?name:null,200,20*1024*1024,10);
    }
    static Map<String,byte[]> google(InputStream input)throws IOException{
        // Only the two necessary Google Play JSON members. Account/activity,
        // device, subscription, and unrelated archive contents are not retained.
        // Accept the standard folder, localized folder, or the same two JSONs
        // in a user-repacked root. No arbitrary basename/path search.
        return read(input,name->{
            String path=name;
            for(String prefix:new String[]{"Takeout/Google Play Store/","Takeout/Google Play ストア/","Google Play Store/","Google Play ストア/"}){
                if(path.startsWith(prefix)){path=path.substring(prefix.length());break;}
            }
            return "Order History.json".equals(path)||"Purchase History.json".equals(path)?path:null;
        },400,64*1024*1024,2);
    }
    private static Map<String,byte[]> read(InputStream input,Function<String,String> select,int maxCount,int maxTotal,int maxKept)throws IOException{
        final int maxEntry=5*1024*1024;
        Map<String,byte[]> out=new LinkedHashMap<>();int bytes=0,count=0,kept=0;
        byte[] b=new byte[8192];
        try(ZipInputStream z=new ZipInputStream(input)){
            for(ZipEntry e;(e=z.getNextEntry())!=null;){
                if(++count>maxCount)throw new IOException("entries");
                String key=e.isDirectory()?null:select.apply(e.getName());
                ByteArrayOutputStream data=key==null?null:new ByteArrayOutputStream();
                int size=0,n;
                while((n=z.read(b))!=-1){size+=n;bytes+=n;if(bytes>maxTotal||(data!=null&&size>maxEntry))throw new IOException("size");if(data!=null)data.write(b,0,n);}
                if(data!=null){if(size==0||out.size()>=maxKept||out.containsKey(key)||(kept+=size)>8*1024*1024)throw new IOException("order members");out.put(key,data.toByteArray());}
                z.closeEntry();
            }
        }
        if(out.isEmpty())throw new IOException("order members not found");
        return out;
    }
}
