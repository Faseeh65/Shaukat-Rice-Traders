import {gsap} from 'gsap'
import {ScrollTrigger} from 'gsap/ScrollTrigger'
import type { Studio } from './grain'

gsap.registerPlugin(ScrollTrigger)
export function mount(canvas:HTMLCanvasElement){
  const film=canvas.closest<HTMLElement>('.film')!
  const stage=canvas.parentElement!
  const slot=film.querySelector<HTMLElement>('.kernel')!
  const opening=film.querySelector<HTMLElement>('.opening')!
  const foot=film.querySelector<HTMLElement>('.film-foot')!
  const field=film.querySelector<HTMLElement>('.field')!
  const harvest=film.querySelector<HTMLElement>('.harvest')!
  const reel=film.querySelector<HTMLElement>('.reel span')!
  let studio:Studio|undefined,alive=true,progress=0,visible=true
  const intro=!sessionStorageSafe()
  function sessionStorageSafe(){
    try{
      const seen=sessionStorage.getItem('grain-opened')
      sessionStorage.setItem('grain-opened','1')
      return seen
    }catch{return true}
  }
  film.classList.add('running')
  if(intro && scrollY<8)film.classList.add('debut')
  const ctx=gsap.context(()=>{
    const travel=gsap.timeline({paused:true,defaults:{ease:'none'}})
    travel.to([opening,foot],{autoAlpha:0,yPercent:-12,duration:.145},.01)
      .fromTo(field,{clipPath:'ellipse(0% 0% at 50% 50%)'},{clipPath:'ellipse(82% 88% at 50% 50%)',duration:.21,ease:'power1.inOut'},.185)
      .fromTo('.field img',{scale:1.13},{scale:1,duration:.47},.18)
      .fromTo('.field .narration',{autoAlpha:0,xPercent:-5},{autoAlpha:1,xPercent:0,duration:.12},.31)
      .to('.field .narration',{autoAlpha:0,duration:.09},.5)
      .fromTo(harvest,{autoAlpha:0},{autoAlpha:1,duration:.14},.53)
      .fromTo('.harvest .narration',{autoAlpha:0,y:35},{autoAlpha:1,y:0,duration:.13},.61)
      .to('.reel i',{scaleX:1,duration:1},0)
    ScrollTrigger.create({trigger:film,start:'top top',end:'bottom bottom',animation:travel,scrub:true,
      onUpdate:self=>{
        progress=self.progress
        studio?.set(progress)
        reel.textContent=progress<.29?'01':progress<.62?'02':'03'
        opening.inert=foot.inert=progress>.17
      }})
  },film)
  const observer=new IntersectionObserver(entries=>{
    visible=entries[0].isIntersecting
    studio?.show(visible)
  })
  observer.observe(film)
  function lose(e:Event){e.preventDefault();film.classList.remove('gpu');studio?.dispose();studio=undefined}
  canvas.addEventListener('webglcontextlost',lose)
  // Request WebGL only after the poster is on screen. No polling or perpetual render loop.
  const idle=window.setTimeout(async()=>{
    if(!alive||!window.WebGL2RenderingContext)return
    const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'})
    if(!gl)return
    try{
      const {createStudio}=await import('./grain')
      if(!alive)return
      studio=createStudio(canvas,gl,slot,stage,intro)
      studio.show(visible)
      studio.set(progress)
      film.classList.add('gpu')
    }catch{film.classList.remove('gpu')}
  },350)
  const descend=film.querySelector<HTMLAnchorElement>('.descend')!
  function next(e:MouseEvent){
    e.preventDefault()
    window.scrollTo({top:scrollY+film.getBoundingClientRect().top+(film.offsetHeight-stage.offsetHeight)*.45,behavior:'smooth'})
  }
  descend.addEventListener('click',next)
  return ()=>{
    alive=false
    clearTimeout(idle)
    observer.disconnect()
    canvas.removeEventListener('webglcontextlost',lose)
    descend.removeEventListener('click',next)
    studio?.dispose()
    ctx.revert()
    film.classList.remove('running','gpu','debut')
    opening.inert=foot.inert=false
    reel.textContent='01'
  }
}

