import { bindQuantityButtons } from './quantity'
const root = document.documentElement
const menu = document.querySelector<HTMLDetailsElement>('.mobile-menu')!
const nav = document.querySelector<HTMLElement>('nav')!
const narrow = matchMedia('(max-width:960px)')
narrow.addEventListener('change', () => { menu.open = false })
menu.addEventListener('toggle', () => {
  if (menu.open) nav.querySelector('a')!.focus()
})
nav.addEventListener('click', () => { menu.open = false })
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menu.open) {
    menu.open = false
    menu.querySelector('summary')!.focus()
  }
})
root.classList.add('js')
const control = document.querySelector<HTMLButtonElement>('#reduce')
const system = matchMedia('(prefers-reduced-motion: reduce)')
let reduce = true
try {
  reduce = localStorage.getItem('reduce') === 'yes'
} catch {
  // Keep reduced motion enabled when browser storage is unavailable.
}
function applyPreference() {
  root.classList.toggle(
    'animate',
    !reduce &&
      !system.matches &&
      !(navigator as Navigator & { connection?: { saveData: boolean } }).connection?.saveData,
  )
  if (!root.classList.contains('animate')) settle()
  if (control) {
    control.hidden = false
    control.setAttribute('aria-pressed', String(reduce || system.matches))
    control.disabled = system.matches
    control.querySelector('span')!.textContent = system.matches ? 'Motion reduced by system' : 'Reduce motion · '+(reduce?'On':'Off')
  }
}
if (control)
  control.onclick = () => {
    reduce = !reduce
    try {
      localStorage.setItem('reduce', reduce ? 'yes' : 'no')
    } catch {
      // The toggle still applies to the current page without storage.
    }
    applyPreference()
  }
system.addEventListener('change', applyPreference)
applyPreference()
function settle() {
  document.getAnimations?.().forEach((animation) => {
    if (Number(animation.effect?.getComputedTiming().endTime) < Infinity) animation.finish()
  })

}
for (const name of ['pointerdown', 'keydown', 'scroll']) {
  document.addEventListener(name, settle, { once: true, passive: true })
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) settle()
})

bindQuantityButtons(document)
const zoom = document.querySelector<HTMLButtonElement>('.zoom')
if (zoom && window.HTMLDialogElement) {
  zoom.hidden = false
  zoom.onclick = () => document.querySelector('dialog')!.showModal()
}
function openOffer() {
  const offer = document.getElementById(location.hash.slice(1))
  if (offer instanceof HTMLDetailsElement && offer.matches('details.offer-editor')) offer.open = true
}
openOffer()
window.addEventListener('hashchange', openOffer)

const header=document.querySelector('header')!
function stick(){header.classList.toggle('scrolled',window.scrollY>36)}
stick()
window.addEventListener('scroll',stick,{passive:true})
const plates=document.querySelectorAll<HTMLElement>('[data-plate]')
const names=document.querySelectorAll<HTMLElement>('[data-choice]')
names.forEach((el,i)=>{
  function show(){
    plates.forEach((p,j)=>p.classList.toggle('selected',j===i))
    names.forEach((n,j)=>n.classList.toggle('selected',j===i))
  }
  el.onfocus=show
  el.onpointerenter=show
  if(i===0)show()
})
if(matchMedia('(hover:hover) and (pointer:fine)').matches){
  document.querySelectorAll<HTMLElement>('.actions .button, .bulk-section .button').forEach(el=>{
    el.onpointermove=e=>{
      if(!root.classList.contains('animate'))return
      const r=el.getBoundingClientRect()
      el.style.translate=((e.clientX-r.left-r.width*.5)*.055)+'px '+((e.clientY-r.top-r.height*.5)*.09)+'px'
    }
    el.onpointerleave=()=>{el.style.translate=''}
  })
}
if(location.hash==='#search')document.getElementById('search')?.focus()
const summary=menu.querySelector('summary')!
summary.setAttribute('aria-expanded',String(menu.open))
menu.addEventListener('toggle',()=>summary.setAttribute('aria-expanded',String(menu.open)))
