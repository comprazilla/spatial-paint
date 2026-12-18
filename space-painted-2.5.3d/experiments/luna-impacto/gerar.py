from pathlib import Path
import os,subprocess
os.chdir(Path(__file__).resolve().parent)
def read(path): return Path(path).read_text()
js=read('../luna/viewer.js')
def cut(a,b,s=''):
    global js
    js=js[:js.index(a)]+s+js[js.index(b,js.index(a)):]
cut('const rot=', 'async function run')
cut('   diameter[i]=','   for(let k=', '   diameter[i]=unit*bytes[o+14]/16\n')
js=js.replace('/14\n','/15\n').replace('const o=i*14','const o=i*15')
cut(" $('total').textContent",' const g=',read('mao.js'))
cut(' const controls=', ' const vertexShader='," for(const name of ['grip','blink','gaze','talk','smile','toes'])uniforms[name]={value:0}\n")
cut(' function animateControls',' function render()',"""
 const bag=criarSaco(T,scene)
 let rigid=false,depthNow=0
 """+read('golpe.js'))
cut("mode=select('tinta')","   cam.left=", "mode=0,split=false\n   const span=Math.max(2.1,1.7*h/w)\n")
cut("   uniforms.selected.value", "   cam.updateMatrixWorld",'''   visibility()
   bag.points.material.uniforms.scale.value=uniforms.scale.value
   depthNow=golpe(time)
''')
cut("   $('legenda')","     display.children","   {\n")
js=js[:js.index(" $('joint').replaceChildren")].replace('Math.min(Math.max(devicePixelRatio,1.5),2)','1')
js="import {criarSaco} from '../luna-impacto/saco.js'\n"+js+read('painel.js')+"\n if(location.hash==='#qa'){\n"+read('qa.js')+"\n}\n}\nrun().catch(console.error)"
bundle=subprocess.check_output(['../../node_modules/.bin/esbuild','--bundle','--minify','--loader:.glsl=text'],input=js.encode(),cwd='../luna').decode()
payload=read('../luna-leve/detalhe.html').split('<script id="data"',1)[1].split('</script>',1)[0]
Path('index.html').write_text(read('base.html')+'<!--'+read('../../node_modules/three/LICENSE')+'--><script id="data"'+payload+'</script><script>'+bundle+'</script>')
