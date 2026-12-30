package it.ritorno.testrete;
import java.nio.file.*;
public class LocalTest {
    public static void main(String[] args)throws Exception{
        Probe server=new Probe(Files.readString(Path.of(args[0])),(s,ok)->System.err.println(s));
        server.start(0,false);
        System.out.println("http://127.0.0.1:8080"+server.path);
    }
}
