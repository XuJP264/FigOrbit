// Read isolated bitmap panel letters and groups of four accession glyphs.
// Never OCR body text or extrapolate an unfamiliar accession into a request.
import { recognize } from './paper-vision.js'
const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'
function glyph(pts, stride, x, y, w, h) {
  const v = new Float32Array(121)
  for (const q of pts) {
    const l = (((q % stride) - x) * 10) / w,
      t = ((((q / stride) | 0) - y) * 12) / h
    const r = Math.min(10, l + 10 / w),
      b = Math.min(12, t + 12 / h)
    for (let j = t | 0; j < b; j++)
      for (let i = l | 0; i < r; i++)
        v[j * 10 + i] += (Math.min(i + 1, r) - Math.max(i, l)) * (Math.min(j + 1, b) - Math.max(j, t))
  }
  v[120] = Math.min(1.5, w / h)
  const scores = recognize(v)
  let best = 0
  for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i
  let sum = 0
  for (const s of scores) sum += Math.exp(s - scores[best])
  return { x, y, w, h, text: alphabet[best], strength: 1 / sum }
}
export function bitmapLabels({ data, width, height }, regions, items = []) {
  if (!regions.length) return []
  const mask = new Uint8Array(width * height)
  const band = (x, y, w, h, value) => {
    const l = Math.max(0, Math.floor(x)),
      r = Math.min(width, Math.ceil(x + w))
    if (l >= r) return
    for (let j = Math.max(0, y | 0); j < Math.min(height, y + h); j++)
      mask.fill(value, j * width + l, j * width + r)
  }
  for (const {
    rect: [x, y, w, h]
  } of regions)
    band(x - 102, y - 92, w + 222, h + 212, 1)
  for (const t of items) if (t.text?.length > 4) band(t.x - 2, t.y - 2, t.w + 4, t.h + 4, 0)
  for (let j = 0; j < mask.length; j++)
    if (mask[j]) {
      const i = j * 4
      mask[j] = +(data[i + 3] > 160 && Math.max(data[i], data[i + 1], data[i + 2]) < 166)
    }
  const letters = []
  for (let i = 0; i < mask.length && letters.length < 2400; i++) {
    if (!mask[i]) continue
    const pts = [i]
    mask[i] = 0
    let l = width,
      r = 0,
      t = height,
      b = 0
    for (let k = 0; k < pts.length; k++) {
      const j = pts[k],
        x = j % width,
        y = (j / width) | 0
      l = Math.min(l, x)
      r = Math.max(r, x)
      t = Math.min(t, y)
      b = Math.max(b, y)
      for (let m = Math.max(0, y - 1); m <= Math.min(height - 1, y + 1); m++)
        for (let n = Math.max(0, x - 1); n <= Math.min(width - 1, x + 1); n++) {
          const q = m * width + n
          if (mask[q]) {
            mask[q] = 0
            pts.push(q)
          }
        }
    }
    const w = r - l + 1,
      h = b - t + 1,
      ratio = pts.length / (w * h)
    if (w >= 2 && h >= 6 && h <= 57 && w <= h * 1.36 && ratio > 0.145 && ratio < 0.89)
      letters.push(glyph(pts, width, l, t, w, h))
  }
  letters.sort((a, b) => a.x - b.x)
  const out = []
  for (let k = 0; k < letters.length; k++) {
    const a = letters[k],
      near = []
    for (let i = k - 1; i >= 0 && a.x - letters[i].x < a.h * 1.95; i--) near.push(letters[i])
    for (let i = k + 1; i < letters.length && letters[i].x - a.x <= a.h * 5; i++) near.push(letters[i])
    // A small italic letter below a drawing is often bracketed. The
    // flanking arcs are taller, narrower and on the same baseline.
    if (a.h >= 6 && a.strength > 0.5 && /[a-z]/.test(a.text)) {
      const sides = near.filter(
        (b) =>
          b.w <= b.h * 0.46 &&
          b.h >= a.h * 0.96 &&
          b.h <= a.h * 1.98 &&
          Math.abs(b.y + b.h - a.y - a.h) < a.h * 0.62
      )
      const left = sides.find((b) => b.x < a.x && Math.abs(a.x - b.x - b.w) <= a.h * 0.66)
      const right = sides.find((b) => b.x > a.x && Math.abs(b.x - a.x - a.w) <= a.h * 0.66)
      if (left && right && Math.abs(left.y - right.y) < 3 && Math.abs(left.h - right.h) < 4) {
        out.push({ ...a, bracket: true })
        continue
      }
    }
    const line = near.filter(
      (b) => Math.abs(b.y + b.h / 2 - a.y - a.h / 2) < a.h * 0.32 && b.h >= a.h * 0.58
    )
    if (
      a.strength > 0.88 &&
      a.h >= 12 &&
      /[a-z]/.test(a.text) &&
      !line.some((b) => Math.abs(b.x - a.x) < a.h * 1.05)
    )
      out.push(a)
    if (!/[1-9]/.test(a.text) || a.strength < 0.7) continue
    const group = [a, ...line.filter((b) => b.x > a.x)].slice(0, 4)
    if (
      group.length !== 4 ||
      group.some(
        (b, i) => b.strength < 0.6 || (i && Math.abs(b.x - group[i - 1].x - group[i - 1].w) > a.h * 0.43)
      )
    )
      continue
    const text = group
      .map((g) => g.text)
      .join('')
      .toUpperCase()
    if (/[A-Z]/.test(text)) out.push({ ...a, w: group[3].x + group[3].w - a.x, text })
  }
  return out.concat(readWords(letters))
}

export function nearbyMark(labels, rect, allowed) {
  const [x, y, w, h] = rect
  const options = []
  for (const l of labels) {
    if (!allowed.includes(l.text)) continue
    const cx = l.x + l.w * 0.5,
      cy = l.y + l.h * 0.5
    const dx = cx - x,
      dy = cy - y
    const top =
      !l.bracket && Math.abs(dy) <= Math.min(89, h * 0.31) && dx >= -80 && dx < Math.min(68, w * 0.26)
    const bottom = l.bracket
      ? dy > h * 0.8 && dy - h < Math.min(115, h * 0.45) && dx > -78 && dx < w + 78
      : Math.abs(dy - h) < Math.min(54, h * 0.16) && Math.abs(dx - w / 2) < w * 0.23
    if (!top && !bottom) continue
    const cost = top
      ? Math.hypot(dx, dy)
      : Math.hypot((dx - w / 2) * (l.bracket ? 0.18 : 1), dy - h) + (l.bracket ? -12 : 24)
    options.push({ l, cost })
  }
  options.sort((a, b) => a.cost - b.cost)
  if (options[1] && options[1].l.text !== options[0].l.text && options[1].cost < options[0].cost + 15)
    return
  return options[0]?.l
}

// Reassemble short baselines. The caller only accepts exact matches to a
// known protein alias, an explicit state or a deposited complex name.
export function readWords(letters) {
  const out = []
  for (let i = 0; i < letters.length; i++) {
    const first = letters[i]
    if (first.strength < 0.72 || first.h < 9 || first.text.length !== 1) continue
    const same = (b) =>
      Math.abs(b.y + b.h - (first.y + first.h)) < first.h * 0.24 &&
      b.h >= first.h * 0.53 &&
      b.h <= first.h * 1.6
    let prev = false
    for (let j = i - 1; j >= 0 && letters[j].x > first.x - 1.7 * first.h; j--) {
      const b = letters[j]
      if (same(b) && b.x + b.w <= first.x && first.x - b.x - b.w < first.h * 0.38) {
        prev = true
        break
      }
    }
    if (prev) continue
    let end = first.x + first.w,
      word = first.text
    for (let j = i + 1; j < letters.length && word.length <= 20; j++) {
      const b = letters[j]
      if (b.x > end + first.h * 0.78) break
      if (!same(b) || b.x < end - 1) continue
      if (b.strength < 0.52 || b.text.length !== 1) break
      if (b.x - end > first.h * 0.4 && !/^(?:class|state|form|conformation)$/.test(word)) break
      end = b.x + b.w
      word += b.text
    }
    if (word.length >= 3 && word.length <= 20 && /[a-z]/.test(word)) {
      const state = word.match(/^(class|state|form|conformation)(\d{1,3})$/)
      out.push({ ...first, w: end - first.x, word: state ? state[1] + ' ' + state[2] : word, text: '' })
    }
  }
  return out
}
