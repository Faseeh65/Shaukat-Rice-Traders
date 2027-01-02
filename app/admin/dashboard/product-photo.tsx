'use client'
import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { imageUrl } from '../../../web/shop'

type Props = { sku?: string; revision?: string; inventory?: boolean; withProduct?: boolean }

export async function updatePhoto(sku: string, photo: File | null, inventory: boolean) {
  const form = new FormData()
  form.set('sku', sku)
  form.set('action', photo ? 'uploadPhoto' : 'removePhoto')
  if (inventory) form.set('source', 'inventory')
  if (photo) form.set('photo', photo)
  const response = await fetch('/admin/action', { method: 'POST', body: form, redirect: 'error' })
    .catch(() => { throw Error('Photo update could not be confirmed. Reload and check.') })
  if (response.status === 409) throw Error('This SKU belongs to a separate website pack. Check the catalogue.')
  if (response.status === 403) throw Error('Sign in again as the owner.')
  if (response.status === 400 || response.status === 413)
    throw Error('Use a valid JPG, PNG or WebP up to 4 MB and 25 megapixels.')
  if (!response.ok) throw Error('Could not update the photo. Please retry.')
}

export function ProductPhoto({ sku, revision, inventory = false, withProduct = false }: Props) {
  const router = useRouter()
  const file = useRef<HTMLInputElement>(null)
  const [selected, show] = useState('')
  const [version, save] = useState(revision)
  const [busy, wait] = useState(false)
  const [message, note] = useState('')
  const [error, fail] = useState('')
  const url = selected || (version && sku ? imageUrl(sku, version, true) : '')
  function choose() {
    const input = file.current!
    const photo = input.files?.[0]
    show('')
    fail('')
    note('')
    if (!photo) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(photo.type) || photo.size > 4194304) {
      input.value = ''
      fail('Choose a JPG, PNG or WebP photo up to 4 MB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (input.files?.[0] === photo) show(String(reader.result))
    }
    reader.onerror = () => fail('Could not open this photo.')
    reader.readAsDataURL(photo)
  }
  async function change(remove: boolean) {
    if (!sku || busy || !file.current) return
    if (remove && !window.confirm('Remove the photo for ' + sku + '? The shop will use the default picture.'))
      return
    const photo = file.current.files?.[0]
    if (!remove && !photo) return
    fail('')
    note('')
    wait(true)
    try {
      await updatePhoto(sku, remove ? null : photo!, inventory)
      file.current.value = ''
      show('')
      save(remove ? undefined : String(Date.now()))
      router.refresh()
      note(remove ? 'Photo removed.' : 'Photo saved. It appears in the shop when this SKU is published.')
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Could not update the photo.')
    } finally {
      wait(false)
    }
  }
  return (
    <div className="pack-photo" aria-busy={busy}>
      {url && (
        <img
          key={url}
          src={url}
          loading="lazy"
          alt={selected ? 'Selected product photo' : 'Product photo for ' + sku}
          width={100}
          height={100}
          onError={() => fail('Could not display this photo.')}
        />
      )}
      <div>
        <label>
          Product photo{!sku ? ' (optional)' : ''}
          <input
            type="file"
            name="photo"
            accept="image/jpeg,image/png,image/webp"
            ref={file}
            disabled={busy}
            onChange={choose}
          />
        </label>
        <small>JPG, PNG or WebP · Up to 4 MB and 25 MP</small>
        {withProduct && <small>The selected photo is saved with the product.</small>}
        {sku && !withProduct && (
          <div className="photo-actions">
            <button type="button" disabled={busy || !selected} onClick={() => change(false)}>
              {busy ? 'Saving…' : version ? 'Replace photo' : 'Upload photo'}
            </button>
            {version && (
              <button type="button" disabled={busy} onClick={() => change(true)}>
                Remove photo
              </button>
            )}
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
      </div>
    </div>
  )
}
