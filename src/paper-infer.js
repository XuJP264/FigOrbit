// Infer panel identity from this PDF. No DOI-to-panel table, training
// targets or saved observations are inputs. Optional RCSB results constrain
// the article's own deposits, never its reference structures.
import { panelScopes, tidy } from './paper-layout.js'
import { normalizeId } from './pdb.js'
import { deposits } from './deposits.js'

const unique = (xs) => [...new Set(xs)]
const accession = /\b(?:pdb_[\da-z]{8}|[1-9][a-z\d]{3})\b/gi
const valid = (s) =>
  /[a-z]/i.test(s) &&
  !/^.(?:kda|min|hrs|sec|dpi|rna|dna|mol|mmg|mgy|ang|fold|hel)$/i.test(s) &&
  normalizeId(s)
const codes = (s) => unique([...s.matchAll(accession)].map((m) => valid(m[0])).filter(Boolean))
const pdb =
  /\b(?:PDB\)?\s*(?:under (?:the )?accession (?:codes?|numbers?)(?: of)?|accession (?:codes?|numbers?))|(?:wwPDB\.\s*org\) with the accession code)|PDB(?:[-\s]*(?:accession\s*)?(?:codes?|entry|entries|ids?|numbers?)?)?|Protein Data Bank(?: (?:under|with) (?:the )?accession (?:codes?|numbers?|nos?\.?))?)\s*[:=]?\s*/gi
const generic =
  /^(?:the|of|and|in|at|for|from|with|type|under|one|two|both|but|was|were|free|the|structure|crystal|domain|complex|protein|model|chain|class|state|form|human|binding|ligand|bound|wild|study|our|pdb|entry|shown|residues?|protomers?|subunits?|representations?|cartoon|surface|model|resolution|cryo|maps?|data|this|structures|using|code|density|analysis|atomic|overall|which|light|dark|novel|assembly|figure|fig|table|also|that|previously|color|colour|respectively|left|right|are|can|individual|containing|proteins|enzyme|conformation|crystallographic|complexes|models|blue|yellow|green|red|named|colored|coloured|here|high|low|view|wildtype|cofactor|site|have|their|has|these|between|monomeric|obtained|corresponding|together|experimental|determined|solved|used|studied|cell|found|containing|monomer|homolog|each|file|terminal|wildtype|purified|only|shown|those|comparison|letters?|interaction)$/i
const words = (s) =>
  unique(
    (norm(s).match(/[a-zα-ω0-9]+/g) || []).filter(
      (t) => t.length >= 3 && /[a-zα-ω]/.test(t) && !generic.test(t)
    )
  )
const norm = (s) =>
  tidy(s)
    .toLowerCase()
    .replace(/zinc|\bzn\b/g, 'zinc')
    .replace(/[⋅•∙]/g, '·')
const compact = (s) => norm(s).replace(/[()[\]\s·\-_/]/g, '')
const structure =
  /\b(?:domain|proteins?|crystall?o?\w*|structures?|ribbon|cartoon|backbone|surface|conformation|enlarged|molecules?|molecular|subunits?|assembly|fold|models?|residue|[a-z]*mers?|complex|cryo[- ]?em|interfaces?|protomer|packing|electrostatic|helix|helices|views?|colored|coloured|density|omit map|chains?|architecture|active site|enzyme|stereo|three-dimensional|rmsd)\b|结构|蛋白/i
const nonModel =
  /\b(?:bar graph|schematic|sequence alignment|chemical structure|chromatography|western blot|electrophoresis|quantification|dose.response|phylogenetic|enzyme activity|mass spectrometry|scatter plot|absorbance|histogram|sds-page|diagram of the experiment)\b|示意图|统计图/i
const prediction =
  /\b(?:alpha\s*fold\w*|predicted model|homology model|docking model|simulation|predicted structure|molecular dynamics|hypothetical model|modelled using)\b|预测结构/i
const overlay =
  /\b(?:superpos\w*|superimpos\w*|overlay\w*|overlaid|structural alignment|aligned with)\b|叠合/i
const reference =
  /\b(?:template|previous(?:ly)?|earlier work|search model|reference structure|known structure|reported by|adapted from|et al\.|starting model|comparison of|published structure)\b/i
const stateWords =
  /\b(?:apo|active|inactive|inward|outward|bound|unbound|open|closed|locked|inhibited|zinc|ligand-free)\b/i
function textPage(page) {
  return tidy(page.items.map((i) => i.text).join(' ')).replace(
    /\[\s*https?:\/\/doi\.org\/10\.2210\/pdb[\s\S]{4,24}?\]/gi,
    ''
  )
}
function codeList(s) {
  // Stop at the first noun after the enumeration. Skip bracketed aliases.
  const values = []
  let tail = s
  for (let n = 0; n < 32; n++) {
    const m = tail.match(
      /^\s*(?:EMD[B]?[- ]?\d+\.?\s*\/\s*)?(pdb_[a-z\d]{8}|[1-9][a-z\d]{3})\b(?:\s*\(([^()]{1,64})\))?/i
    )
    if (!m || !valid(m[1])) break
    values.push({ id: valid(m[1]), name: m[2] || '' })
    tail = tail.slice(m[0].length)
    const sep = tail.match(/^\s*(?:[,;]\s*(?:and\s+)?|and\s+|\/\s*)/i)
    if (!sep) break
    tail = tail.slice(sep[0].length)
  }
  return values
}
function listNames(prefix, n) {
  if (n < 2) return []
  const start = [
    ...prefix.matchAll(
      /\b(?:structures?|maps?|models?|coordinates?|complexes|datasets?)\s+(?:of|for)\s+(?:the\s+)?/gi
    )
  ].at(-1)
  if (!start) return []
  const body = prefix
    .slice(start.index + start[0].length)
    .replace(
      /\s+(?:have been|are|were|under|deposited|complexes|structures|models|respectively|corresponding to|data bank)\b.*$/i,
      ''
    )
    .replace(/[ :,(]+$/, '')
  const names = body.split(/\s*,\s*(?:and\s+)?|\s+and\s+/i)
  return names.length === n && names.every((s) => s.length >= 2 && s.length <= 48 && /[a-z]/i.test(s))
    ? names
    : []
}
export function ground(pages, primary) {
  const texts = pages.map(textPage)
  const declared = new Set(),
    own = new Set(),
    known = new Set(primary?.ids || []),
    alias = new Map(),
    source = new Map(),
    refs = new Map(),
    defaults = []
  function add(id, name, idx, snippet, kind) {
    if (!id) return
    known.add(id)
    if (kind !== 'mention') own.add(id)
    if (kind === 'deposition') declared.add(id)
    if (!source.has(id) || kind !== 'mention')
      source.set(id, { page: idx + 1, snippet: snippet.slice(0, 260) })
    if (!name || name.length > 105 || codes(name).length || /https?:|^[\d.]+$/.test(name)) return
    if (!alias.has(id)) alias.set(id, [])
    alias.get(id).push({ name: tidy(name), kind, page: idx + 1, snippet: snippet.slice(0, 260) })
  }
  for (const [i, text] of texts.entries()) {
    for (const hit of deposits(text, i + 1)) add(hit.id, '', i, hit.snippet, 'possible')
    if (i === 0)
      for (const ref of text.matchAll(/\bPDB reference\s*:\s*([^;]{2,130}?),\s*([1-9][a-z\d]{3})\b/gi))
        add(valid(ref[2]), ref[1], i, ref[0], 'deposition')
    for (const m of text.matchAll(pdb)) {
      const cursor = m.index + m[0].length
      const after = text
        .slice(cursor, cursor + 600)
        .replace(
          /(pdb_[\da-z]{8}|[1-9][\da-z]{3})\s+Article https?:\/\/.{1,175}?\s+\d+\s+(?=\()/gi,
          '$1 '
        )
      const list = codeList(after)
      if (!list.length) continue
      let prefix = text.slice(Math.max(0, m.index - 220), m.index)
      if (m.index < 105 && i) {
        // The data-availability sentence sometimes resumes after a full-width
        // floating caption on the preceding PDF page.
        const prev = texts[i - 1]
          .split(/data availability/i)
          .at(-1)
          .slice(0, 650)
        const lead = prev.split(/\bFig(?:ure)?\.\s*\d/i)[0].trim()
        if (lead.endsWith(',') && /atomic|coordinates|deposited|models|maps/i.test(lead))
          prefix = lead + ' ' + prefix
      }
      const sentence = prefix.split(/[!?]\s+|\.\s+(?=[A-Z])/).at(-1)
      const explicit =
        /\b(?:deposited|submitted|accession codes?|available (?:from|under|in)|atomic models? (?:of|for)|EMDB?[- ]\d+)\b/i.test(
          sentence + m[0]
        ) ||
        /(?:have been|were|was) deposited (?:in|at|to)/i.test(after.slice(0, 330).split(/[.!?]\s/)[0])
      const names = listNames(sentence, list.length)
      const snippet = (prefix.slice(-110) + m[0] + after.split(/\.\s+(?=[A-Z])/)[0]).slice(0, 260)
      list.forEach(({ id, name }, j) => {
        const left = sentence
          .replace(/\s*[(,;:]?\s*$/, '')
          .split(/[,;]|\b(?:of|and|with|using|for|as|from)\s+/i)
          .at(-1)
          .trim()
        add(
          id,
          name || names[j] || (list.length === 1 && left.length <= 52 ? left : ''),
          i,
          snippet,
          explicit &&
            !/previously|other deposited|earlier stud|search model|as template|other published/i.test(
              sentence
            )
            ? 'deposition'
            : 'mention'
        )
      })
    }
    for (const m of text.matchAll(
      /\bEMD[B]?[- ]?\d+\.?\s*\/\s*([1-9][\da-z]{3})\s*\(([^()]{2,50})\)/gi
    )) {
      if (/deposit|accession|Protein Data Bank/i.test(text.slice(Math.max(0, m.index - 400), m.index)))
        add(valid(m[1]), m[2], i, m[0], 'deposition')
    }
    for (const sentence of text.split(/(?<=[!?])\s+|(?<=[a-z0-9)])\.\s+(?=[A-Z])/)) {
      if (sentence.length > 1600) continue
      if (
        /(?:focus|use[d]?|refer|base[d]?|restrict|select)\w*.{0,90}(?:best.resolved|highest.resolution|best.quality|subsequent analysis|following analysis)|unless otherwise (?:noted|indicated|stated)/i.test(
          sentence
        )
      )
        defaults.push({ text: sentence, page: i + 1 })
      const labels = unique(
        [...sentence.matchAll(/\bFig(?:ure)?\.?\s*(\d{1,2}[a-z])\b/gi)].map((m) => m[1].toLowerCase())
      )
      if (labels.length !== 1 || /Supplementary Fig|Extended Data|Fig\. S/i.test(sentence)) continue
      const key = labels[0]
      if (!refs.has(key)) refs.set(key, [])
      refs.get(key).push({ text: sentence, page: i + 1 })
    }
  }
  const confirmed = primary?.ids?.length > 0
  const ids = confirmed
    ? [...primary.ids]
    : [...(declared.size ? declared : own)].filter((id) => valid(id))
  const front = new Set(words(texts[0].slice(0, 3300)))
  const ctx = { ids, alias, refs, known, source, front, confirmed, doi: primary?.doi }
  for (const s of defaults) {
    const hits = namesIn(s.text, ctx, ids)
    if (hits.length === 1 && (!ctx.main || ctx.main.id === hits[0].id))
      ctx.main = { ...hits[0], page: s.page, snippet: s.text.slice(0, 260) }
    else if (hits.length > 0) {
      ctx.main = null
      break
    }
  }
  return ctx
}

export function namesIn(s, ctx, ids) {
  const matches = []
  for (const id of ids) {
    for (const a of ctx.alias.get(id) || []) {
      const label = compact(a.name.replace(/^(?:the|a) +/i, '')).replace(/(?:complex|structure)$/, '')
      const key = norm(a.name)
      const token = words(key)
      const shorthand = a.kind === 'deposition' && /^(?:\d[a-z]|[a-z]\d)$/.test(label)
      if (!shorthand && (label.length < 3 || (!token.length && !/\d.*[a-z]/.test(label)))) continue
      const joined = compact(s)
      const isState = stateWords.test(key)
      const unusual = /\d|[·α-ω]/.test(key)
      const exact =
        (!shorthand && (unusual || isState) && joined.includes(label)) ||
        norm(s)
          .split(/[^a-z0-9α-ω]+/)
          .includes(label)
      let weight = 0
      if (exact && (unusual || isState || label.length >= 4)) weight = label.length + 4
      if (
        !weight &&
        a.kind === 'deposition' &&
        stateWords.test(key) &&
        stateWords.test(s) &&
        token.includes(norm(s).match(stateWords)?.[0])
      )
        weight = 5
      if (isState && token.includes('apo') && /\bapo\b/i.test(s)) weight = Math.max(weight, 14)
      if (!weight && a.kind === 'deposition') {
        for (const t of token) {
          if (t.length < 3 || (!isState && ctx.front.has(t) && !/\d/.test(t))) continue
          if (
            !words(s).includes(t) ||
            ids.some((k) => k !== id && ctx.alias.get(k)?.some((a) => words(a.name).includes(t)))
          )
            continue
          weight = Math.max(weight, t.length)
        }
      }
      if (a.kind === 'deposition') {
        const state = key.match(
          /\b([a-z\d]{2,})\s+(?:conformer|conformation|form|state|class)\s+([ivx]+|\d+)\b/i
        )
        if (state && new RegExp('\\b' + state[1] + '\\s+' + state[2] + '\\b', 'i').test(s)) weight = 15
        const bound = key.match(/\b([a-z\d]{2,})[- ](bound|free)\b/)
        if (bound && norm(s).includes(bound[0])) weight = 15
        // A ligand may be in the title. Only use a unique long suffix
        // when the caption actually contains it as a full word.
        const ligand = key.match(/[- ]([a-z]{6,})$/)?.[1]
        if (
          ligand &&
          !generic.test(ligand) &&
          words(s).includes(ligand) &&
          !ids.some((k) => k !== id && ctx.alias.get(k)?.some((v) => words(v.name).includes(ligand)))
        )
          weight = Math.max(weight, ligand.length)
      }
      if (weight) matches.push({ ...a, id, weight, label })
    }
  }
  // For nested names (e.g. the same state with and without nucleotide),
  // retain a shorter label only if it also occurs outside the longer one.
  const filtered = matches.filter(
    (m) =>
      !matches.some(
        (n) =>
          m.id !== n.id &&
          n.label !== m.label &&
          n.label.includes(m.label) &&
          !compact(s).replaceAll(n.label, '').includes(m.label)
      )
  )
  const best = new Map()
  for (const hit of filtered) if ((best.get(hit.id)?.weight || 0) < hit.weight) best.set(hit.id, hit)
  return [...best.values()].sort((a, b) => b.weight - a.weight)
}

const rules = {
  printed: '子图内明示编号',
  label: '子图与存档名称',
  body: '正文引用子图',
  subject: '本文结构与子图主题',
  preferred: '正文指定的主要模型',
  layers: '子图叠合与对照结构'
}
function accept(p, s, ctx, ids, rule, clue) {
  const m = p.match
  if (!ids.length || ids.length > 5 || !ids.every((id) => valid(id))) return
  const [id, ...rest] = ids
  const proof = clue || ctx.source.get(id)
  const source = rules[rule]
  const proposal = {
    id,
    source,
    figure: s.figure,
    caption: s.part || s.full,
    page: proof?.page || p.rec.number,
    snippet: proof?.snippet || proof?.text?.slice(0, 280) || ctx.doi || id
  }
  for (const k of ids)
    if (!m.choices.some((v) => v.id === k))
      m.choices.push({
        id: k,
        page: ctx.source.get(k)?.page || p.rec.number,
        source,
        snippet: ctx.source.get(k)?.snippet || k
      })
  p.inference = { rule, ids, layout: s.how, page: proposal.page }
  Object.assign(m, {
    figure: s.figure,
    caption: proposal.caption,
    mark: s.mark || m.mark,
    part: s.part,
    fullCaption: s.full
  })
  delete p.compareIds
  delete p.suggestion
  p.overlay = rest
  // An offered preview stays separate from a printed attribution. It must
  // never be promoted to an indexed fact by the batch ranker or local store.
  if (rule === 'printed') {
    Object.assign(m, proposal, { reason: '', direct: true })
    p.id = id
  } else {
    p.id = m.id = ''
    p.suggestion = proposal
    m.source = source
  }
}
function uniqueHit(hits) {
  return hits.length === 1 ? hits[0] : undefined
}
export function decide(rec, ctx) {
  if (!ctx?.known.size && !ctx?.ids.length && !rec.panels.some((p) => p.match.captionIds?.length)) return
  const scopes = panelScopes(rec)
  for (const [p, s] of scopes) {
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
    if (/图内编号冲突|构象或配体冲突|模板与最终模型不同|组合模型/.test(m.reason)) continue
    const text = s.part || s.full
    if (!text || prediction.test(text) || prediction.test(s.heading)) continue
    if (
      nonModel.test(text) &&
      !/\b(?:ribbon|cartoon|molecular surface|three-dimensional structure)\b/i.test(text)
    )
      continue
    if (
      /\b(?:local resolution maps?|class averages?|3D reconstruction of)\b/i.test(text) &&
      !/\bribbon|cartoon|atomic model/i.test(text)
    )
      continue
    const head = s.heading || ''
    const scope = head + ' ' + text
    const known = new Set([...ctx.known, ...m.choices.map((x) => x.id)])
    const printed = (t) => codes(t).filter((id) => known.has(id))
    const local = printed(text)
    const all = printed(s.full)
    const single = ctx.ids.length === 1 ? ctx.ids[0] : null
    const rowSpecific = !!s.part || s.sections.size === 0
    // Separately named structures in a shared caption are ordered left
    // to right. Never apply this to a superposition or a list of deposits.
    if (
      s.mark &&
      s.count === local.length &&
      s.count >= 2 &&
      s.position >= 0 &&
      !overlay.test(text) &&
      !reference.test(text) &&
      structure.test(text) &&
      (text.match(/\bPDB\b/gi) || []).length === s.count
    ) {
      accept(p, s, ctx, [local[s.position]], 'label')
      continue
    }
    if (
      s.mark &&
      s.suffix?.has(s.mark) &&
      s.suffix.size >= 2 &&
      local.length === 1 &&
      single &&
      local[0] !== single &&
      /alignment|superposition|superimposed/i.test(s.full) &&
      /PDB/i.test(text)
    ) {
      accept(p, s, ctx, [single, local[0]], 'layers')
      continue
    }
    const diagram =
      overlay.test(text) &&
      !/\b(?:superposition of (?:the )?chains? [a-z] and (?:chain )?[a-z]\b|overlay (?:of|with) (?:the )?(?:density|map))|(?:structures?|models?) (?:superimposed|overlaid) (?:on|with) (?:the )?(?:density|map)/i.test(
        text
      )
    const subject = words(scope).filter(
      (t) => ctx.front.has(t) && !['crystal', 'representation', 'view', 'data', 'analysis'].includes(t)
    )
    const strong =
      subject.some((t) => /\d/.test(t) || t.length >= 5) ||
      words(scope).some((t) => t.length >= 6 && ctx.front.has(t.slice(3)))
    const directLocal = m.direct && p.id && (!s.part || local.includes(p.id))
    const allowed = unique([
      ...ctx.ids,
      ...[...ctx.alias.keys()].filter((id) => m.choices.some((c) => c.id === id))
    ])
    if (/\(\s*PDB(?:\s+ID)?\s*:?\s*[1-9][a-z\d]{3}\s*\)\s*\([a-z]\)/i.test(s.full) && s.mark) {
      const after = [
        ...s.full.matchAll(/\(\s*PDB(?:\s+ID)?\s*:?\s*([1-9][a-z\d]{3})\s*\)\s*\(([a-z])\)/gi)
      ]
      const post = after.find((x) => x[2].toLowerCase() === s.mark)
      if (after.length >= 2 && post) {
        const id = valid(post[1])
        if (known.has(id) && p.id !== id) accept(p, { ...s, part: post[0] }, ctx, [id], 'printed')
        continue
      }
    }
    const firstSentence = text.split(/\.\s+(?=[A-Z])/)[0]
    const initial = namesIn(firstSentence, ctx, allowed)
    const preferred =
      uniqueHit(initial) ||
      uniqueHit(initial.filter((x) => stateWords.test(x.name) && stateWords.test(firstSentence)))
    const mentions = namesIn(text, ctx, allowed)
    let label = preferred || uniqueHit(mentions)
    if (!label && ctx.ids.length > 1)
      label = uniqueHit(namesIn(text, ctx, ctx.ids)) || uniqueHit(namesIn(head, ctx, ctx.ids))
    const own = label && ctx.ids.includes(label.id) ? label.id : single || ctx.main?.id
    const comparison =
      reference.test(text) ||
      /\b(?:versus|vs\.|different states|other structures?|differential|compare[ds]? (?:to|with))\b/i.test(
        text
      )
    if (!rowSpecific && s.sections.size > 1 && (all.length || ctx.ids.length !== 1)) continue
    if (
      label &&
      ctx.ids.includes(label.id) &&
      s.mark &&
      s.suffix?.has(s.mark) &&
      !local.length &&
      !diagram &&
      !comparison &&
      label.kind === 'deposition' &&
      label.weight >= 6
    ) {
      accept(p, s, ctx, [label.id], 'label', label)
      continue
    }
    if (
      s.how === 'order' &&
      s.suffix?.has(s.mark) &&
      single &&
      !local.length &&
      !diagram &&
      /\boverall (?:structure|model)\b/i.test(text) &&
      ctx.alias
        .get(single)
        ?.some(
          (v) =>
            v.kind === 'deposition' &&
            words(v.name).some((k) => /\d/.test(k) && compact(text).includes(k))
        )
    ) {
      accept(p, s, ctx, [single], 'subject')
      continue
    }
    if (diagram && rowSpecific) {
      if (
        own &&
        !local.length &&
        /\b(?:hal(?:f|ves)|repeat|domain|chain)s?\s*[a-z\d]+.{0,64}\band\s+(?:half|repeat|domain|chain)\s*[a-z\d]+\b/i.test(
          text
        ) &&
        label
      ) {
        accept(p, s, ctx, [own], 'label', label)
        continue
      }
      const others = all.filter((k) => !ctx.ids.includes(k))
      if (
        single &&
        !local.length &&
        others.length === 1 &&
        s.mark &&
        /superposition|alignment of/i.test(text) &&
        /\band (?:the )?\w+\b/i.test(text) &&
        [...s.sections.values()].some(
          (v) =>
            printed(v).includes(others[0]) && words(v).filter((k) => words(text).includes(k)).length >= 2
        )
      ) {
        accept(p, s, ctx, [single, others[0]], 'layers')
        continue
      }
      if (
        !overlay.test(firstSentence) &&
        /\b(?:model|structure) of\b/i.test(firstSentence) &&
        /comparison with/i.test(text)
      )
        continue
      // Prefer enumerated partners. Resolve missing "this work" and
      // "as in (b)" references only when one partner is unambiguous.
      let partners = local.slice()
      if (!s.part && partners.length > 1) {
        const firstList = printed(
          s.full.split(/\.\s+(?=(?:Metal|The colours|The colors|Colors|Colours)\b)/i)[0]
        )
        if (firstList.length >= 2) partners = firstList
      }
      if (!partners.length && mentions.length >= 2 && mentions.some((a) => ctx.ids.includes(a.id))) {
        partners = mentions
          .filter((a) => a.kind === 'deposition' || ctx.ids.includes(a.id) || stateWords.test(a.name))
          .map((h) => h.id)
      }
      if (partners.length < 2 && own) {
        const refs = all.filter((id) => !ctx.ids.includes(id))
        if (
          partners.length === 1 &&
          !ctx.ids.includes(partners[0]) &&
          (strong || /\b(?:cryo.em|our|present|this study|this work)\b/i.test(text))
        )
          partners.unshift(own)
        else if (
          !partners.length &&
          refs.length === 1 &&
          /(?:alignment|protomer|same|as in|respective)/i.test(text) &&
          strong
        )
          partners = [own, refs[0]]
      }
      if (
        /\b(?:this (?:work|study)|current study|present (?:work|study|structure))\b/i.test(text) &&
        !partners.some((k) => ctx.ids.includes(k))
      ) {
        if (!own) continue
        partners.unshift(own)
      }
      if (partners.length >= 2 && partners.length <= 5) {
        if (own && partners.includes(own)) partners = [own, ...partners.filter((k) => k !== own)]
        accept(p, s, ctx, partners, 'layers', ctx.main?.id === own ? ctx.main : label)
      }
      continue
    }
    if (directLocal || p.match.source === '图注方位与排版') continue
    if (
      rowSpecific &&
      local.length === 1 &&
      !comparison &&
      !/\b(?:from|using|template|ligands? of|based on|docked)\b/i.test(firstSentence) &&
      structure.test(scope)
    ) {
      if (!s.part && s.sections.size > 0) continue
      if (
        !m.blocked &&
        !m.recovered &&
        s.how !== 'row' &&
        new RegExp('PDB.{0,30}' + local[0], 'i').test(text)
      )
        accept(p, s, ctx, local, 'printed')
      else if (!p.id) accept(p, s, ctx, local, 'label')
      continue
    }
    if (!structure.test(scope) || local.length > 0 || comparison) continue
    if (!rowSpecific && s.sections.size && all.length) continue
    if (
      label &&
      rowSpecific &&
      (ctx.ids.includes(label.id) || (stateWords.test(label.name) && stateWords.test(firstSentence))) &&
      (label.kind === 'deposition' || stateWords.test(firstSentence) || label.weight >= 7)
    ) {
      if (!p.id || p.id !== label.id) accept(p, s, ctx, [label.id], 'label', label)
      continue
    }
    if (!s.part && all.length > 0) continue
    const sentences = ctx.refs.get(s.figure.toLowerCase()) || []
    const refs = sentences.filter(
      (r) => !reference.test(r.text) && !overlay.test(r.text) && !prediction.test(r.text)
    )
    const body = unique(refs.flatMap((r) => printed(r.text)))
    if (body.length === 1 && !p.id && rowSpecific && ctx.ids.includes(body[0])) {
      accept(
        p,
        s,
        ctx,
        body,
        'body',
        refs.find((r) => printed(r.text).includes(body[0]))
      )
      continue
    }
    if (
      single &&
      !p.id &&
      (strong ||
        /\b(?:asymmetric unit|crystallographic dimer|chain [a-z]|orthogonal views|cryo-em model)\b/i.test(
          text
        )) &&
      !/mutant|variant|homology|different (?:states|forms)|model of the interaction/i.test(text) &&
      !(s.sections.size > 1 && !s.part && overlay.test(s.full)) &&
      !/multiple conformations|other species|different proteins/i.test(scope)
    ) {
      accept(p, s, ctx, [single], 'subject')
    } else if (ctx.main && strong && rowSpecific && !stateWords.test(firstSentence) && !m.direct) {
      accept(p, s, ctx, [ctx.main.id], 'preferred', ctx.main)
    }
  }
}

export function exportViews(panels) {
  return {
    format: 'FigOrbit panels 1',
    coordinates:
      'Top-left origin, [x,y,width,height] in upright raster pixels and fractions of page width/height',
    panels: panels.map((p) => {
      const { width, height, number } = p.rec
      const ids =
        p.corrected || p.atlas
          ? [p.id]
          : p.inference?.ids || [p.id || p.suggestion?.id, ...(p.overlay || [])].filter(Boolean)
      return {
        page: number,
        figure: p.suggestion?.figure || p.match.figure || null,
        pagePixels: [width, height],
        rect: p.rect,
        normalized: p.rect.map((n, k) => n / (k % 2 ? height : width)),
        ids,
        opened: p.opened || [],
        status: p.corrected
          ? 'manual'
          : p.atlas
            ? 'index'
            : p.id
              ? 'assigned'
              : ids.length
                ? 'preview'
                : 'unresolved',
        method: p.corrected
          ? 'manual'
          : p.atlas
            ? 'index'
            : p.inference?.rule || p.suggestion?.source || p.match.source,
        layout: p.inference?.layout,
        evidencePage: p.inference?.page || p.match.page || null
      }
    })
  }
}
