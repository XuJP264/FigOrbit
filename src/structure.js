import { cases, domainIndex, palette } from './case.js'
import { inflate } from './util.js'

export async function loadStructure(id, signal) {
  signal?.throwIfAborted()
  let blob
  if (assets.coordinates?.[id]) {
    blob = await inflate(assets.coordinates[id], 'chemical/x-cif')
  } else {
    const timeout = AbortSignal.timeout(20000)
    const response = await fetch('https://files.rcsb.org/download/' + id + '.cif', {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    })
    if (!response.ok) throw new Error('RCSB 未返回结构，请检查 PDB 编号。')
    const limit = 35 * 1024 * 1024
    if (+response.headers.get('content-length') > limit)
      throw new Error('结构文件超过 35 MB，当前版本暂不支持。')
    blob = await response.blob()
    if (blob.size > limit) throw new Error('结构文件超过 35 MB，当前版本暂不支持。')
  }
  signal?.throwIfAborted()
  const structure = await NGL.autoLoad(blob, { ext: 'cif', firstModelOnly: true })
  try {
    signal?.throwIfAborted()
    return indexStructure(id, structure)
  } catch (error) {
    structure.dispose()
    throw error
  }
}

function indexStructure(id, structure) {
  const known = !!cases[id]
  const groups = known ? cases[id].domains.map((d) => ({ ...d, chain: d.chain || 'A' })) : []
  const indices = new Map()
  const points = []
  const byResidue = new Int32Array(structure.residueStore.count).fill(-1)
  const atom = structure.getAtomProxy()
  let hasProtein = false,
    hasRNA = false
  structure.eachResidue((res) => {
    if (res.modelIndex !== 0 || !(res.isProtein() || res.isNucleic())) return
    const chain = res.chainname
    if (!known && !indices.has(chain)) {
      indices.set(chain, groups.length)
      groups.push({
        chain,
        name: '链 ' + (chain || '∅'),
        color: palette[groups.length % palette.length]
      })
    }
    const k = known ? domainIndex(chain, res.resno, id) : indices.get(chain)
    if (k < 0) return
    byResidue[res.index] = k
    const index = res.isProtein()
      ? res.getAtomIndexByName('CA')
      : (res.getAtomIndexByName('P') ?? res.getAtomIndexByName("C4'"))
    if (index == null || index < 0) return
    atom.index = index
    hasProtein ||= res.isProtein()
    hasRNA ||= res.isNucleic()
    points.push([atom.x, atom.y, atom.z, k])
  })
  if (points.length < 12) throw new Error('该条目缺少足够的蛋白质或核酸骨架坐标。')
  if (groups.length > 96) throw new Error('此条目的链数过多，暂不支持。')
  groups.forEach((group, k) => {
    const pts = points.filter((p) => p[3] === k)
    group.count = pts.length
    group.detail = group.ranges
      ? '链 A · ' + group.ranges.map(([a, b]) => a + '–' + b).join('、') + ' · 已建模 ' + pts.length
      : '链 ' + group.chain + ' · ' + pts.length + ' 个骨架点'
    if (!pts.length) return
    // Keep leaders attached to real coordinates, including while the camera moves.
    const center = [0, 1, 2].map((i) => pts.reduce((s, p) => s + p[i], 0) / pts.length)
    group.center = center
    group.points = pts
  })
  return { structure, id, points, groups, byResidue, known, hasProtein, hasRNA }
}

const workerURL = URL.createObjectURL(new Blob([assets.matcher], { type: 'text/javascript' }))
export function estimate(model, canvas, style, signal) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted()
    const image = canvas
      .getContext('2d', { willReadFrequently: true })
      .getImageData(0, 0, canvas.width, canvas.height)
    const w = new Worker(workerURL)
    const timer = setTimeout(() => {
      done()
      reject(new Error('视角搜索超时。'))
    }, 20000)
    function cancel() {
      done()
      reject(signal.reason)
    }
    signal?.addEventListener('abort', cancel, { once: true })
    function done() {
      signal?.removeEventListener('abort', cancel)
      clearTimeout(timer)
      w.terminate()
    }
    w.onerror = () => {
      done()
      reject(new Error('浏览器无法运行视角搜索。'))
    }
    w.onmessage = ({ data }) => {
      done()
      if (data.error) reject(new Error(data.error))
      else resolve(data)
    }
    w.postMessage(
      {
        image,
        points: model.points,
        hues: model.known ? model.groups.map((d) => d.hue) : [],
        surface: style === 'surface'
      },
      [image.data.buffer]
    )
  })
}
