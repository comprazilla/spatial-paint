import {chromium} from 'playwright-core'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const output=await mkdtemp(join(tmpdir(),'sora-glb-'))
console.log(output)
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
try{
 const page=await browser.newPage({viewport:{width:1100,height:860}})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
 await page.route("**/favicon.ico",route=>route.fulfill({status:204}))
 await page.goto('http://127.0.0.1:5194/experiments/sora-final/rails.json')
 const report=await page.evaluate(async()=>{
  const T=await import('/node_modules/three/build/three.module.js')
  const {GLTFLoader}=await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js')
  const {scene,animations}=await new GLTFLoader().loadAsync('./exports/sora.glb')
  const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
  renderer.setSize(1100,860)
  renderer.setClearColor(0x22222c)
  document.body.replaceChildren(renderer.domElement)
  document.body.style.margin='0'
  const camera=new T.OrthographicCamera(-1.19,1.19,.93,-.93,.01,30)
  const mixer=new T.AnimationMixer(scene)
  const walk=mixer.clipAction(animations[0])
  let face
  scene.traverse(o=>{if(o.morphTargetDictionary)face=o})
  window.draw=(a,time,zoom=1)=>{
   if(time>=0){walk.play();mixer.setTime(time)}
   camera.zoom=zoom
   const y=zoom>1?1.53:.84
   camera.position.set(4*Math.sin(a),y,4*Math.cos(a))
   camera.lookAt(0,y,0)
   camera.updateProjectionMatrix()
   renderer.render(scene,camera)
  }
  window.draw(0,-1)
  return [animations[0].name,face.skeleton.bones.length,Object.keys(face.morphTargetDictionary)]
 })
 assert.deepEqual(report,['Andar',16,['blink','mouth','smile','brow']])
 for(const [id,a,t,z] of [['front',0,-1,1],['face',.4,-1,3.8],['back',Math.PI,-1,1],['walk',1.05,.08,1]]){
  await page.evaluate(args=>window.draw(...args),[a,t,z])
  await page.screenshot({path:join(output,id+'.png'),clip:{x:142,y:0,width:816,height:860}})
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}
