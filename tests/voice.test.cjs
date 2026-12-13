const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')
const src = fs.readFileSync(path.join(__dirname,'../app/src/main/assets/voice-engine.js'),'utf8')
const engine = vm.runInNewContext(src+'; TalkVoice',{atob,TextDecoder,console,performance})
const {render,rate,presets}=engine
const phrase='你好，今天也要开心呀！你好，今天也要开心呀？'
test('Nova maps Mandarin to kana, matching the reference sentence',()=>{
  const track=render(phrase)
  assert.equal(track.units.slice(0,9).join(' '),'ja/ni ja/ha ja/ji ja/ta ja/e ja/ya ja/ka ja/shi ja/ya')
  assert.ok(Math.abs(track.duration-2.78143)<.001)
  assert.equal(track.marks.at(-1).end,phrase.length)
})
test('eight distinct non-silent voices with finite, bounded PCM and timed captions',()=>{
  const unique=new Set()
  for(const voice of Object.keys(presets)){
    const {samples,duration,marks}=render(phrase,{voice})
    unique.add(require('node:crypto').createHash('sha256').update(samples).digest('hex'))
    assert.ok(samples.every(x=>Number.isFinite(x)&&Math.abs(x)<=1))
    assert.ok(samples.some(x=>Math.abs(x)>.04))
    assert.ok(duration>0 && marks.every((m,i)=>m.time<=duration&&(!i||m.time>=marks[i-1].time)))
  }
  assert.equal(unique.size,8)
})
test('offline mixed text, punctuation, pitch and speed boundaries',()=>{
  assert.ok(render('こんにちは Hello 안녕').units.some(k=>k.startsWith('ko/')))
  assert.equal(render('……？').units.length,0)
  for(const voice of Object.keys(presets)){
    const slow=render('你好，今天开心吗？',{voice,hz:100,speed:6})
    const fast=render('你好，今天开心吗？',{voice,hz:600,speed:24})
    assert.ok(slow.samples.length>fast.samples.length && fast.samples.length>rate/10)
  }
})
