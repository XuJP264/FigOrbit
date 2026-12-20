// Rare presentation styles the ordinary white-background detector often misses.
// Look for them only when there is corresponding textual evidence on this page.
export function contextInsets({ width: w, height: h, data: d }, items, regions) {
  const text = items.map((t) => t.text).join(' ')
  if (!/structur|model|3-?D\b/i.test(text)) return regions
  const paired = /\b(?:upper|top)\b.{0,130}\b(?:lower|bottom)\b/i.test(text)
  const pale = /tertiary structure|per.residue confidence|pLDDT/i.test(text)
  const step = 14,
    cols = Math.ceil(w / step),
    rows = Math.ceil(h / step)
  const mask = new Uint16Array(cols * rows)
  const lines = []
  for (let y = 0; y < h; y++) {
    let red = 0
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4,
        r = d[i],
        g = d[i + 1],
        b = d[i + 2]
      const ink = Math.max(r, g, b)
      if (ink < 36 || (pale && ink - Math.min(r, g, b) > 28))
        mask[Math.floor(x / step) + cols * Math.floor(y / step)]++
      if (!paired) continue
      if (r > 155 && r - g > 18 && r - b > 18) red++
      else {
        if (red > w * 0.14) lines.push({ x: x - red, y, width: red })
        red = 0
      }
    }
  }
  const found = []
  const minimum = pale ? 7 : 75
  function add(rect, kind) {
    const [x, y, a, b] = rect
    if (Math.min(a, b) < w * 0.07 || Math.max(a / b, b / a) > 4 || a * b > w * h * 0.24) return
    let black = 0,
      color = 0,
      blue = 0,
      yellow = 0
    for (let j = y; j < y + b; j++)
      for (let k = x; k < x + a; k++) {
        const i = 4 * (j * w + k),
          r = d[i],
          g = d[i + 1],
          v = d[i + 2]
        if (Math.max(r, g, v) < 36) black++
        if (Math.max(r, g, v) - Math.min(r, g, v) > 35) color++
        if (v - r > 42) blue++
        if (r - v > 42 && g - v > 18) yellow++
      }
    if (kind !== 'frame') {
      if (black > a * b * 0.53 && color > a * b * 0.025) kind = 'dark'
      else if (!(
        pale &&
        black < a * b * 0.024 &&
        color < a * b * 0.19 &&
        Math.min(blue, yellow) > a * b * 0.004
      ))
        return
    }
    if (kind === 'frame' && color < a * b * 0.025) return
    const hits = regions.filter(
      ({ rect: [l, t, u, v] }) =>
        Math.max(0, Math.min(l + u, x + a) - Math.max(l, x)) *
          Math.max(0, Math.min(t + v, y + b) - Math.max(t, y)) >
        0.19 * Math.min(a * b, u * v)
    )
    if (hits.length) {
      if (kind !== 'frame' || hits.length !== 1 || hits[0].inset) return
      const hit = hits[0]
      if (hit.rect[2] * hit.rect[3] < a * b * 0.95) {
        hit.rect = rect
        hit.inset = kind
      }
      return
    }
    found.push({ rect, style: 'cartoon', supplemental: true, inset: kind })
  }
  for (const line of lines) {
    const prev = lines.findLast(
      (l) =>
        Math.abs(line.x - l.x) < 8 &&
        Math.abs(line.width - l.width) < 10 &&
        line.y - l.y >= w * 0.075 &&
        line.y - l.y < line.width * 1.3
    )
    if (!prev || found.some((p) => Math.abs(p.rect[1] - prev.y) < 6)) continue
    if (
      lines.some(
        (l) =>
          l.y > prev.y + 8 &&
          l.y < line.y - 8 &&
          Math.abs(line.x - l.x) < 8 &&
          Math.abs(line.width - l.width) < 10
      )
    )
      continue
    add([line.x, prev.y, line.width, line.y - prev.y], 'frame')
  }
  for (let k = 0; k < mask.length; k++) {
    if (mask[k] < minimum) continue
    let l = cols,
      r = 0,
      t = rows,
      b = 0,
      n = 0
    const stack = [k]
    while (stack.length) {
      const j = stack.pop()
      if (mask[j] < minimum) continue
      mask[j] = 0
      const x = j % cols,
        y = Math.floor(j / cols)
      l = Math.min(l, x)
      r = Math.max(r, x)
      t = Math.min(t, y)
      b = Math.max(b, y)
      n++
      for (let v = Math.max(y - 1, 0); v <= Math.min(rows - 1, y + 1); v++)
        for (let u = Math.max(x - 1, 0); u <= Math.min(cols - 1, x + 1); u++)
          if (mask[v * cols + u] >= minimum) stack.push(v * cols + u)
    }
    if (n >= 22)
      add(
        [
          l * step,
          t * step,
          Math.min(w, (r + 1) * step) - l * step,
          Math.min(h, (b + 1) * step) - t * step
        ],
        'pale'
      )
  }
  return [...regions, ...found]
}
