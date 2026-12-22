const colors = ['#296ec6', '#d06012', '#008365']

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
export async function overlayModels(view, ids, extras, signal, loadStructure) {
  const failed = []
  const primary = chains(view.model)
  for (const id of ids) {
    let other, comp
    try {
      other = await loadStructure(id, signal)
      signal.throwIfAborted()
      const [a, b] = chainPair(primary, chains(other)) || []
      if (!a) throw Error('chains')
      comp = view.stage.addComponentFromObject(other.structure)
      comp.superpose(view.component, true, ':' + b + ' and /0', ':' + a + ' and /0')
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
