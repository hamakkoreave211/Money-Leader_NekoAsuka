package jp.neko.moneyocr;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

/** One local, verified pre-restore snapshot per kind. No network or data logging. */
final class RestoreCheckpoint {
    private static final byte[] MAGIC={'A','L','R','1'};
    private RestoreCheckpoint(){}
    private static File target(File dir,String kind) throws IOException {
        if(!"valid".equals(kind)&&!"alternate".equals(kind)&&!"raw".equals(kind))throw new IOException("checkpoint kind");
        return new File(dir,"restore-checkpoint-"+kind+".bin");
    }
    private static byte[] hash(byte[] data) throws IOException {
        try{return MessageDigest.getInstance("SHA-256").digest(data);}
        catch(NoSuchAlgorithmException e){throw new IOException("digest unavailable",e);}
    }
    static synchronized void save(File dir,String kind,String raw) throws IOException {
        File dest=target(dir,kind);
        byte[] bytes=raw.getBytes(StandardCharsets.UTF_8);
        if(bytes.length==0||bytes.length>BackupIntegrity.MAX_BYTES)throw new IOException("checkpoint size");
        if(!dir.isDirectory()&&!dir.mkdirs())throw new IOException("checkpoint directory");
        Path temp=Files.createTempFile(dir.toPath(),"restore-checkpoint-",".tmp");
        try {
            try(FileOutputStream f=new FileOutputStream(temp.toFile());DataOutputStream out=new DataOutputStream(f)){
                out.write(MAGIC);out.writeInt(bytes.length);out.write(hash(bytes));out.write(bytes);out.flush();f.getFD().sync();
            }
            if(!raw.equals(readFile(temp.toFile())))throw new IOException("checkpoint verification");
            // Same-directory atomic replacement; never truncate the previous checkpoint.
            Files.move(temp,dest.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
            if(!raw.equals(readFile(dest)))throw new IOException("checkpoint verification");
        }finally{Files.deleteIfExists(temp);}
    }
    static synchronized String read(File dir,String kind) throws IOException {
        File file=target(dir,kind);
        if(!file.exists())return null;
        return readFile(file);
    }
    private static String readFile(File file) throws IOException {
        try(DataInputStream in=new DataInputStream(new BufferedInputStream(new FileInputStream(file)))){
            byte[] magic=new byte[MAGIC.length];in.readFully(magic);
            if(!MessageDigest.isEqual(MAGIC,magic))throw new IOException("checkpoint header");
            int n=in.readInt();if(n<=0||n>BackupIntegrity.MAX_BYTES)throw new IOException("checkpoint size");
            byte[] expected=new byte[32],bytes=new byte[n];in.readFully(expected);in.readFully(bytes);
            if(in.read()!=-1||!MessageDigest.isEqual(expected,hash(bytes)))throw new IOException("checkpoint corrupt");
            // Strict UTF-8; unlike the external backup reader this keeps the original BOM.
            return StandardCharsets.UTF_8.newDecoder().onMalformedInput(java.nio.charset.CodingErrorAction.REPORT)
                .onUnmappableCharacter(java.nio.charset.CodingErrorAction.REPORT).decode(java.nio.ByteBuffer.wrap(bytes)).toString();
        }
    }
}
