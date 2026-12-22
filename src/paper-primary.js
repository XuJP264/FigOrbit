// Opt-in paper-level evidence. A primary citation can name several structures,
// and another paper's entry can still be the right one for a comparison panel.
import { normalizeId } from './pdb.js'

const textOf = (page) =>
  page.items
    .map((item) => item.text)
    .join(' ')
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
const format = /^10\.\d{4,9}\/[-a-z0-9.():_]{2,135}$/i
export function primaryDOI(page, metadata) {
  const cover = textOf(page)
    .replace(/\b10\s*\.\s*(\d{4,9})\s*\/\s*/gi, '10.$1/')
    .replace(/(10\.\d{4,9}\/[a-z0-9._-]+\.)\s+(\d{4,})\b/gi, '$1$2')
    .split(/\b(?:References|Bibliography)\b/i)[0]
  const hits = new Set()
  const wrapped = new Set()
  for (const field of ['prism:doi', 'dc:identifier']) {
    const id = String(metadata?.get?.(field) || '')
      .trim()
      .toLowerCase()
      .replace(/^(?:doi:\s*|https?:\/\/doi\.org\/)/, '')
    if (format.test(id) && !id.startsWith('10.2210/pdb')) hits.add(id)
  }
  for (const m of cover.matchAll(
    /(?:\bdoi\s*[:：]?\s+|\bdoi\s*:\s*|(?:https?:\/\/)?(?:dx\.)?doi\.org\/\s*)(10\.\d{4,9}\/\s*[-a-z0-9.():_]+)/gi
  )) {
    const doi = m[1]
      .replace(/\s+/g, '')
      .replace(/[.:,]+$/, '')
      .toLowerCase()
    if (format.test(doi) && !doi.startsWith('10.2210/pdb')) {
      hits.add(doi)
      if (m[1].endsWith('.')) wrapped.add(doi)
    }
  }
  // A publisher can wrap a second copy of a DOI at a period.
  const unique = [...hits].filter(
    (v) => !wrapped.has(v) || ![...hits].some((other) => other.startsWith(v + '.'))
  )
  return unique.length === 1 ? unique[0] : ''
}

export async function searchPrimary(doi, signal, get = fetch) {
  if (!format.test(doi)) return { state: 'unknown', ids: [] }
  const url = new URL('https://search.rcsb.org/rcsbsearch/v2/query')
  url.searchParams.set(
    'json',
    JSON.stringify({
      query: {
        type: 'terminal',
        service: 'text',
        parameters: {
          attribute: 'rcsb_primary_citation.pdbx_database_id_DOI',
          operator: 'exact_match',
          value: doi
        }
      },
      return_type: 'entry',
      request_options: { paginate: { start: 0, rows: 100 }, results_content_type: ['experimental'] }
    })
  )
  const result = (state, ids = []) => ({ state, ids, doi })
  try {
    const response = await get(url.href, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(5500)]),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error'
    })
    if (response.status === 204) return result('none')
    if (!response.ok) return result('unavailable')
    const body = await response.json()
    if (body.total_count > 100) return result('many')
    const ids = [...new Set(body.result_set.map((r) => normalizeId(r.identifier)).filter(Boolean))]
    if (ids.length !== body.total_count) return result('unavailable')
    return result(ids.length ? 'found' : 'none', ids)
  } catch {
    signal.throwIfAborted()
    return result('unavailable')
  }
}

function hasLabel(text, label) {
  // A short construct name can be a prefix of a different one.
  const word = /[a-z0-9α-ω_-]/
  for (let i = text.indexOf(label); i !== -1; i = text.indexOf(label, i + 1)) {
    if (!word.test(text[i - 1] || '') && !word.test(text[i + label.length] || '')) return true
  }
  return false
}
const canonical = (s) =>
  s
    .normalize('NFKC')
    .replace(/[‐‑‒–—−]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .toLowerCase()
const structure =
  /\b(?:crystal structure|cryo-?em structure|overall structure|structure overview|cartoon|ribbon|molecular surface|three-dimensional structure|atomic model|structural overview|structure of|protein structure)\b/i
const risky =
  /\b(?:overla\w+|super(?:pos|impos)\w*|compar\w+|contrast\w*|previously|reported by|et al|reference model|template|simulation|homolog\w*|docking|predicted|alphafold\w*|alignment|chimeric model|vs|versus|structures of|other proteins)\b/i
const generic =
  /^(?:structure|protein|domain|model|complex|crystal|cartoon|ribbon|human|mouse|overview|assembly|surface|analysis|binding|resolution|molecular|overall|representation|channel|residue|state|enzyme|monomer|dimer|figure|three|dimensional|these|from|with|that|this|using|based|into|show|here|bound|chain|subunit|author|form|wild|type|between|determined|study|interface|cryo|reveals|shows|cell|data|free|different|open|closed|active|site|terminal|supplementary|shown)s?$/i

// Require a shared subject or a named construct, not just "one result".
// Extract explicit deposition labels once, before assigning any panels.
export function primaryEvidence(pages, result) {
  if (!result?.ids.length) return
  const ids = new Set(result.ids)
  const front = canonical(textOf(pages[0])).slice(0, 2200)
  const subjects = new Set(front.match(/[a-z0-9α-ω]{3,}/g) || [])
  const labels = new Map()
  for (const page of pages) {
    const text = canonical(textOf(page))
    for (const m of text.matchAll(/\b([1-9][a-z0-9]{3})\s*\(([^()]{4,64})\)/g)) {
      const id = m[1].toUpperCase()
      if (
        !ids.has(id) ||
        !/\b(?:deposited|pdb|accession|data bank)\b/.test(
          text.slice(Math.max(0, m.index - 540), m.index)
        )
      )
        continue
      const label = m[2].trim()
      if (!/[a-z]/.test(label) || !/\d|[-_]/.test(label)) continue
      if (!labels.has(label)) labels.set(label, new Set())
      labels.get(label).add(id)
    }
  }
  return { ...result, subjects, labels }
}
export function applyPrimary(panels, primary) {
  if (!primary) return
  for (const p of panels) {
    const m = p.match
    if (
      p.manual ||
      p.corrected ||
      p.overlay?.length ||
      p.ai ||
      m.direct ||
      m.blocked ||
      !m.figure ||
      m.predictions?.length
    )
      continue
    if (p.id && !/^同名图注/.test(m.source)) continue
    if (p.suggestion && !/^图注与论文存档/.test(p.suggestion.source)) continue
    const scope = [m.heading, m.part || m.fullCaption || m.caption].filter(Boolean).join(' ')
    if (
      !structure.test(scope) ||
      risky.test(scope) ||
      /构象或配体冲突|图内编号冲突|多结构比较/.test(m.reason)
    )
      continue
    let id
    if (primary.ids.length === 1) {
      id = primary.ids[0]
      const terms = canonical(scope).match(/[a-z0-9α-ω]{3,}/g) || []
      if (
        !terms.some(
          (t) =>
            primary.subjects.has(t) &&
            !generic.test(t) &&
            /[a-z]/.test(t) &&
            (/\d/.test(t) || t.length >= 4)
        )
      )
        continue
      if (m.deposits?.some((d) => d !== id)) continue
    } else {
      const text = canonical(scope)
      const hit = new Set()
      for (const [label, ids] of primary.labels) {
        if (hasLabel(text, label)) for (const key of ids) hit.add(key)
      }
      if (hit.size !== 1) continue
      id = [...hit][0]
    }
    if (m.captionIds?.some((c) => c !== id) || p.id === id) continue
    const c = {
      id,
      source: '论文 DOI 与图注',
      snippet: 'RCSB · ' + primary.doi + ' · ' + id,
      page: 1,
      caption: m.caption || m.fullCaption,
      figure: m.figure
    }
    if (!m.choices.some((row) => row.id === id)) m.choices.push(c)
    // A weak cross-figure alias may be superseded only for a tentative preview.
    if (p.id) {
      p.id = m.id = ''
      m.source = '待确认'
      m.reason = '跨图线索冲突'
    }
    p.suggestion = c
    delete p.compareIds
  }
}

// Check the primary citation already in a downloaded mmCIF. Deliberately
// ignore bibliography rows. A missing DOI is not a contradiction.
export function conflictsWithCitation(cif, check) {
  if (!check?.doi) return false
  const table = cif?.categories?.citation
  if (!table) return false
  const kind = table.getField('id')
  const field = table.getField('pdbx_database_id_DOI') || table.getField('pdbx_database_id_doi')
  if (!field || !kind) return false
  for (let i = 0; i < table.rowCount; i++) {
    if (kind.str(i)?.toLowerCase() !== 'primary') continue
    const doi = field.str(i)?.trim().toLowerCase()
    if (doi && format.test(doi)) return doi !== check.doi.toLowerCase()
  }
  return false
}
