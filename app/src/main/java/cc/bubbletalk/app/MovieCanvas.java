package cc.bubbletalk.app;

import android.graphics.*;
import android.opengl.EGL14;
import android.opengl.EGLConfig;
import android.opengl.EGLContext;
import android.opengl.EGLDisplay;
import android.opengl.EGLExt;
import android.opengl.EGLSurface;
import android.opengl.GLUtils;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.view.Surface;
import org.json.JSONObject;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import static android.opengl.GLES20.*;

// Draw to the encoder's surface. Upload the background once and change the
// transparent overlay only when the visible prefix changes.
final class MovieCanvas {
    private EGLDisplay display=EGL14.EGL_NO_DISPLAY;
    private EGLSurface surface=EGL14.EGL_NO_SURFACE;
    private EGLContext context=EGL14.EGL_NO_CONTEXT;
    private int program,rect,width,height;
    private float centerX,centerY,bw,bh,density;
    private boolean photo;
    private final int[] textures=new int[2];
    private final FloatBuffer quad=ByteBuffer.allocateDirect(32).order(ByteOrder.nativeOrder()).asFloatBuffer();

    void open(Surface target,MovieExport.Job job,int w,int h){
        width=w;height=h;density=w/(float)job.width;photo=job.background.exists();
        display=EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY);
        if(!EGL14.eglInitialize(display,new int[2],0,new int[2],0))throw new IllegalStateException("EGL init");
        int[] attrs={EGL14.EGL_RED_SIZE,8,EGL14.EGL_GREEN_SIZE,8,EGL14.EGL_BLUE_SIZE,8,
            EGL14.EGL_RENDERABLE_TYPE,EGL14.EGL_OPENGL_ES2_BIT,EGL14.EGL_SURFACE_TYPE,EGL14.EGL_WINDOW_BIT,
            0x3142,1,EGL14.EGL_NONE}; // EGL_RECORDABLE_ANDROID
        EGLConfig[] configs=new EGLConfig[1];
        int[] count=new int[1];
        if(!EGL14.eglChooseConfig(display,attrs,0,configs,0,1,count,0)||count[0]<1)throw new IllegalStateException("EGL config");
        context=EGL14.eglCreateContext(display,configs[0],EGL14.EGL_NO_CONTEXT,
            new int[]{EGL14.EGL_CONTEXT_CLIENT_VERSION,2,EGL14.EGL_NONE},0);
        surface=EGL14.eglCreateWindowSurface(display,configs[0],target,new int[]{EGL14.EGL_NONE},0);
        if(!EGL14.eglMakeCurrent(display,surface,surface,context))throw new IllegalStateException("EGL surface");
        program=glCreateProgram();
        shader(GL_VERTEX_SHADER,"attribute vec2 pos;uniform vec4 rect;varying vec2 uv;void main(){uv=pos;vec2 p=rect.xy+pos*rect.zw;gl_Position=vec4(2.*p.x-1.,1.-2.*p.y,0.,1.);}");
        shader(GL_FRAGMENT_SHADER,"precision mediump float;varying vec2 uv;uniform sampler2D img;void main(){gl_FragColor=texture2D(img,uv);}");
        glLinkProgram(program);
        glGetProgramiv(program,GL_LINK_STATUS,count,0);
        if(count[0]==0)throw new IllegalStateException(glGetProgramInfoLog(program));
        glUseProgram(program);
        glViewport(0,0,w,h);
        int pos=glGetAttribLocation(program,"pos");rect=glGetUniformLocation(program,"rect");
        quad.put(new float[]{0,0,1,0,0,1,1,1});quad.position(0);
        glEnableVertexAttribArray(pos);glVertexAttribPointer(pos,2,GL_FLOAT,false,0,quad);
        glGenTextures(2,textures,0);
        glEnable(GL_BLEND);glBlendFunc(GL_ONE,GL_ONE_MINUS_SRC_ALPHA);
        Bitmap bg=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        Canvas c=new Canvas(bg);
        c.drawColor(photo?0xffe5e2df:0xffefece3);
        if(photo){
            Bitmap image=BitmapFactory.decodeFile(job.background.getPath());
            if(image==null)throw new IllegalArgumentException("Invalid background");
            float scale=Math.min(w/(float)image.getWidth(),h/(float)image.getHeight());
            float x=(w-image.getWidth()*scale)/2f,y=(h-image.getHeight()*scale)/2f;
            c.drawBitmap(image,null,new RectF(x,y,w-x,h-y),new Paint(Paint.FILTER_BITMAP_FLAG));
            image.recycle();
        }else{
            Paint dot=new Paint(Paint.ANTI_ALIAS_FLAG);dot.setColor(0xffd8d1bf);
            for(float x=8*density;x<w;x+=16*density)for(float y=8*density;y<h;y+=16*density)c.drawCircle(x,y,density,dot);
        }
        upload(0,bg);
    }
    private void shader(int type,String code){
        int id=glCreateShader(type);
        glShaderSource(id,code);glCompileShader(id);glAttachShader(program,id);glDeleteShader(id);
    }
    private void upload(int i,Bitmap bmp){
        glBindTexture(GL_TEXTURE_2D,textures[i]);
        glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_S,GL_CLAMP_TO_EDGE);
        glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_T,GL_CLAMP_TO_EDGE);
        GLUtils.texImage2D(GL_TEXTURE_2D,0,bmp,0);
        bmp.recycle();
        if(glGetError()!=GL_NO_ERROR)throw new IllegalStateException("Texture upload");
    }
    private void layer(int index,float x,float y,float w,float h){
        glBindTexture(GL_TEXTURE_2D,textures[index]);glUniform4f(rect,x,y,w,h);
        glDrawArrays(GL_TRIANGLE_STRIP,0,4);
    }
    void draw(long nanos,float pop){
        layer(0,0,0,1,1);
        if(pop>0){
            float w=bw*pop,h=bh*pop;
            layer(1,centerX-w/2,centerY-bh/2+(bh-h)*.85f,w,h);
        }
        EGLExt.eglPresentationTimeANDROID(display,surface,nanos);
        if(!EGL14.eglSwapBuffers(display,surface))throw new IllegalStateException("Encoder surface lost");
    }
    void close(){
        if(display==EGL14.EGL_NO_DISPLAY)return;
        EGL14.eglMakeCurrent(display,EGL14.EGL_NO_SURFACE,EGL14.EGL_NO_SURFACE,EGL14.EGL_NO_CONTEXT);
        if(surface!=EGL14.EGL_NO_SURFACE)EGL14.eglDestroySurface(display,surface);
        if(context!=EGL14.EGL_NO_CONTEXT)EGL14.eglDestroyContext(display,context);
        EGL14.eglReleaseThread();EGL14.eglTerminate(display);
    }

    void bubble(JSONObject line,String text) throws Exception {
        String style=line.getString("style");
        boolean puff=style.equals("puff");
        float px=density,margin=14*px;
        float padding=(puff?(photo?17:20):(photo?18:26))*px;
        float vert=(puff?(photo?42:49):(photo?28:42))*px;
        TextPaint ink=new TextPaint(Paint.ANTI_ALIAS_FLAG|Paint.SUBPIXEL_TEXT_FLAG);
        ink.setTextSize((float)line.getDouble("font")*px);
        ink.setTypeface(Typeface.create(Typeface.DEFAULT,Typeface.BOLD));
        ink.setColor(style.equals("pixel")?0xfffdf7da:style.equals("pink")?0xff67374b:style.equals("cream")?0xff553e24:0xff302737);
        int tw=Math.max(1,Math.min((int)(.88f*width-2*padding),(int)Math.ceil(ink.measureText(text))+2));
        StaticLayout layout=StaticLayout.Builder.obtain(text,0,text.length(),ink,tw)
                .setAlignment(Layout.Alignment.ALIGN_CENTER).setIncludePad(false)
                .setLineSpacing(0,1.13f).setBreakStrategy(Layout.BREAK_STRATEGY_SIMPLE).build();
        float w=Math.max(tw+2*padding,(puff?(photo?92:112):(photo?58:72))*px);
        float h=Math.max(layout.getHeight()+vert,puff?(photo?74:90)*px:0);
        float fit=Math.min(1,(height-26*px)/h);
        if(fit<.1f)fit=.1f;
        Bitmap bmp=Bitmap.createBitmap((int)Math.ceil((w+2*margin)*fit),(int)Math.ceil((h+2*margin)*fit),Bitmap.Config.ARGB_8888);
        Canvas c=new Canvas(bmp);
        c.scale(fit,fit);c.translate(margin,margin);
        if(puff)drawPuff(c,w,h,px);else drawBox(c,w,h,style,px);
        c.translate((w-tw)/2,(h-layout.getHeight())/2-(puff?5*px:0));layout.draw(c);
        bw=bmp.getWidth()/(float)width;bh=bmp.getHeight()/(float)height;
        float mx=Math.min(.5f,(w*fit/2+7*px)/width),my=Math.min(.5f,(h*fit/2+12*px)/height);
        centerX=Math.max(mx,Math.min(1-mx,(float)line.getDouble("x")));
        centerY=Math.max(my,Math.min(1-my,(float)line.getDouble("y")));
        upload(1,bmp);
    }
    private static void drawPuff(Canvas c,float w,float h,float px){
        c.save();c.translate(-4*px,-3*px);c.scale((w+8*px)/180,(h+9*px)/125);
        Path shape=new Path();
        shape.moveTo(89,4);shape.cubicTo(139,3,175,23,175,53);shape.cubicTo(175,77,158,92,141,101);
        shape.cubicTo(142,108,150,117,158,121);shape.cubicTo(141,124,125,116,115,106);
        shape.cubicTo(104,108,96,109,84,108);shape.cubicTo(40,108,5,88,5,54);
        shape.cubicTo(5,24,39,4,89,4);shape.close();
        Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setShadowLayer(3,0,2,0x40201632);
        p.setShader(new RadialGradient(70,32,120,new int[]{Color.WHITE,0xfffafafa,0xffe3e4e7,0xffacafb5},new float[]{0,.52f,.82f,1},Shader.TileMode.CLAMP));
        c.drawPath(shape,p);p.clearShadowLayer();
        p.setShader(new LinearGradient(0,0,w*.8f,125,Color.WHITE,0xffb9bbc1,Shader.TileMode.CLAMP));
        p.setStrokeWidth(1.3f);p.setStyle(Paint.Style.STROKE);c.drawPath(shape,p);c.restore();
    }
    private static void drawBox(Canvas c,float w,float h,String style,float px){
        int bg=0xfffffdf7,stroke=0xff302d29;
        float radius=25;
        switch(style){
            case "cream":bg=0xffffeea4;stroke=0xffa57d32;break;
            case "pink":bg=0xffffdee5;stroke=0xffa74965;radius=35;break;
            case "glass":bg=0xddf3f9ff;stroke=0xff5d748f;break;
            case "pixel":bg=0xff292b30;stroke=0xff141519;radius=2;break;
        }
        Path shape=new Path();
        shape.addRoundRect(new RectF(px,px,w-px,h-px),radius*px,radius*px,Path.Direction.CW);
        Path tail=new Path();float x=Math.min(34*px,w*.42f);
        tail.moveTo(x-12*px,h-5*px);tail.lineTo(x,h+10*px);tail.lineTo(x+13*px,h-5*px);tail.close();
        shape.op(tail,Path.Op.UNION);
        Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);p.setColor(bg);
        p.setShadowLayer(1.5f*px,0,4*px,0x45272130);c.drawPath(shape,p);
        p.clearShadowLayer();p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(px*2);
        p.setColor(stroke);p.setStrokeJoin(Paint.Join.ROUND);c.drawPath(shape,p);
    }
}
