package it.ritorno.testrete;

import android.app.Activity;
import android.os.Bundle;
import android.view.*;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.widget.*;
import java.util.*;
import java.io.*;
import java.net.*;
import com.google.zxing.*;
import com.google.zxing.common.BitMatrix;

public final class Main extends Activity {
    private final java.util.concurrent.ExecutorService worker=java.util.concurrent.Executors.newSingleThreadExecutor();
    private final List<String> ips=new ArrayList<>();
    private final LinkedList<String> events=new LinkedList<>();
    private Probe server;
    private int version,index,received;
    private ImageView image;
    private TextView lamp,log,address;
    private Button change;
    private int dp(int size){return Math.round(size*getResources().getDisplayMetrics().density);}
    private TextView text(LinearLayout box,String value,int size,int color){
        TextView t=new TextView(this);t.setText(value);t.setTextColor(color);t.setTextSize(size);
        t.setPadding(0,dp(5),0,dp(5));box.addView(t,-1,-2);return t;
    }
    private Button button(LinearLayout box,String value){
        Button b=new Button(this);b.setAllCaps(false);b.setText(value);box.addView(b,-1,-2);return b;
    }
    private void signal(boolean on){
        GradientDrawable bg=new GradientDrawable();bg.setCornerRadius(dp(14));bg.setColor(on?0xff61efa6:0xff203d50);
        lamp.setBackground(bg);lamp.setTextColor(on?0xff042a1f:0xfff0f7ff);
        lamp.setText(on?"●   Segnale ricevuto  ·  "+received:"○   In attesa del segnale");
    }
    private void report(String s,boolean ok){
        if(ok){received++;signal(true);}
        events.addFirst(android.text.format.DateFormat.format("HH:mm:ss",new Date())+"  "+s);
        if(events.size()>7)events.removeLast();
        log.setText(android.text.TextUtils.join("\n",events));
    }
    private void display(){
        if(server==null||ips.isEmpty())return;
        String link="http://"+ips.get(index)+":8080"+server.path;
        address.setText(link);
        try{
            BitMatrix bits=new MultiFormatWriter().encode(link,BarcodeFormat.QR_CODE,600,600);
            int[] pixels=new int[360000];
            for(int y=0;y<600;y++)for(int x=0;x<600;x++)pixels[y*600+x]=bits.get(x,y)?Color.BLACK:Color.WHITE;
            image.setImageBitmap(Bitmap.createBitmap(pixels,600,600,Bitmap.Config.ARGB_8888));
        }catch(Exception|LinkageError e){report("QR non disponibile. Apri l’indirizzo sul telefono.",false);}
        change.setVisibility(ips.size()>1?View.VISIBLE:View.GONE);
    }
    private void stopServer(){
        version++;
        if(server!=null){Probe old=server;server=null;worker.execute(old::stop);}
    }
    private void start(){
        stopServer();
        final int v=version;
        ips.clear();events.clear();index=received=0;
        signal(false);image.setImageDrawable(null);address.setText("Avvio in corso…");
        change.setVisibility(View.GONE);report("Cerco la rete locale",false);
        worker.execute(()->{
            ArrayList<String> found=new ArrayList<>();
            Probe probe=null;
            try{
                for(NetworkInterface n:Collections.list(NetworkInterface.getNetworkInterfaces())){
                    String name=n.getName().toLowerCase(Locale.ROOT);
                    if(name.matches("(rmnet|ccmni|tun|dummy|v4-rmnet).*"))continue;
                    for(InetAddress ip:Collections.list(n.getInetAddresses())){
                        if(!(ip instanceof Inet4Address)||!ip.isSiteLocalAddress())continue;
                        String value=ip.getHostAddress();
                        if(found.contains(value))continue;
                        if(name.contains("ap")||name.startsWith("swlan")||name.equals("wlan1"))found.add(0,value);
                        else found.add(value);
                    }
                }
                if(found.isEmpty()){
                    runOnUiThread(()->{if(v==version){address.setText("Rete non trovata");report("Attiva l’hotspot e premi Riavvia prova.",false);}});return;
                }
                StringBuilder html=new StringBuilder();
                try(BufferedReader reader=new BufferedReader(new InputStreamReader(getAssets().open("phone.html"),"UTF-8"))){
                    String line;while((line=reader.readLine())!=null)html.append(line).append('\n');
                }
                probe=new Probe(html.toString(),(s,ok)->runOnUiThread(()->{if(v==version)report(s,ok);}));
                probe.start(0,true);
                final Probe running=probe;
                runOnUiThread(()->{
                    if(v!=version){new Thread(running::stop).start();return;}
                    ips.addAll(found);server=running;display();report("0 · Pronto. Inquadra il QR con il telefono.",false);
                });
            }catch(Exception|LinkageError e){
                if(probe!=null)probe.stop();
                runOnUiThread(()->{if(v==version){address.setText("Avvio non riuscito");report("Chiudi il gioco e premi Riavvia prova. Porta 8080 · "+e.getClass().getSimpleName(),false);}});
            }
        });
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        ScrollView scroll=new ScrollView(this);scroll.setBackgroundColor(0xff07141e);
        LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);scroll.addView(box);
        box.setPadding(dp(20),dp(10),dp(20),dp(24));
        text(box,"UN TRISTE RITORNO     /     TEST 01",14,0xff85e5d6);
        text(box,"Prova collegamento",26,Color.WHITE);
        text(box,"Collega il telefono all’hotspot del tablet. Inquadra il QR, apri la pagina e premi il pulsante rosso.",16,0xffd4e4ee);
        lamp=text(box,"",21,Color.WHITE);lamp.setGravity(Gravity.CENTER);lamp.setMinHeight(dp(54));
        image=new ImageView(this);image.setContentDescription("Codice QR della prova");box.addView(image,-1,dp(235));
        address=text(box,"",15,0xffa4ede1);address.setGravity(Gravity.CENTER);
        change=button(box,"Prova un altro indirizzo");
        change.setOnClickListener(v->{if(ips.size()>1){index=(index+1)%ips.size();display();report("Inquadra il nuovo QR.",false);}});
        log=text(box,"",16,0xffe6edf2);log.setTextIsSelectable(true);
        button(box,"Riavvia prova").setOnClickListener(v->start());
        button(box,"Chiudi e libera la porta").setOnClickListener(v->{stopServer();finish();});
        setContentView(scroll);start();
    }
    @Override protected void onDestroy(){stopServer();worker.shutdown();super.onDestroy();}
}
