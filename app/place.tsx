'use client'
import { useRef, useState, type ReactNode, type SubmitEvent } from 'react'

type State = 'ready' | 'pending' | 'denied' | 'uncertain'
export function Place({ children, arrow }: { children: ReactNode; arrow: ReactNode }) {
  const [state, setState] = useState<State>('ready')
  const [message, setMessage] = useState('')
  const busy = useRef(false)
  const payload = useRef<FormData | null>(null)
  async function submit(event: SubmitEvent<HTMLFormElement>) {
    if (!('fetch' in window) || !('timeout' in AbortSignal)) return
    event.preventDefault()
    if (busy.current) return
    busy.current = true
    const form = event.currentTarget
    payload.current ??= new FormData(form)
    setState('pending')
    setMessage('Checking your order…')
    for (let i = 0; i < 2; i++) {
      try {
        const response = await fetch(form.action, {
          method: 'POST',
          body: payload.current,
          signal: AbortSignal.timeout(10000),
        })
        if (response.ok && new URL(response.url).pathname === '/receipt') {
          location.replace('/receipt')
          return
        }
        if ([400, 403, 409].includes(response.status)) {
          const result = new DOMParser().parseFromString(await response.text(), 'text/html')
          const correction = result.querySelector('.page-cart main')
          if (correction) {
            document.querySelector('main')!.replaceWith(correction)
            document.body.classList.replace('page-review', 'page-cart')
            document.title = result.title
            document.querySelector('.bag b')!.textContent = result.querySelector('.bag b')!.textContent
            correction.querySelector<HTMLElement>('.checkout-error')?.focus()
            return
          }
          setState('denied')
          setMessage(result.querySelector('main h1')?.textContent || 'Please review your cart.')
          requestAnimationFrame(() =>
            document.getElementById('checkout-status')?.scrollIntoView({ block: 'nearest' }),
          )
          return
        }
      } catch {
        // The transaction may have committed. Retry only this session's original intent.
      }
    }
    busy.current = false
    setState('uncertain')
    setMessage('Confirmation unavailable. Check this same order again before starting another.')
    requestAnimationFrame(() =>
      document.getElementById('checkout-status')?.scrollIntoView({ block: 'nearest' }),
    )
  }
  return (
    <>
      <form
        method="post"
        action="/place"
        id="place"
        onSubmit={submit}
        aria-busy={state === 'pending' || undefined}
      >
        {children}
        {state !== 'denied' && (
          <button disabled={state === 'pending'}>
            {state === 'ready' ? (
              <>Place test order {arrow}</>
            ) : state === 'pending' ? (
              'Checking your order…'
            ) : (
              'Check this order'
            )}
          </button>
        )}
        {(state === 'ready' || state === 'denied') && <a href="/cart">Edit cart</a>}
      </form>
      <p id="checkout-status" role="status">
        {message}
      </p>
    </>
  )
}
