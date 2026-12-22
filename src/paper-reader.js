import { withQuote } from './i18n.js'
import { $, $$, toast, download } from './util.js'
import { isPdf } from './pdf.js'
import { exportViews } from './paper-infer.js'
import { localAI } from './paper-ai.js'
import { forgetPanel } from './paper-library.js'
import { PaperDocument } from './paper-document.js'
import { predicted, originLabel, lookupGene, metadata } from './alphafold.js'
import { comparePanels } from './paper-compare.js'
import { paperDock } from './paper-dock.js'
import { paperSelection } from './paper-select.js'

const phone = matchMedia('(max-width: 820px)')
function element(type, cls = '', text = '') {
  const el = document.createElement(type)
  el.className = cls
  el.textContent = text
  return el
}

export function setupPaperReader({ pause, manual, available }) {
  $('#primaryMode').hidden = window.parent !== window
  const paperEntries = $('#primaryInfo')
  function primaryStatus(record) {
    paperEntries.hidden = !record
    paperEntries.replaceChildren()
    if (!record) return
    const message = {
      found: 'RCSB · 本文关联的实验结构',
      none: 'RCSB 未找到关联记录',
      unknown: '未读到唯一的论文 DOI',
      unavailable: 'RCSB 暂不可用，已使用本机识别',
      many: '关联结构过多，已使用本机识别'
    }
    paperEntries.textContent = message[record.state]
    if (record.doi) {
      const line = element('div', '')
      const doi = element('a', '', record.doi)
      doi.href = 'https://doi.org/' + record.doi
      doi.target = '_blank'
      doi.rel = 'noopener noreferrer'
      doi.translate = false
      line.append(doi)
      paperEntries.append(line)
    }
    for (const id of record.ids) {
      const link = element('a', '', id)
      link.href = 'https://www.rcsb.org/structure/' + id
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      link.translate = false
      link.dataset.entry = id
      paperEntries.append(link)
    }
  }
  $('#aiMode').hidden = !localAI()
  const reader = $('#paper'),
    scroll = $('#paperScroll'),
    stack = $('#paperPages'),
    status = $('#paperStatus'),
    number = $('#paperNumber'),
    progress = $('#paperProgress'),
    list = $('#paperList'),
    hint = $('#paperHint'),
    filters = $('#paperFilters'),
    filePicker = $('#paperFile'),
    empty = $('#paperEmpty'),
    compare = $('#paperCompare'),
    comparison = $('#paperCompareInfo'),
    drop = $('#paperDrop')
  let doc,
    file,
    panels = [],
    page = 1,
    zoom = 1,
    autoJump = true,
    filter = 'all'
  const dock = paperDock({
    getDocument: () => doc,
    changed: (p) => {
      if (p.local || p.saved) forgetPanel(doc.sha, p)
      p.local = p.saved = false
      p.corrected = true
      label(p)
      filter = 'all'
      stats()
    },
    remove: (p) => {
      p.row.remove()
      p.button.remove()
      p.rec.panels = p.rec.panels.filter((other) => other !== p)
      panels = panels.filter((other) => other !== p)
      stats()
    }
  })
  const marking = paperSelection(
    (n, r) => {
      const rec = doc.pages[n - 1]
      const rect = r.map((v, i) => Math.floor(v * (i % 2 ? rec.height : rec.width)))
      filter = 'all'
      const added = doc.select(rec, rect)
      if (added) dock.open(added)
    },
    () => {
      autoJump = false
      dock.close()
      if (phone.matches) rail(false)
    }
  )

  function rail(value) {
    reader.classList.toggle('with-rail', value)
    $('#paperMenu').setAttribute('aria-expanded', String(value))
  }
  $('#paperMenu').onclick = () => rail(!reader.classList.contains('with-rail'))
  phone.addEventListener('change', () => rail(!phone.matches))
  function inputPage(n) {
    page = n
    if (document.activeElement !== number) number.value = page
    $('#paperPrev').disabled = page <= 1
    $('#paperNext').disabled = page >= (doc?.pages.length || 0)
  }
  function jump(n) {
    if (!doc?.pages.length) return
    autoJump = false
    const i = Math.max(1, Math.min(Math.trunc(n) || 1, doc.pages.length))
    const target = doc.pages[i - 1]
    target.node.scrollIntoView({ block: 'start', inline: 'nearest' })
    number.value = i
    inputPage(i)
  }
  $('#paperPrev').onclick = () => jump(page - 1)
  $('#paperNext').onclick = () => jump(page + 1)
  number.onchange = () => jump(+number.value)
  number.onkeydown = (e) => {
    if (e.key === 'Enter') number.blur()
  }
  function setZoom(value) {
    const rec = doc?.pages[page - 1]
    const top = rec && (scroll.scrollTop - rec.node.offsetTop) / rec.node.offsetHeight
    zoom = Math.min(2.5, Math.max(0.6, Math.round(value * 10) / 10))
    stack.style.setProperty('--zoom', zoom)
    $('#paperFit').textContent = Math.round(100 * zoom) + '%'
    $('#paperMinus').disabled = zoom <= 0.6
    $('#paperPlus').disabled = zoom >= 2.5
    if (rec) scroll.scrollTop = rec.node.offsetTop + top * rec.node.offsetHeight
    scroll.scrollLeft = (scroll.scrollWidth - scroll.clientWidth) / 2
  }
  $('#paperMinus').onclick = () => setZoom(zoom - 0.2)
  $('#paperPlus').onclick = () => setZoom(zoom + 0.2)
  $('#paperFit').onclick = () => setZoom(1)
  for (const name of ['pointerdown', 'wheel', 'touchstart', 'keydown'])
    scroll.addEventListener(
      name,
      () => {
        autoJump = false
      },
      { passive: true }
    )
  let scrollFrame
  scroll.onscroll = () => {
    if (scrollFrame) return
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = null
      if (!doc?.pages.length) return
      const y = scroll.scrollTop + scroll.clientHeight * 0.35
      let low = 0,
        high = doc.pages.length - 1
      while (low < high) {
        const mid = Math.ceil((low + high) / 2)
        if (doc.pages[mid].node.offsetTop <= y) low = mid
        else high = mid - 1
      }
      inputPage(low + 1)
    })
  }
  function addPage(info, count) {
    const node = element('section', 'paper-page')
    node.dataset.page = info.number
    node.ariaLabel = '第 ' + info.number + ' 页'
    node.style.aspectRatio = info.width + ' / ' + info.height
    stack.append(node)
    if (info.number === 1) {
      number.max = count
      number.disabled = false
      $('#paperCount').textContent = '/ ' + count
      $('#paperManual').disabled = false
      empty.hidden = true
    }
    if (info.number === page + 1) $('#paperNext').disabled = false
    return node
  }

  function label(p) {
    const { button, row, match, id, rec } = p
    const changed = p.corrected
    const suggested = !id && (p.suggestion || p.compareIds)
    const figure = p.suggestion?.figure || match.figure
    const title =
      (id ? originLabel(id) + ' · ' : '') +
      (figure ? '图 ' + figure + ' · ' : '') +
      (id || (suggested ? '试看 3D' : '暂无线索'))
    const detail = changed
      ? '手动指定'
      : id
        ? match.source
        : suggested
          ? p.suggestion?.source || '点击自动比对'
          : match.predictions?.length
            ? '预测参考 · ' + match.predictions.length + ' 个候选'
            : match.choices.length
              ? (match.reason || '待确认') + ' · ' + match.choices.length + ' 个候选'
              : '补充编号'
    button.title = '第 ' + rec.number + ' 页 · ' + title + ' · ' + detail
    button.ariaLabel = (id || suggested ? '在原文旋转 ' : '查看线索 ') + button.title
    button.dataset.figure = figure || ''
    button.dataset.inference = p.inference?.rule || ''
    button.dataset.pdb = predicted(id) ? '' : id || ''
    button.dataset.af = predicted(id) ? id : ''
    button.dataset.afChoices = match.predictions?.map((c) => c.id).join(',') || ''
    button.dataset.origin = predicted(id) ? 'af' : id ? 'pdb' : ''
    button.dataset.source = match.source
    button.dataset.vision = p.vision ? 'true' : 'false'
    if (match.mark) button.dataset.mark = match.mark
    if (match.comparison) {
      const c = match.comparison
      button.dataset.projections = JSON.stringify(c.ranked.map((r) => [r.id, +r.fit.toFixed(4)]))
      button.dataset.review = c.reason
      button.title += ' · ' + c.ranked.length + ' 个投影'
    }
    button.dataset.reason = id ? '' : match.reason || '无存档依据'
    if (p.supplemental) button.dataset.supplemental = 'true'
    button.classList.toggle('uncertain', !!suggested || !!p.local)
    button.classList.toggle('unavailable', !id && !suggested)
    if (p.local) button.dataset.local = 'true'
    else delete button.dataset.local
    if (p.atlas) button.dataset.doi = p.atlas
    button.dataset.proposal = p.suggestion?.id || ''
    button.dataset.ai = String(!!p.ai)
    button.dataset.action = row.dataset.action = p.local
      ? 'preview'
      : id
        ? 'open'
        : suggested
          ? 'preview'
          : 'info'
    button.querySelector('span').textContent = id
      ? predicted(id)
        ? '预测 3D'
        : '实验 3D'
      : suggested
        ? '试看 3D'
        : '线索'
    row.dataset.pdb = button.dataset.pdb
    row.dataset.af = button.dataset.af
    row.dataset.origin = button.dataset.origin
    withQuote(row, button.title, match.snippet ? ' · ' + match.snippet : '', 'title')
    row.querySelector('b').textContent = title
    row.querySelector('small').textContent =
      '第 ' +
      rec.number +
      ' 页 · ' +
      detail +
      (match.mark ? ' · OCR ' + match.mark : '') +
      (match.comparison?.ranked.length ? ' · 已比对' : '')
  }

  function stats() {
    const total = panels.length,
      known = panels.filter((p) => p.id).length
    $('#paperStats').textContent = total ? known + ' / ' + total + ' 已关联' : ''
    filters.hidden = !total
    let visible = 0
    for (const p of panels) {
      const hide = filter !== 'all' && (filter === 'linked') !== !!p.id
      p.row.hidden = hide
      p.button.hidden = hide
      if (!hide) visible++
    }
    if (total)
      hint.textContent = !visible
        ? '此筛选下没有结构图。'
        : '紫色是实验结构，青色是预测模型。橙色预览是推测匹配。'
    else if (doc && progress.hidden) hint.textContent = '未识别到独立结构图。请用「框选」标记完整分子。'
    if (doc && progress.hidden) summary()
    for (const b of filters.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b.dataset.filter === filter))
  }
  for (const b of filters.querySelectorAll('button'))
    b.onclick = () => {
      dock.close()
      marking.stop()
      filter = b.dataset.filter
      stats()
    }
  function onPanels(rec, added) {
    // Keep caption-positioned rows in reading order. Detection order
    // otherwise reflects the area and contrast of each molecular image.
    const ordered = added.filter((p) => p.match.source === '图注方位与排版')
    const line = (p) => Math.round(((p.rect[1] + p.rect[3] / 2) / rec.height) * 12)
    ordered.sort((a, b) => line(a) - line(b) || a.rect[0] - b.rect[0])
    const entries = ordered.length ? [...ordered, ...added.filter((p) => !ordered.includes(p))] : added
    for (const p of entries) {
      const [x, y, w, h] = p.rect
      const button = (p.button = element('button', 'paper-hotspot'))
      button.append(element('span'))
      Object.assign(button.style, {
        left: (x / rec.width) * 100 + '%',
        top: (y / rec.height) * 100 + '%',
        width: (w / rec.width) * 100 + '%',
        height: (h / rec.height) * 100 + '%'
      })
      const row = (p.row = element('button', 'paper-row'))
      const copy = element('span')
      copy.append(element('b'), element('small'))
      p.thumbnail.setAttribute('aria-hidden', 'true')
      row.append(p.thumbnail, copy)
      label(p)
      row.onmouseenter = () => button.classList.add('preview')
      row.onmouseleave = () => button.classList.remove('preview')
      row.onclick = button.onclick = () => {
        autoJump = false
        marking.stop()
        if (phone.matches) rail(false)
        if (dock.active === p) {
          $('#paperDock').scrollIntoView({ block: 'center', inline: 'nearest' })
          return
        }
        if (!p.button.hidden) p.button.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        dock.open(p)
      }
      rec.node.append(button)
      list.append(row)
      panels.push(p)
    }
    if (!added.length) return
    $('#paperMap').disabled = false
    stats()
    const first = entries.find((p) => p.id) || entries.find((p) => p.suggestion || p.compareIds)
    if (autoJump && first) {
      autoJump = false
      // Keep the page heading and caption together when the first view is
      // already near the top, even if the page above is still unloading.
      const middle = ((first.rect[1] + first.rect[3] / 2) * rec.node.clientHeight) / rec.height
      scroll.scrollTop =
        rec.node.offsetTop +
        (middle < scroll.clientHeight * 0.64 ? -16 : middle - scroll.clientHeight / 2)
      first.row.scrollIntoView({ block: 'nearest' })
      inputPage(rec.number)
    }
  }

  function update(phase, n, total) {
    const text = phase === 'text'
    progress.max = total * 5
    progress.value = text ? n : total + 4 * n
    status.textContent =
      (text ? '提取图注' : phase === 'ai' ? '本机 AI 读图' : '扫描结构图') + '　' + n + ' / ' + total
    if (!panels.length && !text) hint.textContent = '正在各页查找结构图…'
  }
  function summary() {
    const errors = doc.pages.filter((p) => p.ai === 'error').length
    const analyzed = doc.pages.filter((p) => p.ai === 'ok').length
    const failed = doc.pages.filter((p) => p.failed || p.scanFailed).length
    const linked = panels.filter((p) => p.id).length
    const indexed = panels.filter((p) => p.atlas && !p.corrected).length
    reader.dataset.indexed = String(indexed)
    reader.dataset.doi = doc.paper?.doi || ''
    const previews = panels.filter((p) => !p.id && (p.suggestion || p.compareIds)).length
    status.textContent =
      doc.pages.length +
      ' 页 · ' +
      linked +
      ' 个已关联' +
      (previews ? ' · ' + previews + ' 个可预览' : '') +
      (indexed ? ' · ' + indexed + ' 个来自索引' : '') +
      (analyzed ? ' · AI × ' + analyzed : '') +
      (errors ? ' · ' + errors + ' 页已回退到基础识别' : '') +
      (failed ? ' · ' + failed + ' 页未识别' : '')
  }
  let comparing
  function stopCompare() {
    comparing?.abort()
    comparing = null
    compare.dataset.state = 'idle'
    compare.querySelector('span').textContent = '联网比对候选 PDB'
  }
  compare.onclick = async () => {
    if (comparing) {
      stopCompare()
      comparison.textContent = '已停止，保留已完成的结果。'
      return
    }
    if (!doc || doc.signal.aborted) return
    const job = (comparing = new AbortController())
    const signal = AbortSignal.any([doc.signal, job.signal])
    comparison.hidden = false
    compare.dataset.state = 'running'
    compare.querySelector('span').textContent = '停止比对'
    try {
      const s = await comparePanels(
        panels,
        signal,
        (i, n) => {
          comparison.textContent = '投影比对 ' + i + ' / ' + n + ' · 仅请求坐标'
        },
        (p) => {
          label(p)
          if (dock.active === p) dock.refresh()
          stats()
        }
      )
      if (signal.aborted) return
      comparison.textContent = !s.total
        ? '没有可比对的候选编号。'
        : '已比对 ' +
          s.checked +
          ' 个区域，新增 ' +
          s.linked +
          ' 个关联。' +
          (s.missing ? s.missing + ' 个未完整比对。' : '') +
          '点击图片查看。'
      compare.dataset.checked = s.checked
      compare.dataset.missing = s.missing
      compare.dataset.added = s.linked
    } catch {
      if (!signal.aborted) comparison.textContent = '比对中断，可重试。'
    } finally {
      if (comparing === job) {
        stopCompare()
        compare.dataset.state = 'done'
      }
    }
  }
  const geneButton = $('#paperGene'),
    geneInfo = $('#paperGeneInfo')
  function queries() {
    const groups = new Map()
    for (const p of panels) {
      const g = p.match.gene
      if (!g || p.manual || p.corrected || p.id) continue
      const key = g.symbol + ' / ' + g.tax
      if (!groups.has(key) && groups.size < 8) groups.set(key, [])
      groups.get(key)?.push(p)
    }
    return groups
  }
  geneButton.onclick = async () => {
    if (!doc || geneButton.disabled) return
    const { signal } = doc,
      groups = queries()
    let count = 0,
      failed = 0
    geneButton.disabled = true
    geneButton.dataset.state = 'running'
    for (const [key, items] of groups) {
      if (signal.aborted) return
      geneInfo.textContent = '查询 ' + key
      try {
        const id = await lookupGene(items[0].match.gene, signal)
        if (!id) continue
        const info = await metadata(id, signal)
        signal.throwIfAborted()
        for (const p of items) {
          if (p.corrected || p.id) continue
          const entry = { id, source: 'UniProt · ' + key, page: p.rec.number, snippet: info.description }
          Object.assign(p.match, entry, { predictions: [entry], reason: '' })
          p.id = id
          label(p)
          count++
          if (dock.active === p) dock.refresh()
        }
      } catch {
        failed++
      }
    }
    if (signal.aborted) return
    stats()
    summary()
    geneInfo.textContent =
      '新增 ' + count + ' 个预测参考。' + (failed ? failed + ' 项请求失败。' : '仅保留唯一匹配。')
    geneButton.dataset.state = 'done'
    const pending = [...queries().keys()]
    geneButton.disabled = !pending.length
    if (pending.length)
      geneInfo.textContent +=
        ' 再查将向 UniProt 发送基因 / 物种编号 ' + pending.join('、') + '，再向 AlphaFold DB 查询编号。'
  }
  $('#paperMap').onclick = () => {
    const rows = exportViews(panels)
    download(
      new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' }),
      'FigOrbit-panels.json'
    )
  }
  function clear() {
    $('#paperMap').disabled = true
    primaryStatus(null)
    reader.dataset.indexed = '0'
    reader.dataset.doi = ''
    geneButton.hidden = geneInfo.hidden = true
    geneButton.dataset.state = 'idle'
    geneButton.disabled = false
    stopCompare()
    compare.disabled = true
    for (const key of ['checked', 'missing', 'before', 'added']) delete compare.dataset[key]
    comparison.hidden = true
    comparison.textContent = '用三维投影核对候选。仅发送编号到 RCSB。'
    marking.stop()
    doc?.close()
    doc = null
    dock.destroy()
    stack.replaceChildren()
    list.replaceChildren()
    panels = []
    file = null
  }
  reader.addEventListener('close', () => {
    if (!reader.open && !reader.dataset.parked) clear()
  })
  function dismiss(e) {
    if (marking.enabled) {
      marking.stop()
      e.preventDefault()
    } else if (dock.escape()) e.preventDefault()
    else if (phone.matches && reader.classList.contains('with-rail')) {
      rail(false)
      e.preventDefault()
    }
  }
  reader.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') dismiss(e)
  })
  reader.addEventListener('cancel', dismiss)
  $('#paperManual').onclick = () => {
    if (!file || !doc || !available()) return
    const source = file,
      start = page
    reader.close()
    clear()
    manual(source, start)
  }

  async function open(f, web) {
    if (!f || !available()) return
    if ($('#importer').open) $('#importer').close()
    pause()
    clear()
    file = f
    if (!reader.open) reader.showModal()
    rail(!phone.matches)
    $('#paperTitle').textContent = f.name
    $('#paperTitle').title = f.name
    status.textContent = '在本机打开…'
    number.disabled = true
    inputPage(1)
    setZoom(1)
    filter = 'all'
    stats()
    $('#paperCount').textContent = ''
    $('#paperManual').disabled = true
    $('#paperMark').disabled = true
    progress.hidden = false
    progress.value = 0
    empty.hidden = false
    empty.textContent = '正在打开 PDF…'
    hint.textContent = '正在读取页面与图注…'
    autoJump = true
    const current = (doc = new PaperDocument({ root: scroll, addPage, onPanels, progress: update }))
    try {
      if (!web && !isPdf(f)) throw Error('请选择 PDF 文件。')
      if (f.size > 64 * 1024 * 1024) throw Error('文件超过 64 MB，请分卷或改用单页截图。')
      if (web) {
        current.openFigure(web)
        $('#paperManual').disabled = true
      } else await current.open(f)
      if (current !== doc) return
      $('#paperMap').disabled = !panels.length
      primaryStatus(current.primary)
      $('#paperMark').disabled = !!web
      compare.disabled = !panels.some((p) => p.match.choices.length)
      const names = [...queries().keys()]
      if (names.length) {
        geneButton.hidden = geneInfo.hidden = false
        geneInfo.textContent =
          '将向 UniProt 发送基因 / 物种编号 ' + names.join('、') + '，再向 AlphaFold DB 查询编号。'
      }
      summary()
      if (web && Number.isInteger(web.focus)) panels[web.focus]?.button.click()
      if (!panels.length) hint.textContent = '未识别到独立结构图。请用「框选」标记完整分子。'
      else if (autoJump) panels[0].button.scrollIntoView({ block: 'center', inline: 'nearest' })
    } catch (e) {
      if (current !== doc || current.signal.aborted) return
      status.textContent = '无法打开'
      empty.textContent = hint.textContent =
        e.name === 'PasswordException'
          ? '请先提供未加密的 PDF。'
          : !isPdf(f) || f.size > 64 * 1024 * 1024
            ? e.message
            : '无法读取此 PDF，请检查文件或改用截图。'
      empty.hidden = false
      current.close()
    } finally {
      if (current === doc) progress.hidden = true
    }
  }

  $('#readPaper').onclick = $('#paperAgain').onclick = () => filePicker.click()
  filePicker.onchange = () => {
    const f = filePicker.files[0]
    filePicker.value = ''
    open(f)
  }
  const overUpload = (e) => $('#importer').open && $('#drop').contains(e.target)
  document.addEventListener('dragover', (e) => {
    if (!e.dataTransfer.types.includes('Files') || overUpload(e)) return
    e.preventDefault()
    if ($('#sheet').open || $('#importer').open || !available()) return
    if (!reader.open) drop.hidden = false
    else reader.classList.add('is-dropping')
  })
  function hideDrop() {
    drop.hidden = true
    reader.classList.remove('is-dropping')
  }
  document.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) hideDrop()
  })
  document.addEventListener('dragend', hideDrop)
  document.addEventListener('drop', (e) => {
    hideDrop()
    if (overUpload(e) || !e.dataTransfer.files.length) return
    e.preventDefault()
    if ($('#sheet').open || !available()) return
    const f = [...e.dataTransfer.files].find(isPdf)
    if (f) open(f)
    else if (!reader.open) toast('请拖入 PDF。图片请用「导入论文或图片」。')
  })
  return open
}
