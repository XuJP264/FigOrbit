// Propose colorful panels on a white page. Coarse occupancy keeps thin
// ribbons connected, while small text, bullets and most page furniture drop out.
// A proposal is an editable crop, never evidence of a particular PDB identity.
export function locatePanels({ data, width, height }) {
  const tile = Math.max(3, Math.ceil(Math.min(width, height) / 210))
  const cols = Math.ceil(width / tile),
    rows = Math.ceil(height / tile)
  const grid = new Uint16Array(cols * rows)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4,
        r = data[p],
        g = data[p + 1],
        b = data[p + 2]
      if (data[p + 3] > 100 && Math.max(r, g, b) - Math.min(r, g, b) > 34)
        grid[Math.floor(y / tile) * cols + Math.floor(x / tile)]++
    }
  const panels = [],
    threshold = Math.ceil(tile * tile * 0.055)
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] < threshold) continue
    const queue = [i]
    let l = cols,
      r = 0,
      t = rows,
      b = 0,
      n = 0
    while (queue.length) {
      const j = queue.pop()
      if (grid[j] < threshold) continue
      const x = j % cols,
        y = Math.floor(j / cols)
      l = Math.min(l, x)
      r = Math.max(r, x)
      t = Math.min(t, y)
      b = Math.max(b, y)
      n += grid[j]
      grid[j] = 0
      for (let yy = Math.max(0, y - 1); yy <= Math.min(rows - 1, y + 1); yy++)
        for (let xx = Math.max(0, x - 1); xx <= Math.min(cols - 1, x + 1); xx++)
          if (grid[yy * cols + xx] >= threshold) queue.push(yy * cols + xx)
    }
    const w = (r - l + 1) * tile,
      h = (b - t + 1) * tile
    if (w < 12 * tile || h < 12 * tile || n < width * height * 0.0011 || Math.max(w / h, h / w) > 3.3)
      continue
    const left = Math.max(0, (l - 2) * tile),
      top = Math.max(0, (t - 2) * tile)
    panels.push({
      rect: [left, top, Math.min(width, (r + 3) * tile) - left, Math.min(height, (b + 3) * tile) - top],
      density: n / (w * h)
    })
  }
  return panels.sort((a, b) => a.rect[1] - b.rect[1] || a.rect[0] - b.rect[0])
}

// A small strip above the shape can contain a panel-specific accession line.
// Do not include it for scoring or merge it with other columns.
export function panelAt(panels, x, y) {
  return panels.find(({ rect: [l, t, w, h] }) => x >= l && x <= l + w && y >= t && y <= t + h)
}
