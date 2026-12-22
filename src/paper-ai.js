import { metadata, predicted } from './alphafold.js'
import { crop } from './util.js'
const unique = (xs) => [...new Set(xs.filter(Boolean))]
const valid = /^(?:[1-9][A-Z0-9]{3}|AF-[A-Z0-9]{6,10}-F1)$/
const superposition = /superimpos|superpos|overlay|overlaid|structural alignment|叠合|重叠/i
const figures = /(?:\bfig(?:ure)?\.?\s*|图\s*)(\d{1,2})/gi
const mention = (text, id) => text.toUpperCase().includes(id)
const caption = (m) => m.fullCaption || m.caption || ''
export function localAI() {
  return location.hostname === '127.0.0.1' && !!document.querySelector('meta[name="figorbit-local"]')
}
function words(text) {
  return new Set(
    (text.toLowerCase().match(/[a-z][a-z0-9]{2,}/g) || []).filter(
      (w) =>
        !/^(?:the|and|form|bound|complex|with|crystal|structure|protein|chain|domain|mutant|from|state|model|human|resolution|binding|receptor|type|structure[s]|ligand|conformation|for|this|wild|subunit|enzyme)$/.test(
          w
        )
    )
  )
}
// Distinguishing words in deposit titles (ligands, variants and conformations).
// Require a unique named state. Shared tokens cannot break ties.
export function stateMatch(text, rows) {
  if (rows.length < 2) return
  const terms = words(text),
    titles = rows.map((r) => words(r.title || ''))
  const scores = titles.map((s, i) =>
    [...s].filter((w) => terms.has(w) && titles.every((t, j) => i === j || !t.has(w)))
  )
  const hits = rows.filter((r, i) => scores[i].length > 0)
  return hits.length === 1 ? hits[0].id : undefined
}
function area(r) {
  return r[2] * r[3]
}
function intersect(a, b) {
  return [0, 1].reduce(
    (v, k) => v * Math.max(0, Math.min(a[k] + a[k + 2], b[k] + b[k + 2]) - Math.max(a[k], b[k])),
    1
  )
}
function normalized([x, y, w, h], rec) {
  return [x, y, x + w, y + h].map((a, i) => Math.round((a * 1000) / (i % 2 ? rec.height : rec.width)))
}
function rectangle(box, rec) {
  if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isFinite)) return
  const [x, y, X, Y] = box.map((a, i) =>
    Math.round((Math.max(0, Math.min(1000, a)) * (i % 2 ? rec.height : rec.width)) / 1000)
  )
  if (X - x >= 42 && Y - y >= 42 && (X - x) * (Y - y) < 0.67 * rec.width * rec.height)
    return [x, y, X - x, Y - y]
}
function extract(texts, ids, figs) {
  const rows = []
  for (const [i, s] of texts.entries()) {
    for (const id of ids) {
      for (const match of s.toUpperCase().matchAll(new RegExp('\\b' + id + '\\b', 'g'))) {
        const pos = match.index
        if (superposition.test(s.slice(Math.max(0, pos - 130), pos + 160))) rows.push([-1, i, pos])
        else
          rows.push([
            /deposited|accession|pdb reference/i.test(s.slice(Math.max(0, pos - 150), pos)) ? 0 : 2,
            i,
            pos
          ])
      }
    }
    for (const m of s.matchAll(figures)) if (figs.has(m[1])) rows.push([1, i, m.index])
  }
  let out = ''
  const taken = []
  for (const [, i, pos] of rows.sort((a, b) => a[0] - b[0])) {
    if (taken.some((t) => t.i === i && Math.abs(t.pos - pos) < 260)) continue
    taken.push({ i, pos })
    out += '\np' + (i + 1) + ' ' + texts[i].slice(Math.max(0, pos - 184), pos + 210)
    if (out.length >= 2900) break
  }
  return out
}
function evidence(m, label) {
  const cap = caption(m)
  const letter = label?.toLowerCase().match(/\d([a-z])$/)?.[1]
  if (!letter) return m.part || cap
  const marks = [...cap.matchAll(/(?:^|\s)\(([a-z])\)\s+/gi)]
  const i = marks.findIndex((x) => x[1].toLowerCase() === letter)
  if (i >= 0) return cap.slice(marks[i].index, marks[i + 1]?.index)
  return m.sections?.find((x) => x.label?.toLowerCase() === letter)?.text || m.part || cap
}
export function comparisonPartner(texts, records, deposits) {
  const near = records.filter(
    (r) =>
      !deposits.includes(r.id) &&
      texts.some((s) =>
        [...s.toUpperCase().matchAll(new RegExp('\\b' + r.id + '\\b', 'g'))].some((m) =>
          superposition.test(s.slice(Math.max(0, m.index - 130), m.index + 160))
        )
      )
  )
  return near.length === 1 ? near[0].id : null
}
export function assignView(p, v, records, texts = []) {
  v.figure = v.figure
    .replace(/^fig(?:ure)?\.?\s*/i, '')
    .replace(/[\s()]/g, '')
    .slice(0, 12)

  const m = p.match,
    ids = unique(v.ids).filter((id) => records.some((r) => r.id === id))
  const text = evidence(m, v.figure),
    deposits = m.deposits || []
  const states = records.filter((r) => deposits.includes(r.id))
  const exact = records.filter((r) => mention(text, r.id))
  const overlay = superposition.test(text || caption(m))
  let chosen = ids[0]
  if (!overlay && !m.direct) {
    const state = stateMatch(text, states) || stateMatch(v.reason, states)
    if (state && (!chosen || deposits.includes(chosen))) chosen = state
    if (exact.length === 1 && !/template|previously|based on|homology|using the structure/i.test(text))
      chosen = exact[0].id
  }
  if (!chosen && states.length === 1 && !/predict|homolog|compar|template|simulation/i.test(text))
    chosen = states[0].id
  if (!chosen && !p.id) return
  if (
    chosen?.startsWith('AF-') &&
    !/alphafold|predict|model|预测/i.test(text + ' ' + v.reason) &&
    deposits.length
  )
    return
  if (m.direct && p.id) chosen = p.id
  if (!p.id && chosen && !m.direct && !/模板与最终模型不同|图内编号冲突/.test(m.reason)) {
    const item = [...(m.choices || []), ...(m.predictions || [])].find((c) => c.id === chosen)
    p.suggestion = {
      ...item,
      id: chosen,
      source: '本机视觉模型',
      caption: text,
      figure: v.figure || m.figure
    }
  }
  const primary = p.id || p.suggestion?.id
  if (overlay && primary && !primary.startsWith('AF-')) {
    const partner = deposits.length === 1 && comparisonPartner(texts, records, deposits)
    const all = unique([
      primary,
      ...(partner && !exact.length ? [partner] : ids),
      ...exact.map((x) => x.id),
      ...(deposits.length === 1 ? deposits : [])
    ]).filter((id) => records.some((r) => r.id === id) && !id.startsWith('AF-'))
    if (all.length >= 2 && all.length <= 3 && all.includes(primary))
      p.overlay = all.filter((id) => id !== primary)
  }
  const shown = [primary, ...(p.overlay || [])]
  const differs = ids.some((id) => !shown.includes(id)) || !ids.includes(primary)
  p.ai = { reason: differs ? text.slice(0, 220) : v.reason, figure: v.figure, records }
}
function illustrated(bitmap) {
  let colored = 0
  for (let i = 0; i < bitmap.data.length; i += 64) {
    const a = bitmap.data,
      r = a[i],
      g = a[i + 1],
      b = a[i + 2]
    if (Math.max(r, g, b) - Math.min(r, g, b) > 34 && ++colored > (bitmap.data.length / 64) * 0.002)
      return true
  }
  return false
}
// Use the same official browser endpoint and complete-monomer checks as
// the coordinate loader. The loopback service may not have database access.
export function predictionRecords(lookup = metadata) {
  const cache = new Map()
  return async (ids, signal) => {
    const found = []
    for (const id of ids.filter(predicted)) {
      signal.throwIfAborted()
      if (!cache.has(id)) {
        try {
          const entry = await lookup(id, AbortSignal.any([signal, AbortSignal.timeout(5000)]))
          cache.set(id, { id, title: entry.description.slice(0, 240) })
        } catch {
          signal.throwIfAborted()
          cache.set(id, null)
        }
      }
      if (cache.get(id)) found.push(cache.get(id))
    }
    return found
  }
}
export function pageAnalysis(pages, index, resolve) {
  const verifyPredictions = predictionRecords()
  const texts = pages.map((p) =>
    p.items
      .map((t) => t.text)
      .join(' ')
      .normalize('NFKC')
      .replace(/\s+/g, ' ')
  )
  return async (rec, source, bitmap, signal) => {
    const parts = rec.panels.slice(0, 16),
      body = texts[rec.number - 1]
    const figs = new Set([...body.matchAll(figures)].map((m) => m[1]))
    if (
      rec.number === 1 &&
      !figs.size &&
      parts.every((p) => !caption(p.match) && p.rect[1] > 0.72 * rec.height) &&
      body.length > 200
    )
      return
    if (!parts.length && ((!figs.size && body.length > 200) || !illustrated(bitmap))) return
    const matches = parts.length
      ? parts.map((p) => p.match)
      : [resolve(rec.number, [0, 0, rec.width, rec.height])]
    const genes = index.common.slice(0, 4)
    const ids = unique([
      ...matches.flatMap((m) => [m.id, ...(m.captionIds || []), ...(m.deposits || [])]),
      ...matches.flatMap((m) => (m.predictions || []).map((c) => c.id)),
      ...genes.map((g) => g.id),
      ...matches.flatMap((m) => (m.choices || []).map((c) => c.id))
    ])
      .filter((id) => valid.test(id))
      .slice(0, 12)
    const canvas = crop(source, [0, 0, rec.width, rec.height], 1160),
      ctx = canvas.getContext('2d')
    const boxes = parts.map(({ rect, match }, i) => {
      const [x, y, w, h] = rect.map(
        (n, k) => n * (k % 2 ? canvas.height / rec.height : canvas.width / rec.width)
      )
      ctx.strokeStyle = ctx.fillStyle = '#d4008b'
      ctx.strokeRect(x, y, w, h)
      ctx.fillRect(x, y, 19, 15)
      ctx.fillStyle = 'white'
      ctx.font = 'bold 13px sans-serif'
      ctx.fillText(i + 1, x + 2, y + 12)
      return [i + 1, normalized(rect, rec), match.figure]
    })
    const legends = unique(matches.map(caption)).join('\n').slice(0, 3250)
    const context = [
      'Outline index, box, tentative label: ' + JSON.stringify(boxes),
      'First page: ' + texts[0].slice(0, 490),
      'Gene mentions: ' + genes.map((g) => g.gene + ' ' + g.id + ' x' + g.count).join(', '),
      'Legends: ' + legends,
      'Relevant passages: ' + extract(texts, ids, figs),
      'Page ' + rec.number + ': ' + (legends ? body.slice(0, 950) : body.slice(0, 3400))
    ].join('\n')
    rec.ai = 'pending'
    const predictions = await verifyPredictions(ids, signal)
    const r = await fetch('/analyze', {
      method: 'POST',
      headers: { 'x-figorbit': 'page', 'content-type': 'application/json' },
      signal,
      body: JSON.stringify({ image: canvas.toDataURL('image/jpeg', 0.9), context, ids, predictions })
    })
    if (!r.ok) throw Error('AI page')
    const { views, records } = await r.json()
    signal.throwIfAborted()
    const seen = new Set()
    for (const v of views) {
      let p = parts[v.panel - 1]
      const rect = rectangle(v.bbox_2d, rec)
      if (rect) {
        const anchored = parts.find(
          (q) => intersect(q.rect, rect) > 0.85 * Math.max(area(q.rect), area(rect))
        )
        if (anchored) p = anchored
      }
      if (!p && rect) {
        p = rec.panels.find((q) => intersect(q.rect, rect) > 0.55 * Math.min(area(q.rect), area(rect)))
        if (!p && v.panel === 0) {
          const match = resolve(rec.number, rect, {
            prediction: index.enabled,
            vision: true,
            labels: rec.labels
          })
          p = {
            rec,
            match,
            rect,
            thumbnail: crop(source, rect, 108),
            id: match.id,
            style: 'cartoon',
            vision: true
          }
          rec.panels.push(p)
        }
      }
      if (!p || seen.has(p)) continue
      seen.add(p)
      if (!caption(p.match) && rec.number === 1 && !figs.size && p.rect[1] > 0.72 * rec.height) continue
      assignView(p, v, records, texts)
    }
    // A stereo pair and its adjacent single view can share one legend.
    // If only the stereo pair was labeled, recover the sole upper view.
    for (const p of parts) {
      if (seen.has(p) || p.id || p.suggestion || p.match.deposits?.length !== 1) continue
      const peers = parts.filter((q) => caption(q.match) === caption(p.match) && q.overlay?.length)
      const first = evidence(p.match, '1a')
      if (
        peers.length === 2 &&
        peers.every((q) => q.rect[1] > p.rect[1] + 0.7 * p.rect[3]) &&
        /stereo/i.test(caption(p.match)) &&
        /ribbon|cartoon|structure/i.test(first) &&
        !superposition.test(first)
      ) {
        assignView(
          p,
          {
            figure: (p.match.figure || '').replace(/[a-z]$/i, '') + 'a',
            ids: p.match.deposits,
            reason: first.slice(0, 200)
          },
          records,
          texts
        )
      }
    }
    rec.ai = 'ok'
  }
}
