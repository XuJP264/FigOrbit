import { MinimizeRmsd } from 'molstar/lib/commonjs/mol-math/linear-algebra/3d/minimize-rmsd.js'
import { align } from 'molstar/lib/commonjs/mol-model/sequence/alignment/alignment.js'

// Work only with observed coordinates in model 1. Keep author numbering and
// insertion codes. Pick one conformer per residue, retaining common atoms.
export function polymers(structure) {
  const chains = new Map()
  structure.eachResidue((r) => {
    if (r.modelIndex !== 0 || !(r.isProtein() || r.isNucleic())) return
    const atoms = []
    r.eachAtom((a) => {
      const p = [a.x, a.y, a.z]
      if (!p.every(Number.isFinite) || /^(H|D|T)$/i.test(a.element) || a.occupancy === 0) return
      atoms.push({ i: a.index, p, name: a.atomname, alt: a.altloc || '', occ: a.occupancy })
    })
    const alt = atoms
      .filter((a) => a.alt)
      .sort((a, b) => b.occ - a.occ || a.alt.localeCompare(b.alt))[0]?.alt
    const heavy = atoms.filter((a) => !a.alt || a.alt === alt)
    if (!heavy.length) return
    const id = r.chainname || '∅'
    const kind = r.isProtein() ? 'protein' : r.isRna() ? 'RNA' : 'DNA'
    const key = id + ' · ' + kind
    if (!chains.has(key)) chains.set(key, { id, kind, key, res: [], atoms: [], owner: structure })
    const chain = chains.get(key)
    const anchor =
      heavy.find((a) => a.name === (kind === 'protein' ? 'CA' : 'P')) ||
      heavy.find((a) => a.name === "C4'")
    const number = String(r.resno) + (r.inscode || '')
    const unit = {
      key: r.index,
      chain: id,
      number,
      label: id + ' ' + r.resname + ' ' + number,
      atoms: heavy,
      anchor,
      letter: r.getResname1() || 'X'
    }
    chain.res.push(unit)
    chain.atoms.push(...heavy)
  })
  return [...chains.values()]
}
const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2

// Within one coordinate model only. Minimum heavy-atom distance per unique
// residue pair. A spatial hash avoids the full atom-by-atom cross product.
export function contacts(left, right, cutoff) {
  if (left.owner !== right.owner) throw Error('Contacts require a shared coordinate model.')
  if (left === right || left.id === right.id || !Number.isFinite(cutoff) || cutoff < 1 || cutoff > 10)
    throw Error('Select two distinct chains and a cutoff between 1 and 10 Å.')
  const bins = new Map(),
    best = new Map()
  const grid = (p) => p.map((x) => Math.floor(x / cutoff))
  for (const r of right.res)
    for (const b of r.atoms) {
      const key = grid(b.p).join()
      if (!bins.has(key)) bins.set(key, [])
      bins.get(key).push([r, b])
    }
  for (const l of left.res)
    for (const a of l.atoms) {
      const [i, j, k] = grid(a.p)
      for (let x = i - 1; x <= i + 1; x++)
        for (let y = j - 1; y <= j + 1; y++)
          for (let z = k - 1; z <= k + 1; z++) {
            const bin = bins.get([x, y, z].join())
            if (!bin) continue
            for (const [r, b] of bin) {
              const delta = d2(a.p, b.p)
              if (delta > cutoff * cutoff) continue
              const key = l.key + '/' + r.key
              if (!best.has(key) || best.get(key).delta > delta)
                best.set(key, { l, r, a, b, delta, distance: Math.sqrt(delta) })
            }
          }
    }
  return [...best.values()].sort((a, b) => a.distance - b.distance)
}
export function mapSequence(text, chains) {
  const sequence = text
    .trim()
    .replace(/^>[^\n]*\n/, '')
    .replace(/\s/g, '')
    .toUpperCase()
  if (!/^[A-Z]{4,12000}$/.test(sequence))
    throw Error('Enter a single sequence with at least four letters.')
  const matches = []
  for (const chain of chains) {
    const s = chain.res.map((r) => r.letter).join('')
    for (let i = s.indexOf(sequence); i >= 0; i = s.indexOf(sequence, i + 1)) {
      matches.push({ chain, res: chain.res.slice(i, i + sequence.length) })
      if (matches.length > 1)
        throw Error('Multiple sequence matches. Select one chain or extend the sequence.')
    }
  }
  if (!matches.length) throw Error('No exact match in observed residues. Unresolved regions are absent.')
  return matches[0]
}
export function transformed(p, m) {
  if (!m) return p
  const e = m.elements
  return [0, 1, 2].map((i) => e[i] * p[0] + e[i + 4] * p[1] + e[i + 8] * p[2] + e[i + 12])
}
export function superpose(left, right, ngl) {
  const rows = (c) => c.res.filter((r) => r.anchor?.name === 'CA')
  const a = rows(left),
    b = rows(right)
  if ([left, right].some((c) => c.kind !== 'protein') || Math.min(a.length, b.length) < 3)
    throw Error('Select two proteins containing Cα coordinates.')
  if (a.length * b.length > 4500000) throw Error('The selected chains exceed the alignment size limit.')
  const seq = (rs) =>
    rs
      .map((r) => r.letter)
      .join('')
      .replace(/[^ARNDCQEGHILKMFPSTWYVBZX]/g, 'X')
  const { aliA, aliB } = align(seq(a), seq(b), { substMatrix: 'blosum62' })
  const pairs = []
  let i = 0,
    j = 0
  for (let pos = 0; pos < aliA.length; pos++) {
    const l = aliA[pos] !== '-' && a[i++],
      r = aliB[pos] !== '-' && b[j++]
    if (l && r) pairs.push({ l, r, a: l.anchor, b: r.anchor })
  }
  if (pairs.length < 3 || i !== a.length || j !== b.length)
    throw Error('No reliable set of matched Cα atoms.')
  const coords = (key) => {
    const result = MinimizeRmsd.Positions.empty(pairs.length)
    pairs.forEach((p, i) => {
      ;[result.x[i], result.y[i], result.z[i]] = p[key].p
    })
    return result
  }
  const { bTransform } = MinimizeRmsd.compute({ a: coords('a'), b: coords('b') })
  const matrix = new ngl.Matrix4().fromArray(bTransform)
  if (!matrix.elements.every(Number.isFinite) || Math.abs(matrix.determinant() - 1) > 0.001)
    throw Error('Degenerate superposition.')
  let total = 0,
    matches = 0
  for (const p of pairs) {
    const q = transformed(p.b.p, matrix)
    p.distance = Math.sqrt(d2(q, p.a.p))
    total += p.distance ** 2
    if (p.l.letter === p.r.letter && p.l.letter !== 'X') matches++
  }
  return {
    matrix,
    pairs,
    rmsd: Math.sqrt(total / pairs.length),
    identity: matches / pairs.length,
    lengths: [a.length, b.length]
  }
}
export function recordsCSV(pairs) {
  const quote = (v) => {
    let s = String(v)
    if (/^[=+@\t\r-]/.test(s) && !/^-\d+$/.test(s)) s = "'" + s
    return '"' + s.replaceAll('"', '""') + '"'
  }
  return (
    [
      'residue_1,atom_1,residue_2,atom_2,distance_A',
      ...pairs.map(({ l, r, a, b, distance }) =>
        [l.label, a.name, r.label, b.name, distance.toFixed(4)].map(quote).join(',')
      )
    ].join('\r\n') + '\r\n'
  )
}
