// Bundle pinned upstream sources and audio as classic scripts for file:///android_asset/.
// Nothing in the app needs an HTTP server, a network permission or a TTS API key.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
const root = fileURLToPath(new URL('../', import.meta.url))
const work = resolve(root, '.voice'), src = resolve(work, 'animalese-js')
const revision = '3ccf98d85309b5f4453c2bf8922155e97d409e2d'
const assets = resolve(root,'app/src/main/assets')
mkdirSync(work,{recursive:true})
const run = (cmd,args,cwd=work)=>execFileSync(cmd,args,{cwd,stdio:'inherit'})
if (!existsSync(resolve(src,'.git'))) run('git',['init','-q',src])
const git = args => run('git', args, src)
if (!existsSync(resolve(src,'packages/core/src/voice.ts')) ||
    execFileSync('git',['rev-parse','HEAD'],{cwd:src,encoding:'utf8'}).trim() !== revision) {
  git(['fetch','--depth=1','https://github.com/moeru-ai/animalese-js.git',revision])
  git(['checkout','--detach',revision])
}
if (execFileSync('git',['status','--porcelain'],{cwd:src,encoding:'utf8'}).trim()) throw Error('Expected a clean upstream checkout')
const versions = { esbuild:'0.25.12', 'pinyin-pro':'3.29.4', 'es-hangul':'2.4.0', wanakana:'5.3.1' }
const packageFile=resolve(work,'package.json')
const deps=JSON.stringify({private:true,dependencies:versions})
if (!existsSync(packageFile)||readFileSync(packageFile,'utf8')!==deps||!existsSync(resolve(work,'node_modules/esbuild'))) {
  writeFileSync(packageFile,deps)
  run(process.platform==='win32'?'npm.cmd':'npm',['install','--no-audit','--no-fund','--ignore-scripts'])
}
const {build} = createRequire(packageFile)('esbuild')
const packages=resolve(src,'packages'), bank=resolve(src,'apps/playground/public/banks')
await build({
  entryPoints:[resolve(root,'tools/voice.js')], outfile:resolve(assets,'voice-engine.js'),
  bundle:true, format:'iife', globalName:'TalkVoice', target:['chrome80'], minify:true,
  loader:{'.wav':'binary'}, alias:{
    '@animalese/core':resolve(packages,'core/src/index.ts'),
    '@animalese/g2p':resolve(packages,'g2p/src/index.ts'),
    '@animalese/dsp':resolve(packages,'dsp/src'),
    'nova-banks':bank
  },
  // Keep the polyfills local to the bundle and leave WebView's prototypes unchanged.
  plugins:[{name:'webview',setup(ctx) {
    ctx.onLoad({filter:/\.ts$/}, ({path})=>({
      loader:'ts',contents:readFileSync(path,'utf8').replaceAll('.toSorted(','.slice().sort(').replaceAll('.at(-1)', '.slice(-1)[0]')
    }))
  }}]
})
const notices=['Animalese-js · https://github.com/moeru-ai/animalese-js · '+revision,
  'AI-generated audio · OpenAI gpt-4o-mini-tts · Nova · ja-nova and ko-nova', readFileSync(resolve(src,'LICENSE'),'utf8')]
for (const name of ['pinyin-pro','es-hangul','wanakana']) {
  const dir=resolve(work,'node_modules',name)
  const license=readdirSync(dir).find(n=>/^licen[cs]e(\..*)?$/i.test(n))
  if (!license) throw Error('Missing license: '+name)
  notices.push(name+' '+versions[name],readFileSync(resolve(dir,license),'utf8'))
}
writeFileSync(resolve(assets,'voice-notices.txt'),notices.join('\n\n'))
