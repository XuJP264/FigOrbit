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
// Some deposits use the format "domain, PDB: ...". Use these named records
// locally when the article DOI is absent. They cannot seed saved matches.
export function depositionLabels(pages) {
  const labels = new Map()
  for (const page of pages) {
    const text = clean(page.items.map((i) => i.text).join(' '))
    for (const m of text.matchAll(
      /(?:^|[(;])\s*([A-Za-z][\w-]{1,24}),\s*PDB(?:\s+id)?\s*:\s*([1-9]\w{3})\b/gi
    )) {
      if (!/\bdeposited\b/i.test(text.slice(Math.max(0, m.index - 340), m.index + 400))) continue
      const id = normalizeId(m[2])
      if (!id) continue
      const name = m[1].toLowerCase()
      if (!labels.has(name)) labels.set(name, new Set())
      labels.get(name).add(id)
    }
  }
  if (labels.size < 2) return
  return { ids: [...new Set([...labels.values()].flatMap((s) => [...s]))], labels, secondary: true }
}
export function figureContextMap(pages, primary, allowLocal = false) {
  if (!primary && allowLocal) primary = depositionLabels(pages)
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
        if (name) {
          for (const term of tokens(name)) titles.get(id).add(term)
          for (const term of name.match(/\b(?:inhibited|inactive|active|apo|closed|open|unbound)\b/gi) ||
            [])
            titles.get(id).add(term.toLowerCase())
        }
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
  const next = ctx.headers.get(rec.number + 1) || []
  const forward = next.filter((h) => h.y < rec.height * 0.33 && (!m.figure || h.figure === m.figure))
  const note = /(?:see )?(?:legend|caption) (?:on|overleaf|continued)/i.test(m.fullCaption || '')
  if (m.fullCaption && m.figure && !note) return
  if (
    forward.length === 1 &&
    (note || (!m.figure && !(ctx.headers.get(rec.number) || []).length && y + h > rec.height * 0.12))
  ) {
    const h = forward[0]
    m.figure = h.figure
    m.fullCaption = m.caption = h.text
    m.heading = h.text.split(/\.\s/)[0]
    m.recovered = true
    return
  }
  const here = ctx.headers.get(rec.number) || []
  const near = here
    .filter(
      (s) => s.y >= y + h * 0.72 && s.y - y - h < rec.height * 0.58 && s.x < x + w + rec.width * 0.2
    )
    .sort((a, b) => a.y - b.y)
  const best = near[0]
  if (!best) return
  m.figure = best.figure
  m.fullCaption = m.caption = best.text
  m.heading = best.text.split(/\.\s/)[0]
  m.recovered = true
}
function section(p) {
  const m = p.match,
    full = m.fullCaption || m.caption || ''
  if (m.part || !m.figure) return m.part || ''
  // Broken PDF runs can separate a marker from its comma or parentheses.
  // Only use an ordered series and a nearby glyph.
  const normalized = full.replace(/\(\s*([a-z])\s*\)/gi, '($1)').replace(/\b([a-z])\s+,/gi, '$1,')
  const marks = [...normalized.matchAll(/(?:^|\s)(?:\(([a-z])\)|([a-h])(?:,|(?=\s+[A-Z])))\s+/gi)]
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
  return normalized.slice(parts[index].index, parts[index + 1]?.index).trim()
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
    let part = section(p)
    const full = m.fullCaption || m.caption || ''
    // A label immediately following a PDB parenthesis refers to the preceding
    // molecule, e.g. "... (PDB: 1AAA) (A) and ... (PDB: 2BBB) (B)".
    const post = [...full.matchAll(/\(\s*PDB(?:\s+ID)?\s*:?\s*([1-9][a-z\d]{3})\s*\)\s*\(([a-z])\)/gi)]
    if (post.length >= 2 && m.mark) {
      const match = post.find((t) => t[2].toLowerCase() === m.mark.toLowerCase())
      if (match) part = match[0]
    }
    if (!part && !m.mark && m.figure) {
      const letters = [...full.matchAll(/(?:^|[. ;])([a-z]),\s+/gi)]
      const mark = nearbyMark(
        p.rec.labels || [],
        p.rect,
        letters.map((x) => x[1].toLowerCase())
      )
      const i = letters.findIndex((x) => x[1].toLowerCase() === mark?.text)
      if (i >= 0 && letters.length > 1) {
        part = full.slice(letters[i].index, letters[i + 1]?.index)
        m.mark = mark.text
        m.figure = m.figure.replace(/[a-z]$/i, '') + m.mark
      }
    }
    if (
      !m.figure ||
      !full ||
      !molecule.test(full) ||
      reject.test(part || full) ||
      reject.test((m.heading || '').split(/\.\s+[A-Z],/)[0])
    )
      continue
    const scope = clean(part || full)
    if (
      p.id &&
      /^同名图注/.test(m.source) &&
      !primary.ids.includes(p.id) &&
      !m.direct &&
      !contrast.test(scope)
    ) {
      p.id = m.id = ''
      m.reason = '跨图线索冲突'
      delete p.suggestion
    }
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
    if (primary.secondary && !names.some(([, v]) => v.length)) continue
    add(p.id, 3)
    add(p.suggestion?.id, 2)
    const order = [...ranking.keys()].sort((a, b) => ranking.get(b) - ranking.get(a))
    if (!order.length) continue
    for (const id of order) {
      if (!m.choices.some((c) => c.id === id))
        m.choices.push({
          id,
          page: 1,
          source: primary.secondary ? '图注与论文存档' : '论文 DOI 与图注',
          snippet: primary.secondary ? id : 'RCSB · ' + primary.doi + ' · ' + id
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
      comparison: multiple || allCodes.length > 1 || contrast.test(full),
      secondary: !!primary.secondary,
      truncated: order.length > 5
    }
    if (primary.ids.length === 1 && p.suggestion?.source === '论文 DOI 与图注') continue
    if (direct || m.direct || (p.id && !/^同名图注/.test(m.source))) continue
    if (
      part &&
      printed.length === 1 &&
      !overlay.test(scope) &&
      !reject.test(part) &&
      !p.id &&
      !/冲突|预测|参考模型/.test(m.reason) &&
      (!m.blocked || m.reason === '结构叠合')
    ) {
      p.suggestion = {
        ...m.choices.find((c) => c.id === printed[0]),
        caption: scope,
        figure: m.figure,
        source: '子图图注编号'
      }
      delete p.compareIds
      continue
    }
    if (order.length > 5 && gap < 2 && !p.id && !printed.length) {
      delete p.compareIds
      delete p.suggestion
      continue
    }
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
