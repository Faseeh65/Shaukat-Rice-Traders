// Client enhancement for the server-rendered Next.js collection.
export {}
const dialog = document.querySelector<HTMLDialogElement>('.drawer')!
const body = dialog.querySelector<HTMLElement>('[data-body]')!
const status = dialog.querySelector<HTMLElement>('.feedback')!
const heading = dialog.querySelector<HTMLElement>('h2')!
const chooser = document.querySelector<HTMLElement>('#chooser')!
const count = document.querySelector<HTMLElement>('.bag b')!
let pending: AbortController | undefined
let saving = false

function open(title: string) {
  heading.textContent = title
  if (!dialog.open) dialog.showModal()
  heading.focus({ preventScroll: true })
  dialog.scrollTop = 0
}
function find() {
  pending?.abort()
  status.textContent = ''
  body.replaceChildren(...Array.from(chooser.children, (child) => child.cloneNode(true)))
  open('Find my rice')
}
function link(text: string, url: string, action = '', style = '') {
  const a = document.createElement('a')
  a.href = url
  a.textContent = text
  if (action) a.setAttribute('data-' + action, '')
  a.className = style
  return a
}

async function load(url: string, mode: 'matches' | 'pack' | 'bag', form?: HTMLFormElement) {
  if (saving) return
  pending?.abort()
  const ticket = (pending = new AbortController())
  const target = new URL(url, location.href)
  if (target.origin !== location.origin) return
  const writing = !!form
  saving = writing
  const payload = form ? new FormData(form) : undefined
  status.textContent = writing ? 'Updating cart…' : 'Loading…'
  open(mode === 'matches' ? 'Rice for your dish' : mode === 'pack' ? 'Choose your pack' : 'Your cart')
  body.replaceChildren()
  try {
    const result = await fetch(target, {
      method: writing ? 'POST' : 'GET',
      body: payload,
      signal: AbortSignal.any([ticket.signal, AbortSignal.timeout(12000)]),
      cache: 'no-store',
    })
    const source = new DOMParser().parseFromString(await result.text(), 'text/html')
    if (ticket.signal.aborted) return
    if (!result.ok) {
      if (writing && result.status === 409) {
        status.textContent = source.querySelector('main h1')?.textContent || 'Check your cart.'
        body.replaceChildren(link('Check cart', '/cart', '', 'button'))
        return
      }
      throw Error()
    }
    status.textContent = ''
    const fragment = document.createDocumentFragment()
    if (mode === 'matches') {
      fragment.append(link('← Choose another dish', '/#guide', 'finder'))
      const grid = source.querySelector('.product-grid')
      if (!grid) throw Error()
      grid.querySelectorAll('a.row').forEach((a) => a.setAttribute('data-open', ''))
      fragment.append(grid)
    } else if (mode === 'pack') {
      const detail = source.querySelector('.detail-layout')
      if (!detail) throw Error()
      detail.querySelectorAll('dialog,.zoom,.back').forEach((n) => n.remove())
      detail.querySelectorAll('.packs a').forEach((a) => a.setAttribute('data-open', ''))
      const quantity = detail.querySelector<HTMLInputElement>('input[name=qty]')
      detail.querySelectorAll<HTMLButtonElement>('button[data-qty]').forEach((b) => {
        b.hidden = false
        b.onclick = () => (Number(b.dataset.qty) > 0 ? quantity?.stepUp() : quantity?.stepDown())
      })
      fragment.append(
        detail,
        link('Full product details ↗', url),
        link('Find another rice', '/#guide', 'finder'),
      )
    } else {
      const cart = source.querySelector('.page-cart .paper')
      if (!cart) throw Error()
      count.textContent = source.querySelector('.bag b')?.textContent ?? '0'
      const lines = cart.querySelectorAll('form[action="/cart/set"]')
      if (lines.length) {
        fragment.append(...lines)
        const total = cart.querySelector('.subtotal')
        if (total) fragment.append(total)
        fragment.append(link('Review cart & delivery →', '/cart', '', 'button'))
      } else status.textContent = 'Your cart is empty.'
      if (writing && lines.length)
        status.textContent = target.pathname.endsWith('add') ? 'Added to your cart.' : 'Cart updated.'
      fragment.append(link('Continue shopping', '/shop', 'continue'))
    }
    body.replaceChildren(fragment)
  } catch {
    if (ticket.signal.aborted) return
    status.textContent = writing
      ? 'Check your cart before trying again.'
      : 'This selection could not be loaded.'
    body.replaceChildren(
      link(writing ? 'Check cart' : 'Browse the collection', writing ? '/cart' : '/shop', '', 'button'),
    )
  } finally {
    if (writing) saving = false
  }
}

if (typeof dialog?.showModal === 'function' && 'any' in AbortSignal && 'timeout' in AbortSignal) {
  dialog.addEventListener('close', () => {
    if (!saving) pending?.abort()
  })
  dialog.addEventListener('cancel', (e) => {
    if (saving) e.preventDefault()
  })
  document.addEventListener('click', (e) => {
    if (
      e.defaultPrevented ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      e.shiftKey ||
      e.button !== 0 ||
      !(e.target instanceof Element)
    )
      return
    const a = e.target.closest<HTMLAnchorElement>(
      '[data-open],[data-finder],[data-close],[data-continue],[data-dish]',
    )
    if (!a) return
    e.preventDefault()
    if (saving) return
    if (a.matches('[data-close],[data-continue]')) dialog.close()
    else if (a.matches('[data-finder]')) find()
    else void load(a.href, a.matches('[data-dish]') ? 'matches' : 'pack')
  })
  document.addEventListener('submit', (e) => {
    const form = e.target
    if (
      !(form instanceof HTMLFormElement) ||
      !form.matches('.quick-add,.drawer .buy,.drawer form[action="/cart/set"]')
    )
      return
    e.preventDefault()
    void load(form.action, 'bag', form)
  })
}

// Inspect the miniature landscape with a real optical crop on fine pointers.
const study = document.querySelector<HTMLElement>('.study')
const glass = document.querySelector<HTMLElement>('.glass')
if (study && glass && matchMedia('(hover:hover) and (pointer:fine)').matches) {
  study.onpointermove = (e) => {
    if (!document.documentElement.classList.contains('animate')) return
    const box = study.getBoundingClientRect()
    const x = e.clientX - box.left,
      y = e.clientY - box.top,
      r = glass.offsetWidth / 2
    glass.style.transform = 'translate(' + (x - r) + 'px,' + (y - r) + 'px)'
    glass.style.backgroundSize = box.width * 1.95 + 'px auto'
    glass.style.backgroundPosition = r - x * 1.95 + 'px ' + (r - y * 1.95) + 'px'
    glass.classList.add('active')
  }
  study.onpointerleave = () => glass.classList.remove('active')
}
