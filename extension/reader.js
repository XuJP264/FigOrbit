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
