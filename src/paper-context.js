// Local entity linking. Names, IDs and page numbers never enter the trained model.
import genes from './paper-genes.json' with { type: 'json' }
import model from './context-weights.json' with { type: 'json' }
import incomplete from './paper-incomplete.json' with { type: 'json' }
import { predicted, predictionId } from './alphafold.js'

const unavailable = new Set(incomplete.map(predictionId))
const species = [
  [9606, '人', /\b(?:human|Homo sapiens|proband|patients?|pedigree|consanguineous)\b/i],
  [10090, '小鼠', /\b(?:mouse|mice|murine|Mus musculus)\b/i],
  [3702, '拟南芥', /\bArabidopsis\b/i],
  [7227, '果蝇', /\bDrosophila melanogaster\b/i],
  [10116, '大鼠', /\b(?:rats?|Rattus norvegicus)\b/i],
  [559292, '酿酒酵母', /\bSaccharomyces cerevisiae\b/i],
  [7955, '斑马鱼', /\b(?:zebrafish|Danio rerio)\b/i]
]
const dicts = new Map()
function dictionary(tax) {
  if (!dicts.has(tax)) dicts.set(tax, new Map(genes.taxa[tax].split('\n').map((s) => s.split(' '))))
  return dicts.get(tax)
}
const norm = (s) =>
  (s || '')
    .normalize('NFKC')
    .replace(/[\u200b\u00ad]/g, '')
    .replace(/[‐‑‒–−]/g, '-')
    .replace(/(?<=[a-z])-\s+(?=[a-z])/g, '')
    .replace(/alpha[-\s]*fold/gi, 'AlphaFold')
    .replace(/\s+/g, ' ')
    .trim()
const af = /AlphaFold|\bAF-[A-Z0-9]+-F1\b/i
const structure =
  /\b(?:structur\w*|3-?D|3.dimension\w*|three.dimension\w*|tertiary|model(?:s|led|ed|ing|ling)?|ribbons?|cartoon|conformation\w*|residues?|hydrogen bonds?)\b|模型|结构/i
const unsafe =
  /multimer|dimer\b|complex(?:es)?\b|dock(?:ed|ing)|superpos|overlaid|overlay|molecular dynamics|\bMD (?:simulation|analys)|RMS[DF]|trajectory|homology model|template|scaffold|AlphaFold\s*3\b|AlphaFold-Multimer|复合物/i
const wild =
  /\b(?:WT|wild(?:[ -]?type)?|wide[ -]?type|reference (?:residue|protein)|normal (?:protein|structure))\b|野生型/i
const change = /\b(?:mutants?|mutated|truncat\w*|deletion)\b|突变体/i
const noisy =
  /blot|phylogen|immuno|gel electrophoresis|histolog|amplification|pedigree|chromatogram|sequence alignment|schematic|sequencing|histogram|flow cytometr|heatmap/i
const clip = (s, i) => s.slice(Math.max(0, i - 67), i + 110)
const tokens = (text, tax) =>
  Array.from(text.matchAll(/\b[A-Za-z][a-zA-Z\d]{2,14}\b/g), (m) => {
    const token = tax === 3702 ? m[0].replace(/^At(?=[A-Z])/, '') : m[0]
    if (!/[A-Z]/.test(token) || (!/\d/.test(token) && token !== token.toUpperCase())) return ''
    return token.toUpperCase()
  }).filter(Boolean)
const blocked =
  /^(?:DNA|RNA|PCR|FIG|TABLE|PDB|DATA|KIT|WAS|CAT|MET|SET|APP|AND|ALL|FAT|MAX|BAD|ICE|SPAM|END|SDS|CAD|TAL|CNS|MAP|LCA|MUT|GAPDH|ACTIN|ATP|AMP|INS|AFM|ALS|TTR|CAP|AGE|ACE|HIS|PRO|GLY|SER|ASP|ALA|LEU|VAL|ASN|THR|ARG|TYR|PHE|CYS|LYS|GLU|ILE|TRP)$/
function organism(texts) {
  const lead = texts[0] || ''
  const early = texts.slice(0, 2).join(' ')
  const options = species.filter(([, , pattern]) => pattern.test(early))
  if (options.length <= 1) return options[0]
  const primary = options.filter(([, , pattern]) => pattern.test(lead))
  if (primary.length === 1) return primary[0]
  if (
    /\b(?:proband|patients?|pedigree)\b/i.test(lead) &&
    !/(?:mouse|murine|zebrafish) model/i.test(lead)
  )
    return species[0]
}

// The visual features discriminate cartoons from nearby lanes, sequencing
// traces, charts and photographs that share the same caption.
function appearance(canvas) {
  if (!canvas) return [0, 0, 0, 0, 0, 0, 0, 0]
  const { width: w, height: h } = canvas,
    d = canvas.getContext('2d').getImageData(0, 0, w, h).data
  let color = 0,
    shade = 0,
    edge = 0,
    white = 0,
    black = 0,
    corners = 0,
    diag = 0
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i],
      g = d[i + 1],
      b = d[i + 2],
      hi = Math.max(r, g, b),
      lo = Math.min(r, g, b)
    const x = (i / 4) % w,
      y = Math.floor(i / 4 / w)
    if (hi - lo > 24) color++
    if (hi < 48) black++
    if (lo > 241) white++
    if (hi - lo > 24 && lo < 185 && hi < 235) shade++
    if ((x < w * 0.15 || x > w * 0.85) && (y < h * 0.15 || y > h * 0.85) && lo < 225 && hi > 48)
      corners++
    if (x && y) {
      const diff = (k) =>
        Math.abs(r - d[i - k]) + Math.abs(g - d[i - k + 1]) + Math.abs(b - d[i - k + 2])
      const a = diff(4) > 111,
        c = diff(4 * w) > 111
      edge += a || c ? 1 : 0
      diag += a && c ? 1 : 0
    }
  }
  const n = w * h
  return [
    color / n,
    shade / n,
    edge / n,
    white / n,
    black / n,
    (corners * 10) / n,
    diag / (edge + 1),
    Math.min(w / h, h / w)
  ]
}

export function contextIndex(pages) {
  const texts = pages.map((p) => norm(p.items.map((t) => t.text).join(' ')))
  const enabled = texts.some((s) => af.test(s)),
    taxon = enabled && organism(texts)
  const [tax, label] = taxon || [],
    index = new Map()
  if (tax) {
    const dict = dictionary(tax)
    for (const [i, text] of texts.entries()) {
      const mentions = tokens(text, tax)
      for (const gene of mentions) {
        if (!dict.has(gene) || blocked.test(gene)) continue
        if (!index.has(gene))
          index.set(gene, { gene, id: predictionId(dict.get(gene)), count: 0, lead: 0, passages: [] })
        const row = index.get(gene)
        row.count++
        if (!i) row.lead++
      }
      for (const gene of new Set(mentions)) {
        const row = index.get(gene)
        if (!row) continue
        for (const match of text.matchAll(
          new RegExp('\\b' + (tax === 3702 ? '(?:At)?' : '') + gene + '\\b', 'gi')
        )) {
          const passage = clip(text, match.index)
          if (row.passages.length < 250) row.passages.push({ page: pages[i].number, passage })
        }
      }
    }
  }
  const common = [...index.values()]
    .filter((x) => x.id && x.count >= 2)
    .sort((a, b) => b.count - a.count)
  const byId = new Map(common.map((x) => [x.id, x]))
  const leader = common[0]
  function candidates(p) {
    const { match: m, rec } = p
    if (!enabled || !m.figure || !m.fullCaption) return []
    const cap = norm(m.fullCaption),
      part = norm(m.part),
      focus = part || cap
    if (!structure.test(cap) && !af.test(cap)) return []
    const names = new Set(tokens(cap, tax)),
      local = new Set(tokens(part, tax))
    const explicit = new Map((m.predictions || []).map((e) => [e.id, e]))
    const pool = new Map(
      [...explicit.keys()].map((id) => [id, byId.get(id) || { id, count: 0, lead: 0, passages: [] }])
    )
    for (const row of common) {
      if (names.has(row.gene) || (row === leader && row.lead && row.count >= 5)) pool.set(row.id, row)
      if (pool.size >= 12) break
    }
    if (!pool.size) return []
    const figure = m.figure.replace(/(\d)[a-z]$/i, '$1')
    const fig = /^s?\d+$/i.test(figure)
      ? new RegExp('\\bfig(?:ure)?s?\\.?\\s*' + figure + '(?:[a-z])?\\b', 'i')
      : null
    const visual = appearance(p.thumbnail)
    const result = []
    for (const row of pool.values()) {
      const { id, gene, count, lead } = row
      const entry = explicit.get(id),
        direct = cap.includes(id.slice(3, -3))
      const body = row.passages.filter(
        (r) =>
          r.page !== rec.number ||
          (!r.passage.includes(cap.slice(0, 30)) && !cap.includes(r.passage.trim()))
      )
      const method = body.find((r) => af.test(r.passage)),
        cited = body.find((r) => fig?.test(r.passage) && structure.test(r.passage))
      const related = body.find((r) => structure.test(r.passage))
      const evidence = method || cited || related || body[0]
      const named = names.has(gene),
        specific = local.has(gene),
        dominant = row === leader && count >= 5 && count >= (common[1]?.count || 0) * 1.8
      const features = [
        named,
        specific,
        Math.min(Math.log1p(count) / 4, 1),
        lead > 0,
        dominant,
        !!method,
        !!cited,
        !!related,
        !!entry,
        direct,
        explicit.size === 1,
        af.test(focus),
        structure.test(focus),
        wild.test(cap),
        change.test(cap),
        noisy.test(focus),
        unsafe.test(cap),
        ...visual
      ].map(Number)
      const score = model.weights.reduce((s, w, i) => s + w * features[i], model.bias)
      result.push({
        id,
        gene,
        tax: gene ? label : '',
        entry,
        direct,
        named,
        specific,
        dominant,
        method: !!method,
        cited: !!cited,
        lead,
        features,
        score,
        page: evidence?.page || entry?.page || rec.number,
        body: evidence?.passage || entry?.snippet || '',
        cap,
        focus
      })
    }
    return result.sort((a, b) => b.score - a.score)
  }
  return Object.assign(candidates, { enabled, common })
}

function side(s) {
  const m = /\b(?:WT|wi(?:ld|de)[ -]?type|wild model)\b/i.source
  for (const [i, where] of ['left', 'right', 'upper|top', 'lower|bottom'].entries()) {
    const pos = '\\b(?:' + where + ')\\b'
    if (
      new RegExp(
        m +
          '\\s*(?:protein|structure|model)?\\s*[(,]*\\s*' +
          pos +
          '|' +
          pos +
          '(?: model| panel| image)?(?: is| shows| represents)?(?: the)?[ (:]*' +
          m,
        'i'
      ).test(s)
    )
      return i
  }
  if (/\bmutant\s*\(right\)/i.test(s)) return 0
  if (/\bmutant\s*\(left\)/i.test(s)) return 1
  if (/\b(?:a|A)\)\s*[^.;]{0,65}\bWT\b.*?\bb\)\s*[^.;]{0,85}mutant/i.test(s)) return 0
  return -1
}
function topology(p, group, vertical) {
  const [x, y, w, h] = p.rect,
    center = vertical ? x + w / 2 : y + h / 2
  return group
    .filter(
      ({ rect: [l, t, a, b] }) =>
        Math.abs(center - (vertical ? l + a / 2 : t + b / 2)) <
          0.4 * (vertical ? Math.min(a, w) : Math.min(h, b)) &&
        a * b > w * h * 0.46 &&
        a * b < w * h * 2.15
    )
    .sort((a, b) => a.rect[+vertical] - b.rect[+vertical])
}
function geometry(p, row, others) {
  const s = row.cap
  const [, , w, h] = p.rect
  const dir = side(s)
  const pair = topology(p, others, dir >= 2)
  const pos = pair.indexOf(p)
  const column = topology(p, others, true)
  const vertical =
    column.length === 2 &&
    Math.abs(column[0].rect[2] / column[1].rect[2] - 1) < 0.25 &&
    Math.abs(column[0].rect[3] / column[1].rect[3] - 1) < 0.3
  if (
    dir < 0 &&
    wild.test(s) &&
    /\bwild.type\s*\(a1\)/i.test(s) &&
    /\bb1\b/i.test(s) &&
    column.length >= 2
  )
    return column[0] === p ? '图注分行 · 野生型' : ''
  if (
    dir < 0 &&
    wild.test(s) &&
    vertical &&
    pair.length === 1 &&
    /wild.type.{0,66}(?:mutant|variant)/i.test(s) &&
    !/mutant.{0,20}and wild/i.test(s)
  )
    return column[0] === p ? '推断上侧为参考' : ''
  if (
    dir < 0 &&
    wild.test(s) &&
    pair.length === 1 &&
    column.length === 1 &&
    /location of (?:residue|the .{0,18}substitution)|highlighted in|location of all variants/i.test(s) &&
    others.some((q) => q.rect[2] * q.rect[3] < 0.6 * w * h)
  )
    return '标注位置的整体图'
  if (
    dir < 0 &&
    wild.test(s) &&
    pair.length === 2 &&
    /\b(?:ii\)\s+structural model|side.chain structural change|structural models? of the wild|wild.type.{0,35}and.{0,45}mutant|WT.{0,20}wild type.{0,20}MUT)\b/i.test(
      s
    )
  )
    return pos === 0 ? '推断左侧为参考' : ''

  if (dir >= 0 && pair.length === 2) return pos === dir % 2 ? '图注标明野生型位置' : ''
  if (dir >= 2 && p.inset === 'frame') {
    const frames = others.filter((q) => q.inset === 'frame').sort((a, b) => a.rect[1] - b.rect[1])
    return frames.length === 2 && frames.indexOf(p) === dir % 2 ? '上下对照' : ''
  }
  if (dir >= 0 && change.test(s)) return ''
  if (!wild.test(s) && !change.test(s)) return '结构图注'
  if (
    /\breference (?:residue|protein)\b/i.test(s) &&
    !change.test(s.split(/\([a-z]\)/i).find((v) => /\breference (?:residue|protein)/i.test(v)) || s)
  )
    return '参考残基'
  if (!wild.test(s))
    return /predicted tertiary structure|per.residue confidence/i.test(s) && p.inset === 'pale'
      ? '预测结构图'
      : ''
  if (!change.test(s) && !/replacing|\b(?:variants?|mutation|mut\.?|altered|substitution)\b/i.test(s))
    return '结构图注'
  if (pair.length >= 2 && pos >= 0) {
    const next = pair[pair.length - 1],
      prev = pair[pair.length - 2]
    const adjacent =
      Math.abs(next.rect[2] / prev.rect[2] - 1) < 0.28 &&
      Math.abs(next.rect[3] / prev.rect[3] - 1) < 0.28
    if (pair.length >= 3 && adjacent && pos < pair.length - 2) return '整体结构'
    // A side-by-side comparison without an explicit side is only an inference.
    if (
      adjacent &&
      pos === pair.length - 2 &&
      !/mutant.{0,25}(?:and|vs\.?|versus) (?:the )?(?:wild|WT)/i.test(s)
    )
      return '推断左侧为参考'
    return ''
  }
  if (
    /\bconserv\w*|protein model\b/i.test(s) &&
    others.some((q) => topology(q, others, false).length >= 2) &&
    w * h > 0.035 * p.rec.width * p.rec.height
  )
    return '整体结构'
  return ''
}
function looksMolecular(p, r) {
  const [color, shade, edge, white, black, corner, diag] = r.features.slice(-8)
  if (
    wild.test(r.cap) &&
    /three.dimension|tertiary structure|structural models?|predicted model|structural comparison|amino acid|model of|protein structure|protein modelling/i.test(
      r.cap
    ) &&
    color > 0.014 &&
    shade > 0.006 &&
    diag > 0.078 &&
    edge > 0.041 &&
    edge < 0.42 &&
    corner < 0.36 &&
    white + black > 0.36
  )
    return true
  if (r.entry && /3D structure of/i.test(r.cap) && shade > 0.1 && diag > 0.17 && corner < 0.23)
    return true
  if (p.inset === 'dark') return color > 0.02 && black > 0.48 && diag > 0.03
  return (
    p.inset ||
    (color >= 0.028 &&
      shade >= 0.011 &&
      diag >= 0.16 &&
      corner <= 0.39 &&
      edge >= 0.045 &&
      edge <= 0.52 &&
      white + black >= 0.32)
  )
}
function decide(p, rank, group) {
  const [r, other] = rank
  const { cap, focus, entry, direct, named, specific, dominant, lead, method, cited } = r
  // Scope analyses to explicitly separated native views. A canonical
  // reference is never evidence for a complex, trajectory or a mutant.
  const isolated =
    wild.test(cap) &&
    /structural models?|protein structure|3D|structural protein modelling|predicted model/i.test(cap)
  const scoped = isolated
    ? cap
        .replace(/AlphaFold\s*3(?:\.0)?\b/gi, 'AlphaFold')
        .replace(
          /^FIGURE\s+\d+\s*\|\s*Molecular dynamics simulation analysis[^.]{1,145}\.\s*\(A\)(.+?)\(B\).*$/i,
          '$1'
        )
    : cap
  if (
    /interaction between|binding energy|MD simulation|RMS[FD]/i.test(scoped) ||
    unsafe.test(scoped) ||
    !structure.test(cap) ||
    /alignment with|secondary structure data|protein family|cross.species/i.test(cap)
  )
    return ''
  if (
    p.match.part &&
    !structure.test(focus) &&
    !af.test(focus) &&
    noisy.test(focus) &&
    !(/conserv/i.test(cap) && r.features.at(-2) > 0.26 && r.features.at(-3) < 0.11)
  )
    return ''
  if (
    other &&
    ((direct && other.direct) ||
      (other.score > r.score - 0.75 && !direct && (!specific || other.specific)))
  )
    return ''
  if (entry && !direct && p.match.predictions.length > 1 && !specific) return ''
  if (p.match.predictions?.length && !entry) return ''
  if (
    !entry &&
    ((!lead && !method) ||
      !(named || (dominant && (af.test(cap) || (method && wild.test(cap))))) ||
      !(dominant || method || cited) ||
      (!af.test(cap) &&
        !method &&
        !cited &&
        !wild.test(cap) &&
        !/(?:3-?D|tertiary|protein|structure) models?|hydrogen bond|three.dimension|structure prediction/i.test(
          cap
        )))
  )
    return ''
  if (entry && !named && !direct && !af.test(cap) && !af.test(entry.snippet || '')) return ''
  if (
    !/3-?D\b|(?:3|three).dimension|tertiary|residue|protein model|structural (?:model|analysis|prediction)|model(?:ed|led)? structure|protein structure|structures? of|hydrogen bond|model of|regional model|[Pp]y[Mm][Oo][Ll]|氨基酸/i.test(
      cap
    ) &&
    !af.test(cap) &&
    !p.inset
  )
    return ''
  if (!looksMolecular(p, r)) return ''
  if (p.inset === 'dark' && /immuno|\bIF\b|fluorescen|micrograph|blot/i.test(cap)) return ''
  if (
    /\b(?:variant|mutant|mutated) (?:protein |3D )?(?:model|structure)s?\b/i.test(cap) &&
    !wild.test(cap)
  )
    return ''
  if (
    r.score < -0.4 &&
    !p.inset &&
    !direct &&
    !(dominant && (named || af.test(cap)) && wild.test(cap)) &&
    !(entry && /3D structure of/i.test(cap))
  )
    return ''
  return geometry(p, r, group)
}
export function linkContext(panels, index) {
  const rows = new Map()
  for (const p of panels) {
    const m = p.match
    if (!p.manual && p.id && predicted(p.id) && unavailable.has(p.id)) {
      m.id = p.id = ''
      m.reason = '未查到完整规范单体，请核对异构体'
      delete m.gene
      continue
    }
    if (
      p.id &&
      predicted(p.id) &&
      !p.manual &&
      p.thumbnail &&
      /结构图注/.test(m.source) &&
      appearance(p.thumbnail)[0] < 0.005 &&
      panels.length > 1
    ) {
      m.id = p.id = ''
      m.reason = '图像证据不足'
      continue
    }
    if (
      p.id ||
      m.id ||
      p.manual ||
      m.direct ||
      m.choices?.length ||
      m.captionIds?.length ||
      m.deposits?.length
    )
      continue
    const rank = index(p)
    if (rank.length) rows.set(p, rank)
  }
  for (const [p, rank] of rows) {
    const m = p.match
    const group = [...rows.keys()].filter(
      (q) => q.match.fullCaption === m.fullCaption && looksMolecular(q, rows.get(q)[0])
    )
    const missing = unavailable.has(rank[0].id)
    const reason = missing ? '' : decide(p, rank, group)
    if (missing) m.reason = '未查到完整规范单体，请核对异构体'
    const options = rank
      .filter((r) => r.entry || r.named || r.dominant)
      .slice(0, 4)
      .map((r) => {
        const name = r.gene ? r.gene + ' · ' + r.tax : r.id
        const clue = r.method
          ? '文中提到 AlphaFold'
          : r.cited
            ? '正文引用图号'
            : r.direct
              ? '图注明示编号'
              : r.named
                ? '图注提到基因'
                : '全文主要候选'
        const source =
          '本机 AI · ' + name + (reason.startsWith('推断') && r === rank[0] ? ' · ' + reason : '')
        const start = r.cap.toUpperCase().indexOf((r.gene || r.id.slice(3, -3)).toUpperCase())
        return {
          id: r.id,
          page: r.page,
          source,
          snippet: clip(r.cap, Math.max(0, start)),
          context: { name, clue, body: r.body, reason: r === rank[0] ? reason : '' }
        }
      })
    if (!options.length) continue
    delete m.gene
    m.predictions = [
      ...options,
      ...(m.predictions || []).filter((e) => !options.some((o) => e.id === o.id))
    ]
    if (reason && options[0].id === rank[0].id) {
      p.id = options[0].id
      Object.assign(m, options[0], { reason: '' })
    } else if (!m.reason || m.reason === '无存档依据') m.reason = '图文证据不足'
  }
}
