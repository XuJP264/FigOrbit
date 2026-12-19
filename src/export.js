import { $, download, toast } from './util.js'

const node = (kind, params, children) => ({ kind, params, children })
function selector(group) {
  if (!group.ranges) return { auth_asym_id: group.chain }
  return group.ranges.map(([beg_auth_seq_id, end_auth_seq_id]) => ({
    auth_asym_id: group.chain,
    beg_auth_seq_id,
    end_auth_seq_id
  }))
}

// Map NGL's camera looking from -Z to MVS world coordinates. The reference
// camera's orthographic vertical extent equals its distance to the target.
export function sceneData({ model, style, focus, showLabels, ctrl, v }) {
  const { id, groups } = model
  const children = []
  const colors = groups.map((g, i) =>
    node('color', {
      selector: selector(g),
      color: focus < 0 || focus === i ? g.color : '#e2e5f1'
    })
  )
  if (model.hasProtein) {
    const params =
      style === 'surface'
        ? { type: 'surface' }
        : { type: 'cartoon', tubular_helices: style === 'backbone' || style === 'cylinder' }
    children.push(node('component', { selector: 'protein' }, [node('representation', params, colors)]))
  }
  if (model.hasRNA)
    children.push(
      node('component', { selector: 'nucleic' }, [node('representation', { type: 'cartoon' }, colors)])
    )
  groups.forEach((g, i) => {
    if (showLabels && g.count && (focus < 0 ? i < 10 : i === focus))
      children.push(node('component', { selector: selector(g) }, [node('label', { text: g.name })]))
  })
  const structure = node('structure', { type: 'model', model_index: 0 }, children)
  const data = node('download', { url: 'https://files.rcsb.org/download/' + id + '.cif' }, [
    node('parse', { format: 'mmcif' }, [structure])
  ])
  const m = v.rotationGroup.matrix.elements
  const target = ctrl.position.toArray().map((a) => -a)
  const d = ctrl.getCanvasScaleFactor() * v.height
  const up = [m[1], m[5], m[9]],
    position = target.map((a, i) => a - d * m[4 * i + 2])
  return {
    metadata: { version: '1', title: 'FigOrbit · ' + id, timestamp: new Date().toISOString() },
    root: node('root', undefined, [
      data,
      node('camera', { target, position, up }),
      node('canvas', { background_color: 'white' })
    ])
  }
}

export function saveScene(view) {
  const data = sceneData(view)
  download(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
    view.model.id + '.mvsj'
  )
  toast('可在 Mol* 中打开。坐标需联网加载，显示方式按 Mol* 近似呈现。')
}

export async function saveImage(view) {
  const { width, height } = view.v
  const labels = $('#labels').cloneNode(true)
  labels.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  labels.setAttribute('width', width * 2)
  labels.setAttribute('height', height * 2)
  labels.setAttribute('viewBox', '0 0 ' + width + ' ' + height)
  for (const t of labels.querySelectorAll('text')) {
    t.setAttribute(
      'style',
      'font:bold ' +
        (width < 540 ? 11 : 13) +
        'px Arial,sans-serif;paint-order:stroke;stroke:white;stroke-width:4px;stroke-linejoin:round'
    )
  }
  const name = view.model.id + '.png'
  const blob = await view.stage.makeImage({
    factor: 2,
    antialias: true,
    trim: false,
    transparent: false
  })
  if (!labels.childNodes.length) return download(blob, name)
  const bg = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = bg.width
  canvas.height = bg.height
  const context = canvas.getContext('2d')
  context.drawImage(bg, 0, 0)
  bg.close()
  const svg = new Image()
  svg.src =
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(new XMLSerializer().serializeToString(labels))
  await svg.decode()
  context.drawImage(svg, 0, 0, canvas.width, canvas.height)
  const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  download(png, name)
}
