import {pigmentMesh} from '../maya-identidade/pigment-mesh.js'
import {unit} from '../sora-manequim/body.js'
import {modelFace} from '../sora-manequim/face.js'

export function createFeatures(detail, groups, eyePigment, width, depth) {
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
        for(let i=0;i<face.rgb.length;i+=3){
          const skin=Math.min(1,Math.max(0,(face.rgb[i]-face.rgb[i+2]-14)/24))
          face.rgb[i+1]=Math.max(0,face.rgb[i+1]-12*skin)
          face.rgb[i+2]=Math.max(0,face.rgb[i+2]-16*skin)
        }
        for(const part of face.parts){
          if(part.name!=='sobrancelha')continue
          for(let i=part.start;i<part.start+(part.n+1)*(part.m+1);i++){
            const v=((i-part.start)%(part.m+1))/part.m
            face.xyz[3*i+1]-=unit*(v-.5)*1.66
            face.xyz[3*i+2]+=unit*.85
            face.rgb.set([109,48,28],3*i)
          }
        }
        scaleHead(face.xyz)
        previous = params
      }
      xyz.set(face.xyz)
      position.applyMatrix4(head)
      position.needsUpdate = true
    }
  }
}

