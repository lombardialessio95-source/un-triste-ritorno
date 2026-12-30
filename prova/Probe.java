package it.ritorno.testrete;

import java.io.IOException;
import java.util.UUID;
import fi.iki.elonen.NanoWSD;
import fi.iki.elonen.NanoWSD.WebSocketFrame.CloseCode;

final class Probe extends NanoWSD {
    interface Screen { void report(String text,boolean received); }
    private final Screen screen;
    private final String html;
    final String path="/"+UUID.randomUUID().toString().replace("-","").substring(0,16);
    Probe(String html,Screen screen){
        super("0.0.0.0",8080);this.html=html;this.screen=screen;
    }
    private Response reply(Response.Status status,String type,String body){
        Response r=newFixedLengthResponse(status,type,body);
        r.addHeader("Cache-Control","no-store");
        r.addHeader("Referrer-Policy","no-referrer");
        r.addHeader("X-Frame-Options","DENY");
        return r;
    }
    @Override public Response serve(IHTTPSession s){
        String host=s.getHeaders().get("host"),url=s.getUri(),origin=s.getHeaders().get("origin");
        if(host==null||!host.matches("[0-9.]+:8080")||
          (origin!=null&&!origin.equals("http://"+host)))
            return reply(Response.Status.FORBIDDEN,"text/plain","Accesso negato");
        if(isWebsocketRequested(s)){
            if(url.equals(path+"/ws")&&origin!=null)return super.serve(s);
        }else if(s.getMethod()==Method.GET){
            if(url.equals(path)){
                screen.report("1 · Richiesta della pagina ricevuta",false);
                return reply(Response.Status.OK,"text/html; charset=utf-8",html);
            }
            if(url.equals(path+"/ready")){
                screen.report("2 · Pagina aperta sul telefono",false);
                return reply(Response.Status.OK,"text/plain","ready");
            }
            if(url.startsWith(path+"/http/")){
                String id=url.substring(path.length()+6);
                if(id.matches("[0-9]{1,14}")){
                    screen.report("4 · Segnale "+id+" ricevuto via HTTP",true);
                    return reply(Response.Status.OK,"text/plain","OK "+id);
                }
            }
            if(url.startsWith(path+"/ack/")){
                String id=url.substring(path.length()+5);
                if(id.matches("[0-9]{1,14}")){
                    screen.report("5 · Il telefono ha confermato "+id,false);
                    return reply(Response.Status.OK,"text/plain","ok");
                }
            }
        }
        return reply(Response.Status.NOT_FOUND,"text/plain","Prova scaduta. Inquadra il QR attuale.");
    }
    @Override protected WebSocket openWebSocket(IHTTPSession s){
        return new WebSocket(s){
            boolean connected;
            String last;
            void emit(String value){
                try{send(value);}catch(IOException e){screen.report("Risposta non inviata. Riprova.",false);}
            }
            protected void onOpen(){connected=true;screen.report("3 · WebSocket aperto",false);emit("READY");}
            protected void onClose(CloseCode c,String r,boolean remote){
                if(connected)screen.report("WebSocket chiuso. Riprova dal telefono.",false);
                connected=false;
            }
            protected void onException(IOException e){if(connected)screen.report("Collegamento interrotto",false);}
            protected void onPong(WebSocketFrame f){}
            protected void onMessage(WebSocketFrame f){
                String v=f.getTextPayload();
                if(v==null)return;
                if(v.equals("PING"))emit("PONG");
                else if(v.matches("TEST [0-9]{1,14}")){
                    last=v.substring(5);screen.report("4 · Segnale "+last+" ricevuto via WebSocket",true);
                    emit("OK "+last);
                }else if(last!=null&&v.equals("ACK "+last)){
                    screen.report("5 · Il telefono ha confermato "+last,false);last=null;
                }
            }
        };
    }
}
