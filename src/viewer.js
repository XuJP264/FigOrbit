import { $ } from './util.js'
const FOV = 40
const heightFactor = 2 * Math.tan((FOV * Math.PI) / 360)
const svgNS = 'http://www.w3.org/2000/svg'
function makeSVG(tag, attrs) {
  const el = document.createElementNS(svgNS, tag)
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value)
  return el
}

// Pick actual backbone sites close to domain centers. Spread the starting
// anchors in projection, then keep the selected 3D coordinates fixed on drag.
function assignAnchors(groups, r) {
  const occupied = []
  function project(p) {
    return [r[0] * p[0] + r[1] * p[1] + r[2] * p[2], r[3] * p[0] + r[4] * p[1] + r[5] * p[2]]
  }
  for (const group of groups) {
    if (!group.points) continue
    const [a, b, c] = group.center
    let best,
      cost = Infinity
    for (const p of group.points) {
      const [x, y] = project(p)
      const distance = (p[0] - a) ** 2 + (p[1] - b) ** 2 + (p[2] - c) ** 2
      const penalty = occupied.reduce(
        (sum, [u, v]) => sum + Math.max(0, 100 - (x - u) ** 2 - (y - v) ** 2) * 3,
        0
      )
      if (distance + penalty < cost) {
        cost = distance + penalty
        best = p
      }
    }
    occupied.push(project(best))
    group.anchor = new NGL.Vector3(...best.slice(0, 3))
  }
}

export class MolecularView {
  constructor(element = $('#viewport'), { inline = false } = {}) {
    this.element = element
    this.inline = inline
    this.stage = new NGL.Stage(element, {
      backgroundColor: 'white',
      cameraType: 'orthographic',
      cameraFov: FOV,
      quality: inline ? 'medium' : 'high',
      fogNear: 58,
      fogFar: 100,
      lightIntensity: 1.2,
      ambientIntensity: 0.42,
      tooltip: false,
      clipDist: 0,
      sampleLevel: 0,
      workerDefault: false
    })
    this.v = this.stage.viewer
    if (!this.v.renderer) throw new Error('请在支持 WebGL 的浏览器中打开。')
    this.ctrl = this.stage.viewerControls
    this.showLabels = !inline
    this.focus = -1
    if (!inline) this.v.signals.rendered.add(() => this.annotate())
    this.ro = new ResizeObserver(() => {
      if (!element.clientWidth || !element.clientHeight) return
      const h = this.v.height,
        w = this.v.width
      this.stage.handleResize()
      if (this.model && (this.v.width !== w || this.v.height !== h))
        this.ctrl.distance((this.ctrl.getCameraDistance() * this.fit()) / this.frameDistance)
      if (this.model) this.frameDistance = this.fit()
    })
    this.ro.observe(element)
    element.onkeydown = (e) => {
      const move = {
        ArrowLeft: [[0, 1, 0], -0.14],
        ArrowRight: [[0, 1, 0], 0.14],
        ArrowUp: [[1, 0, 0], -0.14],
        ArrowDown: [[1, 0, 0], 0.14]
      }[e.key]
      if (move) this.ctrl.spin(...move)
      else if (['+', '=', '-'].includes(e.key)) this.zoom(e.key !== '-')
      else if (e.key === 'Home') this.home()
      else return
      e.preventDefault()
      if (inline) e.stopPropagation()
    }
  }

  dispose() {
    this.ro.disconnect()
    this.element.onkeydown = null
    this.stage.removeAllComponents()
    if (this.scheme) NGL.ColormakerRegistry.removeScheme(this.scheme)
    this.stage.dispose()
    this.v.renderer.forceContextLoss()
    this.v.wrapper.remove()
    this.stage.tooltip.remove()
    this.model = this.component = null
  }

  show(model, result, style, index = 0, palette = null) {
    if (this.model !== model) {
      if (this.component) {
        // Removing a component also disposes its underlying structure.
        this.stage.removeComponent(this.component)
        NGL.ColormakerRegistry.removeScheme(this.scheme)
      }
      this.model = model
      this.component = this.stage.addComponentFromObject(model.structure)
      const self = this
      this.scheme = NGL.ColormakerRegistry.addScheme(function () {
        this.atomColor = (atom) => {
          const i = model.byResidue[atom.residueIndex]
          return self.focus === -1 || self.focus === i ? (self.colors[i] ?? 0xb8c4d6) : 0xe2e5f1
        }
      })
    }
    this.result = result
    this.pose = index
    this.setPalette(palette, false)
    this.focus = -1
    this.setStyle(style)
    this.home()
  }

  setPalette(palette, redraw = true) {
    this.colors = this.model.groups.map((g, i) => {
      g.baseColor ??= g.color
      g.color = palette?.[i] ?? g.baseColor
      return parseInt(g.color.slice(1), 16)
    })
    if (redraw) this.setStyle(this.style)
  }

  setStyle(style) {
    if (!this.component) return
    this.style = style
    this.component.removeAllRepresentations()
    const add = (name, sele, opts = {}) =>
      this.component.addRepresentation(name, {
        sele:
          '(' +
          sele +
          ') and /0' +
          (this.inline && this.result.chain ? ' and :' + this.result.chain : ''),
        colorScheme: this.scheme,
        quality: this.inline ? 'medium' : 'high',
        ...opts
      })
    if (this.model.hasProtein) {
      if (style === 'surface')
        add('surface', 'protein', {
          surfaceType: 'ms',
          probeRadius: 1.4,
          scaleFactor: this.inline ? 1 : 1.45,
          smooth: 2,
          useWorker: false
        })
      else if (style === 'cylinder') {
        add('rope', 'protein', { radiusType: 'size', radiusSize: 0.25, radiusScale: 1, smooth: 1 })
        add('cartoon', 'protein and sheet', { radiusScale: 0.72, aspectRatio: 5.1, arrows: true })
        add('rocket', 'protein and helix', { radiusSize: 1.58, ssBorder: true })
      } else if (style === 'backbone') add('tube', 'protein', { radiusSize: 0.54 })
      else add('cartoon', 'protein', { radiusScale: 0.9, aspectRatio: 5.1, arrows: true })
    }
    if (this.model.hasRNA) {
      add('tube', 'nucleic', { radiusSize: 0.72 })
      add('base', 'nucleic', { radiusSize: 0.28 })
    }
    this.v.requestRender()
  }

  highlight(k) {
    this.focus = k
    this.setStyle(this.style)
    const p = $('#focusInfo')
    p.hidden = k < 0
    if (k >= 0) {
      const group = this.model.groups[k]
      const name = document.createElement('span')
      if (group.name !== group.baseName) name.translate = false
      name.textContent = group.name
      p.replaceChildren(name, ' · ' + group.detail)
    }
  }

  fit() {
    const { width: w, height: h } = this.v
    if (this.inline) {
      const pxPerA = 0.95 * Math.min(w / this.spanX, h / this.spanY)
      return h / (Math.max(0.01, pxPerA) * heightFactor)
    }
    const mobile = w < 540
    const pad = mobile ? Math.min(w * 0.3, 116) : Math.min(w * 0.31, 224)
    const pxPerA = Math.min((w - pad) / this.spanX, (h - 100) / this.spanY)
    return h / (Math.max(0.1, pxPerA) * heightFactor)
  }

  home(index = this.pose) {
    if (!this.model) return
    this.pose = index
    const r = this.result.poses[index].r
    if (!this.inline) assignAnchors(this.model.groups, r)
    const x = [Infinity, -Infinity],
      y = [Infinity, -Infinity]
    const center = this.result.center
    const points =
      this.inline && this.result.chain
        ? this.model.groups.find((g) => g.chain === this.result.chain).points
        : this.model.points
    for (const [a, b, c] of points) {
      const u = r[0] * (a - center[0]) + r[1] * (b - center[1]) + r[2] * (c - center[2])
      const v = r[3] * (a - center[0]) + r[4] * (b - center[1]) + r[5] * (c - center[2])
      x[0] = Math.min(u, x[0])
      x[1] = Math.max(u, x[1])
      y[0] = Math.min(v, y[0])
      y[1] = Math.max(v, y[1])
    }
    this.spanX = x[1] - x[0] + 9
    this.spanY = y[1] - y[0] + 9
    const distance = (this.frameDistance = this.fit())
    // NGL looks from -Z. Flip X and Z together to preserve handedness.
    const m = new NGL.Matrix4().set(
      -r[0],
      -r[1],
      -r[2],
      0,
      r[3],
      r[4],
      r[5],
      0,
      -r[6],
      -r[7],
      -r[8],
      0,
      0,
      0,
      0,
      1
    )
    this.ctrl.rotate(new NGL.Quaternion().setFromRotationMatrix(m))
    const offset = this.inline ? 0 : (29 * distance * heightFactor) / this.v.height
    this.ctrl.center(
      center.map((v, i) => v + (r[i] * (x[0] + x[1])) / 2 + r[i + 3] * ((y[0] + y[1]) / 2 - offset))
    )
    this.ctrl.distance(distance)
  }

  zoom(closer) {
    if (this.model) this.ctrl.distance(this.ctrl.getCameraDistance() * (closer ? 0.83 : 1.2))
  }

  annotate() {
    if (!this.model) return
    const { width: w, height: h } = this.v,
      small = w < 540
    const px = 1 / this.ctrl.getCanvasScaleFactor()
    let scale =
      [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((x) => x * px >= 46) || 1000
    $('#scale').style.width = scale * px + 'px'
    $('#scale span').textContent = scale + ' Å'
    const svg = $('#labels')
    if (!this.showLabels) {
      svg.replaceChildren()
      return
    }
    const list = []
    this.model.groups.forEach((g, i) => {
      if (!g.anchor || (this.focus >= 0 && this.focus !== i) || (this.focus < 0 && i >= 10)) return
      const pt = this.ctrl.getPositionOnCanvas(g.anchor)
      if (pt.x < 0 || pt.x > w || pt.y < 0 || pt.y > h) return
      list.push({ g, x: pt.x, y: h - pt.y })
    })
    const nodes = []
    const cx = w * 0.5,
      cy = h * 0.5 - 29
    const dx = Math.min((this.spanX * px) / 2, w * (small ? 0.325 : 0.345))
    const dy = Math.min((this.spanY * px) / 2, (h - 94) / 2)
    for (const side of [-1, 1]) {
      const items = list.filter((p) => (side === -1 ? p.x < cx : p.x >= cx)).sort((a, b) => a.y - b.y)
      const gap = small ? 23 : 33
      let last = 4
      items.forEach(({ g, x, y }, i) => {
        const ty = Math.min(
          h - 82 - (items.length - 1 - i) * gap,
          Math.max(22, last + gap, cy + (y - cy) * 1.36)
        )
        last = ty
        const off = Math.min(1, Math.abs((ty - cy) / dy))
        const left = side < 0
        const margin = small ? 8 : left ? 21 : 65
        const textWidth = g.name.length * (small ? 6.2 : 7.6)
        const tx =
          cx + side * Math.min(cx - margin - textWidth, dx * (1 - 0.26 * off ** 2) + (small ? 7 : 23))
        const lineEnd = tx - side * 6
        const joint = lineEnd - side * Math.min(18, Math.abs(lineEnd - x) * 0.35)
        nodes.push(
          makeSVG('path', {
            d: 'M' + x + ',' + y + ' L' + joint + ',' + ty + ' H' + lineEnd,
            stroke: '#858ca4',
            fill: 'none',
            'stroke-width': 1.05,
            'stroke-linejoin': 'round'
          })
        )
        nodes.push(
          makeSVG('circle', {
            cx: x,
            cy: y,
            r: small ? 3.3 : 4,
            fill: g.color,
            stroke: '#fff',
            'stroke-width': 1.5
          })
        )
        const t = makeSVG('text', {
          x: tx,
          y: ty + 4,
          fill: '#40465e',
          'text-anchor': left ? 'end' : 'start'
        })
        if (g.name !== g.baseName) t.setAttribute('translate', 'no')
        t.textContent = g.name
        nodes.push(t)
      })
    }
    svg.replaceChildren(...nodes)
  }
}
