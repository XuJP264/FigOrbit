// Build a regular PDF locally from the decoded example images. Its only inputs
// to the reader are printed pixels and selectable text, like any dropped file.
function jpeg(image, x, y, w, h) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(image, x, y, w, h, 0, 0, w, h)
  const encoded = canvas.toDataURL('image/jpeg', 0.95).split(',')[1]
  return Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
}

export function paperSample(fig1, fig7) {
  // A small PDF 1.4 writer. Content operators are ASCII and the image streams
  // are binary, so all offsets are byte offsets, including the xref itself.
  const encoder = new TextEncoder()
  const chunks = [],
    offsets = [0]
  let size = 0
  function append(value) {
    const bytes = typeof value === 'string' ? encoder.encode(value) : value
    chunks.push(bytes)
    size += bytes.length
  }
  function object(body, data) {
    const id = offsets.push(size) - 1
    append(id + ' 0 obj\n<< ' + body)
    if (data) {
      append(' /Length ' + data.length + ' >>\nstream\n')
      append(data)
      append('\nendstream\n')
    } else append(' >>\n')
    append('endobj\n')
    return id + ' 0 R'
  }
  append('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n')
  object('/Type /Catalog /Pages 2 0 R')
  // Reserve object 2 for the page tree until the two page IDs are known.
  offsets.push(0)
  const fonts = ['Helvetica', 'Helvetica-Bold']
    .map(
      (font, i) =>
        '/F' +
        i +
        ' ' +
        object('/Type /Font /Subtype /Type1 /Encoding /WinAnsiEncoding /BaseFont /' + font)
    )
    .join(' ')
  const pages = []
  const ink = '0.09 0.13 0.21',
    violet = '0.31 0.23 0.81',
    slate = '0.29 0.33 0.43'
  const width = 612,
    height = 642
  for (const n of [1, 2]) {
    const images = [],
      ops = []
    function text(x, y, copy, font = 0, pt = 11, color = ink) {
      const value = copy.replace(/[()\\]/g, '\\$&').replaceAll('•', '\\225')
      ops.push(
        'BT ' +
          color +
          ' rg /F' +
          font +
          ' ' +
          pt +
          ' Tf ' +
          x +
          ' ' +
          (height - y) +
          ' Td (' +
          value +
          ') Tj ET'
      )
    }
    function rule(y) {
      ops.push('0.82 0.83 0.90 RG 0.7 w 40 ' + (height - y) + ' m 572 ' + (height - y) + ' l S')
    }
    function image(img, box, x, y, w) {
      const [, , sw, sh] = box
      const ref = object(
        '/Type /XObject /Subtype /Image /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Width ' +
          sw +
          ' /Height ' +
          sh,
        jpeg(img, ...box)
      )
      const name = '/Im' + images.length
      images.push(name + ' ' + ref)
      const h = (w * sh) / sw
      ops.push('q ' + w + ' 0 0 ' + h + ' ' + x + ' ' + (height - y - h) + ' cm ' + name + ' Do Q')
    }
    text(40, 37, 'FigOrbit  •  Reading sample', 1, 11, violet)
    text(456, 37, 'ADAPTED FIGURES     0' + n + ' / 02', 1, 8, slate)
    rule(51)
    if (n === 1) {
      text(40, 89, 'Reading a Cas13d structure', 1, 23)
      text(
        40,
        116,
        'The same protein can look quite different when we rotate it or change how we draw it.'
      )
      text(40, 133, 'Here, the domain colors help us follow each part of the protein across four views.')
      image(fig1, [0, 0, 2023, 840], 40, 166, 532)
      rule(409)
      text(40, 433, 'Fig. 1. Two views of the UrCas13d binary complex.', 1, 12)
      text(
        40,
        451,
        'The domain map (a) and RNA diagram (b) provide a key to the colors below them.',
        0,
        11,
        slate
      )
      text(
        40,
        468,
        'The cylinders in panel c trace the helices. Panel d shows molecular surfaces in the same two orientations.',
        0,
        11,
        slate
      )
      text(40, 513, 'TRY IT', 1, 9, violet)
      text(
        40,
        534,
        'Select a highlighted view and drag to rotate it. Then return to the printed orientation.'
      )
      text(40, 551, 'The structure identifier for this complex appears in the caption on the next page.')
    } else {
      text(40, 89, 'Two Cas13d complexes', 1, 23)
      text(40, 116, 'The drawings below show related proteins. Each structure has its own entry in the')
      text(40, 133, 'Protein Data Bank (PDB). The labels in the figure caption identify the two models.')
      text(40, 185, 'b', 1, 14, violet)
      text(60, 185, 'UrCas13d', 1, 12)
      text(318, 185, 'e', 1, 14, violet)
      text(338, 185, 'EsCas13d', 1, 12)
      image(fig7, [625, 95, 602, 490], 40, 188, 250)
      image(fig7, [635, 690, 638, 429], 318, 204, 254)
      rule(409)
      text(40, 433, 'Fig. 7. Cas13d complexes with RNA.', 1, 11)
      text(
        40,
        450,
        'b UrCas13d binary complex (PDB ID: 6IV9). The guide RNA is shown in magenta.',
        0,
        11
      )
      text(
        40,
        467,
        'e EsCas13d ternary complex (PDB ID: 6E9F). The second RNA strand is shown in red.',
        0,
        11
      )
      text(40, 513, 'COMPARE THE VIEWS', 1, 9, violet)
      text(40, 534, 'Open each view and rotate it to follow the RNA through the protein.')
      text(40, 551, 'Compare the left model with the first view on the previous page.')
    }
    rule(583)
    text(
      40,
      602,
      'Adapted from Zhang et al., Nature Communications 10, 2544 (2019). Cropped figures and new captions.',
      0,
      9,
      slate
    )
    text(
      40,
      617,
      'doi.org/10.1038/s41467-019-10507-3     •     CC BY 4.0     •     creativecommons.org/licenses/by/4.0/',
      0,
      9,
      slate
    )
    const stream = object('', encoder.encode(ops.join('\n')))
    pages.push(
      object(
        '/Type /Page /Parent 2 0 R /MediaBox [0 0 ' +
          width +
          ' ' +
          height +
          '] /Resources << /Font << ' +
          fonts +
          ' >> /XObject << ' +
          images.join(' ') +
          ' >> >> /Contents ' +
          stream
      )
    )
  }
  offsets[2] = size
  append('2 0 obj\n<< /Type /Pages /Count 2 /Kids [' + pages.join(' ') + '] >>\nendobj\n')
  const start = size
  append('xref\n0 ' + offsets.length + '\n0000000000 65535 f \n')
  for (const n of offsets.slice(1)) append(String(n).padStart(10, '0') + ' 00000 n \n')
  append('trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + start + '\n%%EOF\n')
  return new File(chunks, 'Cas13d · FigOrbit 示例.pdf', { type: 'application/pdf' })
}
