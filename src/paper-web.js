import { ground, decide } from './paper-infer.js'
// Unindexed HTML illustration. Require an intentional point, never pick a
// structure for a whole screenshot or follow any URL from the host page.
import { canonicalDOI } from './atlas.js'
import { panelAt } from './detect.js'
import { paperIndex } from './paper-ids.js'
import { bitmapLabels } from './paper-glyphs.js'
import { searchPrimary, primaryEvidence, applyPrimary } from './paper-primary.js'
import { figureContextMap, planFigureViews } from './paper-focus.js'
import { planPage } from './paper-caption.js'
import { crop } from './util.js'
import { attachImageStore, localPaper } from './paper-library.js'

export async function resolveWeb(canvas, regions, data, origin) {
  const { point, caption, sha } = data
  if (!Array.isArray(point) || point.length !== 2 || !caption) return
  const doi = canonicalDOI(data.doi)
  const figure = (data.figure || caption).match(/^\s*(?:fig(?:ure)?\.?\s*|图\s*)(\d{1,2})(?!\d)/i)?.[1]
  if (!figure) return
  const { width, height } = canvas
  const x = width * point[0],
    y = height * point[1]
  if (sha && data.reuse && data.lookup) {
    attachImageStore(sha, data.records, origin)
    const paper = localPaper(sha)
    if (paper?.doi === doi) {
      const focus = paper.views.findIndex((v) => panelAt([{ rect: v.rect }], ...point))
      if (focus >= 0) return { paper, views: paper.views, focus, caption, sha }
    }
  }
  const region = panelAt(regions, x, y)
  if (!region) return
  const text = /^\s*(?:fig|图)/i.test(caption) ? caption : 'Figure ' + figure + '. ' + caption
  const rec = { number: 1, width, height, items: [{ x: 0, y: height + 5, w: width, h: 15, text }] }
  rec.labels = bitmapLabels(canvas.getContext('2d').getImageData(0, 0, width, height), regions, [])
  const resolve = paperIndex([rec])
  const match = resolve(1, region.rect, { vision: true, labels: rec.labels })
  if (!match.fullCaption)
    Object.assign(match, {
      figure,
      caption: text,
      fullCaption: text,
      heading: text.split(/\.\s/)[1] || ''
    })
  const p = {
    rec,
    match,
    id: match.id,
    rect: region.rect,
    style: region.density > 0.39 ? 'surface' : 'cartoon',
    thumbnail: crop(canvas, region.rect, 108)
  }
  planPage([p])
  const primary = data.lookup && doi ? await searchPrimary(doi, new AbortController().signal) : null
  const evidence = primaryEvidence([rec], primary)
  applyPrimary([p], evidence)
  planFigureViews([p], figureContextMap([rec], evidence))
  rec.panels = [p]
  if (!p.id && !p.suggestion) decide(rec, ground([rec], primary))
  if (!p.id && !p.suggestion && !p.compareIds) return
  return { dynamic: p, primary, caption, focus: 0, sha }
}
