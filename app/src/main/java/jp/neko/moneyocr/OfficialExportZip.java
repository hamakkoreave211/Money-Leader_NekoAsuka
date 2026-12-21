package jp.neko.moneyocr;
import java.io.*;
import java.util.*;
import java.util.zip.*;
/** Accept only Uber data archive order CSV members. Never extract to disk. */
final class OfficialExportZip {
    static Map<String,byte[]> uber(InputStream input)throws IOException{
        final int maxEntry=5*1024*1024,maxTotal=20*1024*1024;
        Map<String,byte[]> out=new LinkedHashMap<>();int bytes=0,count=0,kept=0;
        try(ZipInputStream z=new ZipInputStream(input)){
            for(ZipEntry e;(e=z.getNextEntry())!=null;){
                if(++count>200)throw new IOException("entries");
                String name=e.getName();
                boolean selected=!e.isDirectory()&&name.matches("Uber Data/Eats/eats_order_details-[0-9]+\\.csv");
                ByteArrayOutputStream data=selected?new ByteArrayOutputStream():null;
                byte[] b=new byte[8192];int size=0,n;
                while((n=z.read(b))!=-1){size+=n;bytes+=n;if(bytes>maxTotal||(selected&&size>maxEntry))throw new IOException("size");if(selected)data.write(b,0,n);}
                if(selected){if(size==0||out.size()>=10||out.containsKey(name)||(kept+=size)>8*1024*1024)throw new IOException("order members");out.put(name,data.toByteArray());}
                z.closeEntry();
            }
        }
        if(out.isEmpty())throw new IOException("order CSV not found");
        return out;
    }
}
