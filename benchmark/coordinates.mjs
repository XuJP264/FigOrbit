// NGL's Blob streamer expects FileReader. Use precisely the same first-model
// loader as the interactive application, with a local copy of the RCSB response.
globalThis.NGL = (await import('../node_modules/ngl/dist/ngl.js')).default
globalThis.FileReader = class {
  async readAsArrayBuffer(b) {
    this.result = await b.arrayBuffer()
    this.onload({ target: this })
  }
  async readAsText(b) {
    this.result = await b.text()
    this.onload({ target: this })
  }
}
globalThis.assets = { matcher: '' }
const { loadStructure } = await import('../src/structure.js')
export async function loadModel(p, raw) {
  const previous = globalThis.fetch
  globalThis.fetch = async (url) => {
    if (url !== 'https://files.rcsb.org/download/' + p.pdb + '.cif')
      throw Error('Unexpected resource ' + url)
    return new Response(raw)
  }
  try {
    return await loadStructure(p.pdb)
  } finally {
    globalThis.fetch = previous
  }
}
