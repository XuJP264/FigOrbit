import { candidateIds } from './paper-rank.js'
import { normalizeId } from './pdb.js'
import { predicted } from './alphafold.js'

// A position in a caption belongs to one subcaption, not the entire page.
// Every code, including extended IDs, must already occur in the document's
// validated candidate list. Never turn a free-form caption into a URL.
const protein =
  /\b(?:structures?|ribbons?|cartoon|representation|domains?|protein|tetramer|dimers?|monomer|complex|fold|backbone|surface|crystals?|model|molecular|ligand|conformation)\b|结构|复合物|蛋白/i
const other =
  /\b(?:schematic|diagram of the experimental|sequence alignment|western blot|histogram|dose.response|phylogenetic tree)\b|示意图|序列比对/i
const unsafe =
  /\b(?:overlay|overlaid|superimpos\w*|superpos\w*|homology model|template|docking model|simulation|predicted model|AlphaFold\w*|starting model|composite model)\b|叠合|预测结构|模板/i
const direction =
  /\b(left|right|middle|cent(?:er|re)|top|bottom|upper|lower)\b(?![- ]handed)|([左中右上下])(?=[图侧边部，、：；)：）]|$)/gi
const code = /\b(?:pdb_[a-z\d]{8}|[1-9][a-z\d]{3})\b/gi
const unique = (items) => [...new Set(items)]
const inText = (s, ids) =>
  unique((s.match(code) || []).map(normalizeId).filter((id) => ids.includes(id)))
function directions(s) {
  return [...s.matchAll(direction)].map((hit) => ({
    at: hit.index,
    side:
      {
        center: 'middle',
        centre: 'middle',
        upper: 'top',
        lower: 'bottom',
        左: 'left',
        中: 'middle',
        右: 'right',
        上: 'top',
        下: 'bottom'
      }[hit[0].toLowerCase()] || hit[0].toLowerCase()
  }))
}

export function positionedIds(text, allowed) {
  const ids = inText(text, allowed)
  if (ids.length < 2 || ids.length > 3 || unsafe.test(text)) return
  const pairs = new Map()
  function pair(s) {
    const hits = inText(s, ids),
      marks = directions(s)
    if (hits.length === 1 && marks.length === 1) {
      const key = marks[0].side
      pairs.set(key, pairs.has(key) && pairs.get(key) !== hits[0] ? null : hits[0])
    }
  }
  // "X (PDB entry 1ABC; left; green), Y (PDB entry 2DEF; right; blue)"
  for (const m of text.matchAll(/[（(]([^()（）]{1,150})[）)]/g)) pair(m[1])
  // "PDB 2DEF (right) and PDB 1ABC (left)"
  if (!pairs.size)
    for (const m of text.matchAll(
      /\b(?:pdb_[a-z\d]{8}|[1-9][a-z\d]{3})\b\s*[（(][^()（）]{1,35}[）)]/gi
    ))
      pair(m[0])
  const marks = directions(text)
  if (!pairs.size && marks.length === ids.length) {
    for (const [i, mark] of marks.entries()) pair(text.slice(mark.at, marks[i + 1]?.at))
  }
  for (const axis of [0, 1]) {
    const order = axis ? ['top', 'bottom'] : ['left', 'right']
    if (ids.length === 3) order.splice(1, 0, 'middle')
    const sorted = order.map((d) => pairs.get(d))
    if (pairs.size === order.length && sorted.every(Boolean) && unique(sorted).length === ids.length)
      return { axis, ids: sorted }
    const forward = axis ? /(?:from )?top to bottom|从上到下/i : /(?:from )?left to right|从左到右/i
    if (!pairs.size && forward.test(text) && !/right to left|bottom to top/i.test(text))
      return { axis, ids }
  }
}

// Require a complete aligned row or column. Missing neighbors, duplicated
// boxes and intersecting insets must not silently shift the remaining IDs.
function neighbors(panel, group, axis, count) {
  const cross = 1 - axis
  const center = (p, k) => p.rect[k] + p.rect[k + 2] * 0.5
  const aligned = group
    .filter((p) => {
      const size = p.rect[cross + 2],
        base = panel.rect[cross + 2]
      return (
        Math.min(size, base) >= 0.57 * Math.max(size, base) &&
        Math.abs(center(p, cross) - center(panel, cross)) < 0.31 * Math.max(size, base)
      )
    })
    .sort((a, b) => center(a, axis) - center(b, axis))
  if (aligned.length !== count) return
  for (let i = 1; i < aligned.length; i++) {
    const a = aligned[i - 1].rect,
      b = aligned[i].rect
    const gap = b[axis] - a[axis] - a[axis + 2]
    if (
      gap < -0.19 * Math.min(a[axis + 2], b[axis + 2]) ||
      gap > 1.5 * Math.max(a[axis + 2], b[axis + 2])
    )
      return
  }
  return aligned
}

function subparts(m) {
  // Parenthesized panel letters can start with a lowercase description.
  const text = m.fullCaption || ''
  const marks = [...text.matchAll(/(?:^|\s)\(([a-z])\)\s+(?=\S)/gi)]
  const parts = []
  for (const [i, mark] of marks.entries()) {
    const label = mark[1].toLowerCase()
    if (label !== String.fromCharCode(97 + parts.length)) continue
    parts.push({ label, text: text.slice(mark.index + mark[0].length, marks[i + 1]?.index).trim() })
  }
  return parts.length >= 2 ? parts : (m.sections || []).filter((s) => s.label && !s.end)
}
const signature = (s) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '').replace(/[⋅·•]/g, '•')
function depositLabel(c) {
  const snippet = c.snippet || ''
  const exact = snippet.match(new RegExp('\\b' + c.id + '\\s*\\(([^()]{2,38})\\)', 'i'))
  if (exact) return exact[1]
  if (c.source === '首页 PDB 记录') {
    const item = snippet.split(/[;；]/).find((s) => s.toUpperCase().includes(c.id))
    return item?.replace(/^PDB reference · /, '').split(new RegExp('\\b' + c.id, 'i'))[0] || ''
  }
  return ''
}

// Resolve a caption through explicit construct names in the deposition list.
// Match a complete named variant, not isolated elements like "Mn" or "WT".
function variant(text, m) {
  const scope = signature(text)
  const hits = m.choices
    .filter((c) => m.deposits.includes(c.id))
    .filter((c) => {
      const name = signature(depositLabel(c))
      const labels =
        name.match(
          /(?:wt|[a-z]\d+[a-z])•[a-z]{1,6}\d*[+-]?|(?:type|form|class)(?:iv|iii|ii|i|[1-9]\d*)/g
        ) || []
      return labels.some((label) => {
        if (/^(?:type|class|form)/.test(label))
          return new RegExp('\\b' + label.replace(/^(type|class|form)/, '$1\\s*') + '\\b', 'i').test(
            text
          )
        return scope.includes(label)
      })
    })
  return hits.length === 1 ? hits[0] : null
}

function scoped(panel, group) {
  const m = panel.match,
    parts = subparts(m)
  if (m.part && !m.mark) return { text: m.part, label: m.figure, exact: true }
  if (
    parts.length >= 2 &&
    parts.length <= 4 &&
    parts.every((s, i) => s.label.toLowerCase() === String.fromCharCode(97 + i))
  ) {
    let row = neighbors(panel, group, 0, parts.length)
    if (
      !row &&
      group.length === parts.length &&
      group.every((q) => Math.abs(q.rect[1] - panel.rect[1]) < 0.16 * panel.rect[3])
    ) {
      const ordered = [...group].sort((a, b) => a.rect[0] - b.rect[0])
      if (
        ordered.every(
          (q, i) => i === 0 || ordered[i - 1].rect[0] + 0.85 * ordered[i - 1].rect[2] <= q.rect[0]
        )
      )
        row = ordered
    }
    if (!row && parts.length === 4 && group.length === 4) {
      const byY = [...group].sort((a, b) => a.rect[1] - b.rect[1])
      const top = neighbors(byY[0], group, 0, 2),
        bottom = neighbors(byY[3], group, 0, 2)
      if (
        top &&
        bottom &&
        unique([...top, ...bottom]).length === 4 &&
        top.every((q, i) => Math.abs(q.rect[0] - bottom[i].rect[0]) < q.rect[2] * 0.3)
      )
        row = [...top, ...bottom]
    }
    // Reading order on its own is a hypothesis, never proof of identity.
    const part = row && parts[row.indexOf(panel)]
    if (part)
      return {
        text: part.text,
        label: m.figure.replace(/[a-z]$/i, '') + part.label.toLowerCase(),
        exact: false
      }
  }
  return {
    text: m.mark ? m.fullCaption : m.caption || '',
    label: m.figure,
    exact: !m.mark && !m.multiple
  }
}

function propose(p, c, source, scope, link = false) {
  if (!c || !c.id) return
  const hint = { ...c, source, caption: scope.text, figure: scope.label }
  if (link) {
    p.id = p.match.id = c.id
    Object.assign(p.match, {
      source,
      snippet: c.snippet,
      page: c.page,
      reason: '',
      figure: scope.label,
      caption: scope.text
    })
  } else p.suggestion = hint
}

// Called once, after all rectangles for this page are known. Suggestions
// are separate from accepted links and from manual edits.
export function planPage(panels) {
  for (const p of panels) {
    const m = p.match
    if (p.id || p.manual || p.corrected || (m.direct && !m.captionIds?.length)) continue
    const group = panels.filter((q) => !q.manual && q.match.fullCaption === m.fullCaption)
    const scope = scoped(p, group)
    const full = m.fullCaption || m.caption || ''
    const options = m.choices || []
    const find = (id) => options.find((c) => c.id === id)
    const captionIds = m.captionIds || []
    const deposits = m.deposits || []
    if (/图内编号冲突|构象或配体冲突|模板与最终模型不同|未查到完整|图像证据不足/.test(m.reason)) continue
    if (!m.choices?.length && m.predictions?.length) {
      const items = m.predictions.filter((c) => predicted(c.id))
      if (items.length && /AlphaFold|predict|结构预测/i.test(full) && !other.test(scope.text)) {
        const named = items.filter((c) => scope.text.toUpperCase().includes(c.id.slice(3, -3)))
        if (named.length === 1 || items.length === 1)
          propose(p, named[0] || items[0], '图注预测参考', scope)
      }
      continue
    }
    if (!options.length || /AlphaFold|homology model|预测结构/i.test(full)) continue
    const directional = []
    for (const part of m.sections?.length ? m.sections : [{ text: full }]) {
      const placement = positionedIds(part.text, captionIds)
      if (placement) directional.push({ part, placement })
    }
    if (directional.length === 1 && !m.part && !m.blocked && protein.test(full)) {
      const { part, placement } = directional[0]
      const line = neighbors(p, group, placement.axis, placement.ids.length)
      if (line && line.every((q, i) => !q.id || q.id === placement.ids[i])) {
        const id = placement.ids[line.indexOf(p)]
        propose(
          p,
          find(id),
          '图注方位与排版',
          { text: part.text, label: m.figure + (part.label || '').toLowerCase() },
          true
        )
        continue
      }
    }
    if (m.part && !unsafe.test(m.part)) {
      const placement = positionedIds(m.part, captionIds)
      const line =
        placement &&
        neighbors(
          p,
          group.filter((q) => q.match.figure === m.figure),
          placement.axis,
          placement.ids.length
        )
      if (line && line.every((q, i) => !q.id || q.id === placement.ids[i])) {
        propose(p, find(placement.ids[line.indexOf(p)]), '图注方位与排版', scope, true)
        continue
      }
    }
    if (m.direct) continue
    if ((!m.part || m.mark) && scope.text === full && !m.blocked && captionIds.length === 1) {
      const parts = subparts(m)
      const structural = parts.filter((q) =>
        /\b(?:ribbon|cartoon|crystal structure of|molecular surface|3D representation)\b|晶体结构|三维结构/i.test(
          q.text
        )
      )
      const part = structural[0]
      if (
        structural.length === 1 &&
        !unsafe.test(part.text) &&
        !other.test(part.text) &&
        inText(part.text, captionIds).length === 1 &&
        !/compared to|based on|reference model/i.test(part.text)
      ) {
        const figure = m.figure.replace(/[a-z]$/i, '') + part.label.toLowerCase()
        propose(p, find(captionIds[0]), '子图图注编号', { text: part.text, label: figure })
        continue
      }
    }
    if (
      deposits.length > 1 &&
      deposits.length <= 5 &&
      !m.blocked &&
      /density (?:map )?and (?:atomic )?model/i.test(full) &&
      /\d\.\d{1,3}\s*Å/.test(full)
    ) {
      p.compareIds = deposits
      continue
    }
    if (!full || unsafe.test(scope.text) || other.test(scope.text) || !protein.test(full)) continue
    const codes = inText(scope.text, captionIds)
    if (
      codes.length === 1 &&
      (!m.multiple || scope.text !== full) &&
      !/previously|reference model|compared to|based on/i.test(scope.text)
    ) {
      propose(p, find(codes[0]), '子图图注编号', scope, scope.exact && !m.blocked)
      continue
    }
    if (!codes.length && deposits.length > 1) {
      const hit = variant(scope.text, m)
      if (hit) {
        propose(p, hit, '图注与存档名称', scope, scope.exact && !m.blocked)
        continue
      }
      const names = options.filter(
        (c) =>
          deposits.includes(c.id) &&
          depositLabel(c)
            .split(/[\s,;]+/)
            .some((t) => t.length >= 5 && /[_\d]/.test(t) && scope.text.includes(t))
      )
      if (names.length === 1 && !/derivative|mutant|variant|complex with|comparison/i.test(scope.text)) {
        propose(p, names[0], '图注与蛋白名称', scope)
        continue
      }
    }
    if (
      !codes.length &&
      deposits.length === 1 &&
      (!captionIds.length || scope.text !== full) &&
      !/comparison|template|homolog|previously|unrelated/i.test(scope.text)
    ) {
      propose(p, find(deposits[0]), '图注与论文存档', scope)
      continue
    }
    if (m.blocked) continue
    const scopeIds = codes.length
      ? codes
      : candidateIds(m).filter((id) => deposits.includes(id) || captionIds.includes(id))
    // A comparison figure may name a protein whose PDB ID only appears in
    // the body (e.g. "ABC12 (PDB entry ...)"). Include that specific ID.
    if (!codes.length && /compar|versus|比较/i.test(scope.text)) {
      for (const c of options) {
        const found = c.snippet?.match(
          /\b([a-z][\w-]{2,})\s*\(\s*PDB\s*(?:entry|id|code)?\s*[:.]?\s*([1-9][a-z0-9]{3})\b/i
        )
        if (
          found &&
          normalizeId(found[2]) === c.id &&
          /\d/.test(found[1]) &&
          scope.text.toLowerCase().includes(found[1].toLowerCase())
        )
          scopeIds.push(c.id)
      }
    }
    const pool = unique(scopeIds)
    if (pool.length > 1 && pool.length <= 5) p.compareIds = pool
  }
}

// A caption about several subunits can also mention a single monomer in
// another panel. Leave mixed descriptions at the full coordinate view.
export function singleUnitCaption(evidence) {
  const text = evidence?.caption || ''
  if (
    /(?:monomers|subunits|chains\b|dimer|trimer|tetramer|pentamer|hexamer|oligomer|multimer|assembly|interface|complex|channel|superpos|overlay|chain\s+[A-Z]\b|聚体|复合物|界面|叠合|多条链|多个单体|通道)/i.test(
      text
    )
  )
    return false
  if (/\b(?:monomer|monomeric|single[- ]chain)\b|单体|单链/i.test(text)) return true
  return evidence?.source === '图注方位与排版' && /\bdomains?\b|结构域/i.test(text)
}
