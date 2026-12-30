package it.ritorno.lan;
import java.io.*;
public class LocalTest {
    public static void main(String[] args)throws Exception{
        Room r=new Room(path->new FileInputStream("assets/"+path));
        r.start(0,false);
        System.out.println(r.token);
    }
}
