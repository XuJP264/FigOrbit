import { catalog, canonicalDOI } from './atlas.js'
import { $ } from './util.js'
export function setupAtlas() {
  const dialog = $('#atlas'),
    query = $('#atlasQuery'),
    list = $('#atlasList'),
    count = $('#atlasCount')
  const c = catalog.counts
  $('#atlasStats').textContent =
    c.papers + ' 篇论文 · ' + c.views + ' 个视图 · ' + c.pdb + ' PDB · ' + c.predicted + ' AlphaFold'
  $('#atlasTotal').textContent = c.papers
  function tag(name, text) {
    const el = document.createElement(name)
    el.textContent = text
    return el
  }
  function link(text, url) {
    const a = tag('a', text)
    a.href = url
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    a.translate = false
    return a
  }
  function display() {
    const s = canonicalDOI(query.value) || query.value.trim().toLowerCase()
    list.replaceChildren()
    let n = 0
    for (const r of catalog.papers) {
      const paper = [r.title, r.doi, r.pmcid].join(' ').toLowerCase().includes(s)
      const hits = paper
        ? r.views
        : r.views.filter((v) => v.ids.some((id) => id.toLowerCase().includes(s)))
      if (!hits.length) continue
      n++
      const card = document.createElement('article')
      const heading = link(r.title, 'https://doi.org/' + r.doi)
      const sub = tag('small', r.doi)
      sub.translate = false
      card.append(heading, sub)
      const group = document.createElement('div')
      for (const v of hits) {
        const item = tag('span', 'p. ' + v.page + ' · Fig. ' + v.figure + '  ')
        item.translate = false
        for (const [i, id] of v.ids.entries()) {
          if (i) item.append(' + ')
          const a = link(
            id,
            id.startsWith('AF-')
              ? 'https://alphafold.ebi.ac.uk/entry/' + id.slice(3, -3)
              : 'https://www.rcsb.org/structure/' + id
          )
          item.append(a)
        }
        group.append(item)
      }
      card.append(group)
      list.append(card)
    }
    count.textContent = n + ' / ' + c.papers
    list.scrollTop = 0
    if (!n) list.append(tag('p', '索引暂无记录。仍可打开 PDF 自动查找。'))
  }
  query.oninput = display
  $('#atlasClose').onclick = () => dialog.close()
  $('#atlasOpen').onclick = () => {
    dialog.showModal()
    display()
    query.focus()
  }
  $('#atlasUpload').onclick = () => {
    dialog.close()
    $('#readPaper').click()
  }
  if (location.hash === '#atlas') $('#atlasOpen').click()
}
