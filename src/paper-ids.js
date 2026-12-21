// Keep the reasons for each ID visible. An ID mentioned in the article might
// belong to a template, a comparison structure or a different conformation.
import {
  conflicts,
  constructMatches,
  depositModels,
  distinguish,
  figureContext,
  frontReferences,
  stateModels,
  stateMatch,
  tableModels
} from './paper-evidence.js'
import { nearbyMark } from './paper-glyphs.js'
import { deposits } from './deposits.js'
import { findIds, normalizeId } from './pdb.js'

const clean = (s) =>
  s
    .normalize('NFKC')
    .replace(/[\u0000-\u001f\u00ad]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
const header =
  /^(?:fig(?:ure)?\.?|video|图)\s*([sS]?\d{1,3})(?=\s|[.:|\u4e00-\u9fff]|$)(?!\s*(?:continued|supplement|\)|,))/i
const compare = /\b(?:compar\w*|superpos\w*|overlay\w*|versus|alignment|different states)\b|比较|对比/i
const molecular =
  /\b(?:overview|structures?|ribbons?|complex(?:es)?|cartoons?|cryo-?EM|architectures?|conformations?|models?|domains?|subunits?|protomers?|surface|atomic|chain|dimer\w*|monomer\w*)\b|结构|模型|复合物/i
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
function layout(items, gapRatio = 1.2) {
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
      if (!line || gap > Math.max(line.h, t.h) * gapRatio) {
        line = { ...t, right: t.x + t.w }
        lines.push(line)
      } else {
        line.text += (gap > 1 ? ' ' : '') + t.text
        line.right = Math.max(line.right, t.x + t.w)
        line.h = Math.max(t.h, line.h)
      }
    }
  }
  for (const line of lines)
    line.text = line.text
      .replace(/^F I G U R E (?=\d)/i, 'Figure ')
      .replace(/^T A B L E (?=\d)/i, 'Table ')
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
    text = clean(text)
      .split(/The online version of this article includes|Figure supplement \d/i)[0]
      .replace(/\(\s*([a-z](?:\s*[-–]\s*[a-z])?)\s*\)/gi, '($1)')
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
  // A chain identifier inside prose can arrive as a single PDF text item.
  // A panel label starts a line and may precede a protein name.
  const letters = page.items
    .filter(
      (t) =>
        /^[a-z]$/i.test(t.text) &&
        page.lines.some((l) => l.x === t.x && l.y === t.y) &&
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
        // A plural list can be truncated by intervening citations. Its first
        // code is not an alias for the protein being compared in this panel.
        if (/\bPDB\s+(?:entries|IDs|codes|accessions|structures)\b/i.test(part.text)) continue
        if (
          /\b(?:from|using|taken from|borrowed from|docked into|ligand of|substituted from)\s+(?:the\s+)?PDB\b/i.test(
            part.text
          )
        )
          continue
        const before = part.text
          .split(/\bPDB\b/i)[0]
          .split(/[.;]\s+/)
          .at(-1)
        const tokens = [...names(before)]
        if (
          tokens.length !== 1 ||
          /\b(?:with that|versus|compared (?:with|to)|comparison (?:with|to)|as (?:in|seen in)|from the|corresponding to|similar to)\b/i.test(
            before
          )
        )
          continue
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

// Panels can inherit their model through a chain of "As in (b)" references.
function inheritsPrediction(cap, caption, prediction) {
  const seen = new Set()
  let text = caption
  while (text) {
    const key = text.match(/^As in \(([a-z])\)/i)?.[1]?.toLowerCase()
    if (!key || seen.has(key)) return false
    seen.add(key)
    text = cap?.parts.find((t) => t.label?.toLowerCase() === key)?.text
    if (text && prediction.test(text)) return true
  }
  return false
}

export function paperIndex(pages) {
  const byPage = new Map(),
    stored = [],
    all = [],
    models = []
  for (const page of pages) {
    const items = page.items.filter((t) => t.text?.trim()).map((t) => ({ ...t, text: clean(t.text) }))
    const text = clean(items.map((t) => t.text).join(' '))
    const lines = layout(items, 1.42)
    stored.push(...frontReferences(lines, page.number, text))
    const codes = records(text, page.number, '本页提及')
    const described = [...depositModels(text, page.number), ...stateModels(text, page.number)]
    models.push(...described)
    stored.push(...described.map((m) => m.record))
    const entries = deposits(text, page.number)
      .filter((d) => valid(d.id))
      .map((d) => ({ ...d, source: '存档记录' }))
    stored.push(...entries)
    if (entries.length) models.push(...namedModels(text, page.number, entries))
    all.push(...codes.map((d) => ({ ...d, source: '全文提及' })))
    byPage.set(page.number, { ...page, items, lines, codes, captions: captions(lines, page.number) })
  }
  const declared = new Set(stored.map((m) => m.id))
  for (const page of byPage.values()) {
    if (!page.lines.some((l) => /^Table\s+\d+/i.test(l.text))) continue
    const table = tableModels({ ...page, lines: layout(page.items, 0.65) }, declared)
    models.push(...table)
    stored.push(...table.map((m) => m.record))
  }
  const explicit = models.filter((m) => m.record.source === '存档名称')
  const depositIds = new Set(stored.map((m) => m.id))
  const { references, composites } = figureContext(byPage, models, depositIds)
  const depositsOnly = dedup(stored),
    document = dedup([...depositsOnly, ...all])
  const known = new Set(document.map((row) => row.id)),
    aliases = aliasIndex(byPage)
  return (number, rect, optical = {}) => {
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
    let cap = nearest(p, rect)
    // A publisher may set the figure number alone in smaller type. Rejoin
    // only its own continuation lines, preserving the original PDB path.
    if (optical.prediction && !cap) {
      const [x, y, w, h] = rect
      const after = p.captions.filter(
        (c) =>
          c.y > y + h * 0.75 &&
          c.y - y - h < p.height * 0.53 &&
          /^(?:fig(?:ure)?\.?\s*\d+)[.:]?$/i.test(c.text)
      )
      const heading = after[0]
      if (heading) {
        let bottom = heading.y + heading.h
        const parts = []
        for (const line of p.lines) {
          if (line.y <= heading.y) continue
          if (line.y - bottom > heading.h * 1.2 || header.test(line.text)) break
          if (Math.abs(line.x - heading.x) > heading.h * 1.8) continue
          if (parts.length >= 14 || line.h > heading.h * 1.7) break
          parts.push(line.text)
          bottom = line.y + line.h
        }
        const text = parts.join(' ')
        if (text && !records(text, number, '').length)
          cap = { ...heading, text: heading.text + ' ' + text, parts: sections(text) }
      }
      if (!cap) {
        const beside = p.captions.filter(
          (c) =>
            c.x >= x + w * 0.85 &&
            c.x < x + w + p.width * 0.17 &&
            c.y < y + h &&
            c.bottom >= y &&
            /AlphaFold|protein model|structure/i.test(c.text) &&
            !c.codes.length
        )
        if (beside.length === 1) cap = beside[0]
      }
    }
    if (!cap && optical.prediction && p.captions.length === 1) {
      const single = p.captions[0]
      const gap = single.y - rect[1] - rect[3]
      if (
        gap > -rect[3] * 0.2 &&
        gap < p.height * 0.45 &&
        !single.codes.length &&
        /AlphaFold|tertiary structure|protein model|structure/i.test(single.text)
      )
        cap = single
    }
    let part = subfigure(p, cap, rect)
    let mark
    if (!part && optical.labels?.length && cap) {
      const byLabel = new Map(
        cap.parts.filter((q) => q.label && !q.end).map((q) => [q.label.toLowerCase(), q])
      )
      if (byLabel.size >= 2) {
        mark = nearbyMark(optical.labels, rect, [...byLabel.keys()])
        if (mark) part = { ...byLabel.get(mark.text), label: mark.text }
      }
    }
    const figure = cap ? cap.label + (part?.label || '') : ''
    const caption = part?.text || cap?.text || ''
    const local = localCodes(p, rect, known)
    for (const g of optical.labels || []) {
      if (
        !known.has(g.text) ||
        g.x < rect[0] ||
        g.x + g.w > rect[0] + rect[2] ||
        g.y < rect[1] - 35 ||
        g.y > rect[1] + rect[3]
      )
        continue
      if (!local.some((m) => m.id === g.text))
        local.push(mention(g.text, '图内识别 · ' + g.text, number, '图内编号 OCR'))
    }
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
    const heading = cap?.parts.find((part) => !part.label)?.text || ''
    const scoped = cap?.parts.length > 1 && heading
    const context = part ? heading + ' ' + part.text : scoped ? heading : caption
    const matches = [...names(context)].flatMap((name) => aliases.get(name) || [])
    matches.push(...fromNames(explicit, context))
    if (
      !part &&
      cap?.parts.length > 1 &&
      /\b(?:cryo-?EM|structure of|architecture of)\b/i.test(heading) &&
      !compare.test(caption)
    )
      matches.push(...fromNames(explicit, caption))
    const identified = distinguish(models, depositIds, context)
    if (
      !part &&
      heading &&
      !/\b(?:state\s*\d|class\s*\d|closely resembles|highly resembles)\b/i.test(caption) &&
      /\b(?:cryo-?EM|ribbon|structure of|structural)\b/i.test(heading)
    )
      identified.push(...distinguish(models, depositIds, caption))
    if (
      !identified.length &&
      cap &&
      !/^Video/i.test(cap.text) &&
      !/\b(?:mutant|deletion|variant|overlaid|compared|wild[- ]type)\b/i.test(context) &&
      !/Δ/.test(context)
    )
      identified.push(
        ...(references.get(cap.label + '*') || []).filter((h) => constructMatches(h, models, caption)),
        ...(references.get(figure) || []),
        ...(part ? references.get(cap.label) || [] : [])
      )
    matches.push(...identified)
    if (state)
      matches.sort(
        (a, b) =>
          Number(b.snippet.toLowerCase().includes(state)) -
          Number(a.snippet.toLowerCase().includes(state))
      )
    const related = dedup(matches)
    // Restrict OCR words to the current view. A candidate label must
    // independently occur in the text layer, with an unambiguous mapping.
    const printed = (optical.labels || []).filter(
      (t) =>
        t.word &&
        t.x + t.w * 0.5 >= rect[0] &&
        t.x + t.w * 0.5 <= rect[0] + rect[2] &&
        t.y >= rect[1] - Math.min(45, rect[3] * 0.22) &&
        t.y < rect[1] + rect[3]
    )
    const lookup = new Set(printed.map((t) => t.word.toLowerCase()))
    const visual = []
    for (const [name, entries] of aliases)
      if (lookup.has(name.toLowerCase())) {
        for (const row of entries)
          if (depositIds.has(row.id)) visual.push({ ...row, source: '图内蛋白名 OCR · ' + name })
      }
    for (const model of models)
      if (model.label && lookup.has(model.label.toLowerCase()) && depositIds.has(model.record.id))
        visual.push({ ...model.record, source: '图内标签 OCR · ' + model.label })
    const classes = cap ? stateMatch(models, p, rect, caption) : []
    if (!local.length && !panel.length) classes.push(...visual)
    const sameCaption =
      !part && cap && !compare.test(cap.text) && !/template|reference|previously/i.test(cap.text)
        ? captionIds.filter(
            (c) =>
              declared.size === 1 &&
              declared.has(c.id) &&
              captionIds.length === 1 &&
              /\baccession (?:number|code)/i.test(cap.text)
          )
        : []
    const primaryCode =
      !part &&
      cap &&
      !compare.test(heading) &&
      !/template|reference|previously|homolog/i.test(heading) &&
      captionIds.length === 1 &&
      declared.size === 1 &&
      declared.has(captionIds[0].id) &&
      ids(heading).includes(captionIds[0].id)
        ? captionIds
        : []
    const direct = dedup([...local, ...panel, ...classes, ...sameCaption, ...primaryCode])
    if (
      local.length &&
      !panel.length &&
      captionIds.length &&
      !local.some((row) => captionIds.some((item) => item.id === row.id)) &&
      cap.parts.length === 1
    )
      direct.push(...captionIds)
    // If the author distinguishes different molecules by panel letter but
    // those letters are baked into a raster, a name shared with another
    // figure identifies at most one member. Do not apply it to every box.
    const differentSubjects =
      !part &&
      /\([a-z]\)\s+(?:and|versus|or)\s+(?:two|three|four|five|six|other|[1-9])\b[^.;]{1,80}\([a-z][-–][a-z]\)/i.test(
        caption
      )
    const comparison =
      differentSubjects ||
      compare.test(part?.text || cap?.text || '') ||
      (compare.test(heading) && !related.length)
    const overlay =
      /\b(?:superimpos\w*|superpos\w*|overla(?:y(?:s|ed)?|id)(?! (?:a )?(?:density|map))|aligned (?:to|with)|combined model|composite model)\b/i
    const prediction =
      /\b(?:AlphaFold\d*|predicted (?:protein )?(?:structure|model)|(?:MD|molecular dynamics) simulations?|schematic model|homology model|docking model|variability analysis|conformational dynamics)\b/i
    const competingStates =
      !!mark &&
      depositIds.size > 1 &&
      /(?:\bleft\b.*\bright\b|\bstate\s*\d\b|\bclass\s*\d\b.*\bclass\s*\d\b)/i.test(caption)
    const composite = [...composites].some((name) => (cap?.text || '').toLowerCase().includes(name))
    const variants = !part && /\bwild[ -]type\b/i.test(caption) && /\bmutant\b/i.test(caption)
    const mixed =
      !part &&
      !classes.length &&
      /\b(?:highly resembles|closely resembles|different states|state\s*\d|class(?:es)?\s*\d)\b/i.test(
        caption
      )
    const secondary =
      /\b(?:et al\.|template (?:model|structure|\(PDB)|starting model|previously (?:published|reported|determined)|phasing model)\b/i.test(
        caption
      )
    const combined =
      !direct.length &&
      /\b(?:superposition|superimpos\w+|alignment of|overlay of)\b/i.test(cap?.text || '') &&
      /\b(?:structural changes|transition|conformational changes|movements|motion)\b/i.test(
        cap?.text || ''
      )
    const unsupported =
      combined ||
      competingStates ||
      (!!mark && depositIds.size > 1 && !direct.length && captionIds.length > 0 && !panel.length) ||
      /\b(?:model of .{1,34}oligomerization|oligomeric states of|proposed mechanism)\b/i.test(
        cap?.text || ''
      ) ||
      secondary ||
      overlay.test(heading) ||
      variants ||
      mixed ||
      composite ||
      overlay.test(caption) ||
      prediction.test(caption.replace(/\bpredicted secondary structure[^.]*?\bAlphaFold\d*/gi, '')) ||
      (!classes.length && /\b(?:focused classification|multiple (?:3D )?classes)\b/i.test(caption)) ||
      inheritsPrediction(cap, caption, prediction) ||
      prediction.test(heading)
    let candidates = direct
    if (!direct.length && !comparison) {
      if (part && !panel.length && related.length && captionIds.length && !compare.test(heading))
        candidates = related
      else if (captionIds.length) {
        if (cap.parts.length === 1 || cap.parts.some((s) => !s.label && ids(s.text).length))
          candidates = captionIds
      } else if (related.length) candidates = related
      else if (
        molecular.test(cap?.text || '') &&
        !/\b(?:schematic|secondary structure|superimposed)\b/i.test(part?.text || '')
      )
        candidates = declared.size ? depositsOnly : []
    }
    // A stray reference in another subfigure must not become a paper-wide
    // label. At the same time a local "Left: ... (PDB ID: ...)" takes
    // precedence over the newly deposited entry.
    if (
      optical.vision &&
      !part &&
      cap &&
      !direct.length &&
      captionIds.length &&
      !captionIds.some((t) => t.id === candidates[0]?.id) &&
      !related.length
    )
      candidates = []
    if (
      optical.vision &&
      !part &&
      cap &&
      !direct.length &&
      captionIds.length === 1 &&
      !comparison &&
      /\b(?:Left|Right)\s*:\s*.{0,145}\b(?:cryo-?EM|crystal|structure of)\b.{0,155}\bPDB/i.test(
        caption
      ) &&
      !/template|reference model|similar to|using (?:the )?(?:structure|model)/i.test(caption)
    ) {
      candidates = captionIds
    }
    if (
      mark &&
      candidates.length &&
      !direct.length &&
      depositIds.size > 1 &&
      /pocket|close[- ]?up|electrostatic/i.test(caption)
    )
      candidates = []
    const incompatible =
      !direct.length &&
      candidates.length === 1 &&
      conflicts(context, candidates[0].snippet, candidates[0].source === '首页 PDB 记录')
    const winner =
      !incompatible && !unsupported && (!differentSubjects || local.length) && candidates.length === 1
        ? candidates[0]
        : null
    let reason = ''
    if (!winner) {
      if (incompatible) reason = '构象或配体冲突'
      else if (unsupported)
        reason = secondary
          ? '参考模型'
          : variants || mixed
            ? '多个构象'
            : composite
              ? '组合模型'
              : combined || overlay.test(context) || overlay.test(caption)
                ? '结构叠合'
                : '预测或动态模型'
      else if (direct.length > 1) reason = '图内编号冲突'
      else if (!cap) reason = '缺少图注'
      else if (comparison || captionIds.length > 1) reason = '多结构比较'
      else if (related.length > 1 || depositIds.size > 1) reason = '多个存档'
      else if (!depositIds.size && !captionIds.length) reason = '无存档依据'
      else reason = '图注证据不足'
    }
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
      deposits: depositsOnly.map((m) => m.id),
      captionIds: captionIds.map((m) => m.id),
      blocked: !!(
        unsupported ||
        differentSubjects ||
        local.length > 1 ||
        direct.length > 1 ||
        incompatible
      ),
      mark: mark?.text || '',
      heading,
      fullCaption: cap?.text || '',
      sections: cap?.parts || [],
      part: part?.text || '',
      multiple: !!(cap?.parts.length > 1 && !part),
      direct: !!direct.length,

      reason,
      caption,
      figure
    }
  }
}
