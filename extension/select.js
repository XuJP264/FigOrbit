// Runs in Chrome's isolated world, only after a click on the extension icon.
;(() => {
  if (globalThis.figOrbitExit) return globalThis.figOrbitExit()
  const host = document.createElement('div')
  host.style.cssText =
    'all:initial!important; display:block!important; position:fixed!important; inset:0!important; z-index:2147483647!important; pointer-events:none!important'
  const root = host.attachShadow({ mode: 'open' })
  const controller = new AbortController()
  const { signal } = controller
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(`
  *{box-sizing:border-box;font:500 14px/1.4 system-ui,sans-serif}
  [hidden]{display:none!important}
  strong{font-size:16px;font-weight:750;color:#503cde}
  aside,#view{position:fixed;display:flex;align-items:center;gap:12px;background:white;color:#2b2743;box-shadow:0 5px 26px #1b103433,0 0 0 1px #1b10341a;border-radius:13px;padding:9px 10px 9px 15px;pointer-events:auto}
  aside{top:16px;right:16px;max-width:calc(100% - 32px);flex-wrap:wrap}
  button,#view{border:none;border-radius:9px;background:#eeeaff;color:#4331be;font-weight:650;cursor:pointer;padding:8px 13px}
  button:last-child{background:#f3f4f9;color:#49465c}
  #view{background:#5742df;color:white}
  button:hover,#view:hover{filter:brightness(.93)}
  #shade{position:fixed;inset:0;cursor:crosshair;overflow:hidden;touch-action:none;pointer-events:auto;background:#5142df12}
  #shade::before{content:'按住并拖动框选结构图 · Esc 退出';position:absolute;top:12px;left:50%;transform:translateX(-50%);background:#302550;color:white;padding:7px 12px;border-radius:10px}
  #shade div{position:absolute;outline:2px solid #5b49f5;box-shadow:0 0 0 200vmax #14102a70;pointer-events:none}
`)
  root.adoptedStyleSheets = [sheet]
  const make = (tag, parent, text) => {
    const node = document.createElement(tag)
    if (text) node.textContent = text
    parent.append(node)
    return node
  }
  const shade = make('div', root)
  shade.id = 'shade'
  shade.hidden = true
  const rect = make('div', shade)
  const bar = make('aside', root)
  make('strong', bar, 'FigOrbit')
  const hint = make('span', bar, '悬停在论文图片上')
  hint.setAttribute('role', 'status')
  const opt = make('label', bar)
  const check = make('input', opt)
  check.type = 'checkbox'
  opt.append(' 用 DOI 查 RCSB')
  let lookup = false
  check.onchange = (e) => {
    if (e.isTrusted) lookup = check.checked
  }
  const stored = make('label', bar)
  const reuse = make('input', stored)
  reuse.type = 'checkbox'
  stored.append(' 使用图号索引和本机记录')
  const crop = make('button', bar, '框选区域')
  const close = make('button', bar, '关闭')
  const view = make('button', root, '在 3D 中查看')
  view.id = 'view'
  view.hidden = true
  document.documentElement.append(host)

  let target,
    origin,
    busy = false
  function exit() {
    controller.abort()
    host.remove()
    delete globalThis.figOrbitExit
  }
  globalThis.figOrbitExit = exit
  close.onclick = exit
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && e.isTrusted) {
        e.stopPropagation()
        exit()
      }
    },
    { capture: true, signal }
  )

  function hide() {
    view.hidden = true
    target = null
  }
  window.addEventListener('scroll', hide, { capture: true, signal })
  window.addEventListener('resize', hide, { signal })
  document.addEventListener(
    'pointermove',
    (e) => {
      if (busy || !shade.hidden || !e.isTrusted || e.target === host) return
      const img = e.composedPath().find((el) => el instanceof HTMLImageElement)
      if (!img || !img.complete || !img.naturalWidth) return hide()
      const box = img.getBoundingClientRect()
      if (box.width < 110 || box.height < 70) return hide()
      target = img
      view.hidden = false
      view.style.left = Math.max(4, Math.min(innerWidth, box.right) - view.offsetWidth - 10) + 'px'
      view.style.top = Math.max(4, Math.min(innerHeight, box.bottom) - view.offsetHeight - 10) + 'px'
    },
    { capture: true, signal }
  )

  function describe(el) {
    const figure = el?.closest('figure,[role="figure"],.fig,.figure,.c-article-section__figure')
    const caption = figure?.querySelector(
      'figcaption,.caption,.fig-caption,.figure__caption,.c-article-section__figure-caption'
    )
    const img = el instanceof HTMLImageElement ? el : figure?.querySelector('img')
    const doi =
      document.querySelector(
        'meta[name="citation_doi" i],meta[name="dc.identifier" i][content*="10."],meta[name="prism.doi" i]'
      )?.content ||
      document.querySelector('link[rel="canonical"]')?.href?.match(/10\.\d{4,9}\/[^?#]+/)?.[0] ||
      ''
    const title = figure?.querySelector('h2,h3,h4,strong,.label')?.innerText || ''
    const text = caption?.innerText || img?.alt || ''
    return {
      doi: doi.slice(0, 220),
      figure: (title.match(/^\s*(?:fig(?:ure)?\.?\s*|图\s*)\d{1,2}(?!\d)/i)?.[0] || '').trim(),
      name: (title || text || document.title || 'FigOrbit').trim().split('\n')[0].slice(0, 100),
      caption: (text.includes(title) ? text : title + ' ' + text)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 6000)
    }
  }

  function area(x, y, w, h) {
    return { x, y, w, h, width: innerWidth, height: innerHeight }
  }

  const paint = () =>
    new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  async function submit(content, el) {
    if (busy) return
    busy = true
    const data = { type: 'selection', lookup, reuse: reuse.checked, ...describe(el), ...content }
    host.style.setProperty('display', 'none', 'important')
    try {
      if (content.area) await paint()
      if (signal.aborted) return
      const reply = await chrome.runtime.sendMessage(data)
      if (!reply?.ok) throw Error(reply?.error)
      exit()
    } catch (e) {
      hide()
      busy = false
      host.style.setProperty('display', 'block', 'important')
      hint.textContent = e.message?.includes('请') ? e.message : '读取失败，请刷新页面后重试。'
    }
  }

  // While the picker is active, a direct click identifies the chosen
  // subpanel. The floating button keeps the whole-figure workflow.
  document.addEventListener(
    'click',
    (e) => {
      if (
        !e.isTrusted ||
        busy ||
        !shade.hidden ||
        !target ||
        e.target !== target ||
        e.button ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.altKey
      )
        return
      const b = target.getBoundingClientRect()
      e.preventDefault()
      e.stopPropagation()
      capture(e, [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height])
    },
    { capture: true, signal }
  )
  view.onclick = (e) => capture(e, null)
  function capture(e, point) {
    if (!e.isTrusted || !target || !target.isConnected) return
    // Prefer the decoded original. Cross-origin images may taint the canvas.
    const img = target
    try {
      const scale = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.naturalWidth * scale)
      canvas.height = Math.round(img.naturalHeight * scale)
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
      submit({ image: canvas.toDataURL(), point }, img)
    } catch {
      const b = img.getBoundingClientRect()
      if (b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight) {
        hint.textContent = '请将整图滚动至可见区域，或手动框选。'
        return
      }
      submit({ area: area(b.x, b.y, b.width, b.height), point }, img)
    }
  }

  crop.onclick = (e) => {
    if (!e.isTrusted) return
    hide()
    bar.hidden = true
    shade.hidden = false
    rect.hidden = true
  }
  const point = (e) => [
    Math.min(innerWidth, Math.max(0, e.clientX)),
    Math.min(innerHeight, Math.max(0, e.clientY))
  ]
  function draw(e) {
    const [x, y] = point(e)
    const selection = area(
      Math.min(x, origin[0]),
      Math.min(y, origin[1]),
      Math.abs(x - origin[0]),
      Math.abs(y - origin[1])
    )
    const { x: left, y: top, w, h } = selection
    Object.assign(rect.style, { left: left + 'px', top: top + 'px', width: w + 'px', height: h + 'px' })
    return selection
  }
  shade.onpointerdown = (e) => {
    if (!e.isTrusted || e.button !== 0 || !e.isPrimary) return
    origin = point(e)
    shade.setPointerCapture(e.pointerId)
    draw(e)
    rect.hidden = false
  }
  shade.onpointermove = (e) => {
    if (origin && e.isTrusted && e.isPrimary) draw(e)
  }
  shade.onpointerup = (e) => {
    if (!origin || !e.isTrusted || !e.isPrimary) return
    const a = draw(e)
    origin = null
    shade.hidden = true
    bar.hidden = false
    if (a.w < 16 || a.h < 16) {
      hint.textContent = '区域太小，请重新框选。'
      return
    }
    const el = document.elementsFromPoint(a.x + a.w / 2, a.y + a.h / 2).find((node) => node !== host)
    submit({ area: a }, el)
  }
})()
