package jp.neko.moneyocr;

import java.io.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.util.Comparator;

public final class RestoreCheckpointTest {
    interface Action{void run()throws Exception;}
    static void require(boolean x){if(!x)throw new AssertionError();}
    static void fails(Action x)throws Exception{try{x.run();throw new AssertionError("expected failure");}catch(IOException expected){}}
    public static void main(String[] args)throws Exception{
        Path dir=Files.createTempDirectory("ledger-restore-test");
        try{
            File d=dir.toFile();String a="{\"dataRevision\":205,\"memo\":\"日本語・😀\"}",b="{\"dataRevision\":204}";
            require(RestoreCheckpoint.read(d,"valid")==null);
            RestoreCheckpoint.save(d,"valid",a);require(a.equals(RestoreCheckpoint.read(d,"valid")));
            RestoreCheckpoint.save(d,"raw","\uFEFF壊れた原本");require("\uFEFF壊れた原本".equals(RestoreCheckpoint.read(d,"raw")));require(a.equals(RestoreCheckpoint.read(d,"valid")));
            fails(()->RestoreCheckpoint.save(d,"valid",""));fails(()->RestoreCheckpoint.save(d,"invalid",b));
            fails(()->RestoreCheckpoint.save(d,"valid","x".repeat(BackupIntegrity.MAX_BYTES+1)));require(a.equals(RestoreCheckpoint.read(d,"valid")));
            RestoreCheckpoint.save(d,"alternate",a);require(a.equals(RestoreCheckpoint.read(d,"alternate")));
            RestoreCheckpoint.save(d,"valid",b);require(b.equals(RestoreCheckpoint.read(d,"valid")));require(a.equals(RestoreCheckpoint.read(d,"alternate")));
            Path p=dir.resolve("restore-checkpoint-valid.bin");
            byte[] bytes=Files.readAllBytes(p);bytes[bytes.length-2]^=1;Files.write(p,bytes);
            fails(()->RestoreCheckpoint.read(d,"valid"));require("\uFEFF壊れた原本".equals(RestoreCheckpoint.read(d,"raw")));
            RestoreCheckpoint.save(d,"valid",a);
            byte[] correct=Files.readAllBytes(p);Files.write(p,java.util.Arrays.copyOf(correct,correct.length-1));fails(()->RestoreCheckpoint.read(d,"valid"));
            RestoreCheckpoint.save(d,"valid",a);Files.write(p,new byte[]{0},StandardOpenOption.APPEND);fails(()->RestoreCheckpoint.read(d,"valid"));
            try(java.util.stream.Stream<Path> entries=Files.list(dir)){require(entries.filter(x->x.toString().endsWith(".tmp")).count()==0);}
            System.out.println("PASS: verified atomic checkpoint replacement, byte limit, separate raw checkpoint, UTF-8, corruption/truncation/trailing bytes rejected");
        }finally{try(java.util.stream.Stream<Path> files=Files.walk(dir)){files.sorted(Comparator.reverseOrder()).forEach(p->{try{Files.deleteIfExists(p);}catch(IOException e){throw new UncheckedIOException(e);}});}}
    }
}
