import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import type { Sheet } from '../../../web/office/books'

// All dimensions are PDF points. Thermal downloads use short rolls and paginate
// long records. Each row is measured before drawing and headers are repeated.
export async function renderPDF(sheet: Sheet, width: string, logo: SVGSVGElement | null) {
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const small = width !== 'A4'
  const w = small ? (Number(width) * 72) / 25.4 : 595.28
  const margin = small ? 8 : 34,
    space = w - margin * 2,
    size = small ? 8 : 10,
    pitch = size + 4
  const h = small ? 850 : 841.89
  let page = pdf.addPage([w, h]),
    y = h - margin
  const supported = new Set(font.getCharacterSet())
  const safe = (text: string) => Array.from(text).every((c) => supported.has(c.codePointAt(0)!))
  const ctx = document.createElement('canvas').getContext('2d')!
  function measure(text: string, n: number) {
    if (safe(text)) return bold.widthOfTextAtSize(text, n)
    ctx.font = n + 'px sans-serif'
    return ctx.measureText(text).width
  }
  function wrap(text: string, max: number, n = size) {
    const parts: string[] = []
    let line = ''
    for (const char of text.replace(/\s+/g, ' ')) {
      if (measure(line + char, n) > max) {
        parts.push(line)
        line = ''
      }
      line += char
    }
    return [...parts, line]
  }
  async function draw(text: string, x: number, top: number, heavy = false, n = size) {
    if (!text) return
    if (safe(text)) {
      page.drawText(text, { x, y: top - n, font: heavy ? bold : font, size: n })
      return
    }
    // Preserve non-Latin names and addresses using browser text shaping.
    const c = document.createElement('canvas')
    const pixels = measure(text, n) + 4
    c.width = pixels * 3
    c.height = (n + 5) * 3
    const pen = c.getContext('2d')!
    pen.font = n * 3 + 'px sans-serif'
    pen.fillText(text, 0, n * 3)
    page.drawImage(await pdf.embedPng(c.toDataURL()), { x, y: top - n - 5, width: pixels, height: n + 5 })
  }
  function finish() {
    if (small) {
      const bottom = Math.max(0, y - margin)
      page.setMediaBox(0, bottom, w, h - bottom)
      page.setCropBox(0, bottom, w, h - bottom)
    }
  }
  async function room(height: number) {
    if (y - height >= margin) return
    finish()
    page = pdf.addPage([w, h])
    y = h - margin
    await draw(sheet.ref, margin, y, true)
    y -= pitch * 1.5
  }
  async function line(text: string, heavy = false, n = size) {
    for (const part of wrap(text, space, n)) {
      await room(n + 4)
      await draw(part, margin, y, heavy, n)
      y -= n + 4
    }
  }
  function divider() {
    page.drawLine({
      start: { x: margin, y: y - 2 },
      end: { x: w - margin, y: y - 2 },
      thickness: 0.5,
      color: rgb(0.3, 0.3, 0.3),
    })
    y -= 8
  }
  if (logo) {
    const svg = logo.cloneNode(true) as SVGSVGElement
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    svg.setAttribute('width', '132')
    svg.setAttribute('height', '162')
    const image = new Image()
    image.src =
      'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg))
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 132
    canvas.height = 162
    canvas.getContext('2d')!.drawImage(image, 0, 0)
    const mark = await pdf.embedPng(canvas.toDataURL())
    page.drawImage(mark, { x: margin, y: y - 23, width: 18, height: 22 })
    y -= 26
  }
  await line(sheet.company.name, true, small ? 11 : 18)
  for (const c of [
    sheet.company.address,
    sheet.company.phone,
    sheet.company.ntn && 'NTN ' + sheet.company.ntn,
    sheet.company.strn && 'STRN ' + sheet.company.strn,
  ])
    if (c) await line(c)
  divider()
  await line(sheet.title, true, small ? 10 : 15)
  await line(sheet.ref, true)
  for (const value of sheet.subtitle) await line(value)
  y -= 6
  if (small) {
    for (const row of sheet.rows) {
      const parts = row.flatMap((v, i) => wrap(i ? sheet.columns[i] + '  ' + v : v, space))
      await room(parts.length * pitch + 10)
      divider()
      for (const [i, v] of parts.entries()) await line(v, i === 0)
    }
  } else {
    const col = space / sheet.columns.length
    async function cells(row: string[], head = false) {
      const sections = row.map((v) => wrap(v, col - 6))
      const height = Math.max(...sections.map((s) => s.length)) * pitch + 8
      if (y - height < margin && !head) {
        await room(height)
        await cells(sheet.columns, true)
      } else await room(height)
      for (const [i, parts] of sections.entries())
        for (const [j, text] of parts.entries()) await draw(text, margin + col * i, y - j * pitch, head)
      y -= height
    }
    await cells(sheet.columns, true)
    for (const row of sheet.rows) await cells(row)
  }
  divider()
  for (const [label, value] of sheet.totals) {
    await room(pitch * 2)
    if (measure(label + '    ' + value, size) > space) {
      await line(label)
      await line(value, true)
      continue
    }
    await draw(label, margin, y)
    await draw(value, w - margin - bold.widthOfTextAtSize(value, size), y, true)
    y -= pitch
  }
  for (const note of sheet.notes) await line(note)
  await room(42)
  y -= 24
  await line('Authorized signature')
  finish()
  return pdf.save()
}
