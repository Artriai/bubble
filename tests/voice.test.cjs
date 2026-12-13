const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../app/src/main/assets/index.html'), 'utf8');
const [engine, ui] = Array.from(html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g), m => m[1]);
const {timeline, voices, rate, render} = vm.runInNewContext(engine+';TalkVoice', {Math});
const plan = (s,p=voices.cute,speed=1,pitch=0) => timeline([Array.from(s)],p,speed,pitch);
function samples(event,p) {
  const data = new Float32Array(Math.ceil(event.d*rate));
  render(event,p,data);
  return data;
}

test('Every voice renders bounded, non-silent PCM with clean endpoints at slider limits', () => {
  for (const p of Object.values(voices)) {
    for (const speed of [.5,1,1.6]) for (const pitch of [-6,0,6]) {
      const tl=plan('你好，今天也要开心呀！😺A字好～',p,speed,pitch);
      const mix = new Float32Array(Math.ceil(tl.end*rate));
      for (const e of tl.events) {
        const data=samples(e,p);
        assert.ok(data.some(x=>Math.abs(x)>.1));
        assert.ok(Math.abs(data[0])+Math.abs(data.at(-1))<1e-6);
        const at=Math.round(e.t*rate);
        for(let i=0;i<data.length;i++) mix[at+i]+=data[i];
      }
      assert.ok(mix.every(x=>Number.isFinite(x)&&Math.abs(x)<1));
    }
  }
});

test('Mouth gestures are stable and the output changes with vowels at fixed pitch', () => {
  const [a,b,c]=plan('你呀你').events;
  assert.equal(a.pair,c.pair);
  assert.notEqual(a.pair,b.pair);
  const pcm=samples(a,voices.cute);
  assert.deepEqual(pcm,samples(a,voices.cute));
  assert.notDeepEqual(pcm,samples({...a,pair:b.pair},voices.cute));
});

test('Punctuation, rhythm, pitch and speed affect distinct parts of the timeline', () => {
  const normal=plan('好呀！'), question=plan('好呀？');
  assert.ok(question.events[1].glide>0 && normal.events[1].glide<0);
  assert.ok(plan('好呀～').events[1].d>normal.events[1].d);
  assert.ok(normal.events[0].link!==0);
  assert.equal(plan('好，呀').events[0].link,0);
  assert.equal(plan('……！？').events.length,0);
  const higher=plan('好呀！',voices.cute,1,6);
  assert.ok(Math.abs(higher.events[0].f/normal.events[0].f-Math.SQRT2)<1e-6);
  assert.equal(higher.end,normal.end);
  assert.ok(plan('好呀！',voices.cute,1.6).end<normal.end);
  const pages=timeline([['好','！'],['你','好']],voices.cute,1,0);
  assert.equal(pages.frames.length,4);
  assert.equal(pages.frames[2].t,pages.events[1].t);
  assert.ok(pages.frames[2].t-pages.frames[1].t>.5);
  const repeat=plan('哈哈哈哈').events;
  assert.notEqual(repeat[0].level,repeat[1].level);
  assert.notEqual(repeat[0].d,repeat[1].d);
});

// Drive the shipped UI against a fake audio clock. No browser or network required.
test('Long playback schedules in batches, cancels on stop and restarts in sync', async () => {
  const els={}, starts=[], timers=new Map(), frames=new Map();
  let serial=0, clock;
  function schedule(list,cb) { list.set(++serial,cb);return serial }
  const element=id=>els[id]??={
    children:[],style:{setProperty(){}},dataset:{},classList:{add(){},remove(){}},
    value:id==='speed'?'1':'0',addEventListener(name,cb){this[name]=cb}
  };
  class AudioContext {
    constructor(){clock=this;this.state='running';this.currentTime=0}
    resume(){}
    createGain(){return {connect(){},disconnect(){},gain:{setValueAtTime(){},linearRampToValueAtTime(){}}}}
    createBuffer(ch,n,sr){assert.equal(sr,rate);return {getChannelData:()=>new Float32Array(n)}}
    createBufferSource(){return {connect(){},disconnect(){},start(t){this.t=t;starts.push(this)},stop(){this.stopped=true}}}
  }
  const document={getElementById:element,addEventListener(name,cb){this[name]=cb}};
  vm.runInNewContext(engine+'\n'+ui,{
    document,window:{AudioContext,addEventListener(){}},Math,console,
    matchMedia:()=>({matches:false}),requestAnimationFrame:cb=>schedule(frames,cb),
    cancelAnimationFrame:id=>frames.delete(id),setTimeout:cb=>schedule(timers,cb),clearTimeout:id=>timers.delete(id)
  });
  function tick(t) {
    clock.currentTime=t;
    for (const list of [timers,frames]) for (const [id,cb] of [...list]) {list.delete(id);cb()}
  }
  els.dialogue.value='你好'.repeat(60);
  await els.play.click();
  assert.ok(starts.length>0&&starts.length<10);
  tick(starts[0].t+.01);
  assert.equal(els.bubble.textContent,'你');
  await els.play.click();
  const count=starts.length;
  tick(1);
  assert.ok(starts.every(n=>n.stopped));
  assert.equal(starts.length,count);
  await els.play.click();
  for(let k=1;k<400;k++) tick(1+k*.06);
  assert.equal(starts.length,count+120);
  assert.equal(els.status.textContent,'说完啦');
  assert.equal(els.bubble.textContent,'你好'.repeat(12));
  await els.play.click();
  document.hidden=true;
  document.visibilitychange();
  assert.equal(els.status.textContent,'准备好啦');
});
