package it.ritorno.lan;

import fi.iki.elonen.NanoWSD;
import fi.iki.elonen.NanoWSD.WebSocketFrame.CloseCode;
import java.io.*;
import java.util.*;

public final class Room extends NanoWSD {
    interface Assets { InputStream open(String name) throws IOException; }
    private final Assets assets;
    final String token=UUID.randomUUID().toString();
    private final Map<String,Peer> phones=new HashMap<>();
    private final Map<String,Long> attempts=new HashMap<>();
    private Peer tablet;
    private String code;

    Room(Assets assets) {super("0.0.0.0",8080); this.assets=assets;}
    @Override public Response serve(IHTTPSession s) {
        String host=s.getHeaders().get("host");
        if(host==null || !host.matches("[0-9.]+:8080") ||
           (isWebsocketRequested(s) && (!s.getUri().equals("/room") ||
            !("http://"+host).equals(s.getHeaders().get("origin")))))
            return newFixedLengthResponse(Response.Status.FORBIDDEN,"text/plain","Accesso negato");
        return super.serve(s);
    }
    @Override protected Response serveHttp(IHTTPSession s) {
        String path=s.getUri();
        if(path.equals("/")) {
            Response r=newFixedLengthResponse(Response.Status.REDIRECT,"text/plain","");
            r.addHeader("Location","/lan/game-phone.html");
            return r;
        }
        if(path.matches("/lan/[A-Za-z0-9_./-]+")&&!path.contains(".."))try {
            String type="application/octet-stream";
            if(path.endsWith(".webp"))type="image/webp";
            if(path.endsWith(".png"))type="image/png";
            if(path.endsWith(".svg"))type="image/svg+xml";
            if(path.endsWith(".json"))type="application/json";
            if(path.endsWith(".js")||path.endsWith(".mjs"))type="application/javascript";
            if(path.endsWith(".css"))type="text/css";
            if(path.endsWith(".html"))type="text/html; charset=utf-8";
            Response r=newChunkedResponse(Response.Status.OK,type,assets.open(path.substring(1)));
            if(path.equals("/lan/game-phone.html") && !"127.0.0.1".equals(s.getRemoteIpAddress())){
                synchronized(this){if(tablet!=null)tablet.emit("PAGE");}
            }
            r.addHeader("Cache-Control","no-store");
            r.addHeader("X-Frame-Options",path.equals("/lan/game-phone.html")?"SAMEORIGIN":"DENY");
            return r;
        }catch(IOException ignored){}
        return newFixedLengthResponse(Response.Status.NOT_FOUND,"text/plain","Pagina assente");
    }
    @Override protected WebSocket openWebSocket(IHTTPSession s){return new Peer(s);}
    private final class Peer extends WebSocket {
        final String id=UUID.randomUUID().toString(),ip;
        boolean tried;
        Peer(IHTTPSession s){super(s);ip=s.getRemoteIpAddress();}
        protected void onOpen(){}
        protected void onPong(WebSocketFrame f){}
        protected void onException(IOException e){leave();}
        protected void onClose(CloseCode c,String r,boolean remote){leave();}
        void drop(){try{close(CloseCode.NormalClosure,"",false);}catch(IOException ignored){}}
        void emit(String msg){try{send(msg);}catch(IOException e){leave();drop();}}
        void leave(){
            synchronized(Room.this){
                if(tablet==this){
                    tablet=null;code=null;
                    List<Peer> old=new ArrayList<>(phones.values());
                    phones.clear();attempts.clear();
                    for(Peer p:old)p.drop();
                }else if(phones.remove(id)!=null&&tablet!=null)tablet.emit("-"+id);
            }
        }
        protected void onMessage(WebSocketFrame frame){
            String msg=frame.getTextPayload();
            synchronized(Room.this){
                if(msg==null||msg.length()>5000){drop();return;}
                if(this==tablet){
                    if(msg.length()<37)return;
                    Peer p=phones.get(msg.substring(1,37));
                    if(p!=null){
                        if(msg.startsWith("-"))p.drop();
                        else if(msg.startsWith("="))p.emit(msg.substring(37));
                    }
                }else if(phones.containsKey(id)){
                    tablet.emit("="+id+msg);
                }else if(!tried){
                    tried=true;
                    String prefix="H"+token;
                    if(tablet==null&&"127.0.0.1".equals(ip)&&msg.startsWith(prefix)&&msg.substring(prefix.length()).matches("[A-Z0-9]{3,12}")){
                        tablet=this;code=msg.substring(prefix.length());emit("OK");return;
                    }
                    long now=System.nanoTime();
                    Long last=attempts.get(ip);
                    if(last!=null&&now-last<1000000000L){emit("wait");drop();return;}
                    if(tablet==null||!msg.equals("P"+code)||phones.size()>=16){
                        attempts.put(ip,now);emit(tablet==null?"closed":phones.size()>=16?"full":"wrong");drop();return;
                    }
                    attempts.remove(ip);phones.put(id,this);tablet.emit("+"+id);
                }
            }
        }
    }
}
