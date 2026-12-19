// Zhang et al., Nat Commun 10, 2544 (2019). Coordinates in the publisher's
// original Figure 1 (2023 x 1276) and Figure 7 (1808 x 2035). Each ROI is [left, top, width, height] in px.
export const panels = [
  { figure: '1c', view: '正面', rect: [0, 358, 529, 477], style: 'cylinder' },
  { figure: '1c', view: '侧面', rect: [600, 381, 425, 449], style: 'cylinder' },
  { figure: '1d', view: '正面', rect: [1050, 356, 505, 474], style: 'surface' },
  { figure: '1d', view: '侧面', rect: [1611, 380, 412, 450], style: 'surface' },
  { figure: '7b', view: '6IV9', rect: [625, 0, 602, 585], style: 'cylinder' },
  { figure: '7e', view: '6E9F', rect: [635, 600, 638, 519], style: 'cylinder' }
].map((panel) => ({ ...panel, pageKey: panel.figure[0], id: panel.figure === '7e' ? '6E9F' : '6IV9' }))

// Fig. 1a, interpreted as end-inclusive boundaries in author numbering.
// Only built residues are displayed. HEPN-1 spans two noncontiguous ranges.
export const domains = [
  { name: 'NTD', color: '#18d9db', hue: 180, ranges: [[1, 145]] },
  {
    name: 'HEPN-1',
    color: '#137fe9',
    hue: 210,
    ranges: [
      [146, 330],
      [491, 576]
    ]
  },
  { name: 'Helical-1', color: '#eee432', hue: 60, ranges: [[331, 490]] },
  { name: 'Helical-2', color: '#6ad369', hue: 120, ranges: [[577, 710]] },
  { name: 'HEPN-2', color: '#aaa6e4', hue: 240, ranges: [[711, 922]] },
  { name: 'crRNA', color: '#e41aba', hue: 300, chain: 'B' }
]

// Boundary labels for EsCas13d are from Zhang et al., Cell (2018) Fig. 1A.
// The displayed hues are those of the 2019 comparison panel 7e.
const esRanges = [
  [[1, 150]],
  [
    [151, 344],
    [496, 577]
  ],
  [[345, 495]],
  [[578, 727]],
  [[728, 954]]
]
const esDomains = domains.map((d, i) => ({ ...d, ranges: esRanges[i] }))
esDomains.push({ name: 'target RNA', color: '#ec3839', hue: 0, chain: 'C' })

export const cases = {
  '6IV9': { title: 'UrCas13d–crRNA 复合物', domains, legend: 'Zhang et al. (2019) 图 1a', first: 49 },
  '6E9F': {
    title: 'EsCas13d–crRNA–靶 RNA 复合物',
    domains: esDomains,
    legend: 'Zhang et al. (2018) 图 1A',
    first: 58
  }
}

export function domainIndex(chain, number, id = '6IV9') {
  return cases[id].domains.findIndex((d) =>
    d.chain ? d.chain === chain : chain === 'A' && d.ranges.some(([a, b]) => number >= a && number <= b)
  )
}

export const palette = [
  '#6579dd',
  '#dd739e',
  '#1cb4a4',
  '#f0ad4e',
  '#a78ae1',
  '#56b1df',
  '#c0ce52',
  '#f07350'
]
