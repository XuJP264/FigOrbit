import { inflate } from './util.js'

// Share the worker bundle between the full-document reader and the crop editor.
let modulePromise, decoderURL
export function loadPdfJS() {
  if (!modulePromise)
    modulePromise = (async () => {
      const url = async (data) => URL.createObjectURL(await inflate(data, 'text/javascript'))
      const pdf = await import(await url(assets.pdf))
      pdf.GlobalWorkerOptions.workerSrc = await url(assets.pdfWorker)
      // PDF.js appends a filename to wasmUrl even for its JavaScript JPX
      // fallback. Keep it in the fragment of the embedded module's blob URL.
      decoderURL = (await url(assets.jpeg2000)) + '#/'
      return pdf
    })().catch((e) => {
      modulePromise = undefined
      throw e
    })
  return modulePromise
}

export const isPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
export const pdfOptions = (data) => ({
  data,
  isEvalSupported: false,
  useSystemFonts: true,
  useWasm: false,
  wasmUrl: decoderURL,
  enableXfa: false
})

// All geometry lives in the same upright raster coordinate system, independent
// of the display zoom, device pixel ratio and PDF MediaBox offset.
export function pageInfo(page, text) {
  const base = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: Math.min(1300 / base.width, 2200 / base.height) })
  const { width, height } = viewport
  if (!(width >= 1 && height >= 1)) throw Error('无法确定页面尺寸。')
  const items = text.items
    .filter((t) => t.str?.trim())
    .map((t) => {
      const [a, b, , , left, bottom] = t.transform
      const angle = Math.atan2(b, a)
      const dx = t.width * Math.cos(angle),
        dy = t.width * Math.sin(angle)
      const [x1, y1] = viewport.convertToViewportPoint(left, bottom)
      const [x2, y2] = viewport.convertToViewportPoint(
        left + dx - t.height * Math.sin(angle),
        bottom + dy + t.height * Math.cos(angle)
      )
      return {
        text: t.str,
        x: Math.min(x1, x2),
        y: Math.min(y1, y2),
        w: Math.abs(x1 - x2),
        h: Math.abs(y1 - y2)
      }
    })
  return { number: page.pageNumber, width: Math.ceil(width), height: Math.ceil(height), viewport, items }
}
