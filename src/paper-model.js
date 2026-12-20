import { structureId, predicted, loadPrediction } from './alphafold.js'
import { loadStructure, estimate } from './structure.js'
import { MolecularView } from './viewer.js'
import { makeSession } from './workspace.js'

function inlineStyle(model, style) {
  if (!model.hasProtein) return 'backbone'
  // NGL computes molecular surfaces synchronously. Avoid freezing the PDF
  // reader for large assemblies, even if surface mode is chosen manually.
  if (style === 'surface' && model.points.length > 4000) return 'cartoon'
  return ['cylinder', 'surface', 'backbone'].includes(style) ? style : 'cartoon'
}

async function panelView(model, canvas, style, signal) {
  let result
  try {
    result = await estimate(model, canvas, style, signal)
  } catch {
    signal.throwIfAborted()
    // The coordinates remain useful for grayscale or incomplete figures.
    // Identity is in the model's original axes, not an inferred paper pose.
    const center = model.structure.center.toArray()
    return {
      result: { center, poses: [{ r: [1, 0, 0, 0, 1, 0, 0, 0, 1], score: 0 }] },
      warning: '无法估计论文视角，已显示模型默认方向。',
      colors: [],
      aligned: false
    }
  }
  signal.throwIfAborted()
  const session = makeSession(model, [{ id: model.id, canvas, style }], [result], [])
  return { result, warning: session.warning, colors: session.colors(0), aligned: true }
}

// A single stage follows the active panel. An NGL component owns its structure
// and disposes it when replaced, so never share one with the main viewer.
export class PaperModel {
  constructor(element) {
    this.view = new MolecularView(element, { inline: true })
    element.tabIndex = 0
  }

  async show({ id, canvas, style = 'cartoon', signal }) {
    const view = this.view
    if (!view) throw new DOMException('阅读器已关闭', 'AbortError')
    this.job?.abort()
    this.job = new AbortController()
    const active = signal ? AbortSignal.any([signal, this.job.signal]) : this.job.signal
    active.throwIfAborted()
    const display = view.v.renderer.domElement.style
    display.visibility = 'hidden'
    id = structureId(id || '')
    if (!id) throw Error('请核对结构编号。')
    const reuse = view.model?.id === id
    const model = reuse ? view.model : await (predicted(id) ? loadPrediction : loadStructure)(id, active)
    try {
      const { result, aligned, colors, warning } = await panelView(model, canvas, style, active)
      active.throwIfAborted()
      const mode = inlineStyle(model, style)
      // A hidden tab or collapsed panel has a zero-size viewport. Let its
      // ResizeObserver fit the stage when it becomes visible again.
      if (view.element.clientWidth && view.element.clientHeight) view.stage.handleResize()
      view.show(
        model,
        result,
        mode,
        0,
        colors.map((c) => c.color)
      )
      display.visibility = ''
      return {
        aligned,
        prediction: model.prediction,
        warning: [warning, mode !== style && mode === 'cartoon' ? '大型结构已改用丝带显示。' : '']
          .filter(Boolean)
          .join(' '),
        score: result.poses[0].score,
        style: mode,
        colors: colors.filter((c) => c.reliable).length
      }
    } finally {
      // A canceled job may own freshly parsed coordinates with no component.
      if (!reuse && view.model !== model) model.structure.dispose()
    }
  }

  home() {
    this.view?.home()
  }

  zoom(closer) {
    this.view?.zoom(closer)
  }

  setStyle(style) {
    const view = this.view
    if (!view?.model) return
    const mode = inlineStyle(view.model, style)
    if (mode !== view.style) view.setStyle(mode)
    return mode
  }

  dispose() {
    this.job?.abort()
    this.view?.dispose()
    this.view = null
  }
}
