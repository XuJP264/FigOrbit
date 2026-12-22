import registry from '../registry/index.json' with { type: 'json' }
import { crop } from './util.js'
export const catalog = registry
const byDOI = new Map(registry.papers.map((p) => [p.doi, p]))
const byHash = new Map(registry.papers.map((p) => [p.sha, p]))

export function canonicalDOI(input) {
  let s = String(input || '')
    .trim()
    .normalize('NFKC')
  try {
    s = decodeURIComponent(s)
  } catch {
    return ''
  }
  s = s
    .replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi\s*:\s*)/i, '')
    .split(/[?#]/)[0]
    .toLowerCase()
    .replace(/[.,;:]+$/, '')
  return /^10\.\d{4,9}\/[-._;()/:a-z0-9]+$/.test(s) ? s : ''
}
export function findArticle(doi) {
  return byDOI.get(canonicalDOI(doi))
}
export const findByHash = (sha) => byHash.get(sha)
export async function identifyPDF(bytes) {
  return findByHash(await pdfDigest(bytes))
}
export async function pdfDigest(bytes) {
  // PDF.js transfers the underlying buffer to a worker. Hash before it detaches.
  if (!globalThis.crypto?.subtle) return
  try {
    const h = await crypto.subtle.digest('SHA-256', bytes)
    return Array.from(new Uint8Array(h), (x) => x.toString(16).padStart(2, '0')).join('')
  } catch {
    return
  }
}
export function coverArticle(firstPage) {
  const body = firstPage.items
    .map((t) => t.text)
    .join(' ')
    .normalize('NFKC')
    .toLowerCase()
  const compact = (s) =>
    s
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
  const terms = compact(body)
  const candidates = [
    ...new Set((body.match(/10\.\d{4,9}\/[-._;()/:a-z0-9]+/gi) || []).map(findArticle).filter(Boolean))
  ]
  const hits = candidates.filter(
    (r) => compact(r.title).length >= 12 && terms.includes(compact(r.title).slice(0, 42))
  )
  return hits.length === 1 ? hits[0] : undefined
}
function fraction(a, b) {
  const shared = [0, 1].reduce(
    (v, j) => v * Math.max(0, Math.min(a[j] + a[j + 2], b[j] + b[j + 2]) - Math.max(a[j], b[j])),
    1
  )
  return shared / Math.min(a[2] * a[3], b[2] * b[3])
}
function makePanel(rec, source, paper, v, match, rect) {
  const [id, ...overlay] = v.ids
  const snippet = 'DOI ' + paper.doi + ' · Fig. ' + v.figure + ' · ' + v.ids.join(' + ')
  const info = {
    id,
    source: paper.local ? '本机自动匹配' : '结构图索引 · 图 ' + v.figure,
    figure: v.figure,
    page: v.page,
    snippet
  }
  if (match?.id === id && match.source) {
    info.source += ' · ' + match.source
    info.page = match.page || v.page
    if (match.snippet) info.snippet += ' · ' + match.snippet
  }
  const choices = match?.choices || [],
    predictions = match?.predictions || []
  const candidate = { ...info }
  const missing = (list) => (list.some((m) => m.id === id) ? list : [candidate, ...list])
  const m = {
    ...(match?.id === id ? match : { caption: match?.caption }),
    ...info,
    choices: id.startsWith('AF-') ? choices : missing(choices),
    predictions: id.startsWith('AF-') ? missing(predictions) : predictions,
    reason: '',
    blocked: false,
    mark: '',
    comparison: null
  }
  return {
    rec,
    id,
    overlay,
    match: m,
    rect,
    style: 'cartoon',
    thumbnail: crop(source, rect, 108),
    local: !!paper.local,
    atlas: paper.doi
  }
}
export function indexedPanels(rec, source, paper, exact) {
  if (!paper) return
  const fixed = []
  const pending = rec.panels.slice()
  if (exact) {
    for (const v of paper.views.filter((t) => t.page === rec.number)) {
      const rect = v.rect.map((x, i) => Math.round(x * (i % 2 ? rec.height : rec.width)))
      const old = pending.find((t) => fraction(t.rect, rect) > 0.5)
      if (
        paper.local &&
        (old?.atlas || old?.match.blocked || (old?.match.direct && old.id !== v.ids[0]))
      )
        continue
      const p = makePanel(rec, source, paper, v, old?.match, rect)
      if (old?.style && !p.overlay.length) p.style = old.style
      fixed.push(p)
    }
  } else {
    // A different typesetting can change page numbers and boxes. Only link
    // an unambiguous subcaption, never transport coordinates across versions.
    for (const p of pending) {
      const m = p.match
      if (p.id || m.direct || m.blocked || !m.fullCaption || !/^\d+[a-z]$/i.test(m.figure)) continue
      const hits = paper.views.filter((t) => t.figure.toLowerCase() === m.figure.toLowerCase())
      if (
        hits.length !== 1 ||
        hits[0].ids.length !== 1 ||
        m.captionIds?.some((id) => id !== hits[0].ids[0])
      )
        continue
      fixed.push(makePanel(rec, source, paper, hits[0], m, p.rect))
    }
  }
  if (!fixed.length) return
  rec.panels = [...fixed, ...pending.filter((p) => !fixed.some((q) => fraction(p.rect, q.rect) > 0.45))]
}
// Horizontal difference hash of the decoded HTML illustration. A match
// requires DOI, figure, aspect ratio and visual similarity independently.
export function imageSignature(canvas) {
  const thumb = document.createElement('canvas')
  thumb.width = 9
  thumb.height = 8
  const c = thumb.getContext('2d')
  c.fillStyle = 'white'
  c.fillRect(0, 0, 9, 8)
  c.imageSmoothingQuality = 'high'
  c.drawImage(canvas, 0, 0, 9, 8)
  const px = c.getImageData(0, 0, 9, 8).data
  const light = (k) => px[k * 4] * 0.299 + px[k * 4 + 1] * 0.587 + px[k * 4 + 2] * 0.114
  let bits = 0n
  for (let j = 0; j < 72; j++) if (j % 9 !== 8) bits = bits * 2n + BigInt(light(j) > light(j + 1) + 3)
  return bits
}
export function webFigure(canvas, { doi, caption, figure, point }) {
  const paper = findArticle(doi)
  if (!paper) return
  const label = (String(figure || '') + ' ' + String(caption || '')).match(
    /^\s*(?:fig(?:ure)?\.?\s*|图\s*)(\d{1,2})(?!\d)/i
  )?.[1]
  if (!label) return
  const sig = imageSignature(canvas)
  const grouped = new Map()
  for (const v of paper.views) {
    if (!v.web || v.figure.match(/^\d+/)?.[0] !== label) continue
    const [aspect, hash] = v.web
    if (Math.abs(canvas.width / canvas.height / aspect - 1) > 0.065) continue
    const distance = (sig ^ BigInt('0x' + hash)).toString(2).replaceAll('0', '').length
    if (distance > 12) continue
    if (!grouped.has(hash)) grouped.set(hash, { distance, items: [] })
    grouped.get(hash).items.push(v)
  }
  const [first, second] = [...grouped.values()].sort((a, b) => a.distance - b.distance)
  if (!first || (second && second.distance - first.distance < 4)) return
  const views = first.items.map((v) => ({ ...v, rect: v.web.slice(2) }))
  let focus
  if (
    Array.isArray(point) &&
    point.length === 2 &&
    point.every((x) => Number.isFinite(x) && x >= 0 && x <= 1)
  ) {
    const hits = views.filter(
      ({ rect: [x, y, w, h] }) => point[0] >= x && point[1] >= y && point[0] < x + w && point[1] < y + h
    )
    if (hits.length === 1) focus = views.indexOf(hits[0])
  } else if (views.length === 1) focus = 0
  return { paper, views, focus, canvas, caption }
}
export function webPanels(web, rec) {
  return web.views.map((v) =>
    makePanel(
      rec,
      web.canvas,
      web.paper,
      v,
      { caption: web.caption },
      v.rect.map((x, i) => Math.round(x * (i % 2 ? rec.height : rec.width)))
    )
  )
}
