// A preflight screen for the silhouette matcher. It sees only the selected
// pixels. Passing these checks says nothing about PDB identity or camera fit.
function similar(data, i, r, g, b) {
  return (
    data[i + 3] >= 100 &&
    Math.abs(data[i] - r) < 8 &&
    Math.abs(data[i + 1] - g) < 8 &&
    Math.abs(data[i + 2] - b) < 8
  )
}

export function inspectFigure(image) {
  const { data, width, height } = image ?? {}
  const metrics = {}
  function verdict(level, code, reason, canOverride = level === 'warn') {
    return { level, code, reason, canOverride, metrics }
  }
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    !data ||
    data.length !== 4 * width * height
  )
    return verdict('reject', 'invalid', '无法读取选区，请重新框选。')

  const span = Math.max(width, height)
  // Same sampling grid and color floor as match.js. Only lack of usable
  // pixels or malformed input creates a non-overridable rejection.
  const stride = Math.max(1, Math.floor(span / 600))
  const offset = Math.max(1, Math.round(span / 450))
  const dx = 4 * offset,
    dy = dx * width
  const palette = new Uint32Array(4096)
  const far = Math.max(3, Math.round(span / 40))
  const ux = 4 * far,
    uy = 4 * width * far
  let centerInk = 0
  let ramps = 0
  let count = 0,
    flat = 0,
    left = 0,
    right = 0,
    top = 0,
    bottom = 0
  for (let y = 0; y < height; y += stride)
    for (let x = 0; x < width; x += stride) {
      const i = 4 * (x + y * width),
        r = data[i],
        g = data[i + 1],
        b = data[i + 2]
      const value = Math.max(r, g, b),
        chroma = value - Math.min(r, g, b)
      if (data[i + 3] < 100 || value < 42 || chroma < 21 || chroma / value < 0.115) continue
      count++
      if (Math.abs(x / width - 0.5) < 0.16 && Math.abs(y / height - 0.5) < 0.16) centerInk++
      if (x >= far && x + far < width && y >= far && y + far < height) {
        // A slowly illuminated surface may be locally uniform. Test for
        // broader, monotone changes in the strongest channel as a countercue.
        const p = i + (value === r ? 0 : value === g ? 1 : 2)
        if (slope(data[p - ux], data[p], data[p + ux]) || slope(data[p - uy], data[p], data[p + uy]))
          ramps++
      }
      if (x === 0) left++
      if (y === 0) top++
      if (x + stride >= width) right++
      if (y + stride >= height) bottom++
      // Color concentration and local flatness are complementary. A shaded
      // single-chain model can have few colors, a flat diagram can have many.
      palette[(r >> 4) * 256 + (g >> 4) * 16 + (b >> 4)]++
      if (x >= offset && y >= offset && x + offset < width && y + offset < height) {
        const matches =
          Number(similar(data, i - dx, r, g, b)) +
          Number(similar(data, i + dx, r, g, b)) +
          Number(similar(data, i - dy, r, g, b)) +
          Number(similar(data, i + dy, r, g, b))
        if (matches >= 3) flat++
      }
    }
  function slope(a, b, c) {
    const d = b - a,
      e = c - b
    const smaller = Math.min(Math.abs(d), Math.abs(e))
    return d * e > 0 && smaller >= 4 && Math.max(Math.abs(d), Math.abs(e)) <= 2.5 * smaller
  }
  const cols = Math.ceil(width / stride),
    rows = Math.ceil(height / stride)
  metrics.coloredPixels = count
  metrics.coverage = count / (cols * rows)
  if (count < 90) return verdict('reject', 'empty', '彩色像素不足，请框选清晰的彩色结构图。')
  metrics.centerFraction = centerInk / count
  metrics.rampFraction = ramps / count
  metrics.edgeCoverage = Math.max(Math.max(left, right) / rows, Math.max(top, bottom) / cols)
  metrics.flatFraction = flat / count
  metrics.paletteShare =
    palette
      .sort()
      .subarray(-16)
      .reduce((sum, n) => sum + n, 0) / count

  // Require agreement between cues before blocking. Compressed screenshots can
  // obscure the flatness cue, so weaker evidence is only advisory.
  if (metrics.flatFraction >= 0.5 && metrics.paletteShare >= 0.6 && metrics.rampFraction < 0.16)
    return verdict(
      'reject',
      'schematic',
      '颜色集中且大面积平涂，疑似示意图。请确认选中的是完整三维结构。',
      true
    )
  // Hollow assemblies can be valid, so a large empty center is advisory only.
  if (metrics.centerFraction < 0.005 && metrics.coverage > 0.02)
    return verdict('warn', 'gap', '选区中央几乎没有彩色结构。请检查遮挡、留白或多幅图。环形结构可继续。')
  if (metrics.edgeCoverage >= 0.15)
    return verdict('warn', 'clipped', '较多彩色区域紧贴边缘，请检查结构是否被截断。')
  if (metrics.coverage < 0.04 || Math.max(width / height, height / width) > 2.5)
    return verdict('warn', 'sparse', '色彩稀疏或选框过长，请检查是否包含图例或多个视图。')
  if (Math.min(width, height) < 96)
    return verdict('warn', 'small', '选区分辨率偏低，建议使用更清晰的原图。')
  if (metrics.rampFraction < 0.2 || (metrics.paletteShare >= 0.6 && metrics.rampFraction < 0.4))
    return verdict('warn', 'flat', '明暗变化有限，请核对是否为示意图或色块标注。')
  return verdict('ok', 'pass', '选区可用于视角估计。')
}
