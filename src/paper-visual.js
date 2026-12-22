import { projection } from './paper-rank.js'

// Compare occupancy distributions in the frame shared by registration and projection.
// The square-root overlap is invariant to a uniform change in ink density.
export function densityOverlap(mask, preview) {
  if (mask.length !== 112 * 112 || preview.length !== mask.length) return 0
  let total = 0
  for (const n of [7, 14, 28]) {
    const a = new Uint16Array(n * n),
      b = new Uint16Array(n * n)
    let x = 0,
      y = 0
    for (let i = 0; i < mask.length; i++) {
      const j = Math.floor(((i % 112) * n) / 112) + n * Math.floor((i * n) / mask.length)
      if (mask[i] >= 0) {
        a[j]++
        x++
      }
      if (preview[i]) {
        b[j]++
        y++
      }
    }
    if (!x || !y) return 0
    for (let j = 0; j < a.length; j++) total += Math.sqrt((a[j] * b[j]) / (x * y)) / 3
  }
  return Math.min(1, total)
}
export function foreground(canvas) {
  try {
    // Normalize the chromatic pixels into the same 104px interior as the pose search.
    const { width: w, height: h } = canvas
    const { data } = canvas.getContext('2d').getImageData(0, 0, w, h)
    const points = []
    let l = w,
      t = h,
      r = 0,
      b = 0
    const stride = Math.max(1, Math.floor(Math.max(w, h) / 600))
    for (let y = 0; y < h; y += stride)
      for (let x = 0; x < w; x += stride) {
        const i = 4 * (y * w + x)
        const high = Math.max(data[i], data[i + 1], data[i + 2])
        const delta = high - Math.min(data[i], data[i + 1], data[i + 2])
        if (data[i + 3] < 100 || high < 42 || delta < Math.max(21, 0.115 * high)) continue
        points.push(y * w + x)
        l = Math.min(l, x)
        t = Math.min(t, y)
        r = Math.max(r, x)
        b = Math.max(b, y)
      }
    if (points.length < 90) return null
    const mask = new Int8Array(112 ** 2).fill(-1)
    const scale = 104 / Math.max(1, r - l, b - t)
    for (const index of points) {
      const x = Math.round(56 + ((index % w) - (l + r) / 2) * scale)
      const y = Math.round(56 + (Math.floor(index / w) - (t + b) / 2) * scale)
      mask[y * 112 + x] = 0
    }
    return mask
  } catch {
    return null
  }
}
export function visualScore(points, pose, style, mask) {
  const v = projection(points, pose, style === 'surface')
  if (!mask) return v
  const silhouette = densityOverlap(mask, v.preview)
  return { ...v, silhouette, fit: v.fit * 0.7 + silhouette * 0.3 }
}
