import { transformed } from './studio-analysis.js'

export const rgba = ['#4165bf', '#d15d19', '#008477', '#a64f91', '#927126', '#0573a1']
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
const vector = (p) => new NGL.Vector3(...p)
const sel = (atoms) => '@' + atoms.map((a) => a.i).join(',')
const size = 2 * Math.tan((20 * Math.PI) / 180)
const clamp = (x, l, h) => Math.min(h, Math.max(l, x))

export class StudioView {
  constructor(node, ink, select) {
    this.node = node
    this.ink = ink
    this.stage = new NGL.Stage(node, {
      cameraType: 'orthographic',
      cameraFov: 40,
      backgroundColor: 'white',
      quality: 'high',
      tooltip: false,
      clipDist: 0,
      lightIntensity: 1.15,
      ambientIntensity: 0.5,
      fogNear: 78,
      fogFar: 100,
      sampleLevel: 0,
      workerDefault: false
    })
    this.v = this.stage.viewer
    if (!this.v.renderer) throw Error('WebGL is unavailable.')
    this.ctrl = this.stage.viewerControls
    this.stage.signals.clicked.add((p) => {
      if (!p?.atom) return
      const part = this.parts.find((t) => t.comp === p.component)
      const unit = part?.chain.res.find((r) => r.key === p.atom.residueIndex)
      if (unit) select(part, unit)
    })
    this.parts = []
    this.pins = []
    this.v.signals.rendered.add(() => this.annotate())
    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(node)
    node.onkeydown = (e) => {
      if (e.key === 'Home') this.fit()
      else if (e.key === '+' || e.key === '=') this.zoom(0.82)
      else if (e.key === '-') this.zoom(1.2)
      else if (e.key.startsWith('Arrow'))
        this.ctrl.spin(
          /Left|Right/.test(e.key) ? [0, 1, 0] : [1, 0, 0],
          /Left|Up/.test(e.key) ? -0.15 : 0.15
        )
      else return
      e.preventDefault()
      e.stopPropagation()
    }
  }
  resize() {
    if (!this.node.clientWidth || !this.node.clientHeight) return
    const prior = this.v.height / Math.min(this.v.height, this.v.width)
    this.stage.handleResize()
    if (prior > 0 && Number.isFinite(prior))
      this.zoom(this.v.height / Math.min(this.v.height, this.v.width) / prior)
  }
  clear() {
    this.parts = []
    this.pins = []
    this.connector = null
    this.stage.removeAllComponents()
    this.ink.replaceChildren()
  }
  add(model, chains, tag, matrix) {
    const comp = this.stage.addComponentFromObject(model.structure)
    if (matrix) comp.setTransform(matrix)
    for (const chain of chains) {
      const idx = this.parts.length
      const color = tag === 'II' ? '#b44c79' : rgba[idx % rgba.length]
      const part = {
        chain,
        comp,
        matrix,
        tag,
        model,
        color,
        visible: true,
        opacity: 1,
        repr: [],
        accent: []
      }
      this.parts.push(part)
    }
  }
  render(style = 'cartoon') {
    this.style = style
    for (const p of this.parts) {
      p.repr.forEach((r) => p.comp.removeRepresentation(r))
      p.repr = []
      const add = (kind, params = {}) => {
        const r = p.comp.addRepresentation(kind, {
          sele: sel(p.chain.atoms),
          quality: 'medium',
          color: p.color,
          opacity: p.opacity,
          ...params
        })
        p.repr.push(r)
        r.setVisibility(p.visible)
      }
      if (style === 'surface')
        add('surface', {
          surfaceType: 'ms',
          probeRadius: 1.4,
          scaleFactor: 1.12,
          smooth: 2,
          useWorker: false
        })
      else if (style === 'sticks') add('licorice', { radiusSize: 0.2 })
      else if (p.chain.kind !== 'protein') {
        add('tube', { radiusSize: 0.74 })
        add('base', { radiusSize: 0.26 })
      } else if (style === 'tube') add('tube', { radiusSize: 0.6 })
      else add('cartoon', { radiusScale: 0.93, aspectRatio: 5.2, arrows: true })
    }
  }
  update(p) {
    for (const r of p.repr) {
      r.setParameters({ color: p.color, opacity: p.opacity })
      r.setVisibility(p.visible)
    }
    for (const r of p.accent) {
      if (!r.sequence) r.setParameters({ color: p.color })
      r.setVisibility(p.visible)
    }
    this.annotate()
  }
  resetMarks() {
    for (const p of this.parts) {
      p.accent.forEach((r) => p.comp.removeRepresentation(r))
      p.accent = []
    }
    this.pins = []
    this.connector = null
    this.annotate()
  }
  pin(part, unit, label, atom = unit.anchor || unit.atoms[0]) {
    const previous = this.pins.find((x) => x.part === part && x.unit === unit)
    if (previous && label) previous.label = label
    if (!previous) {
      const r = part.comp.addRepresentation('ball+stick', {
        sele: sel(unit.atoms),
        color: part.color,
        radiusSize: 0.22,
        aspectRatio: 1.8,
        multipleBond: 'off'
      })
      part.accent.push(r)
      this.pins.push({ part, unit, label: label || unit.label, pos: transformed(atom.p, part.matrix) })
    }
    this.annotate()
  }
  flag(part, res) {
    const r = part.comp.addRepresentation('licorice', {
      sele: sel(res.flatMap((r) => r.atoms)),
      color: '#be3671',
      radiusSize: 0.28
    })
    r.sequence = true
    part.accent.push(r)
  }
  pair(p1, p2, row, close = true) {
    this.resetMarks()
    const names = p1.model === p2.model ? ['', ''] : ['I · ', 'II · ']
    this.pin(p1, row.l, names[0] + row.l.label, row.a)
    this.pin(p2, row.r, names[1] + row.r.label, row.b)
    this.connector = row.distance.toFixed(2) + ' Å'
    if (close) {
      const [a, b] = this.pins.map((q) => q.pos)
      const center = a.map((x, i) => (x + b[i]) / 2)
      this.ctrl.center(center)
      const axis = vector(b).sub(vector(a))
      if (axis.length() > 0)
        this.ctrl.rotate(new NGL.Quaternion().setFromUnitVectors(axis.normalize(), vector([1, 0, 0])))
      this.frame(Math.max(16, row.distance * 2.8))
    }
    this.annotate()
  }
  frame(span) {
    this.ctrl.distance(
      ((span / size) * this.v.height) / Math.max(1, Math.min(this.v.width, this.v.height))
    )
  }
  fit() {
    const atoms = this.parts
      .filter((p) => p.visible)
      .flatMap((p) => p.chain.atoms.map((a) => transformed(a.p, p.matrix)))
    if (!atoms.length) return
    const bounds = new NGL.Box3()
    for (const p of atoms) bounds.expandByPoint(vector(p))
    const center = bounds.getCenter(new NGL.Vector3())
    this.ctrl.center(center)
    let radius = 0
    for (const p of atoms) radius = Math.max(radius, vector(p).distanceTo(center))
    this.frame(Math.max(8, 2.07 * radius))
  }
  home() {
    this.ctrl.rotate(new NGL.Quaternion())
    this.fit()
  }
  zoom(factor) {
    this.ctrl.distance(clamp(this.ctrl.getCameraDistance() * factor, 2, 6000))
  }
  turn(axis, angle) {
    this.ctrl.spin(axis, angle)
  }
  // Units here are viewport CSS pixels, stored with the view for SVG/PDF.
  marks() {
    const { width: w, height: h } = this.v
    const result = []
    const point = (p) => {
      const v = this.ctrl.getPositionOnCanvas(vector(p))
      return [v.x, h - v.y]
    }
    const sites = this.pins
      .map((pin) => ({ ...pin, xy: point(pin.pos) }))
      .filter((p) => p.part.visible && p.xy[0] >= 0 && p.xy[0] <= w && p.xy[1] >= 0 && p.xy[1] <= h)
    if (this.connector && sites.length === 2) {
      const [[x, y], [u, v]] = sites.map((p) => p.xy)
      result.push({ type: 'line', x, y, u, v, color: '#35294d', dashed: true })
      result.push({
        type: 'text',
        x: (x + u) / 2,
        y: (y + v) / 2 - 12,
        value: this.connector,
        align: 'middle',
        color: '#28223f'
      })
    }
    const sorted = sites.sort((a, b) => a.xy[0] - b.xy[0])
    for (const side of [0, 1]) {
      const list = sorted
        .filter((p, i) => (sorted.length === 2 ? i === side : Number(p.xy[0] >= w / 2) === side))
        .sort((a, b) => a.xy[1] - b.xy[1])
      let prev = 5
      list.forEach(({ label, xy: [x, y], part: p }, i) => {
        const ty = clamp(y + (y < h / 2 ? -48 : 52), prev + 29, h - 24 - (list.length - i - 1) * 29)
        prev = ty
        const edge = side ? w - 23 : 23
        const u = edge + (side ? -1 : 1) * Math.min(w * 0.31, label.length * 7.9 + 10)
        const aligned = side ? 'end' : 'start'
        result.push({ type: 'line', x, y, u, v: ty - 4, color: p.color })
        result.push({ type: 'dot', x, y, color: p.color })
        result.push({ type: 'text', x: edge, y: ty, align: aligned, color: '#1c273c', value: label })
      })
    }
    return result
  }
  annotate() {
    if (!this.node.clientWidth || this.capturing) return
    const w = this.v.width,
      h = this.v.height
    this.ink.setAttribute('viewBox', '0 0 ' + w + ' ' + h)
    this.ink.replaceChildren()
    for (const q of this.marks()) {
      const el = document.createElementNS(
        'http://www.w3.org/2000/svg',
        q.type === 'line' ? 'line' : q.type === 'dot' ? 'circle' : 'text'
      )
      const attrs =
        q.type === 'line'
          ? {
              x1: q.x,
              y1: q.y,
              x2: q.u,
              y2: q.v,
              stroke: q.color,
              'stroke-width': q.dashed ? 2 : 1.4,
              'stroke-dasharray': q.dashed ? '4 3' : 'none'
            }
          : q.type === 'dot'
            ? { cx: q.x, cy: q.y, r: 4.5, fill: q.color, stroke: 'white', 'stroke-width': 1.5 }
            : {
                x: q.x,
                y: q.y,
                'text-anchor': q.align,
                fill: q.color,
                stroke: 'white',
                'stroke-width': 4,
                'paint-order': 'stroke'
              }
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
      if (q.type === 'text') el.textContent = q.value
      this.ink.append(el)
    }
  }
  async capture() {
    if (!this.parts.some((p) => p.visible)) throw Error('Show at least one chain.')
    await new Promise((resolve) => this.stage.tasks.onZeroOnce(resolve))
    await frame()
    await frame()
    const w = this.v.width,
      h = this.v.height
    const marks = this.marks()
    const scale = this.ctrl.getCanvasScaleFactor()
    const camera = this.ctrl.getOrientation().toArray()
    const factor = Math.max(1, Math.min(Math.ceil(1500 / w), Math.floor(3600 / Math.max(w, h))))
    this.capturing = true
    try {
      const blob = await this.stage.makeImage({
        factor,
        antialias: false,
        transparent: true,
        trim: false
      })
      const image = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = reject
        reader.readAsDataURL(blob)
      })
      return {
        w,
        h,
        scale,
        marks,
        camera,
        image,
        style: this.style,
        layers: this.parts
          .filter((p) => p.visible)
          .map((p) => ({ name: p.model.id, chain: p.chain.id, color: p.color, opacity: p.opacity }))
      }
    } finally {
      this.capturing = false
      this.annotate()
    }
  }
}
