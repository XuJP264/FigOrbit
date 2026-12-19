// Pure CPU registration. R is row-major, model -> (right, up, toward viewer).
// No camera values or panel identifiers are inputs to the search.
const N = 112,
  SIZE = N * N,
  DEG = Math.PI / 180
const { sin, cos, sqrt, min, max, round } = Math

export function angle(a, b) {
  const tr = a.reduce((s, v, i) => s + v * b[i], 0)
  return Math.acos(min(1, max(-1, (tr - 1) / 2))) / DEG
}

function rotate(r, axis, rad) {
  const a = ((axis + 1) % 3) * 3,
    b = ((axis + 2) % 3) * 3
  const c = cos(rad),
    s = sin(rad),
    out = r.slice()
  for (let j = 0; j < 3; j++) {
    out[a + j] = r[a + j] * c - r[b + j] * s
    out[b + j] = r[b + j] * c + r[a + j] * s
  }
  return out
}

// Classify saturated pixels by hue, ignoring black text, borders and white space.
function extract({ data, width, height }, hues) {
  const pixels = [],
    counts = new Int32Array(hues.length)
  const stride = max(1, Math.floor(max(width, height) / 600))
  for (let y = 0; y < height; y += stride)
    for (let x = 0; x < width; x += stride) {
      const i = (y * width + x) * 4,
        r = data[i],
        g = data[i + 1],
        b = data[i + 2]
      const v = max(r, g, b),
        d = v - min(r, g, b)
      if (data[i + 3] < 100 || v < 42 || d < 21 || d / v < 0.115) continue
      const h = (360 + 60 * (v === r ? (g - b) / d : v === g ? 2 + (b - r) / d : 4 + (r - g) / d)) % 360
      let k = 0,
        delta = 361
      for (let j = 0; j < hues.length; j++) {
        const dist = Math.abs(h - hues[j])
        if (min(dist, 360 - dist) < delta) {
          delta = min(dist, 360 - dist)
          k = j
        }
      }
      if (delta < 24) counts[k]++
      pixels.push([x, y, delta < 24 ? k : -1])
    }
  if (pixels.length < 90) throw new Error('可用的彩色像素太少。请框选一幅彩色的整体结构图。')
  const colored = counts.filter((n) => n > pixels.length * 0.016).length >= 4
  const mask = new Int8Array(SIZE).fill(-1)
  // Normalize the colored bounding box, not the selection rectangle: extra
  // white margin and the panel letter should not change a recovered pose.
  let l = width,
    r = 0,
    t = height,
    b = 0
  for (const [x, y, k] of pixels)
    if (!colored || k >= 0) {
      l = min(l, x)
      r = max(r, x)
      t = min(t, y)
      b = max(b, y)
    }
  const size = (N - 8) / max(r - l, b - t, 1)
  for (const [x, y, k] of pixels) {
    const p = round(N / 2 + (x - (l + r) / 2) * size) + N * round(N / 2 + (y - (t + b) / 2) * size)
    if (!colored || k >= 0) mask[p] = colored ? k : 0
  }
  const area = mask.reduce((s, k) => s + (k >= 0), 0)
  if (area < 45) throw new Error('未能定位整体轮廓，请缩小选区或更换图片。')
  return { mask, area, colored }
}

// Chamfer transform. Distances are converted to a smooth proximity reward.
function proximity(mask, label) {
  const a = Float32Array.from(mask, (k) => (k === label ? 0 : N))
  for (let i = 0; i < SIZE; i++) {
    const x = i % N
    if (x > 0) a[i] = min(a[i], a[i - 1] + 1)
    if (i >= N)
      a[i] = min(
        a[i],
        a[i - N] + 1,
        x > 0 ? a[i - N - 1] + 1.414 : N,
        x < N - 1 ? a[i - N + 1] + 1.414 : N
      )
  }
  for (let i = SIZE - 1; i >= 0; i--) {
    const x = i % N
    if (x < N - 1) a[i] = min(a[i], a[i + 1] + 1)
    if (i < SIZE - N)
      a[i] = min(
        a[i],
        a[i + N] + 1,
        x < N - 1 ? a[i + N + 1] + 1.414 : N,
        x > 0 ? a[i + N - 1] + 1.414 : N
      )
  }
  return a.map((d) => 1 / (1 + (d * d) / 24))
}

function centroid(points) {
  const m = [0, 0, 0]
  for (const p of points) for (let i = 0; i < 3; i++) m[i] += p[i] / points.length
  return m
}

function prepare(points, image, hues) {
  const { mask, area, colored } = extract(image, hues)
  const center = centroid(points),
    groups = colored ? hues.length : 1
  const maps = Array.from({ length: groups }, (_, i) => proximity(mask, i))
  let mx = 0,
    my = 0,
    v = 0
  for (let i = 0; i < SIZE; i++)
    if (mask[i] >= 0) {
      const x = i % N,
        y = Math.floor(i / N)
      mx += x / area
      my += y / area
      v += (x * x + y * y) / area
    }
  const variance = v - mx * mx - my * my
  // Pack representative atoms and subsample large entries deterministically.
  const xyz = [],
    labels = []
  for (let i = 0; i < points.length; i += Math.ceil(points.length / 2000)) {
    const [x, y, z, k] = points[i]
    xyz.push(x - center[0], y - center[1], z - center[2])
    labels.push(colored ? k : 0)
  }
  return { center, xyz: new Float32Array(xyz), labels, maps, variance, mx, my, mask, area, colored }
}

function search(input) {
  const { xyz, labels, maps, mx, my, variance, colored } = input
  const step = Math.max(1, Math.floor(labels.length / 240))
  const u = [],
    v = [],
    candidates = []
  for (let i = 0; i < 512; i++) {
    const z = 1 - (2 * i + 1) / 512,
      a = i * 2.399963229728653,
      t = sqrt(1 - z * z)
    const r = [-sin(a), cos(a), 0, -z * cos(a), -z * sin(a), t, t * cos(a), t * sin(a), z]
    let vv = 0,
      count = 0
    for (let j = 0; j < xyz.length; j += 3 * step) {
      const x = xyz[j],
        y = xyz[j + 1],
        z = xyz[j + 2]
      const X = r[0] * x + r[1] * y,
        Y = r[3] * x + r[4] * y + r[5] * z
      vv += X * X + Y * Y
      u[count] = X
      v[count++] = Y
    }
    if (!(vv > 1e-6 && Number.isFinite(vv))) continue
    const s = sqrt((variance * count) / vv)
    for (let roll = 0; roll < 360; roll += 12) {
      const c = cos(roll * DEG) * s,
        d = sin(roll * DEG) * s
      let hit = 0
      for (let k = 0; k < count; k++) {
        const x = round(mx + c * u[k] - d * v[k]),
          y = round(my - d * u[k] - c * v[k])
        if (x >= 0 && y >= 0 && x < N && y < N) hit += maps[labels[k * step]][x + y * N]
      }
      candidates.push({ r: rotate(r, 2, roll * DEG), x: mx, y: my, s, score: hit / count })
    }
  }
  return diverse(candidates, colored ? 6 : 10, 24)
}

function diverse(poses, n, threshold) {
  const out = []
  for (const p of poses.sort((a, b) => b.score - a.score)) {
    if (out.every((q) => angle(q.r, p.r) > threshold)) out.push(p)
    if (out.length === n) break
  }
  return out
}

// Render small proxy discs with a z-buffer. Reward visible color support and
// penalize surplus area, so reducing the model to a tiny patch cannot win.
function scorer({ xyz, labels, maps, area, mask, colored }, surface) {
  const depth = new Float32Array(SIZE),
    raster = new Int8Array(SIZE)
  return ({ r, s, x: tx, y: ty }) => {
    depth.fill(-Infinity)
    raster.fill(-1)
    const radius = max(1.6, s * (surface ? 3.85 : 2.45)),
      rr = radius * radius
    for (let i = 0, j = 0; i < xyz.length; i += 3, j++) {
      const x = xyz[i],
        y = xyz[i + 1],
        z = xyz[i + 2]
      const u = tx + s * (r[0] * x + r[1] * y + r[2] * z)
      const v = ty - s * (r[3] * x + r[4] * y + r[5] * z)
      const w = r[6] * x + r[7] * y + r[8] * z
      for (let l = max(0, Math.ceil(v - radius)); l <= min(N - 1, v + radius); l++) {
        const h = sqrt(max(0, rr - (v - l) ** 2))
        for (let k = max(0, Math.ceil(u - h)); k <= min(N - 1, u + h); k++) {
          const p = k + l * N
          if (w > depth[p]) {
            depth[p] = w
            raster[p] = labels[j]
          }
        }
      }
    }
    let hit = 0,
      total = 0
    for (let i = 0; i < SIZE; i++) {
      const k = raster[i]
      if (k < 0) continue
      total++
      const same = mask[i] === k
      hit += (same ? 0.65 : 0) + 0.35 * maps[k][i]
    }
    return hit / (area + total * (colored && !surface ? 0.67 : 1))
  }
}

function refine(seed, score) {
  let p = { ...seed, score: score(seed) }
  for (const step of [7, 4, 2, 1, 0.5]) {
    for (let sweep = 0; sweep < 5; sweep++) {
      const prev = p
      for (const axis of [3, 4, 5, 0, 1, 2]) {
        const base = p
        for (const sign of [-1, 1]) {
          const q = { ...base },
            d = step * sign
          if (axis < 3) q.r = rotate(q.r, axis, d * DEG)
          else if (axis === 3) q.x += 0.48 * d
          else if (axis === 4) q.y += 0.48 * d
          else q.s *= Math.exp(0.01 * d)
          if (q.s < seed.s * 0.72 || q.s > seed.s * 1.35) continue
          q.score = score(q)
          if (q.score > p.score) p = q
        }
      }
      if (prev === p) break
    }
  }
  return p
}

export function register({ points, image, hues = [], surface = false }) {
  if (points.length < 12) throw new Error('可用的聚合物坐标太少，无法估计视角。')
  const input = prepare(points, image, hues)
  const seeds = search(input),
    score = scorer(input, surface)
  if (!seeds.length) throw new Error('骨架坐标不足以确定视角。')
  const poses = diverse(
    seeds.map((p) => refine(p, score)),
    3,
    16
  )
  return { poses, colored: input.colored, center: input.center }
}
