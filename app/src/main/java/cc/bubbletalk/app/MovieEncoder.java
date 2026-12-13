package cc.bubbletalk.app;

import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.view.Surface;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.FileInputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.function.IntConsumer;

// Drive both encoders from the same sample count, independent of device rendering speed.
final class MovieEncoder {
    private static final int RATE=44100, FPS=25, STEP=RATE/FPS;
    private static final long US=1000000L;
    private MediaCodec video,audio;
    private MediaMuxer mux;
    private boolean started,videoEnd,audioEnd;
    private int videoTrack=-1,audioTrack=-1;
    private final MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
    private final ArrayList<Packet> pending=new ArrayList<>();
    private MovieExport.Job task;

    private static final class Packet {
        final boolean picture;
        final ByteBuffer bytes;
        final MediaCodec.BufferInfo meta=new MediaCodec.BufferInfo();
        Packet(boolean picture,ByteBuffer buf,MediaCodec.BufferInfo source){
            this.picture=picture;
            bytes=ByteBuffer.allocateDirect(source.size);
            bytes.put(buf);bytes.flip();
            meta.set(0,source.size,source.presentationTimeUs,source.flags);
        }
    }

    private static int align(double n){return Math.max(16,16*(int)Math.round(n/16));}
    private static int soundSamples(MovieExport.Page p){return (int)(p.pcm.length()/2);}
    private int frames(MovieExport.Page p){
        int pad=p==task.pages.get(task.pages.size()-1)?665:540;
        return (soundSamples(p)+pad*RATE/1000+STEP-1)/STEP;
    }
    void encode(MovieExport.Job job, IntConsumer update) throws Exception {
        task=job;
        double scale=Math.min(1280.0/Math.max(job.width,job.height),720.0/Math.min(job.width,job.height));
        int w=align(job.width*scale),h=align(job.height*scale);
        Surface surface=null;
        MovieCanvas canvas=new MovieCanvas();
        try{
            mux=new MediaMuxer(job.movie.getPath(),MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            MediaFormat vf=MediaFormat.createVideoFormat("video/avc",w,h);
            vf.setInteger(MediaFormat.KEY_COLOR_FORMAT,MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
            vf.setInteger(MediaFormat.KEY_FRAME_RATE,FPS);
            vf.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL,2);
            vf.setInteger(MediaFormat.KEY_BIT_RATE,Math.max(1800000,w*h*5));
            video=MediaCodec.createEncoderByType("video/avc");
            video.configure(vf,null,null,MediaCodec.CONFIGURE_FLAG_ENCODE);
            surface=video.createInputSurface();
            video.start();
            MediaFormat af=MediaFormat.createAudioFormat("audio/mp4a-latm",RATE,1);
            af.setInteger(MediaFormat.KEY_AAC_PROFILE,MediaCodecInfo.CodecProfileLevel.AACObjectLC);
            af.setInteger(MediaFormat.KEY_BIT_RATE,96000);
            audio=MediaCodec.createEncoderByType("audio/mp4a-latm");
            audio.configure(af,null,null,MediaCodec.CONFIGURE_FLAG_ENCODE);audio.start();
            canvas.open(surface,job,w,h);
            int total=0;
            for(MovieExport.Page p:job.pages)total+=frames(p);
            int frame=0,percent=-1;
            for(MovieExport.Page page:job.pages){
                int count=frames(page),samples=soundSamples(page);
                JSONObject line=page.data.getJSONObject("line");
                JSONArray marks=page.data.getJSONArray("marks");
                String content=page.data.getString("content");
                byte[] pcm=new byte[count*STEP*2];
                try(FileInputStream file=new FileInputStream(page.pcm)){
                    new java.io.DataInputStream(file).readFully(pcm,2*(RATE*85/1000),2*samples);
                }
                int mark=0,shown=-1,end=0;
                double last=0;
                for(int i=0;i<count;i++,frame++){
                    task.check();
                    double time=i/(double)FPS-.085;
                    while(mark<marks.length() && marks.getJSONObject(mark).getDouble("time")<=time){
                        JSONObject token=marks.getJSONObject(mark++);
                        last=token.getDouble("time");end=token.getInt("end");
                    }
                    if(shown!=end){
                        canvas.bubble(line,content.substring(0,end));
                        shown=end;
                    }
                    double age=time+.085;
                    double pop=1-.24*Math.exp(-age*24)*Math.cos(age*27);
                    if(mark>0)pop+=.03*Math.exp(-25*(time-last));
                    boolean gap=page!=job.pages.get(job.pages.size()-1)&&time>=samples/(double)RATE+.35;
                    drain(video,false);
                    canvas.draw(frame*1000000000L/FPS,gap?0f:job.reduced?1f:(float)pop);
                    int consumed=0;
                    while(consumed<STEP){
                        int index=audioInput();
                        ByteBuffer buf=audio.getInputBuffer(index);
                        buf.clear();
                        int n=Math.min(STEP-consumed,buf.remaining()/2);
                        buf.put(pcm,2*(i*STEP+consumed),n*2);
                        audio.queueInputBuffer(index,0,n*2,(frame*(long)STEP+consumed)*US/RATE,0);
                        consumed+=n;
                    }
                    drain(audio,false);
                    int progress=(frame+1)*100/total;
                    if(progress!=percent){percent=progress;update.accept(percent);}
                }
            }
            video.signalEndOfInputStream();
            audio.queueInputBuffer(audioInput(),0,0,frame*US/FPS,MediaCodec.BUFFER_FLAG_END_OF_STREAM);
            long until=android.os.SystemClock.elapsedRealtime()+20000;
            while(!videoEnd||!audioEnd){
                task.check();
                if(android.os.SystemClock.elapsedRealtime()>until)throw new IllegalStateException("Encoder stalled");
                if(!videoEnd)drain(video,true);
                if(!audioEnd)drain(audio,true);
            }
            if(!started)throw new IllegalStateException("Missing encoded tracks");
            mux.stop();
        }finally{
            canvas.close();
            if(surface!=null)surface.release();
            if(video!=null)video.release();
            if(audio!=null)audio.release();
            if(mux!=null)mux.release();
        }
    }

    private int audioInput(){
        for(int tries=0;tries<1000;tries++){
            task.check();
            int slot=audio.dequeueInputBuffer(10000);
            if(slot>=0)return slot;
            drain(audio,false);
            drain(video,false);
        }
        throw new IllegalStateException("Audio encoder stalled");
    }
    // MediaMuxer requires both formats before it accepts the first packet.
    private void drain(MediaCodec codec,boolean wait){
        boolean picture=codec==video;
        while(true){
            task.check();
            int index=codec.dequeueOutputBuffer(info,wait?10000:0);
            if(index==MediaCodec.INFO_TRY_AGAIN_LATER)return;
            if(index==MediaCodec.INFO_OUTPUT_FORMAT_CHANGED){
                int id=mux.addTrack(codec.getOutputFormat());
                if(picture)videoTrack=id;else audioTrack=id;
                if(videoTrack>=0&&audioTrack>=0){
                    mux.start();started=true;
                    for(Packet p:pending)mux.writeSampleData(p.picture?videoTrack:audioTrack,p.bytes,p.meta);
                    pending.clear();
                }
                continue;
            }
            if(index<0)continue;
            boolean eos=(info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM)!=0;
            try{
                if(info.size>0 && (info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG)==0){
                    ByteBuffer bytes=codec.getOutputBuffer(index);
                    bytes.position(info.offset);bytes.limit(info.offset+info.size);
                    // AAC encoders may emit a negative-timestamp priming packet.
                    if(info.presentationTimeUs>=0){
                        if(started)mux.writeSampleData(picture?videoTrack:audioTrack,bytes,info);
                        else pending.add(new Packet(picture,bytes,info));
                    }
                }
            }finally{codec.releaseOutputBuffer(index,false);}
            if(eos){if(picture)videoEnd=true;else audioEnd=true;return;}
        }
    }
}
