import * as T from 'three'

// Orthographic depth measured in world units. The ink responds only to
// local depth discontinuities, folds and foreshortening, with no light source.
export function contours(renderer,scene,camera){
 const target=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)})
 const quad=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,0,1)
 const uniforms={clay:{value:false},paint:{value:target.texture},depthMap:{value:target.depthTexture},texel:{value:new T.Vector2()},pixel:{value:1},span:{value:1},widthPx:{value:1}}
 const ink=new T.ShaderMaterial({uniforms,depthTest:false,depthWrite:false,
 vertexShader:`varying vec2 coord;
 void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
 fragmentShader:`varying vec2 coord;
 uniform bool clay;
 uniform sampler2D paint,depthMap;
 uniform vec2 texel;
 uniform float span,pixel,widthPx;
 float delta(vec2 p,float d){return (texture2D(depthMap,coord+p*texel).r-d)*span;}
 void main(){
  vec3 col=texture2D(paint,coord).rgb;
  float d=texture2D(depthMap,coord).r;
  if(d>=.9999)col=vec3(.1333,.1333,.17255);
  else{
   float r=max(3.,.0045/pixel);
   float l=delta(vec2(-r,0),d),h=delta(vec2(r,0),d);
   float b=delta(vec2(0,-r),d),t=delta(vec2(0,r),d);
   vec2 slope=vec2(h-l,t-b)/(2.*r*pixel);
   float turn=smoothstep(.48,2.4,length(slope));
   float ridge=clamp((l+h+b+t)/(.006+r*pixel),-1.,1.);
   vec3 tint=vec3(.84,.65,.61);
   if(clay){
    // Diagnostic only. Display the direction of the local depth gradient.
    vec3 N=normalize(vec3(-slope,1.));
    float relief=clamp(.71+.27*dot(N,normalize(vec3(-.42,.73,.49)))+.10*ridge,.25,1.);
    col=vec3(.93,.92,.91)*relief;
    tint=vec3(.70,.68,.66);
   }
   float edge=0.;
   for(int j=0;j<4;j++){
    vec2 off=j==0?vec2(1,0):j==1?vec2(-1,0):j==2?vec2(0,1):vec2(0,-1);
    float gap=delta(off*widthPx,d);
    edge=max(edge,smoothstep(.009,.025,gap));
   }
   float crease=smoothstep(.18,.95,-ridge);
   col*=mix(vec3(1.),tint,.22*turn+.12*crease);
   col=mix(col,vec3(1.,.95,.90),.065*max(ridge,0.));
   col=mix(col,col*vec3(.49,.35,.36),edge*.68);
  }
  gl_FragColor=vec4(col,1.);
 }`})
 quad.add(new T.Mesh(new T.PlaneGeometry(2,2),ink))
 return (clay=false)=>{
  uniforms.clay.value=clay
  const {width:w,height:h}=renderer.domElement
  target.setSize(w,h)
  uniforms.texel.value.set(1/w,1/h)
  uniforms.span.value=camera.far-camera.near
  uniforms.pixel.value=(camera.top-camera.bottom)/(h*camera.zoom)
  uniforms.widthPx.value=Math.max(1,renderer.getPixelRatio())
  renderer.setRenderTarget(target);renderer.render(scene,camera)
  renderer.setRenderTarget(null);renderer.render(quad,cam)
 }
}
