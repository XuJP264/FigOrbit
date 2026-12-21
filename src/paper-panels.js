import { locatePanels } from './detect.js'
import { inspectFigure } from './quality.js'

// The reader places real hit targets over the page, so use stricter checks
// than the manual crop picker. No PDF object, document ID or model is needed.
function crop({ data: source, width: stride }, [x, y, width, height]) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let j = 0; j < height; j++) {
    const i = 4 * (x + (y + j) * stride)
    data.set(source.subarray(i, i + width * 4), j * width * 4)
  }
  return { data, width, height }
}

// The central 95% of colored pixels gives a more stable fill ratio than
// counting whitespace around external labels. Also measure the most densely
// occupied strip to reject graphs with many curves running along one axis.
function profile(counts, total) {
  const tail = total * 0.025
  let lo = 0,
    hi = counts.length - 1,
    left = 0,
    right = 0
  while (left + counts[lo] < tail) left += counts[lo++]
  while (right + counts[hi] < tail) right += counts[hi--]
  const size = Math.max(1, Math.round(counts.length * 0.15))
  let peak = 0,
    sum = 0
  for (let i = 0; i < counts.length; i++) {
    sum += counts[i] - (i < size ? 0 : counts[i - size])
    peak = Math.max(peak, sum)
  }
  return { span: hi - lo + 1, peak: peak / total }
}

function project({ data, width: w, height: h }) {
  const rows = new Uint32Array(h),
    columns = new Uint32Array(w)
  // Framed close-ups have uninterrupted dark or colored borders in both
  // directions. Axis lines on a plot may only appear on one side.
  const edgesX = new Uint32Array(w),
    edgesY = new Uint32Array(h)
  let count = 0,
    corners = 0,
    edgeX = 0,
    edgeY = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = 4 * (y * w + x)
      if (data[i + 3] < 100) continue
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2]
      const value = Math.max(r, g, b),
        min = Math.min(r, g, b),
        chroma = value - min
      if (min < 220) {
        if (x < w * 0.15 || x > w * 0.85) edgeX = Math.max(edgeX, ++edgesX[x])
        if (y < h * 0.15 || y > h * 0.85) edgeY = Math.max(edgeY, ++edgesY[y])
      }
      if (value < 42 || chroma < 25 || chroma < 0.14 * value) continue
      rows[y]++
      columns[x]++
      count++
      if ((x < w * 0.22 || x > w * 0.78) && (y < h * 0.22 || y > h * 0.78)) corners++
    }
  const frame = (edgeX > h * 0.81 && edgeY > w * 0.81) || edgeX > h * 0.925 || edgeY > w * 0.955
  return { rows, columns, count, corners: corners / (count || 1), frame }
}

// Split elongated connected components at a sustained, near-empty gutter.
// Require enough ink on both sides so a label cannot cut off a helix.
function gutter(line, total, minSpan) {
  const n = line.length,
    band = Math.max(2, Math.ceil(n * 0.02))
  let left = 0,
    valley = 0,
    best = Infinity,
    cut = 0
  for (let i = 0; i < n; i++) {
    valley += line[i]
    if (i >= band) {
      left += line[i - band]
      valley -= line[i - band]
    }
    const mid = i - Math.floor(band / 2)
    if (mid < minSpan || n - mid < minSpan || left < total * 0.22 || left + valley > total * 0.78)
      continue
    if (valley > (0.15 * band * total) / n) continue
    const cost = valley / total + Math.abs(0.5 - mid / n) * 0.001
    if (cost < best) {
      best = cost
      cut = mid
    }
  }
  return cut
}

// A cylinder tends to have long runs of constant shading along its axis
// and contrast on either side. Ribbons tend to twist over the same distance.
function hasRods({ data, width: w, height: h }) {
  const radius = Math.max(8, Math.sqrt(w * h) / 14)
  const edge = Math.ceil(radius),
    angles = 32
  const rays = Array.from({ length: angles }, (_, i) => {
    const a = (i * Math.PI) / angles,
      x = radius * Math.cos(a),
      y = radius * Math.sin(a)
    return [1, -1, 0.5, -0.5, 0.25, -0.25].map((k) => 4 * (Math.round(k * x) + w * Math.round(k * y)))
  })
  let tested = 0,
    hits = 0
  for (let y = edge; y < h - edge; y++)
    for (let x = edge + (y % 3); x < w - edge; x += 3) {
      const i = 4 * (y * w + x),
        r = data[i],
        g = data[i + 1],
        b = data[i + 2]
      if (data[i + 3] < 100 || Math.max(r, g, b) - Math.min(r, g, b) < 25) continue
      tested++
      const near = (offset) => {
        const j = i + offset
        return Math.abs(data[j] - r) + Math.abs(data[j + 1] - g) + Math.abs(data[j + 2] - b) < 60
      }
      for (let d = 0; d < angles; d++) {
        if (!rays[d].every(near)) continue
        const across = rays[(d + angles / 2) % angles]
        if (!near(across[4]) && !near(across[5])) {
          hits++
          break
        }
      }
    }
  return hits >= 5 && hits > tested * 0.006
}

function paragraph(items, [x, y, w, h]) {
  let area = 0
  for (const item of items) {
    if (!item.text || item.text.length < 12) continue
    const l = Math.max(x, item.x),
      t = Math.max(y, item.y)
    const r = Math.min(x + w, item.x + item.w),
      b = Math.min(y + h, item.y + item.h)
    if (r > l && b > t) area += (r - l) * (b - t)
  }
  return area > w * h * 0.12
}

// A few genuine models miss the standard size, fill or corner checks.
// Sparse ribbons need many distinct shades. A narrow density map can have
// fewer shades but should have a dense core and stronger illumination ramps.
// Keep these proposals separate so they cannot displace a primary button.
function supplementalView(m, aspect, fill, peak, trimmed) {
  if (
    peak > 0.4 ||
    m.edgeCoverage > (trimmed ? 0.15 : 0.08) ||
    m.centerFraction < 0.075 ||
    m.centerFraction > 0.3 ||
    m.coverage < 0.13
  )
    return false
  const shaded = m.rampFraction >= 0.22 && m.flatFraction < 0.225 && m.paletteShare < 0.3
  const narrow =
    aspect >= 1.45 &&
    fill > 0.55 &&
    m.rampFraction > 0.28 &&
    m.flatFraction < 0.32 &&
    m.paletteShare < 0.55
  return shaded || narrow
}

function overlaps([x, y, w, h], [l, t, width, height]) {
  const dx = Math.min(x + w, l + width) - Math.max(x, l)
  const dy = Math.min(y + h, t + height) - Math.max(y, t)
  return dx > 0 && dy > 0 && dx * dy > Math.min(w * h, width * height) * 0.1
}

// Adjacent panels can spill into the two-tile margin from locatePanels.
// Trim at most three tiles if color density clearly falls toward
// the component. An actual cutoff normally stays dense or becomes denser.
function trimMargin([x, y, w, h], rows, columns, short) {
  const pad = 3 * Math.max(3, Math.ceil(short / 210))
  function trim(a, size, reverse) {
    const at = (i) => a[reverse ? a.length - i - 1 : i] / size
    if (at(0) < 0.08) return 0
    let best = 0
    for (let i = 1; i <= Math.min(pad, a.length * 0.06); i++) if (at(i) < at(best)) best = i
    return at(best) <= 0.15 && at(0) - at(best) > 0.06 ? best : 0
  }
  const left = trim(columns, h),
    top = trim(rows, w),
    right = trim(columns, h, true),
    bottom = trim(rows, w, true)
  if (left || top || right || bottom) return [x + left, y + top, w - left - right, h - top - bottom]
}

export function paperPanels(image, items = [], components = locatePanels(image)) {
  // Thresholds below target white-background color figures. Keep the
  // minimum size relative to the page, except for a pixel floor for the
  // matcher. A manually drawn box can still be used for a missed panel.
  const short = Math.min(image.width, image.height)
  const result = [],
    supplemental = []
  function inspect(rect, depth = 0, trimmed = false) {
    const [x, y, w, h] = rect
    if (Math.min(w, h) < Math.max(56, short * 0.08) || w * h < short * short * 0.012) return
    const patch = crop(image, rect)
    const { rows, columns, count, corners, frame } = project(patch)
    if (count < w * h * 0.12) return
    const aspect = Math.max(w, h) / Math.min(w, h)
    if (!trimmed && aspect > 1.45 && depth < 2) {
      const vertical = h > w
      const cut = gutter(vertical ? rows : columns, count, short * 0.115)
      if (cut) {
        inspect(vertical ? [x, y, w, cut] : [x, y, cut, h], depth + 1)
        inspect(vertical ? [x, y + cut, w, h - cut] : [x + cut, y, w - cut, h], depth + 1)
        return
      }
    }
    if (frame || corners > 0.135 || aspect > 2.25 || paragraph(items, rect)) return
    const hor = profile(columns, count),
      ver = profile(rows, count)
    const peak = Math.max(hor.peak, ver.peak),
      fill = count / (hor.span * ver.span)
    if (peak > 0.415 || fill < 0.175) return
    // Shading and palette tests remove flat diagrams. Color extending
    // into the corners or touching edges often marks a cropped detail.
    const { metrics: m, level } = inspectFigure(patch)
    if (level === 'reject') return
    const primary =
      !trimmed &&
      Math.min(w, h) >= short * 0.105 &&
      w * h >= short * short * 0.018 &&
      aspect <= 2.05 &&
      corners <= 0.092 &&
      fill >= 0.25 &&
      m.edgeCoverage <= 0.15 &&
      m.rampFraction >= 0.145 &&
      m.flatFraction <= 0.46 &&
      m.paletteShare <= 0.63 &&
      m.centerFraction >= 0.015 &&
      (corners <= 0.065 || m.flatFraction <= 0.23)
    if (!primary && !trimmed && fill > 0.35 && m.edgeCoverage > 0.08 && m.edgeCoverage < 0.32) {
      const inner = trimMargin(rect, rows, columns, short)
      if (inner) return inspect(inner, depth, true)
    }
    if (!primary && !supplementalView(m, aspect, fill, peak, trimmed)) return
    const style =
      fill > 0.68 || m.coverage > 0.38
        ? 'surface'
        : m.flatFraction < 0.3 && m.paletteShare < 0.36 && hasRods(patch)
          ? 'cylinder'
          : 'cartoon'
    // Ordering heuristic for otherwise comparable candidates, not a probability.
    const score = Math.min(
      1,
      0.34 +
        Math.min(0.26, Math.sqrt(w * h) / short) +
        Math.min(0.26, m.rampFraction) +
        Math.min(0.18, m.coverage * 0.6) -
        corners -
        m.flatFraction * 0.3 -
        m.edgeCoverage
    )
    if (primary) result.push({ rect, style, score })
    else supplemental.push({ rect, style, score, supplemental: true })
  }
  for (const { rect } of components) inspect(rect)
  // Align unevenly padded views in one row before sorting left-to-right.
  result.sort((a, b) => a.rect[1] - b.rect[1])
  const ordered = []
  for (let i = 0; i < result.length;) {
    const [, top, , height] = result[i].rect
    const start = i++
    while (i < result.length && result[i].rect[1] < top + height * 0.38) i++
    ordered.push(...result.slice(start, i).sort((a, b) => a.rect[0] - b.rect[0]))
  }
  // The same drawing can produce several nested components. A larger
  // proposed crop wins only among the extra, non-primary components.
  supplemental.sort((a, b) => b.rect[2] * b.rect[3] - a.rect[2] * a.rect[3])
  for (const panel of supplemental) {
    if (!ordered.some((p) => overlaps(p.rect, panel.rect))) ordered.push(panel)
  }
  return ordered
}

// A caption can provide an independent reason to inspect a group of dense
// drawings when the generic detector rejected it, or merged adjacent views.
// Do not use an image crop to manufacture a structure identity.
export function captionPanels(image, regions, components, resolve) {
  const short = Math.min(image.width, image.height)
  const grouped = new Map()
  for (const c of components) {
    const [, , w, h] = c.rect
    if (Math.min(w, h) < 0.091 * short || c.density < 0.13 || c.density > 0.75) continue
    const match = resolve(c.rect)
    const caption = match.fullCaption
    if (
      !caption ||
      !match.deposits?.length ||
      match.captionIds.length ||
      !/\b(?:ribbon (?:representation|diagram)|cryo-?EM density|cartoon representation|crystal structure of)\b/i.test(
        caption
      ) ||
      /\b(?:AlphaFold|western blot|superposition|sequence alignment|schematic|phylogenetic)\b/i.test(
        caption
      )
    )
      continue
    const patch = crop(image, c.rect)
    const { metrics, level } = inspectFigure(patch)
    if (level === 'reject' || metrics.flatFraction > 0.46 || metrics.rampFraction < 0.09) continue
    if (!grouped.has(caption)) grouped.set(caption, [])
    grouped.get(caption).push(c.rect)
  }
  const supplement = (rect) => ({
    rect,
    style: 'cartoon',
    vision: true,
    supplemental: true,
    captionRegion: true
  })
  for (const [caption, rects] of grouped) {
    // Separate adjacent views only when two full isolated components span
    // the original box. Do not substitute a small inset for the main view.
    for (const region of [...regions]) {
      const [l, t, w, h] = region.rect
      if (w < 1.25 * h) continue
      const inside = rects.filter((r) => overlaps(r, region.rect)).sort((a, b) => a[0] - b[0])
      if (inside.length !== 2) continue
      const [a, b] = inside
      if (
        inside.every(
          ([x, y, r, s]) =>
            s > 0.6 * h && s < 1.18 * h && r > 0.29 * w && r < 0.61 * w && Math.abs(y - t) < h * 0.32
        ) &&
        Math.abs(a[0] - l) < 0.13 * w &&
        Math.abs(b[0] + b[2] - l - w) < 0.13 * w &&
        a[0] + a[2] <= b[0] + 0.025 * w
      )
        regions.splice(regions.indexOf(region), 1, ...inside.map(supplement))
    }
    const unused = rects.filter((r) => !regions.some((p) => overlaps(p.rect, r)))
    for (const [x, y, w, h] of unused) {
      // The loops of a stacked series can touch despite a white gutter.
      if (
        h < 2.6 * w ||
        h > 3.3 * w ||
        !/\bthree\b.{0,45}\b(?:views|dimers|structures|monomers|models)\b/i.test(caption)
      )
        continue
      const { rows, count } = project(crop(image, [x, y, w, h]))
      const cuts = [0]
      for (const mid of [h / 3, (2 * h) / 3]) {
        let best = count,
          cut = 0
        for (let i = Math.round(mid - h * 0.055); i <= mid + h * 0.055; i++) {
          const ink = rows[i - 1] + rows[i] + rows[i + 1]
          if (ink < best) {
            best = ink
            cut = i
          }
        }
        if (best < (1.35 * count) / h) cuts.push(cut)
      }
      if (cuts.length === 3) {
        cuts.push(h)
        for (let i = 1; i < cuts.length; i++)
          regions.push(supplement([x, y + cuts[i - 1], w, cuts[i] - cuts[i - 1]]))
      }
    }
  }
  return regions
}
