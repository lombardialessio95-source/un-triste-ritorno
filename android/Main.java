package it.ritorno.lan;

import android.app.*;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.*;
import java.util.*;
import java.net.*;

public class Main extends Activity {
    private Room server;
    private WebView board;
    private String addresses() throws Exception {
        List<String> all=new ArrayList<>();
        for(NetworkInterface n:Collections.list(NetworkInterface.getNetworkInterfaces())){
            if(n.isLoopback()||!n.isUp())continue;
            for(InetAddress ip:Collections.list(n.getInetAddresses())){
                if(ip instanceof Inet4Address && ip.isSiteLocalAddress()){
                    String name=n.getName().toLowerCase(Locale.ROOT);
                    if(name.matches("(rmnet|ccmni|tun|dummy|v4-rmnet).*"))continue;
                    String url="http://"+ip.getHostAddress()+":8080";
                    if(name.contains("ap")||name.startsWith("swlan"))all.add(0,url);
                    else all.add(url);
                }
            }
        }
        return android.text.TextUtils.join(" oppure ",all);
    }
    private void retry(String message){
        new AlertDialog.Builder(this).setMessage(message).setPositiveButton("Riprova",(d,i)->open())
            .setNegativeButton("Esci",(d,i)->finish()).show();
    }
    private void open(){
        try{
            String address=addresses();
            if(address.isEmpty()){retry("Attiva l’hotspot del tablet e riprova.");return;}
            server=new Room(path->getAssets().open(path));
            server.start(0,true);
            board.loadUrl("http://127.0.0.1:8080/lan/game-tablet.html#token="+server.token+"&address="+android.net.Uri.encode(address));
        }catch(Exception e){
            if(server!=null)server.stop();
            retry("Non riesco ad aprire la stanza. Controlla l’hotspot e verifica che la porta 8080 sia libera.");
        }
    }
    @Override public void onCreate(Bundle b){
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        board=new WebView(this);
        board.getSettings().setJavaScriptEnabled(true);
        board.getSettings().setDomStorageEnabled(true);
        board.getSettings().setAllowFileAccess(false);
        board.setWebChromeClient(new WebChromeClient());
        board.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
        });
        setContentView(board);open();
    }
    @Override public void onBackPressed(){
        new AlertDialog.Builder(this).setMessage("Chiudere la plancia e scollegare tutti i telefoni?")
            .setPositiveButton("Chiudi",(d,i)->finish()).setNegativeButton("Resta",null).show();
    }
    @Override protected void onDestroy(){
        if(board!=null)board.destroy();
        if(server!=null)server.stop();
        super.onDestroy();
    }
}
