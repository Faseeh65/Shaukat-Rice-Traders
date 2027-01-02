'use client'
import { useState, useRef } from 'react'
import { type Pack } from '../../web/shop'
import { useDraft, send, errors } from './basket'
export function Enquiry({
  trade,
  packs,
  sku,
  planned = '',
}: {
  trade: boolean
  packs: Pack[]
  sku: string
  planned?: string
}) {
  const id = trade ? 'trade:' + sku : 'general'
  const { field, update, values, feedback } = useDraft(id)
  const [busy, wait] = useState(false)
  const [issue, fail] = useState('')
  const [saved, confirm] = useState('')
  const lock = useRef(false)
  const initial = packs.find((p) => p.sku === sku)
  const suggestion = (p: Pack) => p.name + ' · ' + p.pack + ' (' + p.sku + ')'
  if (saved)
    return (
      <div className="sheet" role="status">
        <h2>Enquiry received</h2>
        <p>Reference {saved}</p>
        <p>No order has been placed.</p>
      </div>
    )
  return (
    <form
      method="post"
      action="/guest"
      className="sheet"
      onSubmit={async (e) => {
        e.preventDefault()
        if (lock.current) return
        wait(true)
        lock.current = true
        fail('')
        try {
          const form = new FormData(e.currentTarget)
          const website = form.get('website')
          form.delete('website')
          const details = Object.fromEntries(Array.from(form.entries(), ([k, v]) => [k, String(v).trim()]))
          const key = id + 'Attempt'
          const attempt = sessionStorage.getItem(key) || crypto.randomUUID()
          sessionStorage.setItem(key, attempt)
          const reply = await send({ mode: 'enquiry', details, website, attempt })
          if (reply.ref) {
            confirm(reply.ref)
            update({})
            sessionStorage.removeItem(key)
          } else fail(errors[reply.error] || errors.retry)
        } catch {
          fail(errors.retry)
        } finally {
          wait(false)
          lock.current = false
        }
      }}
    >
      <h2>{trade ? 'Supply request' : 'Send an enquiry'}</h2>
      <input type="hidden" name="website" autoComplete="off" tabIndex={-1} />
      <label>
        Contact name
        <input {...field('name')} autoComplete="name" required minLength={2} maxLength={100} />
        {feedback('name')}
      </label>
      <label>
        Phone or email
        <input
          {...field('reply')}
          autoComplete="email"
          required
          maxLength={150}
          pattern="[+]?[0-9]{7,15}|[^\s@]+@[^\s@]+\.[^\s@]+"
          title="Use a valid email or 7–15 digits"
        />
        {feedback('reply')}
      </label>
      {trade ? (
        <>
          <input name="topic" type="hidden" value="Wholesale" />
          <label>
            City
            <input {...field('city')} autoComplete="address-level2" required minLength={2} maxLength={90} />
            {feedback('city')}
          </label>
          <label>
            Rice or dish
            <input
              {...field('rice')}
              value={values.rice ?? (initial ? suggestion(initial) : '')}
              list="packs"
              required
              minLength={2}
              maxLength={100}
            />
            {feedback('rice')}
          </label>
          <datalist id="packs">
            {packs.map((p) => (
              <option key={p.sku} value={suggestion(p)} />
            ))}
          </datalist>
          <label>
            Quantity with units
            <input
              {...field('quantity')}
              value={values.quantity ?? planned}
              required
              placeholder="50 kg"
              maxLength={70}
              pattern="[1-9][0-9]*(\.[0-9]+)?\s*(kg|packs?|bags?|tonnes?|tons?)"
              title="Use kg, packs, bags or tonnes"
            />
            {feedback('quantity')}
          </label>
          <label>
            Business name (optional)
            <input {...field('business')} autoComplete="organization" maxLength={100} />
            {feedback('business')}
          </label>
          <label>
            Frequency (one-off or recurring, optional)
            <input {...field('frequency')} maxLength={100} />
            {feedback('frequency')}
          </label>
        </>
      ) : (
        <label>
          Topic
          <select {...field('topic')} required>
            <option value="">Choose a topic</option>
            <option>General</option>
            <option>Order help</option>
            <option>Product</option>
          </select>
          {feedback('topic')}
        </label>
      )}
      {!trade && (
        <label>
          Order reference (optional)
          <input {...field('reference')} maxLength={80} />
          {feedback('reference')}
        </label>
      )}
      <label>
        {trade ? 'Notes (optional)' : 'Message'}
        <textarea {...field('message')} maxLength={1200} required={!trade} minLength={trade ? 0 : 5} />
        {feedback('message')}
      </label>
      <p>
        See how we use your details in our <a href="/privacy">privacy notice</a>.
      </p>
      {issue && <p role="alert">{issue} Your draft is here. Please retry.</p>}
      <button className="button" disabled={busy}>
        {busy ? 'Sending…' : 'Send enquiry'}
      </button>
    </form>
  )
}
