// Keep the reasons for each ID visible. An ID mentioned in the article might
// belong to a template, a comparison structure or a different conformation.
import { deposits } from './deposits.js'
import { findIds, normalizeId } from './pdb.js'

const clean = (s) =>
  s
    .normalize('NFKC')
    .replace(/[\u0000-\u001f\u00ad]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
const header =
  /^(?:fig(?:ure)?\.?|图)\s*([sS]?\d{1,3})(?=\s|[.:|\u4e00-\u9fff]|$)(?!\s*(?:continued|supplement|\)|,))/i
const compare = /\b(?:compar\w*|superpos\w*|overlay\w*|versus|alignment|different states)\b|比较|对比/i
const molecular =
  /\b(?:structures?|ribbons?|complex(?:es)?|cartoons?|cryo-?EM|architectures?|conformations?|models?|domains?|subunits?|protomers?|surface|atomic|chain|dimer\w*|monomer\w*)\b|结构|模型|复合物/i
const valid = (id) =>
  id && /[a-z]/i.test(id) && !/^\d(?:min|sec|hrs|dpi|kda|rna|dna|mol|amp|bit|dpc|hel|hcl)$/i.test(id)
// A generic "accession code" may identify a different database.
const ids = (text) =>
  findIds(
    text
      .replace(/\baccession (codes?|numbers?)\b/gi, '')
      .replace(/\bPDB[ -]+(?:accession[ -]+)?(?:ids?|codes?|numbers?|entries|no\.?)\b/gi, 'PDB ')
  ).filter(valid)
function dedup(rows) {
  const unique = new Map()
  for (const row of rows) if (!unique.has(row.id)) unique.set(row.id, row)
  return [...unique.values()]
}
function mention(id, text, page, source) {
  const pos = Math.max(0, text.toLowerCase().indexOf(id.toLowerCase()))
  const left = Math.max(0, pos - 98),
    right = pos + id.length + 45
  return {
    id,
    page,
    source,
    snippet: (left ? '…' : '') + text.slice(left, right) + (right < text.length ? '…' : '')
  }
}
function records(text, page, source) {
  return ids(text).map((id) => mention(id, text, page, source))
}

// PDF text can arrive column by column, with labels and captions drawn
// separately. Reconstruct horizontal lines, keeping adjacent columns apart.
function layout(items) {
  const rows = []
  for (const it of items
    .map((t) => ({ ...t, middle: t.y + t.h / 2 }))
    .sort((a, b) => a.middle - b.middle)) {
    let row = rows.at(-1)
    if (!row || it.middle - row.middle > Math.max(2, it.h * 0.38)) {
      row = { middle: it.middle, items: [] }
      rows.push(row)
    }
    row.items.push(it)
  }
  const lines = []
  for (const row of rows) {
    let line
    for (const t of row.items.sort((a, b) => a.x - b.x)) {
      const gap = line ? t.x - line.right : Infinity
      if (!line || gap > Math.max(line.h, t.h) * 1.2) {
        line = { ...t, right: t.x + t.w }
        lines.push(line)
      } else {
        line.text += (gap > 1 ? ' ' : '') + t.text
        line.right = Math.max(line.right, t.x + t.w)
        line.h = Math.max(t.h, line.h)
      }
    }
  }
  return lines
}

// Preserve the individual subcaption when possible. An unlabelled panel
// in a comparison must never inherit another panel's accession by order.
function sections(text) {
  const parts = []
  const marks = [
    ...text.matchAll(
      /(?:^|[.;:]\s*|\s+(?=\())\(?([A-Za-z])(?:\s*[-–]\s*([A-Za-z]))?[).:]?\s+(?=[A-Z0-9\u4e00-\u9fff])/g
    )
  ]
  const title = text.slice(0, marks[0]?.index ?? text.length).trim()
  if (title) parts.push({ label: '', text: title })
  for (const [i, m] of marks.entries()) {
    const s = text.slice(m.index + m[0].length, marks[i + 1]?.index ?? text.length)
    parts.push({ label: m[1], end: m[2], text: s })
  }
  return parts
}
function captions(lines, number) {
  const found = []
  for (let i = 0; i < lines.length; i++) {
    const start = lines[i],
      match = start.text.match(header)
    if (!match) continue
    let text = start.text,
      right = start.right,
      y = start.y
    // A short lower-page caption may flow into a second column with
    // the same baseline and type size. Read each column top to bottom.
    const second = lines[i + 1]
    const columns = [start]
    if (
      start.text.includes('|') &&
      second &&
      !header.test(second.text) &&
      Math.abs(second.y - y) < 0.25 * start.h &&
      Math.abs(second.h - start.h) < 0.1 * start.h &&
      second.x > start.right &&
      second.right - second.x > start.h * 8
    )
      columns.push(second)
    for (const col of columns) {
      if (col !== start) {
        text += ' ' + col.text
        right = col.right
        y = col.y
      }
      for (let j = i + columns.length; j < lines.length && text.length < 4000; j++) {
        const next = lines[j]
        if (next.y - y > start.h * 1.85) break
        if (Math.abs(next.x - col.x) > start.h * 1.3) continue
        if (
          header.test(next.text) ||
          /^DOI:/i.test(next.text) ||
          Math.abs(next.h - start.h) > 0.22 * start.h
        )
          break
        text += ' ' + next.text
        y = next.y
        right = Math.max(right, next.right)
      }
    }
    text = clean(text).replace(/\(\s*([a-z](?:\s*[-–]\s*[a-z])?)\s*\)/gi, '($1)')
    const label = match[1]
    found.push({
      ...start,
      right,
      bottom: y + start.h,
      label,
      text,
      parts: sections(text.slice(match[0].length).replace(/^[\s.|:]+/, '')),
      codes: records(text, number, '图 ' + label + ' 图注')
    })
  }
  return found
}
function nearest(page, [x, y, w, h]) {
  const center = x + w / 2
  const sameColumn = page.captions.filter((s) => s.x < center + w * 0.1 && s.right > center - w * 0.1)
  const below = sameColumn.find((s) => s.y >= y + h * 0.75 && s.y - y - h < page.height * 0.65)
  if (below) return below
  // Also accept a heading immediately above the panel if no competing
  // caption follows it. Nearby unrelated body mentions remain suggestions.
  if (sameColumn.length === 1) {
    const [above] = sameColumn,
      gap = y - above.bottom
    if (above.codes.length && gap >= -above.h && gap < 3 * above.h) return above
  }
}

function subfigure(page, cap, [x, y, w, h]) {
  if (!cap) return
  // A single letter near the top left can label a whole row of views.
  const letters = page.items
    .filter(
      (t) =>
        /^[a-z]$/i.test(t.text) &&
        t.x <= x + 0.25 * w &&
        t.x >= x - w * 1.6 &&
        t.y >= y - 0.32 * h &&
        t.y <= y + 0.19 * h &&
        t.h >= cap.h * 0.85
    )
    .sort((a, b) => Math.abs(a.x - x) + Math.abs(a.y - y) - Math.abs(b.x - x) - Math.abs(b.y - y))
  const key = letters[0]?.text.toLowerCase()
  if (!key) return
  const part = cap.parts.find(
    (p) => p.label && p.label.toLowerCase() <= key && key <= (p.end || p.label).toLowerCase()
  )
  if (part) return { label: key, text: part.text, range: !!part.end }
}

function localCodes(page, [x, y, w, h], known) {
  const found = []
  for (const line of page.lines) {
    const cx = (line.x + line.right) * 0.5,
      cy = line.y + line.h * 0.5
    if (
      cx < x ||
      cx > x + w ||
      cy < y - Math.min(h * 0.28, w * 0.25) ||
      cy > y + h ||
      line.right - line.x > w * 1.15 ||
      header.test(line.text)
    )
      continue
    const text = line.text
    const local = ids(text)
    const bare = normalizeId(text.replace(/^\(|\)$/g, ''))
    if (!local.length && valid(bare) && known.has(bare)) local.push(bare)
    for (const id of local) found.push(mention(id, text, page.number, '图内编号'))
  }
  return dedup(found)
}

// Connect *exact* short molecule names across captions. Only learn aliases
// when one distinct name precedes an explicit code in the same subcaption.
function names(text) {
  return new Set(
    [...text.matchAll(/\b[A-Za-z]{2,}\d[A-Za-z\d]*\b/g)]
      .map((m) => m[0])
      .filter((s) => s.length >= 4 && /[A-Z]/.test(s))
  )
}
function aliasIndex(pages) {
  const index = new Map()
  for (const p of pages.values())
    for (const c of p.captions)
      for (const part of c.parts) {
        const found = ids(part.text)
        if (found.length !== 1 || part.end) continue
        const before = part.text
          .split(/\bPDB\b/i)[0]
          .split(/[.;]\s+/)
          .at(-1)
        const tokens = [...names(before)]
        if (tokens.length !== 1) continue
        const token = tokens[0]
        if (!index.has(token)) index.set(token, [])
        index
          .get(token)
          .push(mention(found[0], part.text, p.number, '同名图注 · 图 ' + c.label + part.label))
      }
  return index
}

// Some data availability sections name multiple deposited models. Only pair
// the names by order when the authors explicitly say "respectively". Dataset
// titles adjacent to RCSB links can also provide an exact phrase.
function namedModels(text, page, records) {
  const names = []
  function associate(title, code) {
    const id = normalizeId(code)
    const label = title
      .replace(/^structure of (?:the )?/i, '')
      .replace(/ \(model\)$/i, '')
      .trim()
    const record = records.find((r) => r.id === id)
    if (record && label.length >= 4 && /[A-Z]/.test(label) && /[\d:-]|[a-z][A-Z]|[A-Z]{2}/.test(label))
      names.push({ label, record: { ...record, source: '存档名称' } })
  }
  const pair =
    /\b(?:models|structures|coordinates) of ([^.,;]{3,50}?) and ([^.,;]{3,50}?) (?:were|are|have been) deposited [^.;]{1,85}?\b([1-9][a-z0-9]{3}) and ([1-9][a-z0-9]{3}),?\s+respectively\b/gi
  for (const m of text.matchAll(pair)) {
    if (/\band\b/i.test(m[2])) continue
    associate(m[1], m[3])
    associate(m[2], m[4])
  }
  const link =
    /\b(?:19|20)\d\d ([^.;]{4,95}?) https?:\/\/(?:www\.)?rcsb\.org\/\s*structure\/\s*([1-9][a-z0-9]{3})\b/gi
  for (const m of text.matchAll(link)) associate(m[1], m[2])
  return names
}

function fromNames(models, caption) {
  const found = []
  for (const { label, record } of models) {
    const i = caption.indexOf(label)
    if (i === -1) continue
    // Avoid matching a shorter, unbound name inside a longer complex.
    if (/[\w:-]/.test(caption[i - 1] || '') || /[\w:-]/.test(caption[i + label.length] || '')) continue
    found.push(record)
  }
  return found
}

export function paperIndex(pages) {
  const byPage = new Map(),
    stored = [],
    all = [],
    models = []
  for (const page of pages) {
    const items = page.items.filter((t) => t.text?.trim()).map((t) => ({ ...t, text: clean(t.text) }))
    const text = clean(items.map((t) => t.text).join(' '))
    const lines = layout(items)
    const codes = records(text, page.number, '本页提及')
    const entries = deposits(text, page.number)
      .filter((d) => valid(d.id))
      .map((d) => ({ ...d, source: '存档记录' }))
    stored.push(...entries)
    if (entries.length) models.push(...namedModels(text, page.number, entries))
    all.push(...codes.map((d) => ({ ...d, source: '全文提及' })))
    byPage.set(page.number, { ...page, items, lines, codes, captions: captions(lines, page.number) })
  }
  const depositsOnly = dedup(stored),
    document = dedup([...depositsOnly, ...all])
  const known = new Set(document.map((row) => row.id)),
    aliases = aliasIndex(byPage)
  return (number, rect) => {
    const p = byPage.get(number)
    if (!p)
      return {
        id: '',
        page: number,
        source: '无编号',
        snippet: '',
        choices: [],
        caption: '',
        figure: ''
      }
    const cap = nearest(p, rect),
      part = subfigure(p, cap, rect)
    const figure = cap ? cap.label + (part?.label || '') : ''
    const caption = part?.text || cap?.text || ''
    const local = localCodes(p, rect, known)
    const panel =
      part && !(part.range && compare.test(cap.text))
        ? records(part.text, number, '图 ' + figure + ' 图注')
        : []
    const captionIds = cap?.codes || []
    // Prefer corroborating descriptions with the same state (e.g. binary
    // complex) for the displayed citation. Distinct codes still stay tied.
    const state = caption
      .match(/\b(?:binary|ternary|holo|apo|closed|open|bound|unbound)\b/i)?.[0]
      .toLowerCase()
    const matches = [...names(caption)].flatMap((name) => aliases.get(name) || [])
    matches.push(...fromNames(models, caption))
    if (state)
      matches.sort(
        (a, b) =>
          Number(b.snippet.toLowerCase().includes(state)) -
          Number(a.snippet.toLowerCase().includes(state))
      )
    const related = dedup(matches)
    const direct = dedup([...local, ...panel])
    if (
      local.length &&
      !panel.length &&
      captionIds.length &&
      !local.some((row) => captionIds.some((item) => item.id === row.id)) &&
      cap.parts.length === 1
    )
      direct.push(...captionIds)
    const comparison = compare.test(cap?.text || '')
    let candidates = direct
    if (!direct.length && !comparison) {
      if (captionIds.length) {
        if (cap.parts.length === 1 || cap.parts.some((s) => !s.label && ids(s.text).length))
          candidates = captionIds
      } else if (related.length) candidates = related
      else if (
        molecular.test(cap?.text || '') &&
        !/\b(?:schematic|diagram|secondary structure|close-up|superimposed)\b/i.test(part?.text || '')
      )
        candidates = depositsOnly
    }
    const winner = candidates.length === 1 ? candidates[0] : null
    const choices = dedup([
      ...candidates,
      ...local,
      ...panel,
      ...captionIds,
      ...related,
      ...depositsOnly,
      ...p.codes,
      ...document
    ])
    return {
      ...(winner || { id: '', page: number, source: choices.length ? '待确认' : '无编号', snippet: '' }),
      choices,
      caption,
      figure
    }
  }
}
