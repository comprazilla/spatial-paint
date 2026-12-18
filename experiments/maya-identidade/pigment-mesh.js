import * as T from 'three'

export function pigmentMesh(xyz,colors,triangles){
 const geometry=new T.BufferGeometry()
 geometry.setIndex(triangles)
 geometry.setAttribute('position',new T.BufferAttribute(xyz,3))
 geometry.setAttribute('pigment',new T.BufferAttribute(colors,3,true))
 const material=new T.ShaderMaterial({side:T.DoubleSide,
  vertexShader:`attribute vec3 pigment;varying vec3 ink;void main(){ink=pigment;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 ink;void main(){gl_FragColor=vec4(ink,1.);}`})
 const mesh=new T.Mesh(geometry,material)
 mesh.frustumCulled=false
 return mesh
}
