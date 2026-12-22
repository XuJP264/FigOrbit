import { observations, storeImageRows } from '../src/paper-library.js'
// Only this extension tab can claim its one-time payload. Its sandbox has an
// opaque origin, so verify the exact WindowProxy before targeting it with '*'.
const frame = document.querySelector('iframe')
const statusLine = document.querySelector('#status')
const key = location.hash.slice(1)
const expired = () => {
  statusLine.textContent = '图像已过期或已经导入。请回到论文重新点选。'
  setTimeout(() => statusLine.remove(), 6500)
}

async function start() {
  try {
    const payload = await chrome.runtime.sendMessage({ type: 'claim', key })
    history.replaceState(null, '', location.pathname)
    if (payload?.type !== 'figorbit:import') return expired()
    if (payload.reuse && payload.lookup && payload.point && payload.doi) {
      const encoded = new TextEncoder().encode(
        JSON.stringify([payload.doi, payload.figure, payload.caption, payload.image])
      )
      const digest = await crypto.subtle.digest('SHA-256', encoded)
      const sha = Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, '0')).join('')
      payload.sha = sha
      payload.records = observations().filter((r) => r.sha === sha)
      window.addEventListener('message', (event) => {
        if (
          event.source !== frame.contentWindow ||
          event.origin !== 'null' ||
          event.data?.type !== 'figorbit:records'
        )
          return
        try {
          storeImageRows(sha, event.data.records)
        } catch {
          statusLine.textContent = '浏览器未允许保存本机记录。'
          document.body.append(statusLine)
        }
      })
    }
    frame.contentWindow.postMessage(payload, '*')
    statusLine.remove()
  } catch {
    expired()
  }
}

function ready(event) {
  if (
    event.source !== frame.contentWindow ||
    event.origin !== 'null' ||
    event.data?.type !== 'figorbit:ready'
  )
    return
  window.removeEventListener('message', ready)
  start()
}

window.addEventListener('message', ready)
frame.src = 'sandbox.html'
