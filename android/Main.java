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
    private static final String ROOT="http://127.0.0.1:8080/lan/";
    private int generation;
    private boolean starting;
    private String selected;
    private final java.util.concurrent.ExecutorService tasks=java.util.concurrent.Executors.newSingleThreadExecutor();
    private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private android.widget.TextView label(String text,int size,int color){
        android.widget.TextView v=new android.widget.TextView(this);
        v.setText(text);v.setTextSize(size);v.setTextColor(color);v.setPadding(0,dp(6),0,dp(6));return v;
    }
    private void choice(android.widget.LinearLayout list,String text,String page,boolean primary){
        android.widget.Button b=new android.widget.Button(this);
        b.setAllCaps(false);b.setText(text);b.setTextSize(17);b.setMinHeight(dp(54));
        b.setTextColor(primary?0xff082129:0xffe6f4f4);
        android.graphics.drawable.GradientDrawable bg=new android.graphics.drawable.GradientDrawable();
        bg.setColor(primary?0xffa2e8d9:0xff102633);bg.setCornerRadius(dp(11));bg.setStroke(dp(1),0xff416171);
        b.setBackground(bg);b.setOnClickListener(v->launch(page));
        android.widget.LinearLayout.LayoutParams lp=new android.widget.LinearLayout.LayoutParams(-1,-2);
        lp.bottomMargin=dp(8);list.addView(b,lp);
    }
    private void release(){
        generation++;starting=false;
        if(board!=null){
            WebView w=board;board=null;
            if(w.getParent() instanceof android.view.ViewGroup)((android.view.ViewGroup)w.getParent()).removeView(w);
            w.stopLoading();w.destroy();
        }
        if(server!=null){Room old=server;server=null;tasks.execute(old::stop);}
    }
    private void menu(){
        release();
        android.widget.ScrollView scroll=new android.widget.ScrollView(this);
        scroll.setBackgroundColor(0xff06121b);
        android.widget.LinearLayout list=new android.widget.LinearLayout(this);
        list.setOrientation(android.widget.LinearLayout.VERTICAL);
        int pad=Math.max(dp(22),(getResources().getDisplayMetrics().widthPixels-dp(780))/2);
        list.setPadding(pad,dp(14),pad,dp(14));scroll.addView(list);
        android.widget.ImageView logo=new android.widget.ImageView(this);
        logo.setImageResource(getResources().getIdentifier("ritorno","drawable",getPackageName()));
        list.addView(logo,dp(72),dp(72));
        list.addView(label("UN TRISTE RITORNO     /     OFFLINE   3.25",14,0xffa2e8d9));
        list.addView(label("Come vuoi giocare?",26,0xffffffff));
        choice(list,"Solo tablet · Senza rete","local-game/single.html",true);
        choice(list,"Da solo con il telefono e due compagni","game-tablet.html?demo=1",false);
        choice(list,"Con gli amici · Da 3 a 12 giocatori","game-tablet.html",false);
        choice(list,"Modalità prova","local-game/index.html",false);
        choice(list,"Regolamento","local-game/guida/index.html",false);
        list.addView(label("Attiva l’hotspot sul tablet. Se il telefono non si collega, attiva la modalità aereo sul telefono, riaccendi solo il Wi-Fi e scegli la rete del tablet.",15,0xffbed1d6));
        setContentView(scroll);
    }
    private void problem(String message){
        String page=selected;
        menu();
        new AlertDialog.Builder(this).setTitle("Avvio interrotto").setMessage(message)
          .setPositiveButton("Riprova",(d,i)->launch(page)).setNegativeButton("Menu",null).show();
    }
    private void launch(String page){
        if(starting||board!=null)return;
        selected=page;
        if(!page.startsWith("game-tablet")){showGame(ROOT+page);return;}
        starting=true;
        int ticket=++generation;
        android.widget.TextView msg=label("Avvio la stanza per i telefoni…",19,0xffffffff);
        msg.setGravity(android.view.Gravity.CENTER);msg.setBackgroundColor(0xff06121b);
        setContentView(msg);
        msg.postDelayed(()->{if(generation==ticket&&starting)problem("La stanza non risponde. Chiudi le altre app del gioco e riprova.");},10000);
        tasks.execute(()->{
            String ip=network();
            if(ip.isEmpty()){
                runOnUiThread(()->{if(ticket==generation)problem("Non vedo una rete locale. Attiva l’hotspot del tablet e riprova. Solo tablet funziona anche senza rete.");});
                return;
            }
            Room room=null;
            try{
                room=new Room(path->getAssets().open(path));
                room.start(0,true);
                Room active=room;
                runOnUiThread(()->{
                    if(ticket!=generation){new Thread(active::stop).start();return;}
                    starting=false;server=active;
                    showGame(ROOT+page+"#token="+active.token+"&address="+Uri.encode(ip));
                });
            }catch(Exception|LinkageError err){
                if(room!=null)room.stop();
                runOnUiThread(()->{if(ticket==generation)problem("Non riesco ad aprire la stanza sulla porta 8080. Chiudi la vecchia app e riprova. ("+err.getClass().getSimpleName()+")");});
            }
        });
    }
    private boolean local(Uri u){
        return "http".equals(u.getScheme())&&"127.0.0.1".equals(u.getHost())&&u.getPort()==8080&&
               u.getPath()!=null&&u.getPath().matches("/lan/[A-Za-z0-9_./-]+")&&!u.getPath().contains("..");
    }
    private WebResourceResponse asset(Uri u){
        if(local(u)){
            String path=u.getPath().substring(1);
            String mime=java.net.URLConnection.guessContentTypeFromName(path);
            if(path.endsWith(".html"))mime="text/html";
            if(path.endsWith(".css"))mime="text/css";
            if(path.endsWith(".js")||path.endsWith(".mjs"))mime="application/javascript";
            if(path.endsWith(".svg"))mime="image/svg+xml";
            if(path.endsWith(".webp"))mime="image/webp";
            if(path.endsWith(".webmanifest"))mime="application/manifest+json";
            if(mime==null)mime="application/octet-stream";
            try{
                return new WebResourceResponse(mime,mime.startsWith("image/")?null:"UTF-8",200,"OK",
                    Collections.singletonMap("Cache-Control","no-store"),getAssets().open(path));
            }catch(java.io.IOException ignored){}
        }
        return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",Collections.emptyMap(),
            new java.io.ByteArrayInputStream(new byte[0]));
    }
    @Override public void onCreate(Bundle b){
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        menu();
    }
    private void showGame(String url){
        try{
            createBoard();
            WebView w=board;
            setContentView(w);
            w.loadUrl(url);
            w.postDelayed(()->{
                if(w!=board)return;
                w.evaluateJavascript("Boolean(document.body && document.body.innerText.trim() && (!document.getElementById('choose-new') || typeof document.getElementById('choose-new').onclick==='function') && (!document.getElementById('app') || document.getElementById('app').children.length))",ok->{
                    if(w==board&&"false".equals(ok))problem("La schermata non ha finito di caricarsi. Controlla che Android System WebView sia aggiornato. (A35)");
                });
            },15000);
        }catch(RuntimeException|LinkageError e){problem("Non riesco ad avviare Android System WebView. ("+e.getClass().getSimpleName()+")");}
    }
    private void createBoard(){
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
        board.getSettings().setCacheMode(WebSettings.LOAD_NO_CACHE);
        board.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
                return asset(r.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){
                Uri u=r.getUrl();
                if(!local(u))return true;
                if(r.isForMainFrame() && "/lan/index.html".equals(u.getPath())){
                    w.post(()->{if(w==board)menu();});return true;
                }
                return false;
            }
            @Override public void onReceivedError(WebView w,WebResourceRequest r,WebResourceError e){
                if(r.isForMainFrame())w.post(()->{if(w==board)problem("Non riesco ad aprire la schermata del gioco. Errore "+e.getErrorCode()+" · "+e.getDescription());});
            }
            @Override public void onReceivedHttpError(WebView w,WebResourceRequest r,WebResourceResponse response){
                if(r.isForMainFrame())w.post(()->{if(w==board)problem("Pagina assente nel pacchetto. Errore "+response.getStatusCode());});
            }
        });
    }
    @Override public void onBackPressed(){
        if(starting){menu();return;}
        if(board==null){finish();return;}
        String url=board.getUrl();
        if(url!=null && url.contains("/guida/") && board.canGoBack()){board.goBack();return;}
        if(selected.contains("/guida/")){menu();return;}
        new AlertDialog.Builder(this).setMessage("Tornare al menu? Perderai i progressi successivi all’ultimo salvataggio e i telefoni si scollegheranno.")
              .setPositiveButton("Menu",(d,i)->menu()).setNegativeButton("Resta",null).show();
    }
    @Override protected void onDestroy(){
        release();tasks.shutdown();super.onDestroy();
    }
}
