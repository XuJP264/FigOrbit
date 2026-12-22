import { ground, decide } from './paper-infer.js'
import { primaryDOI, searchPrimary, primaryEvidence, applyPrimary } from './paper-primary.js'
import { figureContextMap, planFigureViews } from './paper-focus.js'
import { localPaper } from './paper-library.js'
import { pdfDigest, findByHash, coverArticle, indexedPanels, webPanels } from './atlas.js'
import { pageAnalysis, localAI } from './paper-ai.js'
import { planPage } from './paper-caption.js'
import { loadPdfJS, pageInfo, pdfOptions } from './pdf.js'
import { predictionIndex, predictionRows } from './alphafold.js'
import { contextIndex, linkContext } from './paper-context.js'
import { contextInsets } from './paper-insets.js'
import { paperIndex } from './paper-ids.js'
import { locatePanels } from './detect.js'
import { paperPanels, captionPanels } from './paper-panels.js'
import { separateViews, chargeSurfaces, visionPanels, mergePanels } from './paper-vision.js'
import { bitmapLabels } from './paper-glyphs.js'
import { crop } from './util.js'

const yieldFrame = () => new Promise((resolve) => setTimeout(resolve, 0))

// Text must be indexed before assigning a panel. Coordinates are often
// deposited or explicitly labelled several pages after the first illustration.
export class PaperDocument {
  constructor({ root, addPage, onPanels, progress }) {
    this.addPage = addPage
    this.onPanels = onPanels
    this.progress = progress
    this.pages = []
    this.controller = new AbortController()
    this.signal = this.controller.signal
    this.resize = new ResizeObserver((entries) => {
      for (const { target, contentRect } of entries) {
        const rec = this.pages[+target.dataset.page - 1]
        if (rec?.text) rec.text.style.scale = String(contentRect.width / rec.width)
      }
    })
    this.visible = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const rec = this.pages[+entry.target.dataset.page - 1]
          if (!rec || this.signal.aborted) continue
          rec.visible = entry.isIntersecting
          if (rec.visible) this.draw(rec)
          else this.release(rec)
        }
      },
      { root, rootMargin: '700px 0px' }
    )
  }

  openFigure(web) {
    const image = web.canvas
    image.className = 'paper-raster'
    const info = {
      number: 1,
      width: image.width,
      height: image.height,
      items: [],
      image,
      visible: true,
      panels: []
    }
    const rec = { ...info, node: this.addPage(info, 1) }
    rec.node.prepend(image)
    this.pages.push(rec)
    this.sha = web.sha
    this.primary = web.primary
    rec.panels = web.dynamic ? [{ ...web.dynamic, rec }] : webPanels(web, rec)
    this.paper = web.paper
    this.onPanels(rec, rec.panels)
  }

  async open(file) {
    const [lib, bytes] = await Promise.all([loadPdfJS(), file.arrayBuffer()])
    this.signal.throwIfAborted()
    const reuse = !!document.querySelector('#reuseIndex')?.checked
    if (reuse) {
      this.sha = await pdfDigest(bytes)
      this.paper = findByHash(this.sha)
      this.library = localPaper(this.sha)
    }
    this.signal.throwIfAborted()
    const exact = !!this.paper
    this.lib = lib
    this.task = lib.getDocument(pdfOptions(new Uint8Array(bytes)))
    const pdf = await this.task.promise
    this.signal.throwIfAborted()
    const count = pdf.numPages
    const enhanced = localAI() && document.querySelector('#enableAI')?.checked
    for (let number = 1; number <= count; number++) {
      let info
      try {
        const page = await pdf.getPage(number)
        const text = await page.getTextContent().catch(() => ({ items: [] }))
        info = pageInfo(page, text)
        info.page = page
      } catch {
        info = { number, width: 1300, height: 1840, items: [], failed: true }
      }
      this.signal.throwIfAborted()
      const node = this.addPage(info, count)
      const rec = { ...info, node, panels: [], visible: false }
      this.pages.push(rec)
      if (info.failed) node.dataset.error = '此页无法读取'
      else this.visible.observe(node)
      this.progress('text', number, count)
      if (number % 4 === 0) await yieldFrame()
    }
    this.signal.throwIfAborted()
    if (reuse) this.paper ??= coverArticle(this.pages[0])
    const query = document.querySelector('#primarySearch')?.checked
      ? pdf
          .getMetadata()
          .catch(() => null)
          .then((data) => searchPrimary(primaryDOI(this.pages[0], data?.metadata), this.signal))
      : null
    const archived = paperIndex(this.pages),
      predict = predictionIndex(this.pages),
      context = contextIndex(this.pages)
    const resolve = (this.resolve = (number, rect, optical) =>
      predict(archived(number, rect, optical), this.pages[number - 1], rect))
    this.primary = await query
    this.signal.throwIfAborted()
    const contextMap = ground(this.pages, this.primary)
    const coverDOI = primaryDOI(this.pages[0])
    const declared = this.primary?.ids?.length ? ground(this.pages).ids : contextMap.ids
    const evidence = primaryEvidence(this.pages, this.primary)
    const focus = figureContextMap(this.pages, evidence, !!query)
    const analyze = enhanced && pageAnalysis(this.pages, context, resolve)
    for (const rec of this.pages) {
      this.signal.throwIfAborted()
      rec.scanning = true
      try {
        const source = await this.draw(rec)
        this.signal.throwIfAborted()
        if (!source) continue
        const bitmap = source.getContext('2d').getImageData(0, 0, rec.width, rec.height)
        const components = locatePanels(bitmap)
        let regions = mergePanels(paperPanels(bitmap, rec.items, components), [
          ...visionPanels(bitmap, rec.items, !!focus || !!contextMap.ids.length),
          ...chargeSurfaces(bitmap, rec.items)
        ])
        if (!context.enabled && components.length && rec.items.some((t) => /Fig|图/i.test(t.text)))
          captionPanels(bitmap, regions, components, (rect) =>
            archived(rec.number, rect, { vision: true })
          )
        if (context.enabled) regions = contextInsets(bitmap, rec.items, regions)
        if (contextMap.ids.length) regions = separateViews(bitmap, regions)
        rec.regions = regions
        rec.labels = bitmapLabels(bitmap, regions, rec.items)
        for (const region of regions) {
          const match = resolve(rec.number, region.rect, {
            prediction: context.enabled,
            vision: region.vision,
            labels: rec.labels
          })
          const thumbnail = crop(source, region.rect, 108)
          rec.panels.push({ ...region, match, thumbnail, rec, id: match.id })
        }
        predictionRows(rec.panels)
        if (context.enabled) linkContext(rec.panels, context)
        planPage(rec.panels)
        if (analyze) {
          this.progress('ai', rec.number, count)
          try {
            await analyze(rec, source, bitmap, this.signal)
          } catch {
            this.signal.throwIfAborted()
            rec.ai = 'error'
          }
        }
        applyPrimary(rec.panels, evidence)
        planFigureViews(rec.panels, focus)
        decide(rec, contextMap)
        // Only primary claims are checked against the article DOI. A
        // structure explicitly cited as a comparison has its own DOI.
        for (const p of rec.panels) {
          const id = p.id || p.suggestion?.id
          if (
            !id ||
            !declared.includes(id) ||
            p.ai ||
            p.match.direct ||
            p.match.captionIds?.includes(id)
          )
            continue
          if (
            this.primary?.ids?.length === 1 &&
            declared.length === 1 &&
            id !== this.primary.ids[0] &&
            id.split('').sort().join('') === this.primary.ids[0].split('').sort().join('')
          ) {
            const replacement = this.primary.ids[0]
            p.id = p.match.id = ''
            p.suggestion = {
              id: replacement,
              source: '论文 DOI 与存档编号核对',
              figure: p.match.figure,
              caption: p.match.caption,
              page: 1,
              snippet: this.primary.doi
            }
            p.inference = { rule: 'citation', ids: [replacement, ...(p.overlay || [])], page: 1 }
            delete p.compareIds
          } else if (coverDOI) p.citationCheck = { id, doi: coverDOI }
        }
        if (reuse) {
          indexedPanels(rec, source, this.paper, exact)
          indexedPanels(rec, source, this.library, true)
        }
        this.onPanels(rec, rec.panels)
      } catch (e) {
        this.signal.throwIfAborted()
        rec.scanFailed = true
        console.warn('FigOrbit: page ' + rec.number + ' could not be analyzed', e.name)
      } finally {
        rec.scanning = false
        this.release(rec)
        if (!this.signal.aborted) this.progress('scan', rec.number, count)
      }
      await yieldFrame()
    }
    this.signal.throwIfAborted()
  }

  select(rec, rect) {
    if (!this.resolve || !rec.image) return
    const match = this.resolve(rec.number, rect, { labels: rec.labels })
    const panel = {
      rec,
      rect,
      match,
      id: match.id,
      style: 'cartoon',
      manual: true,
      thumbnail: crop(rec.image, rect, 108)
    }
    rec.panels.push(panel)
    this.onPanels(rec, [panel])
    return panel
  }

  // Rendering is shared between the scan and the visible page. Only pages
  // near the viewport keep their full raster and selectable PDF text layer.
  async draw(rec) {
    if (this.signal.aborted || rec.failed) return
    if (!rec.image && !rec.rendering) {
      rec.rendering = this.paint(rec).finally(() => {
        rec.rendering = null
      })
    }
    if (rec.rendering) await rec.rendering
    if (this.signal.aborted || !rec.image) return
    if (rec.visible && !rec.image.isConnected) {
      rec.node.prepend(rec.image)
      this.textLayer(rec).catch(() => {}) // raster and hotspots still work without text
    }
    const image = rec.image
    this.release(rec)
    return image
  }

  async paint(rec) {
    const canvas = document.createElement('canvas')
    canvas.className = 'paper-raster'
    canvas.ariaLabel = '第 ' + rec.number + ' 页'
    canvas.width = rec.width
    canvas.height = rec.height
    try {
      rec.renderTask = rec.page.render({
        canvasContext: canvas.getContext('2d', { willReadFrequently: true }),
        viewport: rec.viewport
      })
      await rec.renderTask.promise
      if (!this.signal.aborted) rec.image = canvas
    } catch {
      if (this.signal.aborted) return
      rec.failed = true
      rec.node.dataset.error = '无法渲染此页，请试用手动选图。'
    } finally {
      rec.renderTask = null
    }
  }

  async textLayer(rec) {
    if (!rec.items.length || !rec.page) return
    const image = rec.image
    const textContentSource = await rec.page.getTextContent()
    if (this.signal.aborted || rec.image !== image || !rec.visible || rec.text) return
    const container = document.createElement('div')
    container.className = 'paper-text'
    container.style.setProperty('--total-scale-factor', rec.viewport.scale)
    container.style.scale = String(rec.node.clientWidth / rec.width)
    this.resize.observe(rec.node)
    rec.text = container
    rec.node.append(container)
    rec.layer = new this.lib.TextLayer({ textContentSource, container, viewport: rec.viewport })
    await rec.layer.render()
  }

  release(rec) {
    if (rec.visible || rec.rendering || rec.scanning || !rec.image) return
    rec.image.remove()
    rec.image = null
    rec.layer?.cancel()
    this.resize.unobserve(rec.node)
    rec.text?.remove()
    rec.layer = rec.text = null
    rec.page.cleanup()
  }

  close() {
    this.controller.abort()
    this.visible.disconnect()
    this.resize.disconnect()
    for (const rec of this.pages) {
      rec.renderTask?.cancel()
      rec.layer?.cancel()
    }
    this.task?.destroy().catch(() => {})
    this.resolve = null
    this.pages = []
  }
}
