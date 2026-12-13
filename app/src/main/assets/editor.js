(() => {
  'use strict'
  const $ = id => document.getElementById(id)
  const stage=$('stage'), bubble=$('bubble'), text=$('dialogue'), track=$('track')
  const foot=$('foot'), note=foot.textContent, play=$('play'), preview=$('preview')
  if (!window.TalkVoice) {
    foot.textContent='声音引擎加载失败，请更新系统 WebView 后重新打开。'
    foot.classList.add('error')
    return
  }
  const {presets,rate}=TalkVoice
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n))
  const segmenter=typeof Intl.Segmenter==='function' ? new Intl.Segmenter('zh',{granularity:'grapheme'}) : null
  const chars=s=>segmenter ? Array.from(segmenter.segment(s),x=>x.segment) : Array.from(s)
  let lines=[],selected=0,deleted=null,audio=null,session=null,drag=null,photoId=0
  const current=()=>lines[selected]
  function defaults(voice='normal',content='',x=.5,y=.5,style='puff'){
    const [,hz,speed]=presets[voice]
    return {text:content,voice,hz,speed,x,y,style,font:18}
  }
  function message(value=note,error=false){
    foot.textContent=value
    foot.classList.toggle('error',error)
  }
  function save(){
    try {localStorage.setItem('bubbleLines',JSON.stringify({lines,selected}))}
    catch {message('本机空间不足，对话未能保存',true)}
  }
  function restore(){
    try{
      const saved=JSON.parse(localStorage.getItem('bubbleLines'))
      if(saved && Array.isArray(saved.lines) && saved.lines.length && saved.lines.every(l=>
        l&&Object.prototype.hasOwnProperty.call(presets,l.voice)&&typeof l.text==='string'&&
        [l.hz,l.speed,l.x,l.y,l.font].every(Number.isFinite)&&l.speed>=6&&l.speed<=24&&l.hz>=100&&l.hz<=600)){
        lines=saved.lines
        selected=Number.isInteger(saved.selected)?clamp(saved.selected,0,lines.length-1):0
      }else{
        const old=JSON.parse(localStorage.getItem('bubbleTalk'))
        if(old&&typeof old.text==='string'){
          const line=defaults(({cute:'normal',energetic:'peppy',grumpy:'cranky',shy:'lazy'})[old.voice]||'normal',old.text,old.bubbleX,old.bubbleY,old.style)
          line.font=Number(old.font)||18
          lines=[line]
        }
      }
      const photo=JSON.parse(localStorage.getItem('bubbleTalkPhoto'))
      if(photo && /^data:image\//.test(photo.data)) showPhoto(photo)
    }catch{}
    if(!lines.length) lines=[
      defaults('normal','你好，今天也要开心呀！',.42,.38),
      defaults('peppy','好呀，一起去晒太阳吧～',.42,.38)
    ]
  }
  function pages(line){
    const result=[]
    const width=Math.max(4,Math.floor((stage.clientWidth*.88-50)/line.font))
    const rows=clamp(Math.floor((stage.clientHeight-56)/(line.font*1.38)),1,3)
    const limit=Math.min(24,width*rows)
    for(const paragraph of line.text.split(/\r?\n/)){
      let buf='',units=0
      for(const ch of chars(paragraph.trim())){
        const weight=ch.codePointAt(0)<=127 ? .58 : 1
        if(units+weight>limit && buf){result.push(buf);buf='';units=0}
        buf+=ch;units+=weight
      }
      if(buf.trim()) result.push(buf)
    }
    return result
  }
  function position(line){
    const w=stage.clientWidth,h=stage.clientHeight
    if(!w||!h) return
    const mx=Math.min(.5,(bubble.offsetWidth/2+7)/w)
    const my=Math.min(.5,(bubble.offsetHeight/2+12)/h)
    stage.style.setProperty('--bubble-x',clamp(line.x,mx,1-mx)*100+'%')
    stage.style.setProperty('--bubble-y',clamp(line.y,my,1-my)*100+'%')
  }
  function paint(line,value){
    bubble.dataset.style=line.style
    stage.style.setProperty('--bubble-font',line.font+'px')
    bubble.textContent=value
    position(line)
  }
  function count(){
    $('count').textContent=text.value.length+' / 120'
    track.children[selected].lastChild.textContent=current().text.trim()||'待输入…'
  }
  function refresh(){
    const line=current()
    text.value=line.text
    $('number').textContent='第 '+(selected+1)+' 句'
    $('left').disabled=selected===0
    $('right').disabled=selected===lines.length-1
    $('delete').disabled=lines.length===1
    $('undo').hidden=!deleted
    track.textContent=''
    lines.forEach((l,i)=>{
      const b=document.createElement('button')
      const name=document.createElement('small'),caption=document.createElement('span')
      name.textContent=String(i+1).padStart(2,'0')+' · '+presets[l.voice][0]
      caption.textContent=l.text.trim()||'待输入…'
      b.append(name,caption)
      b.setAttribute('aria-pressed',String(i===selected))
      b.onclick=()=>{stop();selected=i;refresh()}
      track.append(b)
    })
    reveal(selected)
    for(const el of $('voices').children) el.setAttribute('aria-pressed',String(el.dataset.voice===line.voice))
    for(const el of $('styles').children) el.setAttribute('aria-pressed',String(el.dataset.style===line.style))
    $('pitch').value=line.hz
    $('speed').value=line.speed
    $('bubbleFont').value=line.font
    updateLabels()
    count()
    paint(line,pages(line)[0]||'说点什么…')
    save()
  }
  function reveal(i){
    const b=track.children[i]
    track.scrollLeft+=b.getBoundingClientRect().left-track.getBoundingClientRect().left-(track.clientWidth-b.offsetWidth)/2
  }
  function updateLabels(){
    $('pitchVal').textContent=current().hz+' Hz'
    $('speedVal').textContent=current().speed+' 字/秒'
    $('fontVal').textContent=current().font
  }
  $('add').onclick=()=>{
    stop()
    const {style,font,x,y}=lines[0]
    const added={...current(),text:'',style,font,x,y}
    lines.splice(++selected,0,added)
    refresh();text.focus()
  }
  function move(delta){
    stop()
    const next=selected+delta
    if(next<0||next>=lines.length)return
    const l=lines.splice(selected,1)[0]
    lines.splice(next,0,l)
    selected=next;refresh()
  }
  $('left').onclick=()=>move(-1)
  $('right').onclick=()=>move(1)
  $('delete').onclick=()=>{
    if(lines.length<2)return
    stop();deleted={index:selected,line:lines.splice(selected,1)[0]}
    selected=Math.min(selected,lines.length-1);refresh()
  }
  $('undo').onclick=()=>{
    if(!deleted)return
    stop();selected=Math.min(deleted.index,lines.length)
    lines.splice(selected,0,deleted.line);deleted=null;refresh()
  }
  text.oninput=()=>{
    stop()
    current().text=text.value
    count();paint(current(),pages(current())[0]||'说点什么…');save()
  }
  function setVoice(voice){
    stop()
    const [,hz,speed]=presets[voice]
    Object.assign(current(),{voice,hz,speed});refresh()
  }
  for(const [id,[label]] of Object.entries(presets)){
    const el=document.createElement('button')
    el.className='voice-btn';el.dataset.voice=id;el.textContent=label
    el.onclick=()=>setVoice(id)
    $('voices').append(el)
  }
  $('reset').onclick=()=>setVoice(current().voice)
  for(const [id,key] of [['pitch','hz'],['speed','speed'],['bubbleFont','font']]){
    $(id).oninput=()=>{
      stop();current()[key]=Number($(id).value);updateLabels()
      if(key==='font')paint(current(),pages(current())[0]||'说点什么…')
      save()
    }
  }
  for(const el of $('styles').children) el.onclick=()=>{stop();current().style=el.dataset.style;refresh()}

  function showPhoto(photo){
    const el=$('stagePhoto')
    stage.classList.toggle('has-photo',!!photo)
    el.hidden=!photo
    $('removePhoto').disabled=!photo
    $('photoNote').textContent=photo?'拖动气泡调整位置':'从相册选择一张照片'
    if(photo){
      stage.style.setProperty('--photo-ratio',String(clamp(photo.ratio,.58,2.35)))
      el.src=photo.data
    }else el.removeAttribute('src')
  }
  $('choosePhoto').onclick=()=>{stop();$('photoInput').click()}
  $('photoInput').onchange=async event=>{
    const file=event.target.files[0]
    event.target.value=''
    if(!file)return
    const token=++photoId,url=URL.createObjectURL(file)
    try{
      const image=new Image()
      await new Promise((ok,fail)=>{image.onload=ok;image.onerror=fail;image.src=url})
      if(token!==photoId)return
      const w=image.naturalWidth,h=image.naturalHeight
      const scale=Math.min(1,1440/Math.max(w,h)),c=document.createElement('canvas')
      c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale))
      const g=c.getContext('2d')
      g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(image,0,0,c.width,c.height)
      const photo={data:c.toDataURL('image/jpeg',.84),ratio:w/h}
      stop();showPhoto(photo);refresh()
      try{localStorage.setItem('bubbleTalkPhoto',JSON.stringify(photo))}
      catch{$('photoNote').textContent='仅本次显示照片'}
    }catch{$('photoNote').textContent='图片读取失败，请重试'}
    finally{URL.revokeObjectURL(url)}
  }
  $('removePhoto').onclick=()=>{
    stop();photoId++;showPhoto(null);refresh()
    try{localStorage.removeItem('bubbleTalkPhoto')}catch{}
  }
  bubble.onpointerdown=e=>{
    if(session||!e.isPrimary)return
    const b=bubble.getBoundingClientRect()
    drag={id:e.pointerId,dx:e.clientX-b.left-b.width/2,dy:e.clientY-b.top-b.height/2}
    bubble.setPointerCapture(e.pointerId);e.preventDefault()
  }
  bubble.onpointermove=e=>{
    if(!drag||e.pointerId!==drag.id||session)return
    const r=stage.getBoundingClientRect(),l=current()
    l.x=clamp((e.clientX-r.left-drag.dx)/r.width,0,1)
    l.y=clamp((e.clientY-r.top-drag.dy)/r.height,0,1)
    position(l);e.preventDefault()
  }
  bubble.onlostpointercapture=bubble.onpointerup=bubble.onpointercancel=e=>{
    if(drag&&e.pointerId===drag.id){drag=null;save()}
  }
  window.addEventListener('resize',()=>{if(!session)paint(current(),pages(current())[0]||'说点什么…')})

  function stop(done=false){
    if(!session)return
    const job=session
    session=null
    cancelAnimationFrame(job.frame);clearTimeout(job.next)
    if(job.src){
      job.src.onended=null
      const now=audio.currentTime
      job.gain.gain.setValueAtTime(1,now)
      job.gain.gain.linearRampToValueAtTime(0,now+.014)
      job.src.stop(now+.016)
      setTimeout(()=>job.gain.disconnect(),40)
    }
    for(const b of track.children)delete b.dataset.speaking
    stage.classList.remove('playing')
    bubble.style.opacity='1';bubble.style.transform=''
    $('progress').textContent=''
    $('status').textContent=done?'说完啦':'准备好啦'
    preview.textContent='试听本句';play.textContent='▶ 播放全部'
    reveal(selected);paint(current(),pages(current())[0]||'说点什么…')
  }
  function fail(job,error){
    if(session!==job)return
    console.error(error);stop()
    $('status').textContent='播放失败'
    message('无法播放，请检查系统 WebView 和媒体音量',true)
  }
  // Only one rendered page is live. Its final audio sample gates the next bubble.
  function speak(job){
    if(job!==session)return
    if(job.index===job.queue.length){stop(true);return}
    try{
      const {line,index,content}=job.queue[job.index++]
      const {samples,marks}=TalkVoice.render(content,line)
      const src=audio.createBufferSource(), gain=audio.createGain()
      src.buffer=audio.createBuffer(1,samples.length,rate)
      src.buffer.getChannelData(0).set(samples)
      src.connect(gain);gain.connect(audio.destination)
      const at=audio.currentTime+.085
      const label='第 '+(index+1)+' 句 · '+presets[line.voice][0]
      $('progress').textContent=label;$('status').textContent='正在说话'
      for(const b of track.children)delete b.dataset.speaking
      track.children[index].dataset.speaking='true';reveal(index)
      paint(line,'')
      bubble.style.opacity='1'
      let mark=0
      const motion=!matchMedia('(prefers-reduced-motion: reduce)').matches
      function tick(){
        if(session!==job||job.src!==src)return
        const time=audio.currentTime-at
        const last=mark
        while(mark<marks.length&&marks[mark].time<=time)mark++
        if(mark!==last)paint(line,content.slice(0,marks[mark-1].end))
        if(motion){
          const age=Math.max(0,time+.085)
          const pop=1-.24*Math.exp(-age*24)*Math.cos(age*27)
          const pulse=mark ? .03*Math.exp(-25*(time-marks[mark-1].time)):0
          bubble.style.transform='translate(-50%,-50%) scale('+(pop+pulse)+')'
        }
        job.frame=requestAnimationFrame(tick)
      }
      src.onended=()=>{
        src.disconnect();gain.disconnect()
        if(session!==job)return
        job.src=null;cancelAnimationFrame(job.frame)
        paint(line,content);bubble.style.transform=''
        job.next=setTimeout(()=>{
          if(session!==job)return
          if(job.index===job.queue.length){stop(true);return}
          bubble.style.opacity='0'
          job.next=setTimeout(()=>speak(job),105)
        },job.index===job.queue.length?580:350)
      }
      src.start(at)
      job.src=src;job.gain=gain;tick()
    }catch(error){fail(job,error)}
  }
  function sequence(single){
    const queue=[]
    lines.forEach((line,index)=>{
      if(single&&selected!==index)return
      for(const content of pages(line))queue.push({line,index,content})
    })
    return queue
  }
  async function start(single){
    if(session){const same=session.single===single;stop();if(same)return}
    const queue=sequence(single)
    if(!queue.length){$('status').textContent='先输入一句台词';text.focus();return}
    const job=session={single,queue,index:0}
    stage.classList.add('playing')
    if(single)preview.textContent='停止试听';else play.textContent='■ 停止播放'
    message()
    try{
      if(!audio||audio.state==='closed')audio=new (window.AudioContext||window.webkitAudioContext)()
      await audio.resume()
      if(audio.state!=='running')throw Error('Audio unavailable')
      speak(job)
    }catch(error){fail(job,error)}
  }
  play.onclick=()=>start(false)
  preview.onclick=()=>start(true)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
  window.addEventListener('pagehide',()=>stop())
  // Use identical pagination and voice timings for playback and offline encoding.
  let exporting=false
  function exportStatus(title,description,percent){
    $('exportBox').hidden=false
    $('exportTitle').textContent=title
    $('exportNote').textContent=description
    $('exportBar').hidden=!exporting
    $('exportBar').value=percent
    $('exportCancel').textContent=exporting?'取消导出':'完成'
    document.querySelector('main').inert=true
  }
  function closeExport(){
    $('exportBox').hidden=true
    document.querySelector('main').inert=false
  }
  window.movieStatus=(kind,detail,percent)=>{
    if(!exporting)return
    if(kind==='progress')exportStatus('正在导出视频',detail,percent)
    else{
      exporting=false
      if(kind==='cancel')closeExport()
      else exportStatus(kind==='ok'?'视频已保存':'导出失败',detail,percent)
    }
  }
  function pcm64(samples){
    const pcm=new Int16Array(samples.length)
    for(let i=0;i<samples.length;i++)pcm[i]=Math.round(clamp(samples[i],-1,1)*32767)
    const bytes=new Uint8Array(pcm.buffer)
    let str=''
    for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192))
    return btoa(str)
  }
  $('exportCancel').onclick=()=>{
    if(!exporting){closeExport();return}
    window.BubbleMovie.cancel()
    $('exportNote').textContent='正在取消…'
  }
  $('export').onclick=async()=>{
    if(exporting)return
    stop();text.blur()
    const movie=window.BubbleMovie
    if(!movie){exportStatus('请在安卓 App 内导出','当前网页仅支持预览。',0);return}
    const queue=sequence(false)
    if(!queue.length){exportStatus('没有可导出的台词','先给气泡输入文字。',0);return}
    exporting=true
    exportStatus('正在准备视频','正在生成离线配音…',0)
    const photo=$('stagePhoto')
    try{
      const error=movie.begin(stage.clientWidth,stage.clientHeight,
        photo.hidden?'':photo.src.split(',')[1],matchMedia('(prefers-reduced-motion: reduce)').matches)
      if(error)throw Error(error)
      for(let i=0;i<queue.length;i++){
        await new Promise(resolve=>setTimeout(resolve,8))
        if(!exporting)return
        const {content,line}=queue[i]
        const {samples,marks}=TalkVoice.render(content,line)
        const status=movie.page(JSON.stringify({content,line,marks}),pcm64(samples))
        if(status)throw Error(status)
        exportStatus('正在准备视频','正在生成第 '+(i+1)+' / '+queue.length+' 段配音',Math.round(12*(i+1)/queue.length))
      }
      movie.finish()
    }catch(error){
      movie.cancel()
      if(exporting)window.movieStatus('error',error.message||'无法生成音频',0)
    }
  }
  restore();refresh()
})()
