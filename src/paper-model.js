import { conflictsWithCitation } from './paper-primary.js'
import { visualScore, foreground } from './paper-visual.js'
import { overlayModels, representativePair, pairView } from './paper-overlay.js'
import { singleUnitCaption } from './paper-caption.js'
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

// A crystallographic entry can contain multiple copies of one polymer.
// Only explore a representative chain when the caption describes a single
// unit or a series of separately labeled domain views.
function representative(model, evidence) {
  if (
    model.known ||
    model.hasRNA ||
    model.groups.length < 2 ||
    !model.hasProtein ||
    !singleUnitCaption(evidence)
  )
    return
  const poly = model.structure.extraData?.cif?.categories?.entity_poly
  if (poly?.rowCount !== 1) return
  const chains = poly
    .getField('pdbx_strand_id')
    ?.str(0)
    .split(',')
    .map((s) => s.trim())
  if (
    !chains ||
    chains.length !== model.groups.length ||
    !model.groups.every(
      (g) => chains.includes(g.chain) && /^[A-Za-z0-9]{1,4}$/.test(g.chain) && g.count >= 25
    )
  )
    return
  return model.groups[0]
}

// A single stage follows the active panel. An NGL component owns its structure
// and disposes it when replaced, so never share one with the main viewer.
export class PaperModel {
  constructor(element) {
    this.extras = []
    this.view = new MolecularView(element, { inline: true })
    element.tabIndex = 0
  }

  async show({ id, canvas, style = 'cartoon', signal, evidence, citationCheck, overlay = [] }) {
    const view = this.view
    if (!view) throw new DOMException('阅读器已关闭', 'AbortError')
    this.job?.abort()
    for (const layer of this.extras) view.stage.removeComponent(layer.comp)
    this.extras = []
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
      if (
        citationCheck?.id === id &&
        conflictsWithCitation(model.structure.extraData?.cif, citationCheck)
      )
        throw Error('该编号的坐标文件引用了另一篇论文。请启用 DOI 查询后重新导入，或核对图注。')
      const group = !overlay.length && representative(model, evidence)
      const full = await panelView(model, canvas, style, active)
      const single =
        group && (await panelView({ ...model, points: group.points }, canvas, style, active))
      active.throwIfAborted()
      this.single = null
      if (single?.aligned) {
        single.result.chain = group.chain
        this.single = single
        this.full = full
      }
      // Favor the caption in a near tie. A markedly better fit keeps all copies.
      const initial =
        this.single && single.result.poses[0].score >= 0.95 * full.result.poses[0].score ? single : full
      const { result, aligned, colors, warning } = initial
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
      const composition = overlay.length
        ? await overlayModels(view, overlay, this.extras, active, loadStructure)
        : { failed: [], layers: [] }
      active.throwIfAborted()
      const pair = representativePair(model, this.extras, evidence?.caption || '')
      if (pair) {
        const matched = await panelView({ ...model, points: pair.points }, canvas, style, active)
        active.throwIfAborted()
        if (matched.aligned) {
          matched.result.chain = pair.chain
          this.full = full
          this.single = matched
          this.toggleChain()
        }
      }
      display.visibility = ''

      return {
        ...composition,
        title: String(model.structure.title || '').slice(0, 360),
        visualFit:
          aligned && !overlay.length && !model.prediction
            ? visualScore(
                initial === single ? group.points : model.points,
                result,
                style,
                foreground(canvas)
              ).fit
            : 0,
        aligned,
        prediction: model.prediction,
        chainChoice: !!this.single,
        chain: view.result.chain,
        warning: [warning, mode !== style && mode === 'cartoon' ? '大型结构已改用丝带显示。' : '']
          .filter(Boolean)
          .join(' '),
        score: view.result.poses[0].score,
        style: mode,
        colors: colors.filter((c) => c.reliable).length
      }
    } finally {
      // A canceled job may own freshly parsed coordinates with no component.
      if (!reuse && view.model !== model) model.structure.dispose()
    }
  }

  toggleChain() {
    const view = this.view
    if (!this.single || !view?.model) return
    const next = view.result.chain ? this.full : this.single
    view.show(
      view.model,
      next.result,
      view.style,
      0,
      next.colors.map((c) => c.color)
    )
    if (this.extras.length) pairView(view, this.extras, !!next.result.chain)
    return { chain: next.result.chain, warning: next.warning, aligned: next.aligned }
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
