// Conservative evidence for a structure deposited by the authors. A paper may
// contain several deposits. This rule never assigns one to a specific panel.
import { normalizeId, rankIds } from './pdb.js'
export function deposits(text, page) {
  const s = text.normalize('NFKC').replace(/\s+/g, ' ').trim()
  const found = new Map()
  for (const hit of s.matchAll(/\b(?:pdb_[\da-z]{8}|[1-9][a-z\d]{3})\b/gi)) {
    const token = hit[0],
      i = hit.index
    if (!/[a-z]/i.test(token) || /^\d(?:min|sec|hrs|dpi|kda|rna|dna)$/i.test(token)) continue
    const before = s.slice(Math.max(0, i - 250), i)
    if (/\b(?:EMD|EMDB|EMPIAR)\s*[-−]?\s*$/i.test(before)) continue
    const sentence = before.split(/[.!?]\s+(?=[A-Z])/).at(-1)
    const link = /(?:rcsb\.org\/\s*structure\/|doi\.org\/10\.2210\/pdb)\s*$/i.test(before)
    const data =
      /\b(?:deposited|submitted|available (?:at|from|in|under)|accession (?:numbers?|codes?) are|models? at the PDB)\b/i.test(
        sentence
      )
    const context =
      /\b(?:Protein Data Bank|PDB|atomic (?:models?|coordinates?))\b/i.test(sentence) ||
      (/\baccession (?:numbers?|codes?) are/i.test(sentence) &&
        /\b(?:PDB|Protein Data Bank)\b/i.test(before))
    const list =
      /(?:accession (?:numbers?|codes?|no\.?)|PDB(?:[- ]?ID)?|Protein Data Bank)[^.;]{0,110}$/i.test(
        sentence
      )
    if (!link && !(data && context && list)) continue
    const id = normalizeId(token)
    if (!found.has(id) || link) {
      const start = Math.max(0, i - 85),
        end = Math.min(s.length, i + token.length + 42)
      found.set(id, {
        id,
        page,
        snippet: (start ? '…' : '') + s.slice(start, end) + (end < s.length ? '…' : '')
      })
    }
  }
  return [...found.values()]
}

export function rankWithEvidence({ evidence = [], document = [], ...local }) {
  const tagged = new Set(evidence.map((e) => e.id))
  const ranked = rankIds({ ...local, document: [...tagged, ...document] })
  for (const item of ranked.choices)
    if (item.source === '全文' && tagged.has(item.id)) item.source = '存档线索'
  // A unique code at page level can be a reference, even if the paper itself
  // deposits a different model. Only the user's selection/caption resolves that.
  if (ranked.choices[0]?.source === '本页' && tagged.size && !tagged.has(ranked.suggested))
    ranked.suggested = ''
  return ranked
}
