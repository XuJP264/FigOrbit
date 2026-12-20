// Raster input for the learned panel segmenter. All features are measured
// in the PDF reader's working resolution (normally 1300 pixels wide).
export const cell = 10
const channels = 13
export function textureMap({ data, width, height }) {
  const cols = Math.ceil(width / cell),
    rows = Math.ceil(height / cell)
  const a = new Float32Array(cols * rows * channels)
  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const i = 4 * (y * width + x)
      if (data[i + 3] < 100) continue
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2]
      const hi = Math.max(r, g, b),
        lo = Math.min(r, g, b)
      if (lo > 239) continue
      const j = (((y / cell) | 0) * cols + ((x / cell) | 0)) * channels,
        d = hi - lo
      a[j]++
      if (d > 25) a[j + 1]++
      if (d > 70) a[j + 2]++
      if (hi < 85) a[j + 3]++
      if (lo > 168) a[j + 4]++
      const k = i + 4 * width
      const dx = Math.abs(r - data[i + 4]) + Math.abs(g - data[i + 5]) + Math.abs(b - data[i + 6])
      const dy = Math.abs(r - data[k]) + Math.abs(g - data[k + 1]) + Math.abs(b - data[k + 2])
      const grad = Math.max(dx, dy)
      a[j + (grad < 6 ? 5 : grad < 23 ? 6 : grad < 75 ? 7 : grad < 188 ? 8 : 9)]++
      if (Math.min(dx, dy) * 4 > grad && grad >= 12) a[j + 10]++
      if (grad > 32 && Math.min(dx, dy) < 4) a[j + 11]++
      if (grad >= 12 && grad < 150 && d > 25) a[j + 12]++
    }
  }
  // Area sums supply local context on both sides of fine ribbons.
  const stride = (cols + 1) * channels
  const sum = new Float32Array((rows + 1) * stride)
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const j = (y * cols + x) * channels,
        k = j + stride + (y + 1) * channels
      for (let h = 0; h < channels; h++)
        sum[k + h] =
          a[j + h] + sum[k + h - channels] + sum[k + h - stride] - sum[k + h - stride - channels]
    }
  function features(j, v) {
    if (a[j * channels] < 6) return false
    const x = j % cols,
      y = (j / cols) | 0
    let pos = 0
    for (const d of [0, 1, 3]) {
      const l = Math.max(0, x - d),
        t = Math.max(0, y - d),
        r = Math.min(cols, x + 1 + d),
        b = Math.min(rows, y + 1 + d)
      const tl = t * stride + l * channels,
        tr = t * stride + r * channels,
        bl = b * stride + l * channels,
        br = b * stride + r * channels
      const n = sum[br] - sum[bl] - sum[tr] + sum[tl]
      v[pos++] = n / ((r - l) * (b - t) * cell * cell)
      for (let h = 1; h < channels; h++)
        v[pos++] = (sum[br + h] - sum[bl + h] - sum[tr + h] + sum[tl + h]) / n
    }
    return true
  }
  return { cols, rows, features, a, channels }
}
