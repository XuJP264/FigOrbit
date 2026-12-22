import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { $, download } from './util.js'

const ink = '#19253c',
  sub = '#36445b',
  muted = '#b9c2d0'
const panelWidth = (90 * 72) / 25.4
const limit = 6
const letter = (i) => String.fromCharCode(i + 65)
const validColor = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
const xml = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const numeric = (n, max = 100000) => Number.isFinite(n) && Math.abs(n) <= max
const small = (s, len) => typeof s === 'string' && s.length <= len && !/[\x00-\x1f]/.test(s)
function pngSize(data) {
  const bytes = atob(data.slice(22, 54))
  const dimension = (i) =>
    bytes.charCodeAt(i + 1) * 65536 + bytes.charCodeAt(i + 2) * 256 + bytes.charCodeAt(i + 3)
  return [dimension(16), dimension(20)]
}
export function validateProject(obj) {
  const bad = () => {
    throw Error('Invalid FigOrbit figure project.')
  }
  if (
    obj?.format !== 'FigOrbit figure 1' ||
    ![1, 2].includes(obj.cols) ||
    ![8, 9, 10].includes(obj.size) ||
    ![obj.bars, obj.keys, obj.alpha].every((x) => typeof x === 'boolean') ||
    !Array.isArray(obj.shots) ||
    !obj.shots.length ||
    obj.shots.length > limit
  )
    bad()
  for (const s of obj.shots) {
    if (
      !s ||
      !small(s.title, 65) ||
      !small(s.caption, 95) ||
      ![s.w, s.h, s.scale].every((n) => numeric(n) && n > 0) ||
      s.scale < 1e-7 ||
      s.w < 1 ||
      s.h < 1
    )
      bad()
    if (
      !Array.isArray(s.layers) ||
      s.layers.length > 4096 ||
      !Array.isArray(s.marks) ||
      s.marks.length > 40
    )
      bad()
    for (const p of s.layers)
      if (!p || !small(p.name, 40) || !small(p.chain, 50) || !validColor(p.color)) bad()
    for (const m of s.marks) {
      if (
        !m ||
        !validColor(m.color) ||
        !numeric(m.x) ||
        !numeric(m.y) ||
        !['line', 'text', 'dot'].includes(m.type)
      )
        bad()
      if (m.type === 'line' && (!numeric(m.u) || !numeric(m.v))) bad()
      if (m.type === 'text' && (!small(m.value, 80) || !['middle', 'start', 'end'].includes(m.align)))
        bad()
    }
    if (
      typeof s.image !== 'string' ||
      !s.image.startsWith('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA') ||
      !/^[A-Za-z0-9+/]+=*$/.test(s.image.slice(22))
    )
      bad()
    const [w, h] = pngSize(s.image)
    if (!w || !h || w * h > 32000000 || Math.abs((w * s.h) / (h * s.w) - 1) > 0.02) bad()
  }
  return obj
}
const decode = async (url) => {
  const img = new Image()
  img.src = url
  await img.decode()
  return img
}
const font = (size, bold) => (bold ? 'bold ' : '') + size + 'px Arial, sans-serif'
function layout({ shots, cols, size, bars, keys, alpha }) {
  const ctx = document.createElement('canvas').getContext('2d')
  const ops = []
  const c = Math.min(cols, shots.length),
    w = panelWidth * c
  const max = panelWidth - 20
  const line = (x, y, u, v, color = ink, width = 0.7, dash = false) =>
    ops.push({ kind: 'line', x, y, u, v, color, width, dash })
  const dot = (x, y, r, color) => ops.push({ kind: 'dot', x, y, r, color })
  const measure = (s, f, b = false) => {
    ctx.font = font(f, b)
    return ctx.measureText(s).width
  }
  function text(x, y, value, f, bold = false, color = ink, align = 'start', space = max, halo = false) {
    f = Math.min(f, (f * space) / Math.max(1, measure(value, f, bold)))
    const width = measure(value, f, bold)
    if (align === 'end') x -= width
    if (align === 'middle') x -= width / 2
    ops.push({ kind: 'text', x, y, value, f, bold, color, halo, width })
  }
  function wrap(s, f, bold, space) {
    const lines = []
    let part = ''
    for (const ch of s) {
      if (measure(part + ch, f, bold) > space) {
        const k = part.lastIndexOf(' ') > part.length / 2 ? part.lastIndexOf(' ') : part.length
        lines.push(part.slice(0, k))
        part = part.slice(k).trimStart()
      }
      part += ch
    }
    lines.push(part)
    return lines
  }
  const panels = shots.map((s) => {
    const legends = []
    let x = 0,
      y = 0
    if (keys) {
      for (const l of s.layers.slice(0, 12)) {
        const label = l.name + ' · ' + l.chain
        const width = Math.min(max - 10, measure(label, size)) + 19
        if (x && x + width > max) {
          x = 0
          y += size + 4
        }
        legends.push({ label, x, y, color: l.color })
        x += width
      }
    }
    return {
      s,
      legends,
      lh: keys ? y + size + 6 : 0,
      titles: wrap(s.title, size + 2, true, max - 20),
      notes: wrap(s.caption, size, false, max)
    }
  })
  let h = 0,
    dpi = Infinity
  for (let k = 0; k < panels.length; k += c) {
    const row = panels.slice(k, k + c)
    const top = h + 13 + Math.max(...row.map((p) => p.titles.length)) * (size + 4)
    const bottom = top + 151
    const foot = bottom + Math.max(...row.map((p) => p.lh)) + 10
    const end = foot + Math.max(...row.map((p) => p.notes.length)) * (size + 3) + 6
    if (h) line(10, h, w - 10, h, muted, 0.45)
    row.forEach(({ s, titles, notes, legends }, j) => {
      const x = panelWidth * j + 10
      text(x, h + 18, letter(k + j), 14, true)
      titles.forEach((t, i) => text(x + 19, h + 18 + i * (size + 4), t, size + 2, true))
      const z = Math.min(max / s.w, 149 / s.h)
      const iw = s.w * z,
        ih = s.h * z
      const ix = x + (max - iw) / 2,
        iy = top + (149 - ih) / 2
      ops.push({ kind: 'image', src: s.image, x: ix, y: iy, w: iw, h: ih })
      const [pw, ph] = pngSize(s.image)
      dpi = Math.min(dpi, (pw * 72) / iw, (ph * 72) / ih)
      for (const m of s.marks) {
        const mx = ix + m.x * z,
          my = iy + m.y * z
        if (m.type === 'line')
          line(mx, my, ix + m.u * z, iy + m.v * z, m.color, m.dashed ? 1 : 0.65, m.dashed)
        if (m.type === 'dot') dot(mx, my, 1.45, m.color)
        if (m.type === 'text')
          text(
            mx,
            my - (m.align === 'middle' ? 3 : 0),
            m.value,
            size,
            true,
            m.color,
            m.align,
            max * 0.36,
            true
          )
      }
      if (bars) {
        const target = (40 * s.scale) / z
        const e = 10 ** Math.floor(Math.log10(target))
        const angstrom = [5, 2, 1].find((a) => a * e <= target) * e
        const span = (angstrom * z) / s.scale
        const u = x + max - 2,
          v = bottom - 5
        text(u, v - 4, Number(angstrom.toPrecision(3)) + ' Å', size, true, ink, 'end', 60, true)
        line(u - span, v, u, v, '#ffffff', 3.2)
        line(u - span, v, u, v, ink, 1.45)
      }
      for (const l of legends) {
        dot(x + 3 + l.x, bottom + 8 + l.y, 3.2, l.color)
        text(x + 10 + l.x, bottom + 11 + l.y, l.label, size, false, ink, 'start', max - 10)
      }
      notes.forEach((t, i) => text(x, foot + i * (size + 3) + 3, t, size, false, sub))
    })
    h = end
  }
  return { ops, w, h, alpha, dpi: Math.floor(dpi) }
}
function svg({ w, h, ops, alpha }) {
  const content = ops
    .map((o) => {
      const { x, y, color } = o
      if (o.kind === 'image')
        return (
          '<image x="' +
          x +
          '" y="' +
          y +
          '" width="' +
          o.w +
          '" height="' +
          o.h +
          '" href="' +
          o.src +
          '"/>'
        )
      if (o.kind === 'dot')
        return (
          '<circle cx="' +
          x +
          '" cy="' +
          y +
          '" r="' +
          o.r +
          '" fill="' +
          color +
          '" stroke="white" stroke-width=".5"/>'
        )
      if (o.kind === 'line')
        return (
          '<line x1="' +
          x +
          '" y1="' +
          y +
          '" x2="' +
          o.u +
          '" y2="' +
          o.v +
          '" stroke="' +
          color +
          '" stroke-width="' +
          o.width +
          '" ' +
          (o.dash ? 'stroke-dasharray="2 1.4"' : '') +
          '/>'
        )
      return (
        '<text x="' +
        x +
        '" y="' +
        y +
        '" fill="' +
        color +
        '" font-size="' +
        o.f +
        '" font-weight="' +
        (o.bold ? 700 : 400) +
        '" ' +
        (o.halo ? 'stroke="white" stroke-width="2" paint-order="stroke"' : '') +
        '>' +
        xml(o.value) +
        '</text>'
      )
    })
    .join('')
  return new Blob(
    [
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
        (w * 25.4) / 72 +
        'mm" height="' +
        (h * 25.4) / 72 +
        'mm" font-family="Arial,sans-serif" viewBox="0 0 ' +
        w +
        ' ' +
        h +
        '">' +
        (alpha ? '' : '<rect width="100%" height="100%" fill="white"/>') +
        content +
        '</svg>'
    ],
    { type: 'image/svg+xml' }
  )
}
async function pdf({ w, h, ops, alpha }) {
  const doc = await PDFDocument.create()
  const page = doc.addPage([w, h])
  const regular = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const white = rgb(1, 1, 1)
  if (!alpha) page.drawRectangle({ x: 0, y: 0, width: w, height: h, color: white })
  for (const o of ops) {
    const x = o.x,
      y = h - o.y
    if (o.kind === 'image') {
      page.drawImage(await doc.embedPng(o.src), { x, y: y - o.h, width: o.w, height: o.h })
      continue
    }
    const color = rgb(
      ...o.color
        .slice(1)
        .match(/../g)
        .map((v) => parseInt(v, 16) / 255)
    )
    if (o.kind === 'dot')
      page.drawCircle({ x, y, size: o.r, color, borderWidth: 0.5, borderColor: white })
    if (o.kind === 'line')
      page.drawLine({
        start: { x, y },
        end: { x: o.u, y: h - o.v },
        color,
        thickness: o.width,
        dashArray: o.dash ? [2, 1.4] : undefined
      })
    if (o.kind === 'text' && o.value) {
      if (o.halo)
        page.drawRectangle({
          x: x - 1,
          y: y - o.f * 0.23,
          width: o.width + 2,
          height: o.f * 1.15,
          color: white
        })
      const face = o.bold ? bold : regular
      if ([...o.value].every((ch) => face.getCharacterSet().includes(ch.codePointAt(0)))) {
        page.drawText(o.value, { x, y, size: o.f, font: face, color })
      } else {
        // Preserve non-WinAnsi labels without sending user text to a font service.
        const el = document.createElement('canvas')
        el.width = Math.ceil((o.width + 4) * 8)
        el.height = Math.ceil(o.f * 2 * 8)
        const ctx = el.getContext('2d')
        ctx.scale(8, 8)
        ctx.fillStyle = o.color
        ctx.font = font(o.f, o.bold)
        ctx.fillText(o.value, 2, o.f * 1.4)
        page.drawImage(await doc.embedPng(el.toDataURL()), {
          x: x - 2,
          y: y + o.f * 1.4 - el.height / 8,
          width: el.width / 8,
          height: el.height / 8
        })
      }
    }
  }
  return new Blob([await doc.save()], { type: 'application/pdf' })
}
// Set PNG physical resolution to match the print dimensions of the PDF.
async function png(plate, url) {
  const img = await decode(url)
  const el = document.createElement('canvas')
  const dpi = Math.min(300, Math.max(1, plate.dpi))
  el.width = Math.round((plate.w * dpi) / 72)
  el.height = Math.round((plate.h * dpi) / 72)
  const ctx = el.getContext('2d')
  ctx.drawImage(img, 0, 0, el.width, el.height)
  const blob = await new Promise((resolve) => el.toBlob(resolve))
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const chunk = new Uint8Array(21)
  const raw = new DataView(chunk.buffer)
  raw.setUint32(0, 9)
  chunk.set([112, 72, 89, 115], 4)
  raw.setUint32(8, Math.round(dpi / 0.0254))
  raw.setUint32(12, Math.round(dpi / 0.0254))
  chunk[16] = 1
  let crc = -1
  for (const v of chunk.slice(4, 17)) {
    crc ^= v
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  raw.setUint32(17, ~crc)
  const data = new DataView(bytes.buffer)
  const pieces = [bytes.slice(0, 33), chunk]
  for (let i = 33; i < bytes.length;) {
    const end = i + data.getUint32(i) + 12
    if (data.getUint32(i + 4) !== 0x70485973) pieces.push(bytes.slice(i, end))
    i = end
  }
  return new Blob(pieces, { type: 'image/png' })
}
export function figureEditor(tr, run) {
  let shots = [],
    index = 0,
    url,
    plate
  const caps = $('#fCaption'),
    title = $('#fTitle'),
    cols = $('#fCols'),
    type = $('#fType'),
    bars = $('#fBars'),
    keys = $('#fKeys'),
    alpha = $('#fAlpha')
  const state = () => ({
    format: 'FigOrbit figure 1',
    cols: Number(cols.value),
    size: parseInt(type.value),
    bars: bars.checked,
    keys: keys.checked,
    alpha: alpha.checked,
    shots
  })
  function count() {
    $('#nShots').hidden = !shots.length
    $('#nShots').textContent = shots.length
  }
  function preview() {
    if (url) URL.revokeObjectURL(url)
    if (!shots.length) return
    plate = layout(state())
    url = URL.createObjectURL(svg(plate))
    $('#fPreview').src = url
    $('#fPaper').classList.toggle('checks', alpha.checked)
    $('#fSize').textContent =
      Math.round((plate.w * 25.4) / 72) +
      ' × ' +
      Math.round((plate.h * 25.4) / 72) +
      ' mm · PNG ' +
      Math.min(300, plate.dpi) +
      ' dpi' +
      (plate.dpi < 300
        ? tr(' · Recapture at a larger viewport for print.', ' · 建议在更大窗口重新截取。')
        : '')
  }
  function show() {
    count()
    const shot = shots[index]
    $('#fPreview').hidden = $('#fEdit').hidden = !shot
    $('#fEmpty').hidden = !!shot
    for (const id of ['#fSave', '#fPDF', '#fSVG', '#fPNG']) $(id).disabled = !shot
    $('#fTabs').replaceChildren(
      ...shots.map((s, i) => {
        const b = document.createElement('button')
        b.textContent = letter(i)
        b.title = s.title
        b.setAttribute('aria-pressed', i === index)
        b.onclick = () => {
          index = i
          show()
        }
        return b
      })
    )
    $('#fEarlier').disabled = index === 0
    $('#fLater').disabled = index === shots.length - 1
    title.value = shot?.title || ''
    caps.value = shot?.caption || ''
    $('#fSize').textContent = ''
    preview()
  }
  const swap = (d) => {
    const n = index + d
    ;[shots[n], shots[index]] = [shots[index], shots[n]]
    index = n
    show()
  }
  $('#fEarlier').onclick = () => swap(-1)
  $('#fLater').onclick = () => swap(1)
  $('#fRemove').onclick = () => {
    shots.splice(index, 1)
    index = Math.max(0, index - 1)
    show()
  }
  for (const el of [title, caps, cols, type, bars, keys, alpha])
    el.oninput = () => {
      if (!shots.length) return
      shots[index].title = title.value
      shots[index].caption = caps.value
      preview()
    }
  $('#fSVG').onclick = () => download(svg(plate), 'FigOrbit.svg')
  $('#fPDF').onclick = () => run(async () => download(await pdf(plate), 'FigOrbit.pdf'))
  $('#fPNG').onclick = () => run(async () => download(await png(plate, url), 'FigOrbit.png'))
  $('#fSave').onclick = () =>
    download(new Blob([JSON.stringify(state())], { type: 'application/json' }), 'FigOrbit.figure.json')
  $('#fRead').onclick = () => $('#fInput').click()
  $('#fInput').onchange = (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (file) open(file)
  }
  function canReplace() {
    if (!shots.length) return true
    // The extension sandbox cannot use window.confirm.
    return new Promise((resolve) => {
      const dialog = document.createElement('dialog')
      dialog.setAttribute('translate', 'no')
      dialog.className = 'replaceFigure'
      dialog.textContent = tr(
        'Replace the current panels? Save your project first to keep them.',
        '将替换当前分图。如需保留，请取消并先保存项目。'
      )
      const form = document.createElement('form')
      form.method = 'dialog'
      for (const [value, name] of [
        ['cancel', tr('Cancel', '取消')],
        ['replace', tr('Replace', '替换')]
      ]) {
        const b = document.createElement('button')
        b.className = value === 'cancel' ? 'outline' : 'primary'
        b.value = value
        b.textContent = name
        form.append(b)
      }
      dialog.append(form)
      document.body.append(dialog)
      dialog.onclose = () => {
        dialog.remove()
        resolve(dialog.returnValue === 'replace')
      }
      dialog.showModal()
    })
  }
  function replace(list) {
    shots = list
    index = 0
    count()
  }
  function open(file) {
    run(async () => {
      if (file.size > 96 * 1024 * 1024) throw Error('96 MB max.')
      const obj = validateProject(JSON.parse(await file.text()))
      for (const s of obj.shots) await decode(s.image)
      if (!(await canReplace())) return
      cols.value = obj.cols
      type.value = obj.size + ' pt'
      bars.checked = obj.bars
      keys.checked = obj.keys
      alpha.checked = obj.alpha
      replace(obj.shots)
      location.hash = 'figure'
      show()
    })
  }
  return {
    show,
    open,
    canReplace,
    replace,
    add(s) {
      if (shots.length >= limit)
        throw Error(tr('Up to six panels. Remove a panel first.', '最多六幅分图，请先移除一幅。'))
      shots.push(s)
      index = shots.length - 1
      count()
    }
  }
}
