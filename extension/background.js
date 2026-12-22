// No persistent grants, capture cache, content script or page network requests.
const reader = chrome.runtime.getURL('reader.html')
const waiting = new Map()

chrome.action.onClicked.addListener(async (tab) => {
  const tabId = tab.id
  try {
    if (!/^https?:\/\//.test(tab.url)) throw Error()
    await chrome.scripting.executeScript({ target: { tabId }, files: ['select.js'] })
    await chrome.action.setBadgeText({ tabId, text: '' })
    await chrome.action.setTitle({ tabId, title: chrome.runtime.getManifest().action.default_title })
  } catch {
    await chrome.action.setBadgeText({ tabId, text: '!' })
    await chrome.action.setTitle({
      tabId,
      title: '无法在此页选图，请打开论文 HTML 网页，或在 FigOrbit 导入 PDF。'
    })
  }
})

async function requireActive(sender) {
  const [active] = await chrome.tabs.query({ active: true, windowId: sender.tab.windowId })
  if (active?.id !== sender.tab.id || active.url !== sender.url)
    throw Error('标签页已变更，请回到原页重试。')
}

async function visibleCrop({ x, y, w, h, width, height }, sender) {
  if (
    ![x, y, w, h, width, height].every(Number.isFinite) ||
    x < 0 ||
    y < 0 ||
    w < 16 ||
    h < 16 ||
    x + w > width ||
    y + h > height
  )
    throw Error('请在可见区域内重新框选。')
  const png = await chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: 'png' })
  await requireActive(sender)
  const image = await createImageBitmap(await (await fetch(png)).blob())
  try {
    // Zoom level and OS display scaling can both affect screenshot dimensions.
    const sx = image.width / width,
      sy = image.height / height
    const scale = Math.min(1, 2400 / Math.max(w * sx, h * sy))
    const out = new OffscreenCanvas(
      Math.max(1, Math.round(w * sx * scale)),
      Math.max(1, Math.round(h * sy * scale))
    )
    out.getContext('2d').drawImage(image, x * sx, y * sy, w * sx, h * sy, 0, 0, out.width, out.height)
    const file = await out.convertToBlob()
    const bytes = new Uint8Array(await file.arrayBuffer())
    let raw = ''
    for (let i = 0; i < bytes.length; i += 16384)
      raw += String.fromCharCode(...bytes.subarray(i, i + 16384))
    return 'data:image/png;base64,' + btoa(raw)
  } finally {
    image.close()
  }
}

async function openSelection(message, sender) {
  if (sender.frameId !== 0 || !sender.tab || !/^https?:\/\//.test(sender.url)) throw Error()
  await requireActive(sender)
  const image = message.image || (await visibleCrop(message.area, sender))
  if (!image.startsWith('data:image/png;base64,') || image.length > 36 * 1024 * 1024)
    throw Error('图像过大，请框选单幅结构图。')
  const page = new URL(sender.url)
  const payload = {
    type: 'figorbit:import',
    lookup: message.lookup === true,
    reuse: message.reuse === true,
    image,
    doi: typeof message.doi === 'string' ? message.doi.slice(0, 220) : '',
    figure: typeof message.figure === 'string' ? message.figure.slice(0, 18) : '',
    point:
      Array.isArray(message.point) &&
      message.point.length === 2 &&
      message.point.every((x) => Number.isFinite(x) && x >= 0 && x <= 1)
        ? message.point
        : null,
    caption: message.caption.slice(0, 6000),
    name: message.name.slice(0, 140) + '.png',
    source: page.origin + page.pathname
  }
  await requireActive(sender)
  const key = crypto.randomUUID()
  const creating = chrome.tabs.create({ url: reader + '#' + key, windowId: sender.tab.windowId })
  waiting.set(key, { payload, creating })
  setTimeout(() => waiting.delete(key), 30000)
  await creating
  return { ok: true }
}

async function claim(key, sender) {
  const item = waiting.get(key)
  if (
    !item ||
    sender.frameId !== 0 ||
    sender.url.split('#')[0] !== reader ||
    (await item.creating).id !== sender.tab?.id ||
    !waiting.delete(key)
  )
    return null
  return item.payload
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return
  if (msg.type === 'claim') claim(msg.key, sender).then(reply, () => reply(null))
  else if (msg.type === 'selection')
    openSelection(msg, sender).then(reply, (e) =>
      reply({
        error: e.message?.includes('请') ? e.message : '无法读取图片，请稍候，或尝试手动框选。'
      })
    )
  else return
  return true
})
