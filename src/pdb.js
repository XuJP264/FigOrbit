// Evidence is kept separate from an ID's validity. A syntactically plausible
// code still needs user confirmation and the structure file must exist.
export function normalizeId(text) {
  const id = text
    .trim()
    .toUpperCase()
    .replace(/^PDB_0000(?=[1-9][A-Z0-9]{3}$)/, '')
  if (/^[1-9][A-Z0-9]{3}$/.test(id)) return id
  return /^PDB_[A-Z0-9]{8}$/.test(id) ? id.toLowerCase() : ''
}

export function findIds(text, local = false) {
  const s = text.normalize('NFKC').replace(/\s+/g, ' ').trim()
  const out = new Set()
  for (const hit of s.matchAll(/\b(?:pdb_[\da-z]{8}|[1-9][\da-z]{3})\b/gi)) {
    const raw = hit[0],
      id = normalizeId(raw)
    const before = s.slice(Math.max(0, hit.index - 105), hit.index)
    const context =
      /(?:\bPDB(?:[ -]?(?:ID|code|entry|accession)s?)?|\bProtein Data Bank|\baccession (?:codes?|numbers?)|PDB\s*编号)(?:\s|[.,:;()\/=-]|and\b|or\b|[1-9][a-z0-9]{3})*$/i.test(
        before
      )
    const specific =
      local &&
      (/\d[A-Z]/.test(raw) || /[A-Z]\d/.test(raw)) &&
      !/^\d(?:min|sec|hrs|dpi|kda|rna|dna)$/i.test(raw)
    if (id && (context || specific || /^pdb_/i.test(raw) || (local && s === raw))) out.add(id)
  }
  return [...out]
}

export function rankIds({ selected = [], caption = [], page = [], document = [] }) {
  const sources = [selected, caption, page, document]
  const tiers = ['选区', '图注', '本页', '全文']
  const choices = []
  sources.forEach((ids, tier) => {
    for (const id of ids)
      if (!choices.some((c) => c.id === id)) choices.push({ id, source: tiers[tier] })
  })
  const first = sources.find((arr) => arr.length)
  return { choices, suggested: first?.length === 1 ? first[0] : '' }
}
