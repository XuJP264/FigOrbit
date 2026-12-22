import { resolveWeb } from './paper-web.js'
import { webFigure } from './atlas.js'
import { withQuote } from './i18n.js'
import { selectionQueue } from './multiselect.js'
import { $, $$ } from './util.js'
import { isPdf, loadPdfJS, pdfOptions } from './pdf.js'
import { setupPaperReader } from './paper-reader.js'
import { locatePanels, panelAt } from './detect.js'
import { findIds, normalizeId } from './pdb.js'
import { deposits, rankWithEvidence } from './deposits.js'

export function setupImport(onMatch, practice, pause) {
  const dialog = $('#importer'),
    canvas = $('#preview'),
    input = $('#id'),
    pageBox = $('#pageBox')
  let pdf,
    file,
    viewport,
    items = [],
    allIds = [],
    evidence = [],
    region,
    origin,
    touched,
    busy = false
  let generation = 0,
    pageNo = 1,
    renderTask,
    panels = [],
    selectedPanel,
    clicked = false
  const msg = (text) => {
    $('#importMessage').textContent = text
    $('#importMessage').hidden = !text
  }
  const showEditor = (flag) => {
    dialog.classList.toggle('edit', flag)
    $('#editor').hidden = !flag
    $('#upload').hidden = flag
  }
  const queue = selectionQueue({
    getState: () => ({
      canvas,
      generation,
      page: pdf ? pageNo : null,
      region,
      name: file?.name,
      style: $('#kind').value,
      id: normalizeId(input.value)
    }),
    clear: (text) => {
      draw(null)
      msg(text)
      candidates()
    },
    refresh
  })
  let keepPins = false
  const open = () => {
    if (busy) return
    $('#manualPdf').checked = false
    showEditor(false)
    msg('')
    dialog.showModal()
  }
  $('#open').onclick = open
  const readPaper = setupPaperReader({
    pause,
    manual: (f, n) => {
      open()
      read(f, false, true, n)
    },
    available: () => !busy
  })
  $('#another').onclick = () => {
    showEditor(true)
    msg('')
    dialog.showModal()
  }
  $('#drop').onclick = $('#pickAgain').onclick = () => {
    keepPins = false
    $('#file').click()
  }
  $('#pickNext').onclick = () => {
    keepPins = true
    $('#file').click()
  }
  $('#practice').onclick = async () => {
    if (busy) return
    await read(await practice())
    input.value = '6G1K'
    touched = true
    refresh()
    msg('图 2b 的三个模型从左到右相差 90°、180°。还可以框选左下方的图 2c 测试示意图识别。')
  }
  $('#file').onchange = async (e) => {
    const f = e.target.files[0]
    e.target.value = ''
    if (f) await read(f, keepPins)
    keepPins = false
  }
  $('#drop').ondragover = (e) => {
    e.preventDefault()
    $('#drop').classList.add('over')
  }
  $('#drop').ondragleave = () => $('#drop').classList.remove('over')
  $('#drop').ondrop = (e) => {
    e.preventDefault()
    e.stopPropagation()
    $('#drop').classList.remove('over')
    if (e.dataTransfer.files.length) read(e.dataTransfer.files[0])
  }
  document.addEventListener('paste', (e) => {
    const f = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'))
    if (!f || $('#sheet').open || $('#paper').open || busy) return
    e.preventDefault()
    if (!dialog.open) open()
    read(f)
  })

  function refresh() {
    if (queue.id) input.value = queue.id
    const current = normalizeId(input.value)
    $$('#candidates button').forEach((b) => b.setAttribute('aria-pressed', b.textContent === current))
    const selected = evidence.findLast((e) => e.id === current)
    const detail = $('#record')
    detail.hidden = !selected
    if (selected) {
      detail.querySelector('strong').textContent = '存档线索 · PDF 第 ' + selected.page + ' 页'
      detail.querySelector('span').textContent = selected.snippet
    }
    $('#note').textContent = ['6IV9', '6E9F'].includes(current)
      ? '使用本地 ' + current + ' 与示例论文色标，请核对配色。'
      : '尝试按链取色，颜色证据不足的链保留默认色。'
    queue.update(busy, current)
  }
  input.oninput = () => {
    touched = !!input.value
    refresh()
  }

  function candidates() {
    const pageText = items.map((t) => t.str).join(' ')
    const selected =
      viewport && region
        ? items
            .filter((t) => {
              const [x, y, w, h] = region
              const [X, Y] = viewport.convertToViewportPoint(t.transform[4], t.transform[5])
              const cx = X + (t.width * viewport.scale) / 2,
                cy = Y - (t.height * viewport.scale) / 2
              const top = selectedPanel ? y - Math.min(h * 0.28, w * 0.23) : y
              return cx >= x && cy >= top && cx < x + w && cy < y + h
            })
            .map((t) => t.str)
            .join(' ')
        : ''
    const local = findIds(selected, true)
    const inCaption = findIds($('#caption').value, true)
    // A unique explicit alternative is worth surfacing, while references
    // elsewhere in the PDF should not overrule a local selection.
    queue.evidence(local.length ? local : inCaption)
    const { choices, suggested } = rankWithEvidence({
      evidence,
      selected: local,
      caption: inCaption,
      page: findIds(pageText),
      document: allIds
    })
    if (!touched) input.value = suggested
    $('#candidates').replaceChildren()
    for (const { id, source } of choices) {
      const b = document.createElement('button')
      b.textContent = id
      const record = evidence.findLast((e) => e.id === id)
      if (record) {
        b.classList.add('deposited')
        withQuote(b, 'PDF 第 ' + record.page + ' 页 · ', record.snippet, 'title')
        b.setAttribute('aria-label', id + '，存档线索，第 ' + record.page + ' 页')
      } else b.title = source + '提及'
      b.onclick = () => {
        touched = true
        input.value = id
        refresh()
      }
      $('#candidates').append(b)
    }
    $('#candidateText').textContent = choices.length
      ? (evidence.length
          ? '带圆点的编号有存档线索，点开可核对原文。'
          : '按选区、图注、本页和全文排序。') +
        (suggested ? '首选来自' + choices[0].source + '，请核对。' : '有多个候选，请点选。')
      : '未找到编号，可手动输入。'
    refresh()
  }
  $('#caption').oninput = candidates

  function detect() {
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    queue.mark()
    panels = locatePanels(ctx.getImageData(0, 0, canvas.width, canvas.height))
    $('#proposals').replaceChildren()
    for (const panel of panels) {
      const [l, t, w, h] = panel.rect
      const item = document.createElement('button')
      item.type = 'button'
      item.ariaLabel = '选择子图 ' + (panels.indexOf(panel) + 1)
      item.onclick = (e) => {
        if (e.detail === 0) choose(panel)
      }
      Object.assign(item.style, {
        left: (100 * l) / canvas.width + '%',
        top: (100 * t) / canvas.height + '%',
        width: (100 * w) / canvas.width + '%',
        height: (100 * h) / canvas.height + '%'
      })
      $('#proposals').append(item)
    }
  }
  function choose(panel) {
    if (!panel) {
      draw(null)
      msg('未定位到独立子图。请按住并拖动，框选一个完整视图。')
    } else {
      draw(panel.rect)
      selectedPanel = panel
      $('#kind').value = panel.density > 0.39 ? 'surface' : 'cartoon'
      msg('已按彩色区域选取子图。可重新拖动框选或更改显示方式。')
    }
    queue.check()
    candidates()
  }
  function draw(rect) {
    queue.reset()
    selectedPanel = null
    region = rect
    $('#rect').hidden = !rect
    if (!rect) return
    const [x, y, w, h] = rect
    Object.assign($('#rect').style, {
      left: (x / canvas.width) * 100 + '%',
      top: (y / canvas.height) * 100 + '%',
      width: (w / canvas.width) * 100 + '%',
      height: (h / canvas.height) * 100 + '%'
    })
  }
  function pixel(e) {
    const b = canvas.getBoundingClientRect()
    return [
      Math.round(canvas.width * Math.max(0, Math.min(1, (e.clientX - b.x) / b.width))),
      Math.round(canvas.height * Math.max(0, Math.min(1, (e.clientY - b.y) / b.height)))
    ]
  }
  pageBox.onpointerdown = (e) => {
    if (busy || e.button !== 0) return
    pageBox.setPointerCapture(e.pointerId)
    origin = pixel(e)
    clicked = true
    draw(null)
  }
  pageBox.onpointermove = (e) => {
    if (!origin) return
    const [x, y] = pixel(e),
      [u, v] = origin
    if (Math.abs(x - u) + Math.abs(y - v) > 18) clicked = false
    draw([Math.min(x, u), Math.min(y, v), Math.abs(x - u), Math.abs(y - v)])
  }
  pageBox.onpointerup = (e) => {
    if (!origin) return
    pageBox.onpointermove(e)
    const click = clicked && panelAt(panels, ...origin)
    origin = null
    if (clicked) {
      choose(click)
      return
    }
    if (region[2] < 32 || region[3] < 32) {
      draw(null)
      msg('请拖动框选一个完整的分子视图。')
    } else msg('')
    queue.check()
    candidates()
  }
  pageBox.onpointercancel = () => {
    origin = null
    draw(null)
    refresh()
  }
  $('#entire').onclick = () => {
    draw([0, 0, canvas.width, canvas.height])
    queue.check()
    candidates()
  }
  $('#prev').onclick = () => render(pageNo - 1)
  $('#next').onclick = () => render(pageNo + 1)
  $('#page').onchange = () => render(Math.trunc(+$('#page').value))
  function lock(value) {
    busy = value
    for (const b of $$('#editor button, #editor input, #editor select, #editor textarea'))
      b.disabled = value
    $('#prev').disabled = value || pageNo <= 1
    $('#next').disabled = value || !pdf || pageNo >= pdf.numPages
    refresh()
  }
  async function render(n) {
    if (!pdf || busy) return
    const key = generation
    lock(true)
    try {
      pageNo = Math.max(1, Math.min(n, pdf.numPages))
      touched = false
      draw(null)
      msg('点选彩色子图，或拖动框选。请核对结构编号。')
      $('#page').value = pageNo
      const page = await pdf.getPage(pageNo)
      if (key !== generation) return
      const base = page.getViewport({ scale: 1 })
      viewport = page.getViewport({ scale: Math.min(3, 2400 / Math.max(base.width, base.height)) })
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const text = await page.getTextContent()
      items = text.items.filter((t) => t.str?.trim())
      renderTask = page.render({
        canvasContext: canvas.getContext('2d', { willReadFrequently: true }),
        viewport
      })
      await renderTask.promise
      detect()
      candidates()
    } catch (e) {
      msg('此页无法读取。可以改用截图。')
    } finally {
      lock(false)
    }
  }
  async function scan(doc, key) {
    const ids = new Set(),
      records = []
    for (let i = 1; i <= doc.numPages; i++) {
      if (generation !== key) return
      try {
        const page = await doc.getPage(i)
        const text = (await page.getTextContent()).items.map((t) => t.str).join(' ')
        for (const id of findIds(text)) ids.add(id)
        records.push(...deposits(text, i))
      } catch {
        /* Some scanned pages lack a usable text layer. */
      }
    }
    if (generation === key) {
      allIds = [...ids]
      evidence = records
      candidates()
    }
  }
  async function read(f, keep = false, manual = false, startPage = 1) {
    if (busy) return
    if (isPdf(f) && !manual && !keep && !$('#manualPdf').checked) {
      readPaper(f)
      return
    }
    if (f.size > 64 * 1024 * 1024) {
      msg('文件超过 64 MB，请改用截图。')
      return
    }
    if (!keep) queue.clearAll()
    const key = ++generation
    lock(true)
    try {
      renderTask?.cancel()
      if (pdf) await pdf.destroy()
      pdf = null
      viewport = null
      items = []
      allIds = []
      evidence = []
      file = f
      input.value = ''
      touched = false
      $('#caption').value = ''
      $('#kind').value = 'cartoon'
      draw(null)
      msg('正在本机读取…')
      const isPDF = isPdf(f)
      for (const sel of ['#page', '#prev', '#next', '#total']) $(sel).hidden = !isPDF
      if (isPDF) {
        const lib = await loadPdfJS()
        pdf = await lib.getDocument(pdfOptions(new Uint8Array(await f.arrayBuffer()))).promise
        $('#page').max = pdf.numPages
        $('#total').textContent = '/ ' + pdf.numPages
        lock(false)
        showEditor(true)
        await render(startPage)
        scan(pdf, key)
      } else {
        if (!/^image\/(png|jpeg|webp)$/.test(f.type)) throw new Error('请使用 PDF、PNG、JPG 或 WebP。')
        const bitmap = await createImageBitmap(f)
        const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height))
        canvas.width = Math.round(bitmap.width * scale)
        canvas.height = Math.round(bitmap.height * scale)
        canvas
          .getContext('2d', { willReadFrequently: true })
          .drawImage(bitmap, 0, 0, canvas.width, canvas.height)
        bitmap.close()
        showEditor(true)
        msg('')
        detect()
        if (panels.length > 1) msg('检测到多个彩色区域。请选择一个或重新框选。')
        else {
          draw([0, 0, canvas.width, canvas.height])
          if (panels[0]) $('#kind').value = panels[0].density > 0.39 ? 'surface' : 'cartoon'
        }
        queue.check()
        candidates()
      }
    } catch (e) {
      console.warn(e)
      showEditor(false)
      msg('无法读取此文件，请尝试未加密的 PDF 或 PNG、JPG、WebP 截图。')
    } finally {
      lock(false)
    }
  }

  $('#apply').onclick = async () => {
    const id = normalizeId(input.value)
    if (busy || !id || !region || !queue.canMatch()) return
    lock(true)
    msg('正在载入 ' + id + ' 并搜索匹配视角…')
    try {
      await onMatch(queue.payload)
      dialog.close()
    } catch (e) {
      msg(e.name === 'TypeError' ? '无法获取结构，请检查网络与编号。' : e.message)
    } finally {
      lock(false)
    }
  }

  if (window.parent !== window) {
    // MV3 sends a single local image. Never fetch a URL supplied by a page.
    async function receive(event) {
      if (
        event.source !== window.parent ||
        !/^chrome-extension:\/\/[a-p]{32}$/.test(event.origin) ||
        event.data?.type !== 'figorbit:import'
      )
        return
      window.removeEventListener('message', receive)
      open()
      const { image, caption, name } = event.data
      try {
        if (typeof image !== 'string' || image.length > 89_478_488) throw Error()
        const prefix = /^data:(image\/(?:png|jpeg|webp));base64,/.exec(image)
        if (!prefix) throw Error()
        const bytes = Uint8Array.from(atob(image.slice(prefix[0].length)), (c) => c.charCodeAt(0))
        const label = typeof name === 'string' ? name.replace(/[\x00-\x1f]/g, ' ').slice(0, 160) : ''
        const upload = new File([bytes], (label || '网页选图').replace(/\.pdf$/i, ''), {
          type: prefix[1]
        })
        await read(upload)
        if (file === upload && !$('#editor').hidden) {
          const web =
            (event.data.reuse && webFigure(canvas, event.data)) ||
            (await resolveWeb(canvas, panels, event.data, event.origin))
          if (file !== upload || !dialog.open) return
          if (web) {
            const copy = document.createElement('canvas')
            copy.width = canvas.width
            copy.height = canvas.height
            copy.getContext('2d').drawImage(canvas, 0, 0)
            web.canvas = copy
            await readPaper(upload, web)
            return
          }
          $('#caption').value = typeof caption === 'string' ? caption.slice(0, 4096) : ''
          candidates()
          if (region && !$('#apply').disabled) msg('已导入网页选图。请核对编号和选区后开始匹配。')
        }
      } catch {
        msg('无法载入网页选图。请重新选取或粘贴截图。')
      }
    }
    window.addEventListener('message', receive)
    window.parent.postMessage({ type: 'figorbit:ready' }, '*')
  }
  return readPaper
}
