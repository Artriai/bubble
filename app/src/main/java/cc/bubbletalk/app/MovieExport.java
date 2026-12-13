package cc.bubbletalk.app;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONObject;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.CancellationException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

final class MovieExport {
    static final int SAVE_REQUEST = 1002;
    private final Activity activity;
    private final WebView web;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private volatile boolean destroyed;
    private volatile Job active;

    static final class Page {
        final JSONObject data;
        final File pcm;
        Page(JSONObject data, File pcm) { this.data=data; this.pcm=pcm; }
    }

    static final class Job {
        final File dir, movie, background;
        final int width, height;
        final boolean reduced;
        final ArrayList<Page> pages = new ArrayList<>();
        volatile boolean cancelled, running;
        final String name = "BubbleTalk-" + new SimpleDateFormat("yyyyMMdd-HHmmss-SSS",Locale.US).format(new Date()) + ".mp4";
        Job(File cache, int width, int height, boolean reduced) throws IOException {
            this.width=width; this.height=height; this.reduced=reduced;
            dir = new File(cache,"movie-"+java.util.UUID.randomUUID());
            if (!dir.mkdir()) throw new IOException("No cache storage");
            movie=new File(dir,"output.mp4");
            background=new File(dir,"photo.jpg");
        }
        void check() { if (cancelled || Thread.currentThread().isInterrupted()) throw new CancellationException(); }
        void clear() {
            File[] files=dir.listFiles();
            if (files!=null) for(File f:files) f.delete();
            dir.delete();
        }
    }
    MovieExport(Activity activity, WebView web) { this.activity=activity; this.web=web; }

    private static void unpack(String content, File dest) throws IOException {
        try (FileOutputStream out = new FileOutputStream(dest)) { out.write(Base64.decode(content,Base64.DEFAULT)); }
    }

    @JavascriptInterface public synchronized String begin(int width,int height,String background,boolean reduced) {
        if (destroyed || active!=null) return "已有导出任务";
        if (width<1 || height<1) return "预览区域尚未准备好";
        try {
            Job job = new Job(activity.getCacheDir(),width,height,reduced);
            active=job;
            if (!background.isEmpty()) unpack(background,job.background);
            activity.runOnUiThread(() -> {
                if(active==job)activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
            return "";
        } catch(Exception e) { return "无法准备缓存，请检查剩余空间"; }
    }

    @JavascriptInterface public synchronized String page(String description,String pcm) {
        Job job=active;
        if(job==null || job.cancelled || job.running)return "任务已停止";
        try {
            File f=new File(job.dir,"page"+job.pages.size()+".pcm");
            unpack(pcm,f);
            job.pages.add(new Page(new JSONObject(description),f));
            return "";
        } catch(Exception e) { return "无法保存配音，请检查剩余空间"; }
    }

    @JavascriptInterface public synchronized void finish() {
        Job job=active;
        if(job==null || job.running || destroyed)return;
        job.running=true;
        worker.execute(()->{
            try {
                job.check();
                new MovieEncoder().encode(job, percent -> notify(job,"progress","正在合成画面与声音 · "+percent+"%",12+percent*82/100));
                job.check();
                notify(job,"progress","正在保存 MP4…",96);
                if(Build.VERSION.SDK_INT>=29) saveGallery(job);
                else activity.runOnUiThread(()->{
                    if(destroyed || job.cancelled) { done(job,"cancel",""); return; }
                    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("video/mp4")
                            .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,job.name);
                    try { activity.startActivityForResult(intent,SAVE_REQUEST); }
                    catch(Exception e) { fail(job,e); }
                });
            } catch(Exception e) { fail(job,e); }
        });
    }

    @JavascriptInterface public synchronized void cancel() {
        Job job=active;
        if(job==null)return;
        job.cancelled=true;
        if(!job.running)done(job,"cancel","");
    }

    private void copy(Job job,Uri uri) throws IOException {
        try(FileInputStream in=new FileInputStream(job.movie);
            OutputStream out=activity.getContentResolver().openOutputStream(uri,"w")) {
            if(out==null)throw new IOException("No output");
            byte[] buf=new byte[65536];
            int n;
            while((n=in.read(buf))!=-1){job.check();out.write(buf,0,n);}
        }
    }

    private void saveGallery(Job job) throws IOException {
        ContentValues v=new ContentValues();
        v.put(MediaStore.Video.Media.DISPLAY_NAME,job.name);
        v.put(MediaStore.Video.Media.MIME_TYPE,"video/mp4");
        v.put(MediaStore.Video.Media.RELATIVE_PATH,Environment.DIRECTORY_MOVIES+"/BubbleTalk");
        v.put(MediaStore.Video.Media.IS_PENDING,1);
        Uri uri=activity.getContentResolver().insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI,v);
        if(uri==null)throw new IOException("MediaStore insert failed");
        boolean published=false;
        try {
            copy(job,uri);
            job.check();
            v.clear(); v.put(MediaStore.Video.Media.IS_PENDING,0);
            if(activity.getContentResolver().update(uri,v,null,null)!=1)throw new IOException("Publish failed");
            published=true;
        } finally { if(!published)activity.getContentResolver().delete(uri,null,null); }
        done(job,"ok","相册 · Movies/BubbleTalk\n"+job.name);
    }

    void saveDocument(Uri target) {
        Job job=active;
        if(job==null || destroyed)return;
        if(target==null){done(job,"cancel","");return;}
        worker.execute(()->{
            try{copy(job,target);done(job,"ok","已保存至所选位置");}
            catch(Exception e){fail(job,e);}
        });
    }
    private void notify(Job job,String kind,String text,int value){
        activity.runOnUiThread(()->{
            if(destroyed)return;
            if(kind.equals("progress") && active!=job)return;
            if(!kind.equals("progress"))activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            web.evaluateJavascript("window.movieStatus("+JSONObject.quote(kind)+","+JSONObject.quote(text)+","+value+")",null);
        });
    }
    private synchronized void done(Job job,String kind,String text){
        if(active!=job)return;
        active=null;job.clear();notify(job,kind,text,100);
    }
    private void fail(Job job,Exception e){
        if(job.cancelled || e instanceof CancellationException){done(job,"cancel","");return;}
        Log.e("BubbleMovie","Export failed",e);
        done(job,"error",e instanceof IOException?"无法写入视频，请检查剩余空间和保存位置。":"系统编码器不可用，请重试。");
    }
    synchronized void close(){
        destroyed=true;cancel();worker.shutdownNow();
    }
}
