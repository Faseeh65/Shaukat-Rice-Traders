import sharp from 'sharp'

export async function productImage(file: File) {
  if (!file.size || file.size > 4 * 1024 * 1024) throw Error('Invalid photo size')
  const source = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 25000000, failOn: 'error' })
  const { format, pages } = await source.metadata()
  if (!['jpeg', 'png', 'webp'].includes(format) || file.type !== 'image/' + format || (pages ?? 1) > 1)
    throw Error('Invalid image')
  const bytes = await source
    .rotate()
    .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 84 })
    .toBuffer()
  if (bytes.length > 2097152) throw Error('Photo too large')
  return new Uint8Array(bytes)
}
