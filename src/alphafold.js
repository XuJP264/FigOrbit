import { normalizeId } from './pdb.js'

// Only full canonical UniProt monomers. No isoform/fragment substitution.
const acc = '(?:[OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9](?:[A-Z][A-Z0-9]{2}[0-9]){1,2})'
const canonical = new RegExp('^' + acc + '$')
const model = new RegExp('^AF-(' + acc + ')-F1$')
export function predictionId(value) {
  const code = value.trim().toUpperCase()
  return model.test(code) ? code : canonical.test(code) ? 'AF-' + code + '-F1' : ''
}
export const structureId = (v) => normalizeId(v) || predictionId(v)
export const predicted = (id) => model.test(id)
export const originLabel = (id) => (!id ? '' : predicted(id) ? 'AlphaFold 预测' : 'PDB 实验')
const tidy = (s) =>
  s
    .normalize('NFKC')
    .replace(/[\u200b\u00ad]/g, '')
    .replace(/[‐‑‒–−]/g, '-')
    .replace(/(?<=[a-z])-\s+([a-z])/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/AF-\s+/g, 'AF-')
    .replace(/-\s+F1/g, '-F1')
    .replace(/alpha\s*fold/gi, 'AlphaFold')
const af = /AlphaFold|\bAF-[A-Z0-9]+-F1\b/i
const structural =
  /structur|modelling|model(?:s|ed|ing)?\b|ribbon|tertiary|conformation|3D\b|three.dimension|结构|模型/i
const complex =
  /multimer|heterodimer|complex(?:es)?\b|dock(?:ed|ing)|superpos|overlay|molecular dynamics|AlphaFold\s*3\b|复合物/i
const mutant = /\bmutant|\bmutated|\btruncat|\bdeletion|突变体/i
const wild = /\bWT\b|wild.type|野生型/i
const symbol = /\b[A-Z][A-Z0-9]{2,11}\b/g
const genes = (s) => [
  ...new Set(
    (s.match(symbol) || []).filter(
      (v) => /\d/.test(v) && !canonical.test(v) && !/^(?:AF\d|FIG\d+|F\d+|PDB\d+|H\d+|DNA\d+)$/i.test(v)
    )
  )
]
const organisms = [
  [9606, /\b(?:Homo sapiens|human)\b/i],
  [10090, /\b(?:Mus musculus|mouse|murine)\b/i],
  [3702, /\bArabidopsis(?: thaliana)?\b/i],
  [559292, /\bSaccharomyces cerevisiae\b/i]
]
export function predictionIndex(pages) {
  const entries = new Map(),
    texts = pages.map((p) => tidy(p.items.map((t) => t.text).join(' ')))
  const species = organisms.filter(([, re]) => re.test(texts.slice(0, 2).join(' ')))
  const seen = af.test(texts.join(' '))
  for (const [i, text] of texts.entries()) {
    if (!seen && !/UniProt/i.test(text)) continue
    const s = text.replace(/\/\s*entry\s*\/\s*/gi, '/entry/')

    for (const hit of s.matchAll(new RegExp('\\b(' + acc + ')\\b', 'g'))) {
      const code = hit[0],
        left = s.slice(Math.max(0, hit.index - 185), hit.index),
        right = s.slice(hit.index + code.length, hit.index + code.length + 165)
      const snippet = left + code + right
      if (
        /^\.\d+\.[A-Z]/.test(right) ||
        /alignment with|structural alignment|template for/i.test(left.slice(-90))
      )
        continue
      const direct = /AF-$/i.test(left) && /^-F1\b/.test(right)
      if (
        (/AF-$/i.test(left) && !direct && (!/AlphaFold/i.test(snippet) || /^-/.test(right))) ||
        /^-\d/.test(right) ||
        /\b(?:cat(?:alog)?\.?\s*(?:no\.?)?|antibody)\s*[:.#]?\s*$/i.test(left)
      )
        continue
      if (!direct && !/uniprot|alphafold|\bentry\//i.test(snippet)) continue
      const id = predictionId(code),
        current = entries.get(id)
      const alias = left.match(
        /([A-Za-z][\w-]{2,16})\s*(?:protein\s*)?\(\s*(?:UniProt[: ]+|AF-)?$/i
      )?.[1]
      const aliases = current?.aliases || new Set()
      if (
        alias &&
        /\d|^[A-Z]{3,}$/.test(alias) &&
        !/^(?:DB|PDB|ID|HUMAN|AFDB|PROTEIN|DATABASE|UNIPROT)$/i.test(alias)
      )
        aliases.add(alias.toUpperCase())
      const weight = direct ? 3 : af.test(snippet) || /entry\/\s*$/.test(left) ? 2 : 1
      if (!current || current.weight < weight)
        entries.set(id, {
          id,
          weight,
          aliases,
          page: pages[i].number,
          source: direct ? 'AlphaFold DB 编号' : 'UniProt 编号',
          snippet
        })
    }
  }
  // Resolve parallel name/accession lists only when the author specifies the order.
  for (const text of texts) {
    for (const m of text.matchAll(
      /\b([A-Za-z][\w-]*\d[\w-]*) and ([A-Za-z][\w-]*\d[\w-]*)\b[^;]{0,170}?UniProt (?:ID|accession)s?[: ]+(\w+) and (\w+),? respectively/gi
    )) {
      entries.get(predictionId(m[3]))?.aliases.add(m[1].toUpperCase())
      entries.get(predictionId(m[4]))?.aliases.add(m[2].toUpperCase())
    }
  }
  const hasStrong = [...entries.values()].some((x) => x.weight > 1)
  const pool = [...entries.values()].filter((e) => e.weight > 1 || !hasStrong)
  return (m, rec, rect) => {
    if (m.id || m.direct || m.captionIds?.length || m.deposits?.length) return m
    const cap = tidy((m.heading && !m.caption.includes(m.heading) ? m.heading + ' ' : '') + m.caption)
    if (!pool.length && !species.length) return m
    const [x, y, w, h] = rect
    const inside = tidy(
      rec.items
        .filter(
          (t) =>
            t.x + t.w / 2 >= x - 10 && t.x + t.w / 2 <= x + w + 10 && t.y >= y - 16 && t.y <= y + h + 32
        )
        .map((t) => t.text)
        .join(' ')
    )
    const local = pool.filter((e) => inside.includes(e.id.slice(3, -3)))
    const ids = local.length ? local : pool.filter((e) => cap.includes(e.id.slice(3, -3)))
    const tokens = new Set((cap + ' ' + inside).toUpperCase().match(/[\w-]+/g))
    const named = pool.filter((e) => [...e.aliases].some((t) => tokens.has(t)))
    const options = ids.length ? ids : named.length ? named : pool
    const relevant = structural.test(cap) || af.test(cap) || ids.length
    const single = options.length === 1 ? options[0] : null
    const full = tidy(m.fullCaption || cap)
    const derived =
      /homology model|as (?:a )?template|template for|molecular replacement|using .*?as (?:a )?scaffold/i.test(
        full
      )
    if (derived) {
      if (relevant && options.length && options.length <= 8) {
        m.predictions = options
        m.reason = '模板与最终模型不同'
      }
      return m
    }
    if (relevant && options.length && options.length <= 8) {
      m.predictions = options
      if (
        /\b(?:RMSD|RMSF|secondary structure data|MD analyses|trajectory)\b/i.test(
          m.fullCaption || cap
        ) &&
        !local.length
      )
        return m
      if (m.choices.length || (!m.figure && !local.length)) return m
      if (!seen) {
        if (
          single &&
          (!m.multiple || local.length) &&
          !mutant.test(cap) &&
          !complex.test(cap) &&
          (ids.length === 1 || named.length === 1) &&
          structural.test(cap)
        ) {
          Object.assign(m, {
            id: single.id,
            source: 'UniProt · 预测参考',
            snippet: single.snippet,
            page: single.page,
            reason: ''
          })
        }
        return m
      }
      const row = (rec.regions || [])
        .map((b) => b.rect)
        .filter(
          ([l, t, a, b]) =>
            Math.abs(y + h / 2 - (t + b / 2)) < Math.min(h, b) * 0.42 &&
            a * b > w * h * 0.48 &&
            a * b < w * h * 2.1
        )
        .sort((a, b) => a[0] - b[0])
      const order = row.indexOf(rect)
      if (
        single &&
        order === 0 &&
        row.length === 1 &&
        rec.regions?.length === 1 &&
        af.test(full) &&
        /alphafold\.ebi\.\s*ac\.\s*uk\/entry\//i.test(full) &&
        full.includes(single.id.slice(3, -3)) &&
        !mutant.test(cap) &&
        !complex.test(cap)
      ) {
        Object.assign(m, {
          id: single.id,
          source: '图注 AlphaFold 链接',
          snippet: single.snippet,
          page: single.page,
          reason: ''
        })
        return m
      }
      // Scope a heterogeneous caption to its structural subpanel.
      const phrases = cap
        .split(/\(\s*[a-z]\s*\)\s+(?=[A-Z])/)
        .filter((v) => af.test(v) && structural.test(v))
      const focus = phrases.length === 1 ? phrases[0] : cap
      const noisy =
        /schematic|phylogen|western blot|sequence alignment|heatmap|expression level|immunofluorescen|histolog|immunostain|conservation score|flow cytometr|scatter plot|structure.function/i
      if (
        single &&
        named.length === 1 &&
        row.length === 2 &&
        order >= 0 &&
        af.test(focus) &&
        /\b(?:front and side|side and front|two (?:orthogonal )?views)\b/i.test(focus) &&
        !complex.test(focus) &&
        !mutant.test(focus)
      ) {
        Object.assign(m, {
          id: single.id,
          source: '同一蛋白的两个视图 · UniProt',
          snippet: single.snippet,
          page: single.page,
          reason: ''
        })
        return m
      }
      if (
        complex.test(focus) ||
        noisy.test(focus) ||
        /\b(?:alignment with|protein family|cross.species|different species|similar to|protein.name|binding energy)\b/i.test(
          cap
        )
      )
        return m
      let selected = single
      let evidence = ''
      const label = rec.items
        .find(
          (t) =>
            /^[a-z]$/i.test(t.text) &&
            t.x >= x - w * 0.07 &&
            t.x <= x + w * 0.43 &&
            t.y > y &&
            t.y < y + h - 2
        )
        ?.text.toLowerCase()
      if (mutant.test(focus) || (/\bvariants?\b/i.test(focus) && wild.test(focus))) {
        const side = focus.match(/(?:wild.type|\bWT)\s*\((left|right)\)/i)?.[1]?.toLowerCase()
        const cases = focus.match(
          /\bcases?\s+([a-z](?:(?:,\s*(?:and\s+)?| and )[a-z])+),?\s+(?:the\s+)?wild.type/i
        )
        if (side && row.length === 2 && order === (side === 'left' ? 0 : 1))
          evidence = '图注方位 · 野生型'
        else if (
          cases &&
          label &&
          cases[1]
            .toLowerCase()
            .split(/,\s*(?:and\s+)?| and /)
            .includes(label)
        )
          evidence = '图注 ' + label + ' · 野生型'
        else return m
      } else if (
        single &&
        ids.length === 1 &&
        /\bfull.length\b/i.test(focus) &&
        af.test(focus) &&
        row.length === 1 &&
        order === 0 &&
        /^\s*(?:the )?3D structure/i.test(focus)
      )
        evidence = '全长结构图注'
      else if (local.length === 1) evidence = '图内编号'
      else if (
        !single &&
        order >= 0 &&
        options.length === row.length &&
        options.length === 2 &&
        af.test(focus)
      ) {
        const ordered = options
          .map((e) => ({
            e,
            pos: [...e.aliases].map((a) => focus.toUpperCase().indexOf(a)).find((i) => i >= 0)
          }))
          .sort((a, b) => a.pos - b.pos)
        if (
          ordered.every((v) => v.pos != null) &&
          ordered[0].pos !== ordered[1].pos &&
          /respectively/i.test(ordered[0].e.snippet)
        ) {
          selected = ordered[order].e
          evidence = '并列图注顺序'
        }
      } else if (
        single &&
        single.weight === 3 &&
        /\bstructure of\b/i.test(cap) &&
        /^[a-z0-9]+$/i.test(m.figure) &&
        new RegExp('\\bfig(?:ure)?\\.?\\s*' + m.figure + '\\b', 'i').test(single.snippet)
      )
        evidence = '正文引用图号'
      else if (single && ids.length === 1 && !m.multiple) evidence = '图注编号'
      else if (
        single &&
        single.weight >= 2 &&
        !m.multiple &&
        /\b(?:structur(?:e|al)|3D|ribbon|tertiary)\b/i.test(cap) &&
        (!row.length || row.length === 1) &&
        !/\b(?:variants?|mutations?|predicted changes|mice|phenotype)\b/i.test(cap)
      )
        evidence = '结构图注'
      if (selected && evidence)
        Object.assign(m, {
          id: selected.id,
          source: selected.source + ' · ' + evidence,
          snippet: selected.snippet,
          page: selected.page,
          reason: ''
        })
      else m.reason = '预测模型待核对'
    } else if (
      !pool.length &&
      species.length === 1 &&
      structural.test(cap) &&
      !complex.test(cap) &&
      !mutant.test(cap) &&
      !m.choices.length &&
      m.figure
    ) {
      const names = genes(cap)
      if (names.length === 1 && !m.multiple && !/sequence alignment|blot|schematic|histolog/i.test(cap))
        m.gene = { symbol: names[0], tax: species[0][0] }
    }
    return m
  }
}

const host = 'https://alphafold.ebi.ac.uk'
async function get(url, signal) {
  const timeout = AbortSignal.timeout(20000)
  const res = await fetch(url, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer'
  })
  if (!res.ok) throw Error('未取得预测数据，请核对编号或稍后重试。')
  return res
}
export async function lookupGene({ symbol: name, tax }, signal) {
  if (!/^[A-Z][A-Z0-9]{2,11}$/.test(name) || !organisms.some(([n]) => n === tax)) return ''
  const q = encodeURIComponent('gene_exact:' + name + ' AND organism_id:' + tax + ' AND reviewed:true')
  const { results } = await (
    await get(
      'https://rest.uniprot.org/uniprotkb/search?query=' +
        q +
        '&fields=accession,gene_primary&size=2&format=json',
      signal
    )
  ).json()
  if (results?.length !== 1 || !results[0].genes?.some((g) => g.geneName?.value?.toUpperCase() === name))
    return ''
  return predictionId(results[0].primaryAccession)
}
export async function metadata(id, signal) {
  const code = model.exec(id)?.[1]
  if (!code) throw Error('无效的 AlphaFold 编号。')
  const rows = await (await get(host + '/api/prediction/' + code, signal)).json()
  const hit = rows.filter(
    (r) => (r.modelEntityId || r.entryId) === id && r.uniprotAccession === code && !r.isComplex
  )
  const r = hit[0]
  if (
    hit.length !== 1 ||
    // The API also returns sibling isoforms. Only a second fragment of
    // the same canonical sequence makes F1 incomplete.
    rows.some((x) =>
      new RegExp('^AF-' + code + '-F(?:[2-9]|[1-9]\\d+)$').test(x.modelEntityId || x.entryId)
    ) ||
    r.isUniProt === false ||
    r.sequenceStart > 1 ||
    !Number.isInteger(r.latestVersion) ||
    r.cifUrl !== host + '/files/' + id + '-model_v' + r.latestVersion + '.cif'
  )
    throw Error('未找到唯一的完整 AlphaFold 单体模型。')
  return {
    url: r.cifUrl,
    description: [
      r.uniprotDescription,
      r.organismScientificName,
      'v' + r.latestVersion,
      Number.isFinite(r.globalMetricValue) ? '平均 pLDDT ' + r.globalMetricValue.toFixed(1) : ''
    ]
      .filter(Boolean)
      .join(' · ')
  }
}
export async function loadPrediction(id, signal) {
  const info = await metadata(id, signal)
  const response = await get(info.url, signal)
  const limit = 35 * 1024 * 1024
  if (+response.headers.get('content-length') > limit) throw Error('预测结构超过 35 MB。')
  const blob = await response.blob()
  if (blob.size > limit) throw Error('预测结构超过 35 MB。')
  const structure = await NGL.autoLoad(blob, { ext: 'cif', firstModelOnly: true })
  try {
    signal?.throwIfAborted()
    const points = [],
      byResidue = new Int32Array(structure.residueStore.count).fill(-1),
      atom = structure.getAtomProxy()
    const chains = new Set()
    structure.eachResidue((r) => {
      if (!r.isProtein() || r.modelIndex !== 0) return
      const i = r.getAtomIndexByName('CA')
      if (i == null || i < 0) return
      chains.add(r.chainname)
      atom.index = i
      points.push([atom.x, atom.y, atom.z, 0])
      byResidue[r.index] = 0
    })
    if (chains.size !== 1 || points.length < 12) throw Error('缺少完整的单链预测骨架。')
    const chain = [...chains][0]
    const groups = [
      {
        chain,
        name: '预测单体',
        color: '#007e80',
        count: points.length,
        detail: info.description,
        points,
        center: [0, 1, 2].map((i) => points.reduce((s, p) => s + p[i], 0) / points.length)
      }
    ]
    return {
      id,
      structure,
      groups,
      points,
      byResidue,
      known: false,
      hasProtein: true,
      hasRNA: false,
      prediction: info.description
    }
  } catch (e) {
    structure.dispose()
    throw e
  }
}

// Use geometry only with a complete rectangular grid and a separate ordered
// accession list for each row. Never extrapolate from an incomplete row.
export function predictionRows(panels) {
  const grouped = new Map()
  for (const panel of panels) {
    const m = panel.match
    if (!m.fullCaption || !af.test(m.fullCaption) || !m.figure) continue
    if (!grouped.has(m.fullCaption)) grouped.set(m.fullCaption, [])
    grouped.get(m.fullCaption).push(panel)
  }
  for (const [raw, group] of grouped) {
    const s = tidy(raw)
    if (
      group.some(
        (p) => p.id || p.manual || p.match.direct || p.match.choices.length || p.match.deposits?.length
      ) ||
      complex.test(s)
    )
      continue
    const sets = Array.from(s.matchAll(/\bUniProt (?:IDs|accessions)\s*:\s*([^/).;]{6,105})/gi), (m) =>
      m[1].split(/(?:, *(?:and +)?| +and +)/i).map((v) => predictionId(v.trim()))
    )
    if (!sets.length || !structural.test(s) || mutant.test(s)) continue
    const cols = sets[0].length
    if (
      cols < 2 ||
      sets.length * cols !== group.length ||
      group.length > 16 ||
      sets.some((row) => row.length !== cols || row.includes('')) ||
      new Set(sets.flat()).size !== group.length
    )
      continue
    const cy = ({ rect: [, y, , h] }) => y + h / 2
    const cx = ({ rect: [x, , w] }) => x + w / 2
    group.sort((a, b) => cy(a) - cy(b))
    const grid = sets.map((_, i) => group.slice(i * cols, (i + 1) * cols).sort((a, b) => cx(a) - cx(b)))
    if (
      grid.some((row, i) =>
        row.some((p, j) => {
          const [, , w, h] = p.rect
          const prev = row[j - 1]
          return (
            Math.abs(cy(p) - cy(row[0])) > 0.42 * h ||
            (prev && cx(p) - cx(prev) < w * 0.65) ||
            (i &&
              (Math.abs(cx(p) - cx(grid[i - 1][j])) > w * 0.5 || cy(p) - cy(grid[i - 1][j]) < h * 0.72))
          )
        })
      )
    )
      continue
    grid.forEach((row, i) => {
      const predictions = sets[i].map((id) => ({
        id,
        page: row[0].rec.number,
        source: '图注编号顺序 · 第 ' + (i + 1) + ' 行',
        snippet: s.slice(Math.max(0, s.indexOf(id.slice(3, -3)) - 90), s.indexOf(id.slice(3, -3)) + 112)
      }))
      row.forEach((p, j) => {
        const e = predictions[j]
        p.id = e.id
        Object.assign(p.match, e, { predictions, reason: '' })
      })
    })
  }
}
