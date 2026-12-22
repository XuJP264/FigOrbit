import { observations, clearLibrary } from '../src/paper-library.js'
const $ = (id) => document.getElementById(id)
function refresh() {
  const n = observations().length
  $('count').textContent = String(n)
  $('clear').disabled = $('download').disabled = !n
}
$('clear').onclick = () => {
  if (confirm('Clear the extension index on this device? 确认清空插件本机索引？')) {
    clearLibrary()
    refresh()
  }
}
$('download').onclick = () => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(observations(), null, 2)], { type: 'application/json' })
  )
  a.download = 'FigOrbit-extension-index.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
addEventListener('storage', refresh)
refresh()
