// Geometry is in upright PDF.js raster pixels. A caption section may cover
// multiple views, so do not assign successive letters to successive boxes.
export const tidy = (s) =>
  (s || '')
    .normalize('NFKC')
    .replace(/[\u00ad\u200b]/g, '')
    .replace(/[‐‑‒–—−]/g, '-')
    .replace(/([a-z])-\s+([a-z])/g, '$1$2')
    .replace(/\s+/g, ' ')
    .replace(/\(\s*([a-z])\s*\)/gi, '($1)')
    .trim()

// Extract candidate caption starts in PDF content order, which keeps the two
// copies of a printed and an invisible OCR layer apart on many publisher PDFs.
const head = /^(?:fig(?:ure)?\.?|图)\s*(\d{1,3})\s*(?:[.:|]\s*|(?=\s[A-Z]))/i
export function streamCaptions(page) {
  const items = page.items,
    out = []
  for (let i = 0; i < items.length; i++) {
    const start = items[i]
    if (!/^\s*(?:fig\.?|figure|图)(?:\s|\d|$)/i.test(start.text)) continue
    const first = tidy(
      items
        .slice(i, i + 5)
        .map((t) => t.text)
        .join(' ')
    )
    const id = first.match(head)?.[1]
    if (!id || /^(?:fig(?:ure)?\.?)\s*\d+[a-z]/i.test(first)) continue
    const prev = items[i - 1]
    if (
      prev &&
      Math.abs(prev.y - start.y) < start.h * 0.45 &&
      prev.x < start.x &&
      start.x - prev.x - prev.w < start.h * 0.9
    )
      continue
    let text = start.text,
      right = start.x + start.w,
      last = start
    for (let j = i + 1; j < items.length && j < i + 300 && text.length < 3500; j++) {
      const t = items[j]
      if (t.y < last.y - start.h * 1.5 || t.y - last.y > start.h * 2.25) break
      if (t.y - last.y > start.h * 0.58 && (t.x < start.x - start.h * 1.8 || t.h > start.h * 1.27)) break
      if (
        j > i + 2 &&
        /^(?:fig(?:ure)?\.?\s*\d+\s*[.:|]|References\b|Acknowledg|Table \d+\b)/i.test(t.text)
      )
        break
      text += ' ' + t.text
      right = Math.max(t.x + t.w, right)
      last = t
    }
    text = tidy(text)
    if (text.length < 26 || right - start.x < page.width * 0.1) continue
    out.push({ id, x: start.x, y: start.y, right, bottom: last.y + last.h, text })
  }
  return out
}
function captionFor(p, list) {
  const m = p.match,
    [x, y, w, h] = p.rect
  const id = m.figure?.match(/^\d+/)?.[0]
  const full = tidy(m.fullCaption || m.caption)
  const options = []
  for (const c of list) {
    if (id && c.id !== id) continue
    const side = c.x >= x + w * 0.87 && c.x - x - w < p.rec.width * 0.4 && c.bottom > y && c.y < y + h
    const below =
      c.y >= y + h * 0.74 &&
      c.y - y - h < p.rec.height * 0.62 &&
      x + w * 0.5 >= c.x - w * 0.3 &&
      x + w * 0.5 < c.right + w * 0.25
    if (!below && !side) continue
    options.push({
      c,
      cost: side ? Math.abs(c.x - x - w) + Math.abs(y - c.y) * 0.2 : Math.abs(c.y - y - h)
    })
  }
  options.sort((a, b) => a.cost - b.cost)
  const found = options[0]?.c
  if (!found) return { id, text: full }
  const duplicated =
    /(fig(?:ure)?\.?\s*\d+\s*[.:|])\s*\1/i.test(full) || /(.{26,}?)\s*\1/i.test(full.slice(0, 420))
  return {
    id: found.id,
    text: !full || duplicated || found.text.length > full.length * 1.15 ? found.text : full
  }
}
const abc = 'abcdefghijklmnop'
export function splitLegend(text) {
  const clean = tidy(text)
    .replace(head, '')
    .replace(/^\s*[.:|]\s*/, '')
  // Prefer explicit, ordered markers over isolated chain names and
  // back-references such as "the same as (a)". Expand ranges only in-order.
  const matches = [
    ...clean.matchAll(
      /(?:^|\s)(\([a-p](?:\s*[-,]\s*[a-p])?\)|[a-p](?:\s*(?:,|-|and)\s*[a-p]){0,4}[,:.)]?)(?=\s+\S)/gi
    )
  ]
  const spans = []
  let next = 0
  for (const m of matches) {
    const marker = m[1]
    const first = marker.replace('(', '')[0].toLowerCase()
    if (first !== abc[next]) continue
    const before = clean.slice(0, m.index).trim()
    const atBoundary = !before || /[.;:|]$/.test(before)
    const body = clean.slice(m.index + m[0].length).trimStart()
    if (!atBoundary && !/^\(|[,:)]$/.test(marker)) continue
    if (!atBoundary && /(?:as|in|from|see|of|with|and|panel|shown)\s*$/i.test(before)) continue
    if (marker.length === 1 && /[A-Z]/.test(marker) && /^[a-z]/.test(body)) continue
    if (!next && /^a$/i.test(marker) && /^[a-z]/.test(body) && !atBoundary) continue
    const chars = marker.toLowerCase().replace(/and/g, '').match(/[a-p]/g)
    if (marker.includes('-') && chars.length === 2 && abc.indexOf(chars[1]) > next)
      chars.splice(0, 2, ...abc.slice(next, abc.indexOf(chars[1]) + 1))
    const labels = []
    for (const ch of chars) {
      if (ch !== abc[next]) break
      labels.push(ch)
      next++
    }
    spans.push({ at: m.index, begin: m.index + m[0].length, labels })
  }
  const sections = new Map()
  if (next >= 2)
    for (const [i, s] of spans.entries()) {
      const part = clean.slice(s.begin, spans[i + 1]?.at).trim()
      for (const label of s.labels) sections.set(label, part)
    }
  return {
    heading: sections.size ? clean.slice(0, spans[0].at).trim() : clean.split(/\.\s/)[0],
    sections,
    full: clean
  }
}
function rows(boxes) {
  const out = []
  for (const b of boxes.slice().sort((a, b) => a.rect[1] - b.rect[1])) {
    const [, y, , h] = b.rect
    const row = out.find((r) => Math.abs(y + h * 0.38 - r.y) < Math.min(h, r.h) * 0.39)
    if (row) row.members.push(b)
    else out.push({ y: y + h * 0.38, h, members: [b] })
  }
  return out.map((r) => r.members.sort((a, b) => a.rect[0] - b.rect[0]))
}
function anchor(row, labels, allowed) {
  const picks = []
  for (const p of row) {
    const [x, y, w, h] = p.rect
    for (const l of labels) {
      if (!allowed.has(l.text) || l.h < 9) continue
      const dx = l.x - x,
        dy = l.y - y
      const top = dy >= -Math.min(h * 0.38, 100) && dy < h * 0.22 && dx <= w * 0.19 && dx >= -w * 0.36
      const under = l.bracket && Math.abs(dx - w / 2) < w * 0.3 && Math.abs(dy - h) < h * 0.3
      if (!top && !under) continue
      picks.push({ p, l, dist: under ? Math.hypot(dx - w / 2, dy - h) : Math.hypot(dx, dy) })
    }
  }
  const taken = new Set(),
    assigned = new Map()
  for (const { p, l } of picks.sort((a, b) => a.dist - b.dist)) {
    if (taken.has(l.text) || assigned.has(p)) continue
    taken.add(l.text)
    assigned.set(p, l.text)
  }
  return assigned
}
export function panelScopes(rec) {
  const captions = streamCaptions(rec)
  const groups = new Map(),
    result = new Map()
  for (const p of rec.panels) {
    const { id, text } = captionFor(p, captions)
    if (!id || !text) continue
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id).push({ p, text })
  }
  for (const [id, group] of groups) {
    const parsed = group
      .map(({ text }) => splitLegend(text))
      .sort((a, b) => b.sections.size - a.sections.size || b.full.length - a.full.length)
    const best = parsed[0]
    const labels = [
      ...(rec.labels || []),
      ...rec.items
        .filter((i) => /^[a-p]$/i.test(i.text))
        .map((i) => ({ ...i, text: i.text.toLowerCase() }))
    ]
    const lines = rows(group.map((g) => g.p))
    const grid = lines.map((row) => anchor(row, labels, best.sections))
    for (const [i, row] of lines.entries()) {
      const current = grid[i]
      let last
      for (const p of row) {
        const m = p.match
        const prior = m.mark?.toLowerCase()
        let mark = current.get(p)
        let how = 'glyph'
        if (!mark && last && best.sections.has(last) && row.length >= 2) {
          const prev = row[row.indexOf(p) - 1].rect
          const sameRow = p.rect[0] - prev[0] - prev[2] < Math.max(p.rect[2], prev[2]) * 0.85
          const follow = abc[abc.indexOf(last) + 1]
          if (
            sameRow &&
            (!best.sections.has(prior) ||
              prior === last ||
              best.sections.get(prior) === best.sections.get(last))
          ) {
            mark =
              best.sections.get(last) === best.sections.get(follow) &&
              row.length >= 4 &&
              row.indexOf(p) >= row.length / 2
                ? follow
                : last
            how = 'row'
          }
        }
        if (!mark && best.sections.has(prior)) {
          mark = prior
          how = 'letter'
        }
        if (
          !mark &&
          current.size === 0 &&
          lines.length === best.sections.size &&
          lines.length >= 2 &&
          grid.some((r, j) => [...r.values()].includes(abc[j]))
        ) {
          mark = abc[i]
          how = 'row'
        }
        if (!mark && current.size === 0 && row.length > 1) {
          const neighbors = [
            ...new Set(row.map((q) => q.match.mark?.toLowerCase()).filter((k) => best.sections.has(k)))
          ]
          if (
            neighbors.length === 1 &&
            /left|right|views|orientation/i.test(best.sections.get(neighbors[0]))
          ) {
            mark = neighbors[0]
            how = 'row'
          }
        }
        if (!mark && i > 0 && !current.size && row.length >= 2 && i === lines.length - 1) {
          const used = new Set(
            [...result]
              .filter(([q]) => group.some((g) => g.p === q) && !row.includes(q))
              .map(([, v]) => v.mark)
          )
          const missing = [...best.sections.keys()].filter((k) => !used.has(k))
          if (
            used.size >= 1 &&
            missing.length === 1 &&
            missing[0] === [...best.sections.keys()].at(-1) &&
            /left|right|orientations|two views/i.test(best.sections.get(missing[0]))
          ) {
            mark = missing[0]
            how = 'row'
          }
        }
        last = mark
        const specific = mark && best.sections.get(mark)
        const part = specific || (!best.sections.size ? m.part : '') || ''
        result.set(p, {
          ...best,
          figure: id + (mark || (!best.sections.size && prior) || ''),
          mark,
          part,
          how: mark ? how : 'figure'
        })
      }
    }
  }
  return result
}
