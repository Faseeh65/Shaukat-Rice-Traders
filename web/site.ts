export {}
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
const control = document.querySelector<HTMLButtonElement>('#reduce')!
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
    control.querySelector('span')!.textContent = system.matches ? 'Motion reduced by system' : 'Reduce motion'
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
  document.querySelector('.glass.active')?.classList.remove('active')
}
for (const name of ['pointerdown', 'keydown', 'scroll']) {
  document.addEventListener(name, settle, { once: true, passive: true })
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) settle()
})

const hero = document.querySelector<HTMLElement>('.hero')
if (hero) {
  const scene = hero.querySelector('.landscape')!
  const copy = hero.querySelector('.hero-copy')!
  const fields = ['#chapter', 'h1 span', 'h1 em', 'p', '.button span'].map((key) => copy.querySelector(key)!)
  const slides = [
    ['impression', ...fields.map((el) => el.textContent ?? ''), '/shop'],
    [
      'biryani',
      'The rice guide',
      'Made for',
      'biryani.',
      'Find long grains for fragrant layers of rice, spices and slow-cooked meat.',
      'Find your rice',
      '/shop?dish=Biryani',
    ],
    [
      'rice',
      'Wholesale enquiries',
      'From kitchen',
      'to catering.',
      'Choose your pack and plan a larger order. One price for households and businesses.',
      'Buy in bulk',
      '/wholesale',
    ],
  ]
  let current = 0
  let sequence = 0
  const controls = hero.querySelector<HTMLElement>('.slider-controls')!
  controls.hidden = false
  function move(step: number) {
    current = (current + step + slides.length) % slides.length
    const index = current,
      id = ++sequence
    const data = slides[index]
    const photo = new Image()
    photo.alt = ''
    photo.onload = photo.onerror = () => {
      if (id !== sequence) return
      const old = scene.querySelectorAll(':scope > picture, :scope > img')
      if (photo.naturalWidth) {
        photo.className = 'enter'
        scene.append(photo)
      }
      hero!.dataset.scene = data[0]
      const cleanup = () => old.forEach((el) => el.remove())
      if (photo.naturalWidth && root.classList.contains('animate') && !document.hidden) {
        photo.addEventListener('animationend', cleanup, { once: true })
        photo.addEventListener('animationcancel', cleanup, { once: true })
        setTimeout(cleanup, 950)
      } else cleanup()
      fields.forEach((el, i) => {
        el.textContent = data[i + 1]
      })
      copy.querySelector('a')!.href = data[6]
      if (root.classList.contains('animate') && !document.hidden)
        copy.animate(
          [
            { transform: 'translateY(13px)', opacity: 0.55 },
            { transform: 'none', opacity: 1 },
          ],
          { duration: 420, easing: 'ease-out' },
        )
      hero!.querySelector('.counter')!.textContent = '0' + (index + 1)
      hero!.querySelector<HTMLElement>('.track i')!.style.transform = 'translateX(' + 100 * index + '%)'
    }
    const compact = matchMedia('(max-width:740px)').matches
    const asset =
      index === 0
        ? compact
          ? 'impression-580'
          : 'impression-1024'
        : index === 1 && compact
          ? 'biryani-compact'
          : data[0]
    photo.src = '/static/' + asset + '.webp'
  }
  controls.querySelectorAll('button').forEach((b) => (b.onclick = () => move(Number(b.dataset.step))))
  let start: Touch | undefined
  hero.addEventListener(
    'touchstart',
    (e) => {
      start = e.touches[0]
    },
    { passive: true },
  )
  hero.addEventListener(
    'touchend',
    (e) => {
      if (!start) return
      const end = e.changedTouches[0],
        dx = end.clientX - start.clientX
      if (Math.abs(dx) > 65 && Math.abs(dx) > 2 * Math.abs(end.clientY - start.clientY)) move(dx < 0 ? 1 : -1)
    },
    { passive: true },
  )
}
if ('IntersectionObserver' in window && root.classList.contains('animate')) {
  const observer = new IntersectionObserver(
    (entries) => {
      entries
        .filter((e) => e.isIntersecting)
        .forEach((e) => {
          e.target.classList.add('arrived')
          observer.unobserve(e.target)
        })
    },
    { threshold: 0.06 },
  )
  // Product links reached directly stay in their final state, even during late hydration.
  if (hero && !window.scrollY && !location.hash) {
    document.querySelectorAll('.product').forEach((el) => observer.observe(el))
  }
  window.addEventListener('pagehide', () => observer.disconnect(), { once: true })
}
document.querySelectorAll<HTMLButtonElement>('[data-qty]').forEach((button) => {
  button.hidden = false
  const input = button.parentElement!.querySelector('input')!
  button.onclick = () => (Number(button.dataset.qty) > 0 ? input.stepUp() : input.stepDown())
})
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
