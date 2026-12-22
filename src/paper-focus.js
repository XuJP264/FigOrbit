// Resolve one panel at a time. Keep paper-level priors separate from printed IDs.
import { normalizeId } from './pdb.js'
import { nearbyMark } from './paper-glyphs.js'

const molecule =
  /\b(?:crystal|structure|structural|domain|helix|cartoon|ribbon|backbone|surface|complex|protein|monomer|dimer|oligomer|protomer|assembly|conformation|channel|transporter|receptor|molecular|subunit|architecture|fold|helices|tetramer|enzyme|binding pocket|atomic model|cryo[- ]?em)\w*\b|结构|蛋白/i
const contrast =
  /\b(?:super(?:impos|pos)\w*|overla\w*|compar\w*|versus|vs\.?|previously|template|homolog\w*|aligned|different states|other proteins|structural similarity|et al\.)\b/i
const overlay = /\b(?:super(?:impos|pos)\w*|overla(?:y|id)\w*)\b/i
const reject =
  /\b(?:alphafold\w*|homology model|predicted model|simulation|docking|schematic diagram|sequence alignment|tree of|western blot|chromatogram|mass spectrum|reaction scheme|gel filtration|dose[- ]response|chemical structures?)\b/i
const clean = (t) =>
  (t || '')
    .normalize('NFKC')
    .replace(/[‐‑‒–—−]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
const idList = (text, ids) => [
  ...new Set(
    (text.match(/\b(?:pdb_[a-z0-9]{8}|[1-9][a-z0-9]{3})\b/gi) || [])
      .map(normalizeId)
      .filter((id) => ids.has(id))
  )
]
const figure = /^(?:fig(?:ure)?\.?|图)\s*(\d{1,2})(?=\s|[.:|])/i
const tokens = (s) =>
  [
    ...new Set(
      clean(s)
        .toLowerCase()
        .match(/[a-zα-ω]+[a-zα-ω0-9]*(?:-[a-z0-9α-ω]+)*/g) || []
    )
  ].filter(
    (t) =>
      t.length >= 3 &&
      !/^(?:the|this|were|and|for|are|with|was|that|from|using|has|structure|subunit|complex|human|protein|model|domain|chain|cryo-em|crystal|receptor|form|bound|state|residue|shown|cartoon|ribbon|figure|map|pdb|resolution|data|bank|accession|code|coordinates|density|transmembrane|subunits|deposited|respectively)s?$/.test(
        t
      )
  )
function header(items, i) {
  const head = clean(items[i].text)
  if (!/^fig(?:ure)?\.?\s*(?:\d+.*)?$/i.test(head)) return
  const body = clean(
    items
      .slice(i, i + 32)
      .map((t) => t.text)
      .join(' ')
  )
  const match = body.match(figure)
  if (!match || !molecule.test(body.slice(0, 225))) return
  const text = body
    .slice(match[0].length)
    .replace(/^[\s.|:]+/, '')
    .split(/\b(?:Article https|References|Supplementary Fig|Fig\. \d+ \|)/)[0]
    .slice(0, 900)
  return { figure: match[1], text, y: items[i].y, x: items[i].x }
}
export function figureContextMap(pages, primary) {
  if (!primary?.ids?.length) return
  const titles = new Map(primary.ids.map((id) => [id, new Set()]))
  const headers = new Map()
  const refs = new Map()
  for (const page of pages) {
    const items = page.items.filter((i) => i.text.trim())
    const headings = []
    for (let i = 0; i < items.length; i++) {
      const h = header(items, i)
      if (h) headings.push(h)
    }
    headers.set(page.number, headings)
    const text = clean(items.map((i) => i.text).join(' '))
    for (const sentence of text.split(/(?<=[.!?])\s+(?=[A-Z])/)) {
      if (sentence.length > 1800 || !/\bPDB\b|accession|data bank/i.test(sentence)) continue
      const codes = idList(sentence, titles)
      if (!codes.length) continue
      if (codes.length === 1 && !contrast.test(sentence)) {
        for (const m of sentence.matchAll(/\bFig(?:ure)?\.?\s*(\d{1,2}[a-z]?)\b/gi)) {
          const key = m[1].toLowerCase()
          if (!refs.has(key)) refs.set(key, new Set())
          refs.get(key).add(codes[0])
        }
      }
      for (const id of codes) {
        const pos = sentence.toUpperCase().indexOf(id.toUpperCase())
        const prev = sentence.slice(Math.max(0, pos - 85), pos)
        const next = sentence.slice(pos + id.length)
        const name =
          next.match(/^\s*\(([^()]{3,98})\)/)?.[1] ||
          prev.match(/([^;,()]{3,85})\s*\(\s*(?:pdb(?:\s+(?:id|code|entry))?[: ]*)?$/i)?.[1]
        if (name) for (const term of tokens(name)) titles.get(id).add(term)
      }
    }
  }
  for (const [name, ids] of primary.labels || [])
    for (const id of ids) for (const term of tokens(name)) titles.get(id)?.add(term)
  return { primary, headers, titles, refs }
}

function recover(p, ctx) {
  const {
    match: m,
    rec,
    rect: [x, y, w, h]
  } = p
  if (m.fullCaption && m.figure) return
  const here = ctx.headers.get(rec.number) || []
  const near = here
    .filter(
      (s) => s.y >= y + h * 0.72 && s.y - y - h < rec.height * 0.58 && s.x < x + w + rec.width * 0.2
    )
    .sort((a, b) => a.y - b.y)
  let best = near[0]
  if (!best && !here.length && rec.number > 0) {
    const after = ctx.headers.get(rec.number + 1) || []
    const top = after.filter((s) => s.y < rec.height * 0.3)
    if (top.length === 1 && y + h > rec.height * 0.32) best = top[0]
  }
  if (!best) return
  m.figure = best.figure
  m.fullCaption = m.caption = best.text
  m.heading = best.text.split(/\.\s/)[0]
  m.recovered = true
}
function section(p) {
  const m = p.match,
    full = m.fullCaption || m.caption || ''
  if (m.part) return m.part
  const marks = [...full.matchAll(/(?:^|\s)(?:\(([a-z])\)|([a-h])(?=\s+[A-Z]))\s+/gi)]
  const parts = []
  for (const mark of marks)
    if ((mark[1] || mark[2]).toLowerCase() === String.fromCharCode(97 + parts.length)) parts.push(mark)
  if (parts.length < 2) return m.part || ''
  const names = parts.map((m) => (m[1] || m[2]).toLowerCase())
  const mark = nearbyMark(p.rec.labels || [], p.rect, names)
  const index = names.indexOf(mark?.text)
  if (index < 0) return m.part || ''
  m.figure = (m.figure || '').replace(/[a-z]$/i, '') + names[index]
  m.mark = names[index]
  return full.slice(parts[index].index, parts[index + 1]?.index).trim()
}
export function planFigureViews(panels, context) {
  if (!context) return
  const { primary, titles, refs } = context
  for (const p of panels) {
    const m = p.match
    if (
      p.manual ||
      p.corrected ||
      p.ai ||
      p.overlay?.length ||
      p.id?.startsWith('AF-') ||
      m.predictions?.length
    )
      continue
    recover(p, context)
    const part = section(p)
    const full = m.fullCaption || m.caption || ''
    if (
      !m.figure ||
      !full ||
      !molecule.test(full) ||
      reject.test(part || full) ||
      reject.test(m.heading || '')
    )
      continue
    const scope = clean(part || full)
    const key = m.figure.toLowerCase()
    const ids = new Set([
      ...primary.ids,
      ...m.choices.map((c) => c.id).filter((id) => normalizeId(id) === id)
    ])
    const printed = idList(scope, ids)
    const allCodes = idList(full, ids)
    const rows = [...titles]
    const words = new Set(tokens((m.heading || '') + ' ' + scope))
    const names = rows.map(([id, set]) => [
      id,
      [...set].filter((t) => words.has(t) && rows.filter(([, set]) => set.has(t)).length === 1)
    ])
    const direct = m.direct && p.id
    const multiple = contrast.test(scope) || (!part && contrast.test(full))
    const ranking = new Map()
    const add = (id, value) => {
      if (id && ids.has(id)) ranking.set(id, (ranking.get(id) || 0) + value)
    }
    for (const id of primary.ids) add(id, 1)
    for (const id of printed) add(id, 6)
    for (const id of allCodes) add(id, 1)
    for (const [id, terms] of names) if (terms.length) add(id, terms.some((t) => /\d/.test(t)) ? 5 : 3)
    for (const id of refs.get(key) || []) add(id, 4)
    add(p.id, 3)
    add(p.suggestion?.id, 2)
    const order = [...ranking.keys()].sort((a, b) => ranking.get(b) - ranking.get(a))
    if (!order.length) continue
    for (const id of order) {
      if (!m.choices.some((c) => c.id === id))
        m.choices.push({
          id,
          page: 1,
          source: '论文 DOI 与图注',
          snippet: 'RCSB · ' + primary.doi + ' · ' + id
        })
    }
    const [first, second] = order
    const gap = ranking.get(first) - (ranking.get(second) || 0)
    const clearLabel = printed.length === 1 && (!multiple || !!part) && !m.blocked && !m.mark
    p.focus = {
      doi: primary.doi,
      scope,
      ids: order.slice(0, 5),
      total: order.length,
      weights: Object.fromEntries(ranking),
      gap,
      primary: primary.ids,
      explicit: !!direct || clearLabel,
      comparison: multiple
    }
    if (primary.ids.length === 1 && p.suggestion?.source === '论文 DOI 与图注') continue
    if (direct || m.direct || (p.id && !/^同名图注/.test(m.source))) continue
    const combined =
      overlay.test(scope) && !/\b(?:overlay of (?:the )?(?:map|density)|on the map)\b/i.test(scope)
    if (combined) {
      if (printed.length === 2 && (!m.multiple || part) && !p.id && !p.suggestion) {
        p.overlay = [printed[1]]
        p.suggestion = {
          ...m.choices.find((c) => c.id === printed[0]),
          caption: scope,
          figure: m.figure,
          source: '子图叠合编号'
        }
        delete p.compareIds
      }
      continue
    }
    if (/冲突|组合模型|参考模型/.test(m.reason) || p.id) continue
    if (!part && m.multiple && allCodes.length > 1 && multiple && !m.mark) continue
    if (
      primary.ids.length === 1 &&
      !multiple &&
      !printed.length &&
      !allCodes.length &&
      !m.blocked &&
      !/mutant|variant|different states|schematic|blot|activity assay/i.test(scope)
    ) {
      p.suggestion = {
        ...m.choices.find((c) => c.id === first),
        caption: scope,
        figure: m.figure,
        source: '本文唯一实验条目'
      }
      delete p.compareIds
    } else if (clearLabel && !multiple) {
      p.suggestion = {
        ...m.choices.find((c) => c.id === printed[0]),
        caption: scope,
        figure: m.figure,
        source: '子图图注编号'
      }
      delete p.compareIds
    } else if (
      order.length > 1 &&
      (!m.blocked || part || m.reason === '多个构象') &&
      !/模板|叠合|预测/.test(m.reason)
    ) {
      // A pooled article-level hit is a candidate, never a figure-level label.
      p.compareIds = order.slice(0, 5)
      delete p.suggestion
    }
  }
}
