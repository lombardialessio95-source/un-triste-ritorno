package it.ritorno.lan;

import android.app.*;
import android.content.Intent;
import android.net.Uri;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.*;
import java.util.*;
import java.net.*;

public class Main extends Activity {
    private Room server;
    private WebView board;
    private ValueCallback<Uri[]> chooser;
    private String pendingSave;
    private JsPromptResult result;
    @Override protected void onActivityResult(int request,int status,Intent data){
        super.onActivityResult(request,status,data);
        if(request==1 && chooser!=null){
            chooser.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(status,data));
            chooser=null;
        }else if(request==2 && result!=null){
            boolean saved=false;
            if(status==RESULT_OK && data!=null && data.getData()!=null){
                try(OutputStream out=getContentResolver().openOutputStream(data.getData(),"wt")){
                    out.write(pendingSave.getBytes(StandardCharsets.UTF_8));
                    saved=true;
                }catch(Exception e){saved=false;}
            }
            if(saved)result.confirm("ok");else result.cancel();
            result=null;pendingSave=null;
        }
    }
    private String addresses() throws Exception {
        List<String> all=new ArrayList<>();
        for(NetworkInterface n:Collections.list(NetworkInterface.getNetworkInterfaces())){
            if(n.isLoopback()||!n.isUp())continue;
            for(InetAddress ip:Collections.list(n.getInetAddresses())){
                if(ip instanceof Inet4Address && ip.isSiteLocalAddress()){
                    String name=n.getName().toLowerCase(Locale.ROOT);
                    if(name.matches("(rmnet|ccmni|tun|dummy|v4-rmnet).*"))continue;
                    String url="http://"+ip.getHostAddress()+":8080";
                    if(name.contains("ap")||name.startsWith("swlan")||name.equals("wlan1"))all.add(0,url);
                    else all.add(url);
                }
            }
        }
        return android.text.TextUtils.join(" oppure ",all);
    }
    private String network(){
        try{return addresses();}catch(Exception e){return "";}
    }
    @Override protected void onResume(){
        super.onResume();
        if(board!=null && server!=null){
            String ip=org.json.JSONObject.quote(network());
            board.evaluateJavascript("if(window.refreshNetwork)window.refreshNetwork("+ip+")",null);
        }
    }
    private void retry(String message){
        new AlertDialog.Builder(this).setMessage(message).setPositiveButton("Riprova",(d,i)->open())
            .setNegativeButton("Esci",(d,i)->finish()).show();
    }
    private void open(){
        try{
            String address=network();
            server=new Room(path->getAssets().open(path));
            server.start(0,true);
            board.loadUrl("http://127.0.0.1:8080/lan/index.html#token="+server.token+"&address="+android.net.Uri.encode(address));
        }catch(Exception e){
            if(server!=null)server.stop();
            retry("Non riesco ad aprire la stanza. Chiudi la vecchia app Hotspot, controlla l’hotspot e riprova.");
        }
    }
    @Override public void onCreate(Bundle b){
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        board=new WebView(this);
        board.getSettings().setJavaScriptEnabled(true);
        board.getSettings().setDomStorageEnabled(true);
        board.getSettings().setUseWideViewPort(true);
        board.getSettings().setAllowFileAccess(false);
        board.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> cb,FileChooserParams params){
                if(chooser!=null)chooser.onReceiveValue(null);
                chooser=cb;
                try{startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),1);}
                catch(Exception e){chooser=null;cb.onReceiveValue(null);}
                return true;
            }
            @Override public boolean onJsPrompt(WebView view,String url,String message,String json,JsPromptResult cb){
                if(!url.startsWith("http://127.0.0.1:8080/lan/game-tablet.html")||!message.equals("utr-save"))return false;
                pendingSave=json;result=cb;
                try{startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("application/json").putExtra(Intent.EXTRA_TITLE,"Ritorno.json"),2);}
                catch(Exception e){result=null;pendingSave=null;cb.cancel();}
                return true;
            }
        });
        board.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){
                Uri u=r.getUrl();
                return !("http".equals(u.getScheme()) && "127.0.0.1".equals(u.getHost()) &&
                  u.getPort()==8080 && u.getPath()!=null && u.getPath().startsWith("/lan/"));
            }
        });
        setContentView(board);open();
    }
    @Override public void onBackPressed(){
        String url=board.getUrl();
        if(url!=null && !url.startsWith("http://127.0.0.1:8080/lan/index.html")){
            if(url.contains("/guida/") && board.canGoBack()){board.goBack();return;}
            new AlertDialog.Builder(this).setMessage("Tornare al menu? Perderai i progressi successivi all’ultimo salvataggio e i telefoni si scollegheranno.")
              .setPositiveButton("Menu",(d,i)->board.loadUrl("http://127.0.0.1:8080/lan/index.html#token="+server.token+"&address="+Uri.encode(network())))
              .setNegativeButton("Resta",null).show();
            return;
        }
        new AlertDialog.Builder(this).setMessage("Chiudere la plancia e scollegare tutti i telefoni?")
            .setPositiveButton("Chiudi",(d,i)->finish()).setNegativeButton("Resta",null).show();
    }
    @Override protected void onDestroy(){
        if(board!=null)board.destroy();
        if(server!=null)server.stop();
        super.onDestroy();
    }
}
