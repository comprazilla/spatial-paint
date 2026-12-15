import {setupForm} from './form.js'
import {pigmentMesh} from '../maya-identidade/pigment-mesh.js'
import {mount} from '../maya-identidade/studio.js'
import {prepare,arm,unit} from '../sora-manequim/body.js'
import {modelFace} from '../sora-manequim/face.js'

async function load(path) {
  const response = await fetch(path, {cache:'no-store'})
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) {
    throw Error('Arquivo indisponível — ' + path)
  }
  return path.endsWith('.json') ? response.json() : response.arrayBuffer()
}

function showProfiles(catalog, id) {
  const panel = document.querySelector('#profiles')
  const select = panel.querySelector('select')
  for (const entry of catalog) select.add(new Option(entry.name, entry.id))
  select.value = id
  select.onchange = () => {
    const url = new URL(location.href)
    url.searchParams.set('id', select.value)
    location.assign(url)
  }
  panel.hidden = false
  return panel
}

// The V1 feature model samples the unscaled cranium and carves its cavities.
// Scale both layers only after that registration, in the same local frame.
function createFeatures(detail, groups, eyePigment, width, depth) {
  const face = modelFace(detail.rest, groups, unit, eyePigment)
  function scaleHead(points) {
    for (let i=0; i<points.length; i+=3) {
      points[i] *= width
      points[i+2] *= depth
    }
  }
  for (const [tag,a,b] of groups) {
    if (tag==='head' || tag==='ear') scaleHead(detail.rest.subarray(3*a,3*b))
  }
  const xyz = face.xyz.slice()
  const mesh = pigmentMesh(xyz, face.rgb, face.indices)
  const position = mesh.geometry.attributes.position
  let previous = []
  return {
    mesh, xyz, colors:face.rgb, pieces:face.parts, dynamic:true,
    invalidate() { previous = [] },
    update({blink,gaze,brow,open,smile}, head) {
      const params = [blink,gaze,brow,open,smile]
      if (params.some((v,i)=>v!==previous[i])) {
        face.update({blink,gaze,brow,mouth:open,smile})
        scaleHead(face.xyz)
        previous = params
      }
      xyz.set(face.xyz)
      position.applyMatrix4(head)
      position.needsUpdate = true
    }
  }
}

async function start() {
  const catalog = await load('./catalog.json')
  if (!catalog.length) throw Error('Gere uma personagem para iniciar o catálogo.')
  const params = new URLSearchParams(location.search)
  const id = params.get('id') ?? catalog.find(entry => entry.id==='sora')?.id ?? catalog[0].id
  const panel = showProfiles(catalog,id)
  if (!catalog.some(entry=>entry.id===id) || !/^[a-zA-Z0-9_-]+$/.test(id)) {
    throw Error('Escolha uma personagem do catálogo.')
  }
  const folder = './personagens/'+id+'/'
  const [profile, groups, pigment, iris] = await Promise.all(
    ['profile.json','groups.json','pigment.bin','iris.bin'].map(file=>load(folder+file))
  )
  const width = profile.scales.width.head
  const depth = profile.scales.depth.head
  if (profile.id!==id || ![width,depth].every(n=>Number.isFinite(n) && n>0)) {
    throw Error('Confira a identificação e as medidas da cabeça em profile.json.')
  }
  const detail = prepare(new DataView(pigment), groups)
  const features = createFeatures(detail, groups, new Uint8Array(iris), width, depth)
  // The shared panel interpolates its title as HTML. Set the display name via textContent.
  mount({
    name:id, study:'Gerador · V1', unit, arm, features, detail,
    scale:1.68, whole:true, brows:true, floor:753,
    mark:(x,y,z)=>(Math.abs(x/width-21)+Math.abs(y-128)<3.4 && z/depth>23)
      || (Math.abs(y-332)<3.5 && x>90)
  })
  document.querySelector('header h1').textContent = profile.name
  document.title = profile.name + ' · Gerador V1'
  panel.querySelector('a').href = folder+'profile.json'
  if (profile.warnings?.length) {
    panel.querySelector('details').hidden = false
    panel.querySelector('summary').textContent = 'Revisar ('+profile.warnings.length+')'
    for (const warning of profile.warnings) {
      const item = document.createElement('li')
      item.textContent = warning
      panel.querySelector('ul').append(item)
    }
  }
  document.querySelector('aside').prepend(panel)
  if(typeof __GERADOR_LOCAL__ !== "undefined" && __GERADOR_LOCAL__) setupForm(profile)
  document.querySelector('#status').remove()
}

start().catch(error=>{
  document.querySelector('#status').textContent = error.message
  console.error(error)
})
