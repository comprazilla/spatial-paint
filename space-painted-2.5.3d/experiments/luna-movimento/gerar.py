"""Monta o estudo portátil sem alterar o gerador ou o visualizador da Luna."""
from pathlib import Path
import subprocess,os,json
os.chdir(Path(__file__).resolve().parent)
src=Path('../luna')
walk=json.loads(Path('walk.json').read_text())
assert walk['fps']==30 and all(len(f)==17 for f in walk['frames'])
js=(src/'viewer.js').read_text()
def edit(old,new):
    global js
    assert js.count(old)==1,old
    js=js.replace(old,new)
start=js.index('   diameter[i]=')
js=js[:start]+'   diameter[i]=unit*bytes[o+14]/16\n'+js[js.index('   for(let k=',start):]
edit('buffer.byteLength/14','buffer.byteLength/15')
edit('const o=i*14','const o=i*15')
edit('Math.min(Math.max(devicePixelRatio,1.5),2)','Math.min(devicePixelRatio,1)')
edit('const soles=[]','''const soles=[]
const clip='''+json.dumps(walk,separators=(',',':'))+'''
const frames=clip.frames.map(row=>row.map(q=>new T.Quaternion(...q).normalize()))
const tmpQ=new T.Quaternion()
const period=frames.length*1000/clip.fps
const shift=new T.Matrix4()
''')
edit('   m.makeRotationFromEuler(rot[i]).setPosition(p).multiply(new T.Matrix4().makeTranslation(-p.x,-p.y,-p.z))','''   if(mode===7){
     const u=t*frames.length,k=Math.floor(u)
     tmpQ.slerpQuaternions(frames[k%frames.length][i],frames[(k+1)%frames.length][i],u-k)
     m.makeRotationFromQuaternion(tmpQ)
   }else m.makeRotationFromEuler(rot[i])
   m.setPosition(p).multiply(shift.makeTranslation(-p.x,-p.y,-p.z))''')
edit(' if(mode===1){\n   let floor',' if(mode===1||mode===7){\n   let floor')
edit('if(xyz[3*i+1]<.0001)soles','if(xyz[3*i+1]<.03 && tags[i]===100)soles')
edit(' function tick(now){',''' let deadline=0,raf
 function tick(now){''')
edit('   if(!playing)return','''   if(!playing)return
   if($('limit').checked){
     if(now+.5<deadline){raf=requestAnimationFrame(tick);return}
     deadline=Math.max(deadline+1000/30,now+1000/60)
   }else deadline=0''')
edit('render();requestAnimationFrame(tick)','render();raf=requestAnimationFrame(tick)')
edit('if(on){last=performance.now();requestAnimationFrame(tick)}','''cancelAnimationFrame(raf)
   if(on){deadline=0;last=performance.now();raf=requestAnimationFrame(tick)}''')
edit('(now-last)/2900',"Math.max(0,now-last)*Number($('speed').value)/(select('acao')===7?period:2900)")
edit("if(select('acao')>=4)","if(select('acao')>=4&&select('acao')<=6)")
edit(' resize();look()',""" resize();look(30)
 if(location.hash==='#qa'){
 """+Path('export.js').read_text()+"""
 }else play(true)""")
bundle=subprocess.check_output(['../../node_modules/.bin/esbuild','--bundle','--minify','--loader:.glsl=text'],input=js.encode(),cwd=src).decode()
base=(src/'base.html').read_text().replace('Pintura espacial / Rig 3D','Movimento / BVH · 30 fps').replace('Marcha no lugar','Marcha procedural')
base=base.replace('</select>','''<option selected>Caminhada · captura BVH</option></select>
<label>Velocidade<select id="speed" style="width:55%"><option value=".25">¼×</option><option value=".5">½×</option><option value="1" selected>1×</option><option value="1.5">1,5×</option></select></label>
<label><input type="checkbox" style="width:auto" id="limit" checked> Economizar · até 30 fps</label>''',1)
base=base.replace('<h2>Enquadramento','''<p>Movimento adaptado de <a href="https://github.com/BandaiNamcoResearchInc/Bandai-Namco-Research-Motiondataset">Bandai Namco Research Inc.</a> · Dataset 1, walk_normal_001 · <a href="https://creativecommons.org/licenses/by-nc/4.0/">CC BY-NC 4.0</a></p><h2>Enquadramento''')
payload=Path('../luna-leve/detalhe.html').read_text().split('<script id="data"',1)[1].split('</script>',1)[0]
Path('index.html').write_text(base+'<!--'+Path('../../node_modules/three/LICENSE').read_text()+'--><script id="data"'+payload+'</script><script>'+bundle+'</script>')
