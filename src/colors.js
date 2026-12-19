// Estimate a single display color per existing chain/domain from registered views.
// The projection below uses the same normalized pixel coordinates as match.js.
const N = 112,
  SIZE = N * N
const { abs, max, min, round } = Math

function hue(r, g, b, hi, span) {
  return (
    (360 + 60 * (hi === r ? (g - b) / span : hi === g ? 2 + (b - r) / span : 4 + (r - g) / span)) % 360
  )
}

function distance(a, b) {
  const d = abs(a - b)
  return min(d, 360 - d)
}

// Reconstruct the fitted frame. Optional template hues restrict the bounding
// box only when registration used its color mask. They never assign a swatch.
function frame({ data, width, height }, hues) {
  const stride = max(1, Math.floor(max(width, height) / 600))
  let left = width,
    top = height,
    right = -1,
    bottom = -1
  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      const i = (y * width + x) * 4
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2]
      const hi = max(r, g, b),
        span = hi - min(r, g, b)
      if (data[i + 3] < 100 || hi < 42 || span < 21 || span / hi < 0.115) continue
      if (hues.length) {
        const h = hue(r, g, b, hi, span)
        if (!hues.some((k) => distance(k, h) < 24)) continue
      }
      left = min(left, x)
      right = max(right, x)
      top = min(top, y)
      bottom = max(bottom, y)
    }
  }
  if (left > right) return null
  return {
    stride,
    cx: (left + right) / 2,
    cy: (top + bottom) / 2,
    scale: (N - 8) / max(right - left, bottom - top, 1)
  }
}

// Render all representative atoms as discs. Only the foremost group in each
// cell can receive evidence. The third camera axis points towards the viewer.
function visibleGroups(points, { pose, center, surface }) {
  const owner = new Int16Array(SIZE).fill(-1),
    depth = new Float64Array(SIZE).fill(-Infinity)
  const { r, s } = pose
  const radius = max(1.6, s * (surface ? 3.85 : 2.45))
  for (const [a, b, c, k] of points) {
    const x = a - center[0],
      y = b - center[1],
      z = c - center[2]
    const u = pose.x + s * (r[0] * x + r[1] * y + r[2] * z)
    const v = pose.y - s * (r[3] * x + r[4] * y + r[5] * z)
    const w = r[6] * x + r[7] * y + r[8] * z
    for (let row = max(0, Math.ceil(v - radius)); row <= min(N - 1, v + radius); row++) {
      const d = Math.sqrt(max(0, radius * radius - (row - v) ** 2))
      for (let col = max(0, Math.ceil(u - d)); col <= min(N - 1, u + d); col++) {
        const pos = col + row * N
        if (w > depth[pos]) {
          owner[pos] = k
          depth[pos] = w
        }
      }
    }
  }
  return owner
}

function collect(points, view, groups) {
  if (!view.pose) return
  const { image, hues = [] } = view
  const bounds = frame(image, hues)
  if (!bounds) return
  const { stride, cx, cy, scale } = bounds
  const owner = visibleGroups(points, view)
  const { data, width, height } = image
  // Choose a high-chroma sample per visible cell. This limits the influence of
  // white antialiasing, shadows and high-resolution views dominating the vote.
  const offsets = new Int32Array(SIZE).fill(-1)
  const contrast = new Uint8Array(SIZE)
  for (let y = 0; y < height; y += stride) {
    const row = round(N / 2 + (y - cy) * scale)
    if (row < 0 || row >= N) continue
    for (let x = 0; x < width; x += stride) {
      const col = round(N / 2 + (x - cx) * scale)
      const pos = col + row * N
      if (col < 0 || col >= N || owner[pos] < 0) continue
      const i = (y * width + x) * 4
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2]
      const hi = max(r, g, b),
        span = hi - min(r, g, b)
      if (data[i + 3] < 100 || hi < 42 || span < 21 || span / hi < 0.115 || span <= contrast[pos])
        continue
      contrast[pos] = span
      offsets[pos] = i
    }
  }
  const buckets = groups.map(() => ({ cells: 0, samples: [] }))
  for (let pos = 0; pos < SIZE; pos++) {
    const bucket = buckets[owner[pos]]
    if (!bucket) continue
    bucket.cells++
    const i = offsets[pos]
    if (i < 0) continue
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2],
      hi = max(r, g, b)
    bucket.samples.push({ h: hue(r, g, b, hi, contrast[pos]), r, g, b })
  }
  buckets.forEach((v, k) => {
    if (v.cells) groups[k].push(v)
  })
}

// Use a slightly bright quantile to reduce the influence of shadows, then
// select a real swatch close to this robust RGB estimate. This avoids giving
// an arbitrary pixel the deciding vote among highlights of equal brightness.
function swatch(cluster) {
  const channels = ['r', 'g', 'b']
  const target = channels.map(
    (k) => cluster.map((p) => p[k]).sort((a, b) => a - b)[Math.floor(cluster.length * 0.6)]
  )
  let best = Infinity,
    color
  for (const p of cluster) {
    const d = (p.r - target[0]) ** 2 + (p.g - target[1]) ** 2 + (p.b - target[2]) ** 2
    const rgb = (p.r << 16) | (p.g << 8) | p.b
    if (d < best || (d === best && rgb < color)) {
      best = d
      color = rgb
    }
  }
  return '#' + color.toString(16).padStart(6, '0')
}

const bins = 72,
  step = 360 / bins,
  windowSize = 18
function colorFor(group, fallback) {
  const samples = group.flatMap((v) => v.samples)
  const support = samples.length
  if (!support) return { color: fallback, reliable: false, support, confidence: 0 }
  const histogram = new Float64Array(bins)
  // Smooth on a color wheel, so that reds at 359° and 1° share a peak.
  for (const v of group) {
    const weight = 1 / max(160, v.samples.length)
    for (const p of v.samples) {
      const bin = round(p.h / step)
      for (let i = -4; i <= 4; i++) {
        const j = (bin + i + bins) % bins
        histogram[j] += weight * max(0, 1 - distance(j * step, p.h) / windowSize)
      }
    }
  }
  const peak = histogram.indexOf(max(...histogram)) * step
  const cluster = samples.filter((p) => distance(p.h, peak) <= windowSize)
  let overlap = 0,
    mass = 0,
    agree = 0
  for (const v of group) {
    const n = v.samples.length
    overlap += v.cells
    mass += min(n, 160)
    agree += v.samples.filter((p) => distance(p.h, peak) <= windowSize).length * min(1, 160 / max(n, 1))
  }
  const coverage = support / overlap,
    consensus = min(1, agree / mass)
  // A heuristic evidence score, not a probability of correctness. Conflicting
  // views, sparse color, and very small patches should retain the prior.
  const confidence = min(1, coverage / 0.35) * min(1, support / 50) * consensus
  const reliable = confidence >= 0.55
  const color = reliable ? swatch(cluster) : fallback
  return { color, reliable, support, confidence }
}

// support counts visible 112×112 cells containing color, summed over views.
// Unsupported groups keep the corresponding entry in defaults unchanged.
export function inferColors({ points, views, defaults }) {
  const groups = defaults.map(() => [])
  for (const view of views) collect(points, view, groups)
  return groups.map((group, i) => colorFor(group, defaults[i]))
}
