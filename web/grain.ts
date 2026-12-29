import {
  WebGLRenderer, PerspectiveCamera, Scene, Mesh, SphereGeometry, ShaderMaterial,
  InstancedMesh, Object3D, Vector2, MathUtils, TextureLoader, SRGBColorSpace
} from 'three'

// A bent, tapered caryopsis with a shallow longitudinal crease and uneven milled ends.
function kernel(radial:number,rings:number){
  const shape=new SphereGeometry(1,radial,rings)
  const a=shape.attributes.position
  for(let i=0;i<a.count;i++){
    const t=a.getY(i),x=a.getX(i),z=a.getZ(i),f=Math.max(.00001,1-t*t)
    const width=Math.pow(f,-.14)*(.98-.065*t-.1*Math.pow(Math.abs(t),5))
    const ridge=1+.016*Math.sin(t*17+z*2)+.011*Math.sin(t*43+x*2)
    const crease=.1*Math.exp(-60*(x+.1*t)**2)*Math.max(z,0)
    a.setXYZ(i,.226*x*width*ridge+.042*(t*t-.4),t+.015*x*t,.168*(z-crease)*width*ridge+.025*t*t)
  }
  a.needsUpdate=true
  shape.computeVertexNormals()
  return shape
}
const vertexShader=`
varying vec3 P;
varying vec3 N;
varying vec3 E;
void main(){
  P=position;
  vec4 q=vec4(position,1.);
  vec3 n=normal;
  #ifdef USE_INSTANCING
    q=instanceMatrix*q;
    n=mat3(instanceMatrix)*n;
  #endif
  vec4 v=modelViewMatrix*q;
  E=-v.xyz;
  N=normalMatrix*n;
  gl_Position=projectionMatrix*v;
}`
const fragmentShader=`
uniform float aperture;
uniform sampler2D crop;
uniform vec2 frame;
varying vec3 P;
varying vec3 N;
varying vec3 E;
float rand(vec3 p){
  p=fract(p*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yxz+33.33);
  return fract((p.x+p.y)*p.z);
}
float noise(vec3 p){
  vec3 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(mix(rand(i),rand(i+vec3(1,0,0)),f.x),
    mix(rand(i+vec3(0,1,0)),rand(i+vec3(1,1,0)),f.x),f.y),
    mix(mix(rand(i+vec3(0,0,1)),rand(i+vec3(1,0,1)),f.x),
    mix(rand(i+vec3(0,1,1)),rand(i+vec3(1)),f.x),f.y),f.z);
}
void main(){
  vec3 n=normalize(N),e=normalize(E),light=normalize(vec3(-.68,.79,.44));
  float fleck=noise(P*140.);
  float fibre=noise(P*vec3(68.,6.,40.)+fleck*.8);
  float cloud=noise(P*vec3(14.,5.,17.));
  n=normalize(n+vec3(.12*(fibre-.5),.09*(fleck-.5),0.));
  float diffuse=max(dot(light,n)*.58+.48,0.);
  float thin=pow(1.-abs(dot(n,e)),2.);
  float wax=pow(max(dot(normalize(light+e),n),0.),13.);
  vec3 col=mix(vec3(.19,.127,.056),vec3(1.,.932,.75),diffuse);
  col+=vec3(.28,.257,.205)*wax+vec3(.5,.37,.21)*thin;
  col+=.18*(cloud-.39)+.095*(fibre-.5)+.06*(fleck-.5);
  col*=1.-.2*smoothstep(.8,1.,abs(P.y));
  #ifndef USE_INSTANCING
  if(aperture>0.){
    vec2 uv=gl_FragCoord.xy/frame;
    uv.y=(uv.y-.5)*.68+.5;
    vec3 field=texture2D(crop,uv).rgb;
    col=mix(col,field,aperture*smoothstep(.05,.65,abs(dot(n,e))));
  }
  #endif
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`

export type Studio=ReturnType<typeof createStudio>
export function createStudio(canvas:HTMLCanvasElement,gl:WebGL2RenderingContext,slot:HTMLElement,stage:HTMLElement,intro:boolean){
  const renderer=new WebGLRenderer({canvas,context:gl,alpha:true,antialias:true})
  renderer.setClearColor(0,0)
  const camera=new PerspectiveCamera(34,1,.1,50)
  camera.position.z=6
  const world=new Scene()
  const mobile=matchMedia('(max-width:760px)').matches
  let p=0,alive=true,visible=true,raf=0,start=performance.now(),x=0,y=0,tx=0,ty=0
  let diameter=0,baseline=0,w=1,h=1,aspect=1,hasImage=false
  const fullHeight=12*Math.tan(17*Math.PI/180)
  const crop=new TextureLoader().load('/static/field-compact.webp',()=>{hasImage=true;queue()})
  crop.colorSpace=SRGBColorSpace
  const uniforms={aperture:{value:0},frame:{value:new Vector2()},crop:{value:crop}}
  const material=new ShaderMaterial({uniforms,vertexShader,fragmentShader})
  const hero=new Mesh(kernel(mobile?28:44,mobile?52:80),material)
  world.add(hero)
  const count=mobile?80:180
  const stream=new InstancedMesh(kernel(9,13),material,count)
  stream.frustumCulled=false
  world.add(stream)
  let seed=481
  const random=()=>((seed=seed*16807%2147483647)/2147483647)
  const batch=Array.from({length:count},(_,i)=>{
    const offset=(random()+random()-1)
    return {offset,z:random()-.5,delay:i/count*.59,scale:.80+random()*.45,angle:random()*6.28,
      spin:(random()-.5)*13,layer:i/count*(1-Math.abs(offset)),end:(random()-.5)*.54}
  })
  const temp=new Object3D()
  // Sample a ballistic path with two damped rebounds. The same time gives the same pose in either direction.
  function pour(t:number){
    const wide=aspect>1
    batch.forEach((g,i)=>{
      const age=(t-g.delay)*2.1
      const active=age>=0
        const d=Math.max(0,age-.66)
      const bounce=d<.14?d*(.14-d)*9:d<.2?(d-.14)*(.2-d)*8:0
      const landing=(wide?-.28:-.394)+g.layer*.084
      const altitude=age<.66?(.61-landing)*(1-(age/.66)**2):bounce
      const r=(wide?.023:.017)*g.scale
      const settle=MathUtils.smoothstep(age,.595,.83)
      const u=(wide?.217:0)+g.offset*(wide?.19:.4)*(.36+.64*Math.min(1,age/.77))
      temp.position.set(u*fullHeight*aspect,(landing+altitude)*fullHeight,g.z*.73)
      temp.rotation.set(g.angle+Math.min(.8,age)*g.spin,g.angle*.15,
        (g.angle+g.spin*Math.min(age,.71))*(1-settle)+(Math.PI*.5+g.end)*settle)
      temp.scale.setScalar(active?r*fullHeight:0.000001)
      temp.updateMatrix()
      stream.setMatrixAt(i,temp.matrix)
    })
    stream.instanceMatrix.needsUpdate=true
  }
  function draw(now:number){
    raf=0
    if(!alive||!visible||document.hidden)return
    x+=(tx-x)*.13;y+=(ty-y)*.13
    const a=intro?MathUtils.smoothstep(now-start,0,1050):1
    const travel=MathUtils.smoothstep(p,.01,.32)
    hero.visible=p<.36
    stream.visible=p>.58
    if(hero.visible){
      const scale=diameter/2*(1+travel*2.75)
      hero.position.set(0,baseline*(1-travel),3.4*travel)
      hero.scale.setScalar(scale)
      hero.rotation.set(.12+y*.2,.25+x*.51+travel*2.3+(1-a)*.47,-.76-travel*.34+x*.067+(1-a)*.16)
      uniforms.aperture.value=hasImage?MathUtils.smoothstep(p,.085,.26):0
    }
    if(stream.visible)pour(MathUtils.clamp((p-.58)/.413,0,1))
    renderer.render(world,camera)
    if(hero.visible&&(a<1||Math.abs(tx-x)+Math.abs(ty-y)>.003))queue()
  }
  function queue(){
    if(!raf&&visible&&alive&&!document.hidden)raf=requestAnimationFrame(draw)
  }
  function size(){
    w=stage.clientWidth;h=stage.clientHeight
    if(!w||!h)return
    aspect=w/h
    renderer.setPixelRatio(Math.min(devicePixelRatio,mobile?1.25:1.55,Math.sqrt(2400000/(w*h))))
    renderer.setSize(w,h,false)
    renderer.getDrawingBufferSize(uniforms.frame.value)
    camera.aspect=aspect;camera.updateProjectionMatrix()
    const r=slot.getBoundingClientRect(),s=stage.getBoundingClientRect()
    diameter=r.width*fullHeight/h*1.06
    baseline=(.5-(r.top+r.height*.5-s.top)/h)*fullHeight
    queue()
  }
  const resize=new ResizeObserver(size)
  resize.observe(stage);resize.observe(slot)
  size()
  const follow=(ev:PointerEvent)=>{
    if(p>.2||!visible||ev.pointerType!=='mouse')return
    tx=ev.clientX/w*2-1;ty=ev.clientY/h*2-1;queue()
  }
  window.addEventListener('pointermove',follow,{passive:true})
  document.addEventListener('visibilitychange',queue)
  return {
    show(value:boolean){visible=value;queue()},
    set(value:number){p=value;queue()},
    dispose(){
      alive=false
      cancelAnimationFrame(raf)
      resize.disconnect()
      window.removeEventListener('pointermove',follow)
      document.removeEventListener('visibilitychange',queue)
      hero.geometry.dispose();stream.geometry.dispose();stream.dispose()
      crop.dispose();material.dispose();renderer.dispose()
    }
  }
}

