// Structured evidence that can be recovered from the PDF without a network
// request. Keep the record and its source page together for the correction UI.
import { normalizeId } from './pdb.js'

const code = String.raw`(?:pdb_[\da-z]{8}|[1-9][\da-z]{3})`
const valid = (s) => /[A-Za-z]/.test(s) && !/^\d(?:min|sec|hrs|dpi|kda|rna|dna|mol)$/i.test(s)
const canonical = (s) =>
  s
    .normalize('NFKC')
    .replace(/[‐‑‒–—−]/g, '-')
    .replace(
      /\b(respec|struc|reconstruc|coordi|depos|acces)-\s+(tively|tures?|tion|nates?|ited|sion)\b/gi,
      '$1$2'
    )
    .replace(/\s*([:/-])\s*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()

function model(label, id, page, source, snippet) {
  return {
    label: canonical(label),
    record: { id: normalizeId(id), page, source, snippet: snippet.trim().slice(0, 210) }
  }
}

// Lists can be much longer than a proximity window if maps and local
// reconstructions are interleaved. Read the entire deposit sentence, not
// subsequent methods or reference paragraphs.
export function depositModels(text, page) {
  const all = []
  const s = canonical(text)
  for (const row of s.matchAll(/\b([a-zA-Z][\w-]{1,20}-\d\.\d{1,3}):\s*([1-9]\w{3})\s+and EMD-\d+\b/g)) {
    if (valid(row[2]) && /accession numbers?/i.test(s.slice(Math.max(0, row.index - 550), row.index)))
      all.push(model(row[1], row[2], page, '存档分辨率', row[0]))
  }
  for (const sentence of s.split(/[.!?]\s+(?=[A-Z])/)) {
    if (
      !/\b(?:deposited|submitted|available|assigned)\b/i.test(sentence) ||
      !/\b(?:PDB|Protein Data Bank)\b/i.test(sentence)
    )
      continue
    // Group the IDs by the named complex, even if multiple states share
    // that name. A match to a group with more than one ID remains unresolved.
    const complex = sentence.match(
      /\b(?:atomic coordinates|structures?) of (?:the )?([\w-]{4,55}) complex [^.;]{1,160}?deposited [^.;]{0,135}?\bPDB:\s*((?:[1-9][A-Z0-9]{3}(?:, | and )?)+)/i
    )
    if (complex) {
      for (const token of complex[2].match(/\b[1-9][A-Z0-9]{3}\b/gi) || [])
        if (valid(token)) all.push(model(complex[1], token, page, '存档复合物', complex[0]))
    }
    const pairs = new RegExp('\\b(' + code + ')\\s*\\(([^();]{2,90})\\)', 'gi')
    for (const m of sentence.matchAll(pairs)) {
      if (
        !valid(m[1]) ||
        /(?:EMD|EMDB|EMPIAR)-?$/i.test(sentence.slice(0, m.index)) ||
        /\b(?:map|resolution|template|reference|data bank|see|https?)\b/i.test(m[2])
      )
        continue
      if (
        !/\b(?:model|complex|structure|state|bound|apo|alone)\b/i.test(m[2]) &&
        !(/\b(?:atomic coordinates|models?)\b/i.test(sentence) && /[A-Z]{2,}\d/.test(m[2])) &&
        !/PDB\s*(?:ID)?\s*[: -]?\s*$/i.test(sentence.slice(0, m.index))
      )
        continue
      all.push(model(m[2].replace(/\s+(?:atomic )?model$/i, ''), m[1], page, '存档说明', m[0]))
    }
  }
  // "Map of X ... EMD-N. The corresponding atomic coordinates ... PDB Y."
  // Require a single map and a single accession and an explicit coreference.
  const map =
    /\b(?:cryo-?EM |density |EM )?map of (?:the )?([^.;]{3,95}?) (?:was|has been|is) deposited [^.;]{0,145}?\bEMD-?\s*\d+\.\s+(?:The )?(?:corresponding (?:atomic )?(?:model|coordinates?)|(?:atomic )?coordinates? of (?:the |this )?complex) (?:has been|have been|is|are|was|were) deposited [^.;]{0,145}\./gi
  for (const m of s.matchAll(map)) {
    if (!/\b(?:PDB|Protein Data Bank)\b/i.test(m[0])) continue
    const tokens = [...m[0].matchAll(new RegExp('\\b' + code + '\\b', 'gi'))].filter((t) => valid(t[0]))
    if (tokens.length === 1)
      all.push(model(m[1], tokens[0][0], page, '对应密度图', m[1] + ' · ' + m[0].split('. ')[1]))
  }
  // Explicitly paired map names and corresponding coordinates. Never infer
  // the order of arbitrary lists of accessions.
  const linked =
    /\b(?:density |cryo-?EM )?maps? of (?:the )?([^.;]{3,68}?) and (?:the )?([^.;]{3,68}?) (?:have been|were|are) deposited [^.;]{0,125}?\bEMD-?\s*\d+ and EMD-?\s*\d+,? respectively\.\s+(?:The )?corresponding atomic (?:coordinates|models) (?:have been|were|are) deposited [^.;]{0,110}?(?:PDB|Protein Data Bank) [^.;]{0,45}?\b([1-9][\da-z]{3}) and ([1-9][\da-z]{3})\./gi
  for (const m of s.replace(/\s*\[https?:[^\]]+\]/g, '').matchAll(linked)) {
    if (/\band\b/i.test(m[2]) || !valid(m[3]) || !valid(m[4])) continue
    for (let i = 1; i <= 2; i++)
      all.push(
        model(m[i], m[i + 2], page, '对应存档顺序', m[1] + ' / ' + m[2] + ' · ' + m[3] + ' / ' + m[4])
      )
  }
  return all
}

// A table cell is associated only with the header directly above it. Missing
// cells, spanning columns and missing codes must not shift the other IDs.
export function tableModels(page, deposits) {
  const rows = []
  const heads = page.lines.filter((l) => /^Table\s+\d+\b/i.test(l.text))
  if (!heads.length) return rows
  const marker =
    /\bPDB(?:[ -]?(?:accession |entry )?(?:ID|code|number)s?)?\s*[: -]?\s*([1-9][a-z0-9]{3})\b/i
  for (const cell of page.lines) {
    const header = heads.findLast((h) => h.y < cell.y && cell.y - h.y < page.height * 0.52)
    if (!header) continue
    const raw = cell.text.match(marker)?.[1] || cell.text
    const id = normalizeId(raw)
    if ((cell.text.match(/\b[1-9][a-z\d]{3}\b/gi)?.length || 0) > 1) continue
    if (!id || !valid(id) || /initial model|template/i.test(cell.text)) continue
    if (
      page.lines.some(
        (l) =>
          Math.abs(l.y - cell.y) < cell.h * 0.5 && /initial model|starting model|template/i.test(l.text)
      )
    )
      continue
    const y = cell.y
    const explicit = marker.test(cell.text)
    const rowLabel = page.lines.find(
      (c) =>
        c.x < cell.x &&
        Math.abs(c.y - y) < 1.6 * cell.h &&
        /^PDB(?: |-|$)/i.test(c.text) &&
        !marker.test(c.text)
    )
    if (!explicit && !rowLabel) continue
    if (
      !deposits.has(id) &&
      (deposits.size ||
        !explicit ||
        !/\b(?:validation|statistics|refinement|data collection)\b/i.test(header.text))
    )
      continue
    const top = page.lines.filter(
      (t) =>
        t.y > header.y + header.h * 0.6 &&
        t.y < header.y + header.h * 6 &&
        t.y < y - cell.h * 0.5 &&
        Math.abs(t.x - cell.x) < cell.h * 1.2 &&
        t.right - t.x < page.width * 0.46
    )
    if (!top.length) continue
    const title = []
    for (const t of top) {
      if (title.length && t.y - title.at(-1).y > cell.h * 1.4) break
      if (
        page.lines.some(
          (l) =>
            l.x < cell.x - 1.2 * cell.h &&
            Math.abs(l.y - t.y) < cell.h * 0.55 &&
            /^(?:Microscope|Voltage|Magnification|Data collection)/i.test(l.text)
        )
      )
        break
      if (
        /\b(?:Microscope|EMDB accession|PDB|data collection|magnification|processing|voltage)\b/i.test(
          t.text
        )
      )
        break
      title.push(t)
    }
    const label = title
      .map((t) => t.text)
      .join(' ')
      .split(/\s*\(?\bEM(?:DB|D)[-: ]/i)[0]
      .trim()
    if (!label || label.length > 105 || !/[A-Za-z]{2}/.test(label) || /^\d/.test(label)) continue
    const table = header.text.match(/^Table\s+\d+/i)[0]
    const entry = model(label, id, page.number, '表格列名', table + ' · ' + label + ' · ' + cell.text)
    const resolution = page.lines.find(
      (t) => t.y > y && t.y < y + page.height * 0.4 && /^Map resolution\s*\([ÅA]\)$/i.test(t.text)
    )
    if (resolution) {
      const cellValue = page.lines.find(
        (t) =>
          Math.abs(t.y - resolution.y) < cell.h * 0.5 &&
          Math.abs(t.x - cell.x) < cell.h &&
          /^\d\.\d{1,2}$/.test(t.text)
      )
      if (cellValue) entry.resolution = Number(cellValue.text)
    }
    rows.push(entry)
  }
  return rows
}

const tokens = (s) =>
  canonical(s)
    .replace(/\b([A-Z][a-z])(?=[A-Z])/g, '$1 ')
    .replace(/\b(state|class|form)\s+([0-9]+)\b/gi, '$1$2')
    .replace(/\bnanodiscs?\b/gi, 'nanodisc')
    .replace(/\bdetergents?\b/gi, 'detergent')
    .match(/[A-Za-zΑ-ω][A-Za-z0-9Α-ω]*/g) || []
const significant = (t) =>
  t.length >= 2 &&
  !/^(?:EM|PDB|DNA|RNA|EMDB|RCSB|GTP|ATP|ID|Å|EMD|WT|CTD|NTD|the|At|As|An|In|By|Of|To|We|On|Is|It|If|Or|No|So|Be|Do)$/i.test(
    t
  ) &&
  (/^[A-Z][a-z]$|[a-z][A-Z]|[A-Z].*[0-9]|[A-Z]{2}|[0-9].*[A-Z]/.test(t) ||
    /^(?:open|closed|apo|holo|ternary|binary|dimer|monomer|trimer|tetramer|nanodisc|detergent|state\d+|class\d+|form\d+)$/i.test(
      t
    ))
const features = (s) =>
  new Set(
    tokens(s)
      .filter(significant)
      .map((t) => t.toLowerCase())
  )
const entity = (t) =>
  !/^(?:open|closed|apo|holo|ternary|binary|dimer|monomer|trimer|tetramer|nanodisc|detergent|state\d+|class\d+|form\d+)$/i.test(
    t
  )

// Match discriminating molecular names, not common words such as 'complex'.
// A bare family name is insufficient when two states share it.
export function distinguish(models, deposits, text) {
  if (!text || deposits.size < 2 || !models.length) return []
  // An exact, delimited subunit list can be more specific than token
  // overlap, e.g. A/B versus C/A/B or A/B/D.
  const literal = models.filter(
    (m) =>
      deposits.has(m.record.id) &&
      /^[\w-]+(?:\/[\w-]+)+$/.test(m.label) &&
      text
        .toLowerCase()
        .split(/[^\w/-]+/)
        .includes(m.label.toLowerCase())
  )
  if (literal.length && new Set(literal.map((m) => m.record.id)).size === 1) return [literal[0].record]
  const wanted = features(text)
  const labels = models
    .filter((m) => deposits.has(m.record.id))
    .map((m) => ({ ...m, keys: features(m.label) }))
    .filter((m) => m.keys.size)
  if (!labels.length) return []
  const represented = new Set(labels.map((l) => l.record.id))
  if (represented.size !== deposits.size) {
    // An explicitly named map paired to an atomic model can coexist with
    // several other crystal structures. Require two matching entity tokens.
    return labels
      .filter(
        (m) =>
          m.record.source === '对应密度图' &&
          [...m.keys].filter((k) => entity(k) && wanted.has(k)).length >= 2
      )
      .map((m) => m.record)
  }
  const score = labels.map((m) => {
    const hit = [...m.keys].filter((k) => wanted.has(k))
    const exact = hit.length === m.keys.size
    const distinctive = hit.filter(
      (k) => !labels.some((l) => l.record.id !== m.record.id && l.keys.has(k))
    )
    const specific = distinctive.some((k) => entity(k) && (k.length >= 3 || hit.length > 1))
    const shared = labels.some(
      (l) => l.record.id !== m.record.id && [...m.keys].every((k) => l.keys.has(k))
    )
    const unbound =
      /\balone\b/i.test(m.label) && !/\b(?:mutant|bound|nanobody|antibody|fusion|nAb\d+)\b/i.test(text)
    const missingState = [...m.keys].some((k) => /^(?:state|class|form)\d+$/.test(k) && !wanted.has(k))
    const variant = /\b(?:wild[- ]type|WT)\b/i.test(text) && /\b[A-Z]\d{2,4}[A-Z]\b/.test(m.label)
    const supported =
      !missingState &&
      !variant &&
      hit.some(entity) &&
      ((exact && (!shared || unbound)) || specific || (hit.length >= 2 && distinctive.length))
    return { ...m, hit, supported }
  })
  const candidates = score.filter((m) => m.supported)
  if (
    candidates.length === 0 &&
    /\b(?:full[- ]length|wild[- ]type|WT)\b/i.test(text) &&
    !/Δ|deletion|truncated|mutant/i.test(text)
  ) {
    return score
      .filter((m) => /\bWT\b/.test(m.label) && m.hit.filter(entity).length >= 2)
      .map((m) => m.record)
  }
  // Do not use arbitrary scores to break a tie between co-present structures.
  return candidates
    .filter(
      (m) =>
        !candidates.some((n) => n.hit.length > m.hit.length && m.hit.every((k) => n.hit.includes(k)))
    )
    .map((m) => m.record)
}

// Link only explicit main-text references to the same figure. Resolution
// corroboration requires a unique table column, including after rounding.
export function figureContext(pages, models, deposits) {
  const references = new Map(),
    composites = new Set()
  const resolved = models.filter((m) => m.resolution)
  const columns = new Set(resolved.map((m) => m.record.id))
  for (const p of pages.values()) {
    const text = canonical(p.items.map((t) => t.text).join(' '))
    for (const m of text.matchAll(
      /\bmodel(?:ing|ling| building) of (?:the )?([^.;]{8,58}?) (?:involved|included|was performed)[^.;]{0,125}?(?:dock|assembl|fitt)/gi
    )) {
      composites.add(m[1].toLowerCase())
    }
    for (const m of text.matchAll(
      /\((?:see )?Fig(?:ure)?\.?\s*(\d{1,3})([A-Za-z])?(?:-([a-zA-Z]))?\b/gi
    )) {
      const context = text
        .slice(Math.max(0, m.index - 240), m.index)
        .split(/[.!?]\s+(?=[A-Z])/)
        .at(-1)
      if (/supplementary|comparison|superpos|overlay|template/i.test(context)) continue
      const hits = []
      const r = context.match(
        /(?:resolution (?:of )?|at )(?:~|∼)?(\d\.\d{1,2})\s*Å(?: resolution)?\s*$/i
      )
      if (r && columns.size === deposits.size && columns.size > 1) {
        const resolution = Number(r[1])
        const near = resolved.filter((c) => +c.resolution.toFixed(r[1].length - 2) === resolution)
        if (near.length === 1)
          hits.push({
            ...near[0].record,
            source: '正文分辨率与表格',
            snippet:
              near[0].record.snippet +
              ' · ' +
              near[0].resolution +
              ' Å · Fig. ' +
              m[1] +
              ' ≈ ' +
              r[1] +
              ' Å'
          })
      }
      if (/\b(?:full[- ]length|wild[- ]type|WT)\b/.test(context))
        hits.push(
          ...distinguish(models, deposits, context).map((hit) => ({
            ...hit,
            source: '正文与存档',
            snippet: hit.snippet + ' · Fig. ' + m[1] + ' · ' + context.slice(-100)
          }))
        )
      if (!hits.length) continue
      if (m[2] && hits.some((hit) => hit.source === '正文与存档')) {
        // Share a construct only with figures independently naming all its
        // subunits. Never transfer a resolution between different panels.
        const key = m[1] + '*'
        references.set(key, [
          ...(references.get(key) || []),
          ...hits.filter((h) => h.source === '正文与存档')
        ])
      }
      const first = m[2]?.toLowerCase() || ''
      const last = m[3]?.toLowerCase() || first
      const keys = first
        ? Array.from('abcdefghijklmnopqrstuvwxyz').filter((k) => first <= k && k <= last)
        : ['']
      for (const k of keys) {
        const key = m[1] + k
        references.set(key, [...(references.get(key) || []), ...hits])
      }
    }
  }
  return { references, composites }
}

export function constructMatches(hit, models, text) {
  const label = models.find((m) => m.record.id === hit.id && /\bWT\b/.test(m.label))?.label
  if (!label || /Δ|deletion|truncated|mutant|different states|comparison/i.test(text)) return false
  const required = [...features(label)].filter(entity)
  const observed = features(text)
  return required.length >= 2 && required.every((key) => observed.has(key))
}

const opposites = [
  ['open', 'closed'],
  ['apo', 'holo'],
  ['bound', 'unbound'],
  ['binary', 'ternary'],
  ['monomer', 'dimer'],
  ['nanodisc', 'detergent']
]
export function conflicts(text, source, brief = false) {
  if (/\bpreviously (?:reported|published)|reference model|starting model/i.test(source)) return true
  const a = new Set(tokens(text).map((t) => t.toLowerCase()))
  const b = new Set(tokens(source || '').map((t) => t.toLowerCase()))
  for (const [x, y] of opposites)
    if ((a.has(x) && b.has(y) && !b.has(x)) || (a.has(y) && b.has(x) && !b.has(y))) return true
  if (b.has('alone') && /\b(?:in complex with|bound to|antibody|nanobody|Fab\d*|nAb\d+)\b/i.test(text))
    return true
  // A short title in the first-page PDB index often omits small ligands.
  if (brief) return false
  for (const ligand of text.match(/\b(?:[A-Z]\d{2,4}[A-Z]|ATP|ADP|GTP|GDP|Fab\d+|nAb\d+)\b/g) || [])
    if (
      !b.has(ligand.toLowerCase()) &&
      (b.has('model') || b.has('alone') || b.has('complex') || b.has('apo'))
    )
      return true
  return false
}

// A deposition list may use semicolons between model/map pairs. Each
// numbered state must carry its own ID; never zip two unrelated lists.
export function stateModels(text, page) {
  const out = []
  const pattern = /\b([1-9][A-Za-z0-9]{3})\s+for\s+((?:class|state|form|conformation)\s+[0-9]{1,3})\b/gi
  for (const m of text.matchAll(pattern)) {
    const before = text.slice(Math.max(0, m.index - 550), m.index)
    if (
      !valid(m[1]) ||
      !/\b(?:PDB|Protein Data Bank)\b/i.test(before) ||
      !/\baccession (?:codes?|numbers?)\b/i.test(before) ||
      /(?:EMD|EMDB|EMPIAR)[- ]*$/i.test(before)
    )
      continue
    out.push(model(m[2], m[1], page, '存档类别', m[0]))
  }
  return out
}
export function stateMatch(models, page, [x, y, w, h], caption) {
  const states = models.filter((m) => m.record.source === '存档类别')
  if (!states.length) return []
  const key = (s) => s.toLowerCase().replace(/\s+/g, '')
  const labels = page.items.filter((t) => states.some((m) => key(m.label) === key(t.text)))
  // Repeated side labels aligned in one column belong to their row of
  // views. A lone label cannot be propagated across the full page.
  const near = labels.filter((t) => {
    const middle = t.y + t.h / 2
    if (middle < y - h * 0.12 || middle > y + h * 1.08) return false
    return (
      t.x <= x + w &&
      (t.x >= x - 2 * t.h ||
        labels.some((a) => a !== t && Math.abs(a.x - t.x) < t.h && a.text !== t.text))
    )
  })
  const keys = near.length
    ? near.map((t) => key(t.text))
    : [...caption.matchAll(/\b(?:class|state|form|conformation)\s+[0-9]{1,3}\b/gi)].map((m) => key(m[0]))
  return states
    .filter((m) => keys.includes(key(m.label)))
    .map((m) => ({ ...m.record, source: near.length ? '图内类别与存档' : '图注类别与存档' }))
}

// Journal front matter can list the PDB references without a data
// availability sentence. Keep all IDs from a list, including wrapped lines.
export function frontReferences(lines, page, text = '') {
  const out = []
  if (page !== 1) return out
  // Prefer the delimited metadata field when the text stream preserves it.
  // A multi-line species name can wrap long before the first comma.
  const block = text.match(/\bPDB references?\s*:\s*(.{1,450}?)\s+Supporting information\s*:/i)?.[1]
  if (block) {
    for (const m of block.matchAll(/(?:^|[,;:]\s*)([1-9][a-z0-9]{3})(?=\s*[,;.]|\s*$)/gi)) {
      if (valid(m[1]))
        out.push(model('', m[1], page, '首页 PDB 记录', 'PDB reference · ' + block).record)
    }
    if (out.length) return out
  }
  for (const [i, line] of lines.entries()) {
    if (!/^PDB references?\s*:/i.test(line.text)) continue
    let text = line.text
    let prev = line
    for (const t of lines.slice(i + 1, i + 15)) {
      if (t.y - prev.y > 2 * line.h) break
      if (Math.abs(t.x - line.x) > line.h * 2) continue
      if (/(?:supporting information|keywords?|received|accepted|https?:|©)/i.test(t.text)) break
      if (!/[,;:]\s*$/.test(text) && !/^PDB references?\s*:/i.test(t.text)) break
      text += ' ' + t.text
      prev = t
    }
    for (const m of text.matchAll(/\b([1-9][a-z0-9]{3})\b/gi)) {
      if (!valid(m[1]) || /\b(?:EMD|EMDB)-?\s*$/i.test(text.slice(0, m.index))) continue
      out.push(model('', m[1], page, '首页 PDB 记录', text).record)
    }
  }
  return out
}
