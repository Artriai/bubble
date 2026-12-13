// moeru-ai/animalese-js supplies pronunciation, the two clocks, melody, and PCM rendering.
import { schedule, resolveVoice } from '@animalese/core'
import { analyze } from '@animalese/g2p'
import { renderSchedule } from '@animalese/dsp/render.ts'
import { decodeWav } from '@animalese/dsp/wav.ts'
import ja from 'nova-banks/ja-nova/manifest.json'
import ko from 'nova-banks/ko-nova/manifest.json'
import jaData from 'nova-banks/ja-nova/sprite.wav'
import koData from 'nova-banks/ko-nova/sprite.wav'

export const rate = 44100
export const presets = {
  normal:['普通',425,10], peppy:['元气',520,14], cranky:['暴躁',115,10], lazy:['悠闲',440,10],
  snooty:['高冷',470,12], jock:['运动派',220,13], smug:['自恋',330,11], sisterly:['大姐姐',300,12]
}
const banks = {ja:{manifest:ja,data:jaData},ko:{manifest:ko,data:koData}}
function sample(id) {
  const bank = banks[id.split('/')[0]]
  if (!bank) throw Error('Missing voice bank for '+id)
  if (!bank.pcm) bank.pcm=decodeWav(bank.data)
  const {offset,length}=bank.manifest.units[id]
  const {samples,sampleRate}=bank.pcm
  return {samples:samples.subarray(offset,offset+length),sampleRate,referenceHz:bank.manifest.referenceHz}
}
export function render(text, {voice='normal',hz=presets[voice][1],speed=presets[voice][2]}={}) {
  const tokens = analyze(text,{chinese:'kana'})
  const options = resolveVoice({preset:voice})
  options.baseHz=hz
  options.textRate=speed
  options.speed*=speed/presets[voice][2]
  const plan=schedule(tokens,options)
  const marks=[], units=[]
  for(const e of plan.events) {
    if(e.type==='mark') marks.push({time:e.time,end:tokens[e.token].end})
    if(e.type==='unit') units.push(e.unit)
  }
  const samples=renderSchedule(plan,sample,rate)
  return {marks,units,samples,duration:samples.length/rate}
}
