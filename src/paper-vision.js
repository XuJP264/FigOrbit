import weights from './paper-weights.json' with { type: 'json' }
import { cell, textureMap } from './paper-texture.js'

// Two tiny MLPs. Use shared scratch buffers and no dynamic evaluation or
// third-party runtime. Outputs are ranking signals, not calibrated confidence.
function network(layers) {
  const net = layers.map(({ w, b }) => ({
    w: w.map((r) => new Float32Array(r)),
    b,
    y: new Float32Array(b.length)
  }))
  return (input) => {
    for (const layer of net) {
      const { w, b, y } = layer
      for (let k = 0; k < b.length; k++) {
        let s = b[k]
        const row = w[k]
        for (let j = 0; j < row.length; j++) s += input[j] * row[j]
        y[k] = layer === net.at(-1) ? s : Math.max(0, s)
      }
      input = y
    }
    return input
  }
}
const classify = network(weights.texture)
export const recognize = network(weights.glyph)
function splitLine(lines, span) {
  const n = lines.length
  if (n < 25) return
  let best = 1,
    cut
  for (let i = Math.max(10, Math.floor(n * 0.2)); i <= n - 10; i++) {
    const k = Math.min(i, n - i, 10)
    let left = 0,
      right = 0
    for (let j = 2; j <= k; j++) {
      left += lines[i - j]
      right += lines[i + j - 1]
    }
    const base = Math.min(left, right) / (k - 1)
    if (base < span * 0.17) continue
    const dip = ((lines[i - 1] + lines[i]) * 0.5) / base
    const cost = dip + 0.12 * Math.abs(i / n - 0.5)
    if (dip < 0.26 && cost < best) {
      best = cost
      cut = i
    }
  }
  return cut
}
function cluster(tiles, cols, width, height, output, fine, depth = 0) {
  let l = Infinity,
    r = 0,
    t = Infinity,
    b = 0,
    n = 0,
    ink = 0,
    colored = 0,
    shaded = 0
  for (const point of tiles) {
    const { x, y, p, a, c, s } = point
    l = Math.min(l, x)
    r = Math.max(r, x)
    t = Math.min(t, y)
    b = Math.max(b, y)
    n += p
    ink += a
    colored += c
    shaded += s
  }
  const w = r - l + 1,
    h = b - t + 1,
    area = w * h,
    short = Math.min(width, height) / cell
  if (
    Math.min(w, h) < short * (fine ? 0.06 : 0.074) ||
    area < short * short * (fine ? 0.006 : 0.009) ||
    n < (fine ? 21 : 26)
  )
    return
  if (depth < 3 && Math.max(w, h) > 1.26 * Math.min(w, h)) {
    const vertical = h > w
    const counts = new Float32Array(vertical ? h : w)
    for (const q of tiles) counts[vertical ? q.y - t : q.x - l] += q.p
    const cut = splitLine(counts, vertical ? w : h)
    if (cut) {
      const halves = [[], []]
      for (const q of tiles) halves[+((vertical ? q.y - t : q.x - l) >= cut)].push(q)
      for (const half of halves) cluster(half, cols, width, height, output, fine, depth + 1)
      return
    }
  }
  const aspect = Math.max(w / h, h / w),
    fraction = n / area
  if (aspect > 2.6 || fraction < 0.18 || ink < area * 9 || shaded < ink * 0.12) return
  // Thin text, legends and flat blocks can also contain colored tiles.
  let corner = 0
  for (const { x, y, p } of tiles)
    if (Math.min(x - l, r - x) < w * 0.15 && Math.min(y - t, b - y) < h * 0.15) corner += p
  if (corner > n * 0.13 || n / tiles.length < 0.65 || (colored / ink < 0.035 && shaded / ink < 0.26))
    return
  const x = Math.max(0, (l - 0.5) * cell),
    y = Math.max(0, (t - 0.5) * cell)
  const rect = [x, y, Math.min(width, (r + 1.5) * cell) - x, Math.min(height, (b + 1.5) * cell) - y]
  output.push({
    rect,
    style: ink / area > 50 ? 'surface' : 'cartoon',
    score: fraction,
    vision: true,
    supplemental: true
  })
}
export function visionPanels(image, items = [], fine = false) {
  const { width, height } = image
  const { features, rows, cols, a, channels } = textureMap(image)
  const mask = new Float32Array(cols * rows),
    v = new Float32Array(39)
  // Mask long PDF text runs only. Short vector labels and raster content
  // remain available to the glyph recognizer and caption matcher.
  for (const t of items)
    if (t.text?.length >= 12) {
      const x1 = Math.max(0, (t.x / cell) | 0),
        x2 = Math.min(cols, Math.ceil((t.x + t.w) / cell))
      for (let y = Math.max(0, (t.y / cell) | 0); y < Math.min(rows, Math.ceil((t.y + t.h) / cell)); y++)
        mask.fill(-1, y * cols + x1, y * cols + x2)
    }
  for (let j = 0; j < mask.length; j++) {
    if (mask[j] || !features(j, v)) continue
    const p = 1 / (1 + Math.exp(-classify(v)[0]))
    if (p > 0.53) mask[j] = p
  }
  const proposals = []
  for (let j = 0; j < mask.length; j++) {
    if (mask[j] <= 0) continue
    const stack = [j],
      group = []
    while (stack.length) {
      const k = stack.pop()
      if (mask[k] <= 0) continue
      const x = k % cols,
        y = (k / cols) | 0,
        offset = k * channels
      group.push({
        x,
        y,
        p: mask[k],
        a: a[offset],
        c: a[offset + 1],
        s: a[offset + 6] + a[offset + 7] + a[offset + 8]
      })
      mask[k] = 0
      for (let r = Math.max(0, y - 1); r <= Math.min(rows - 1, y + 1); r++)
        for (let c = Math.max(0, x - 1); c <= Math.min(cols - 1, x + 1); c++)
          if (mask[r * cols + c] > 0) stack.push(r * cols + c)
    }
    if (group.length >= (fine ? 21 : 26)) cluster(group, cols, width, height, proposals, fine)
  }
  return proposals.sort((a, b) => b.score - a.score)
}

// Keep existing high-specificity detections and add disjoint learned ones.
// A small fragment inside a substantially more complete prediction may grow.
export function mergePanels(classic, learned) {
  const out = classic.map((b) => ({ ...b }))
  for (const v of learned) {
    const [x, y, w, h] = v.rect
    const hits = out.filter(({ rect: [l, t, a, b] }) => {
      const dx = Math.min(x + w, l + a) - Math.max(x, l)
      const dy = Math.min(y + h, t + b) - Math.max(y, t)
      return dx > 0 && dy > 0 && dx * dy > (v.charge ? 0.22 : 0.12) * Math.min(w * h, a * b)
    })
    if (!hits.length) out.push(v)
    else if (hits.length === 1) {
      const p = hits[0],
        [l, t, a, b] = p.rect
      const inside =
        (Math.min(x + w, l + a) - Math.max(x, l)) * (Math.min(y + h, t + b) - Math.max(y, t))
      if (
        !v.charge &&
        p.supplemental &&
        inside > 0.86 * a * b &&
        w * h > 1.8 * a * b &&
        w * h < 4 * a * b &&
        v.score > 0.36
      )
        p.rect = v.rect
      p.vision = true
    }
  }
  return out
}

// Recover a shaded red/blue surface whose near-white interior is invisible
// to the usual chromatic foreground mask. Require the caption cue and
// connected, irregular textured patches of both hues. Reject legends/bars.
export function chargeSurfaces({ data, width, height }, items) {
  if (!/electrostatic|surface potential|charge distribution/i.test(items.map((t) => t.text).join(' ')))
    return []
  const cols = Math.ceil(width / cell),
    rows = Math.ceil(height / cell)
  const red = new Uint16Array(cols * rows),
    blue = new Uint16Array(cols * rows)
  const hit = new Uint8Array(cols * rows)
  for (let y = 0; y < height; y += 2)
    for (let x = 0; x < width; x += 2) {
      const i = 4 * (width * y + x)
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2]
      if (r + g + b > 690 || Math.abs(r - b) < 34) continue
      const j = Math.floor(y / cell) * cols + Math.floor(x / cell)
      if (r > g + 32 && r > b + 34) red[j]++
      else if (b > g + 21 && b > r + 34) blue[j]++
    }
  for (let i = 0; i < hit.length; i++) if (red[i] + blue[i] >= 3) hit[i] = 1
  const boxes = []
  for (let i = 0; i < hit.length; i++) {
    if (!hit[i]) continue
    const q = [i]
    hit[i] = 0
    let l = cols,
      r = 0,
      t = rows,
      b = 0,
      a = 0,
      c = 0
    for (let j = 0; j < q.length; j++) {
      const k = q[j],
        x = k % cols,
        y = Math.floor(k / cols)
      a += red[k]
      c += blue[k]
      l = Math.min(l, x)
      r = Math.max(r, x)
      t = Math.min(t, y)
      b = Math.max(b, y)
      for (let yy = Math.max(0, y - 1); yy <= Math.min(rows - 1, y + 1); yy++)
        for (let xx = Math.max(0, x - 1); xx <= Math.min(cols - 1, x + 1); xx++) {
          const idx = yy * cols + xx
          if (hit[idx]) {
            hit[idx] = 0
            q.push(idx)
          }
        }
    }
    const w = r - l + 1,
      h = b - t + 1
    if (
      Math.min(w, h) < 11 ||
      Math.max(w / h, h / w) > 1.75 ||
      q.length < 0.19 * w * h ||
      q.length > 0.83 * w * h ||
      Math.min(a, c) < 0.12 * (a + c)
    )
      continue
    const spread = q.filter((k) => red[k] + blue[k] < 19).length / q.length
    if (spread < 0.32) continue
    const x = Math.max(0, (l - 1) * cell),
      y = Math.max(0, (t - 1) * cell)
    const rect = [x, y, Math.min(width - x, (w + 2) * cell), Math.min(height - y, (h + 2) * cell)]
    boxes.push({ rect, style: 'surface', charge: true, vision: true, supplemental: true, score: 0.56 })
  }
  return boxes
}

// In a single panel, adjacent orthogonal views can share a frame and
// lettering. Split only across a wide, nearly colourless central gutter
// flanked by two full-height, balanced coloured silhouettes.
export function separateViews({ data, width, height }, regions) {
  return regions.flatMap((region) => {
    const [x, y, w, h] = region.rect.map(Math.round)
    if (
      w < width * 0.27 ||
      h < height * 0.15 ||
      w / h < 1.04 ||
      w / h > 2.55 ||
      x < 0 ||
      y < 0 ||
      x + w > width ||
      y + h > height
    )
      return [region]
    const profile = new Uint32Array(w),
      bands = [new Uint8Array(10), new Uint8Array(10)]
    for (let row = 0; row < h; row += 2) {
      for (let col = 0; col < w; col++) {
        const off = ((y + row) * width + x + col) * 4
        const r = data[off],
          g = data[off + 1],
          b = data[off + 2]
        if (Math.max(r, g, b) - Math.min(r, g, b) < 21) continue
        profile[col]++
        bands[Number(col >= w * 0.5)][Math.floor((10 * row) / h)] = 1
      }
    }
    if (bands.some((b) => b.reduce((a, x) => a + x, 0) < 8)) return [region]
    let start = -1,
      end = -1
    for (let i = Math.floor(0.37 * w); i < 0.63 * w; i++) {
      if (profile[i] > h * 0.014) continue
      const a = i
      while (i < 0.63 * w && profile[i] <= h * 0.014) i++
      if (i - a > end - start) {
        start = a
        end = i
      }
    }
    if (end - start < w * 0.045) return [region]
    const center = Math.round((start + end) / 2)
    const count = (a) => a.reduce((n, v) => n + v, 0)
    const left = count(profile.slice(0, center)),
      right = count(profile.slice(center))
    if (Math.min(left, right) < w * h * 0.018 || Math.min(left, right) < 0.5 * Math.max(left, right))
      return [region]
    return [
      { ...region, rect: [x, y, center, h] },
      { ...region, rect: [x + center, y, w - center, h] }
    ]
  })
}
