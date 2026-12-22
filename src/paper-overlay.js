import { polymers, superpose } from './studio-analysis.js'
const colors = ['#296ec6', '#d06012', '#008365', '#9a4587', '#85731f']

// Select a homologous pair by peptide overlap, then let NGL align the full
// sequences and least-squares fit matched alpha carbons in model zero.
function chains(model) {
  const seq = new Map()
  model.structure.eachResidue((r) => {
    const key = r.chainname
    if (
      r.modelIndex ||
      !r.isProtein() ||
      r.getAtomIndexByName('CA') === undefined ||
      !/^[a-zA-Z0-9]{1,4}$/.test(key)
    )
      return
    if (!seq.has(key)) seq.set(key, [])
    seq.get(key).push(r.resname)
  })
  return [...seq]
    .filter(([, a]) => a.length >= 20 && a.length <= 1800)
    .map(([id, aa]) => ({
      id,
      words: new Set(aa.slice(3).map((_, i) => aa.slice(i, i + 4).join('')))
    }))
}
export function chainPair(a, b) {
  let best,
    score = 0
  for (const x of a)
    for (const y of b) {
      let hits = 0
      for (const w of x.words) if (y.words.has(w)) hits++
      const affinity = (2 * hits) / (x.words.size + y.words.size)
      if (hits >= 5 && affinity > 0.06 && affinity > score) {
        score = affinity
        best = [x.id, y.id]
      }
    }
  return best
}
// If short peptide overlap is inconclusive, use a bounded whole-chain
// alignment. Only allow the fallback for an explicit paper comparison.
function alignedChains(model, other) {
  const representatives = (m) => {
    const seen = new Set()
    return polymers(m.structure)
      .filter((c) => {
        if (c.kind !== 'protein' || c.res.length < 60 || c.res.length > 1800 || !/^\w{1,4}$/.test(c.id))
          return false
        const key = c.res.map((r) => r.letter).join('')
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      .sort((a, b) => b.res.length - a.res.length)
      .slice(0, 3)
  }
  const ref = representatives(model),
    mobile = representatives(other)
  let best
  for (const a of ref)
    for (const b of mobile) {
      if (Math.min(a.res.length, b.res.length) < 0.55 * Math.max(a.res.length, b.res.length)) continue
      const fit = superpose(a, b, NGL)
      const n = fit.pairs.length
      if (n < 60 || n < 0.6 * Math.max(...fit.lengths) || fit.identity < 0.28 || fit.rmsd > 15) continue
      const score = n * fit.identity
      if (!best || score > best.score) best = { a: a.id, b: b.id, score, matrix: fit.matrix }
    }
  return best
}
export async function overlayModels(view, ids, extras, signal, loadStructure) {
  const failed = []
  const primary = chains(view.model)
  for (const id of ids) {
    let other, comp
    try {
      other = await loadStructure(id, signal)
      signal.throwIfAborted()
      const selected = chainPair(primary, chains(other))
      const fit = !selected && alignedChains(view.model, other)
      const [a, b] = selected || [fit?.a, fit?.b]
      if (!a) throw Error('chains')
      comp = view.stage.addComponentFromObject(other.structure)
      if (fit) comp.setTransform(fit.matrix)
      else comp.superpose(view.component, true, ':' + b + ' and /0', ':' + a + ' and /0')
      if (!other.structure.center.toArray().every(Number.isFinite)) throw Error('coordinates')
      const color = colors[extras.length + 1]
      const repr = comp.addRepresentation('cartoon', {
        sele: 'protein and /0',
        quality: 'medium',
        color
      })
      extras.push({ id, color, comp, repr, primary: a, secondary: b, copies: onlyOneProtein(other) })
    } catch {
      if (comp) view.stage.removeComponent(comp)
      else other?.structure.dispose()
      signal.throwIfAborted()
      failed.push(id)
    }
  }
  if (extras.length) view.setPalette(view.model.groups.map(() => colors[0]))
  return {
    failed,
    layers: extras.length
      ? [{ comp: view.component, id: view.model.id, color: colors[0] }, ...extras]
      : []
  }
}

// Keep complete complexes and distinct subunits. Offer a pair view for
// repeated copies of the same crystallographic protein.
function onlyOneProtein(model) {
  const poly = model.structure.extraData?.cif?.categories?.entity_poly
  return !model.known && !model.hasRNA && poly?.rowCount === 1
}
export function representativePair(model, extras, caption) {
  if (
    !extras.length ||
    !onlyOneProtein(model) ||
    !extras.every((x) => x.copies && x.primary === extras[0].primary)
  )
    return
  if (
    /(?:dimer|trimer|tetramer|oligomer|pentamer|hexamer|assembly|interface|multimer|complex|subunits|聚体|复合物|界面)/i.test(
      caption
    )
  )
    return
  if (model.groups.length === 1 && extras.every((x) => x.comp.structure.chainStore.count === 1)) return
  return model.groups.find((g) => g.chain === extras[0].primary)
}
export function pairView(view, extras, single) {
  for (const layer of extras)
    layer.repr.setSelection('protein and /0' + (single ? ' and :' + layer.secondary : ''))
  view.setPalette(view.model.groups.map(() => colors[0]))
}
