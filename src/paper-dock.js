import { withQuote } from './i18n.js'
import { $, crop } from './util.js'
import { drawRanking } from './paper-compare.js'
import { PaperModel } from './paper-model.js'
import { structureId, predicted, originLabel } from './alphafold.js'

const pressed = (el, flag) => el.setAttribute('aria-pressed', String(flag))
const clamp = (v, min, max) => Math.max(min, Math.min(v, max))

// One stage per paper, positioned in page coordinates. Scrolling moves the
// actual model with the printed panel, and closing it reveals the untouched PDF.
export function paperDock({ getDocument, changed, remove }) {
  const dock = $('#paperDock'),
    viewport = $('#paperViewport'),
    evidence = $('#paperEvidence'),
    input = $('#paperId'),
    error = $('#paperError'),
    expand = $('#paperExpand'),
    help = $('#paperHelp')
  let panel,
    engine,
    work,
    large = false,
    ready = false,
    result
  const resize = new ResizeObserver(position)

  function position() {
    if (!panel || dock.hidden) return
    const {
      rec,
      rect: [x, y, w, h]
    } = panel
    const width = rec.node.clientWidth,
      height = rec.node.clientHeight
    const k = width / rec.width,
      wide = large || !evidence.hidden
    const W = Math.min(width - 8, Math.max(w * k + 6, wide ? Math.min(486, innerWidth - 20) : 284))
    const H = Math.min(height - 8, Math.max(h * k + 74, wide ? Math.min(450, innerHeight * 0.72) : 258))
    Object.assign(dock.style, {
      left: clamp((x + w / 2) * k - W / 2, 4, width - W - 4) + 'px',
      top: clamp((y + h / 2) * k - H / 2, 4, height - H - 4) + 'px',
      width: W + 'px',
      height: H + 'px'
    })
  }

  function close(restore = false) {
    work?.abort()
    resize.disconnect()
    if (panel) {
      pressed(panel.button, false)
      pressed(panel.row, false)
      if (restore) panel.button.focus({ preventScroll: true })
    }
    panel = null
    dock.hidden = true
    $('#paper').append(dock)
  }

  function destroy() {
    close()
    engine?.dispose()
    engine = null
  }

  function controls(enabled) {
    ready = enabled
    $('#paperBottom').hidden = !ready
    $('#paperReset').disabled = !ready
    viewport.style.visibility = ready ? 'visible' : 'hidden'
    $('#paperEdit').disabled = !ready
  }

  function source(id) {
    const info = $('#paperPrediction'),
      entry = $('#paperEntry')
    entry.hidden = !id
    info.hidden = !predicted(id)
    if (!id) return
    entry.href = predicted(id)
      ? 'https://alphafold.ebi.ac.uk/entry/' + id
      : 'https://www.rcsb.org/structure/' + id
    entry.textContent = originLabel(id) + ' · 查看数据库条目 ↗'
    info.textContent =
      (id === panel.id && result?.prediction ? result.prediction + '。' : '') +
      'AlphaFold DB 当前版本的单体预测，仅供参考。无法保证与原图的构象、突变或复合物相同。pLDDT 衡量局部预测置信度。配色来自图像或默认样式。'
  }
  input.oninput = () => source(structureId(input.value))
  function describe(item) {
    source(item?.id || '')
    $('#paperReason').textContent = item?.id
      ? item.id + ' · ' + item.source + (item.page ? ' · 第 ' + item.page + ' 页' : '')
      : panel.match.choices.length || panel.match.predictions?.length
        ? (panel.match.reason || '编号证据不足') + '，请核对后选择'
        : '可补充 PDB 或 UniProt 编号'
    const context = item?.context
    $('#paperContext').hidden = !context
    $('#paperClue').textContent = context
      ? [context.clue, context.reason || '候选待核对'].join(' · ')
      : ''
    withQuote(
      $('#paperBody'),
      context?.body ? '文中第 ' + item.page + ' 页 · …' : '',
      context?.body ? context.body + '…' : ''
    )
    const excerpt = item?.snippet || panel.match.caption?.slice(0, 200)
    withQuote(
      $('#paperSnippet'),
      context
        ? '图 ' + panel.match.figure + ' 图注 · …'
        : excerpt
          ? ''
          : '请根据论文图注或数据可用性声明填写。',
      excerpt ? excerpt + (context ? '…' : '') : ''
    )
  }

  function edit(message = '') {
    evidence.hidden = false
    error.hidden = !message
    error.textContent = message
    input.value = panel.id
    const choices = [...panel.match.choices, ...(panel.match.predictions || [])]
    const active =
      !panel.corrected && panel.match.id && panel.match.id === panel.id
        ? panel.match
        : choices.find((c) => c.id === panel.id)
    describe(active || (panel.id ? { id: panel.id, source: '手动指定' } : null))
    const list = $('#paperChoices')
    list.replaceChildren()
    for (const c of choices) {
      const b = document.createElement('button')
      b.type = 'button'
      withQuote(b, '第 ' + c.page + ' 页 · ', c.snippet || '', 'title')
      b.textContent = predicted(c.id) ? '预测 · ' + c.id : c.id
      pressed(b, c.id === panel.id)
      b.onclick = () => {
        input.value = c.id
        describe(c)
        for (const opt of list.children) pressed(opt, opt === b)
      }
      list.append(b)
    }
    drawRanking(panel, $('#paperRanking'), (id) => {
      const idx = choices.findIndex((c) => c.id === id)
      list.children[idx]?.click()
    })
    position()
    dock.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (!choices.length) input.focus({ preventScroll: true })
  }

  async function match() {
    work?.abort()
    work = new AbortController()
    const { signal } = work
    const target = panel,
      id = target.id
    result = null
    dock.dataset.origin = predicted(id) ? 'af' : id ? 'pdb' : ''
    $('#paperOrigin').textContent = predicted(id) ? '预测' : id ? '实验' : ''
    $('#paperEdit strong').textContent = id || '核对结构'
    $('#paperEdit').title = id ? originLabel(id) + ' · ' + id + ' · 查看依据' : '核对结构编号'
    $('#paperBusy').hidden = !id
    $('#paperBusy span').textContent = '匹配 ' + id + ' 的视角…'
    evidence.hidden = true
    controls(false)
    position()
    if (!id) return edit()
    try {
      const image = await getDocument().draw(target.rec)
      signal.throwIfAborted()
      if (!image) throw Error('此页无法读取。')
      const canvas = crop(image, target.rect)
      engine ??= new PaperModel(viewport)
      const outcome = await engine.show({ id, canvas, style: target.style, signal })
      signal.throwIfAborted()
      result = outcome
      $('#paperStyle').value = result.style
      help.textContent = !result.aligned ? '默认方向' : result.warning ? '视角需核对' : '拖动旋转'
      help.title = result.warning || '按住左键旋转，滚轮缩放。自动取色 ' + result.colors + ' 组。'
      dock.dataset.state = 'ready'
      controls(true)
      viewport.focus({ preventScroll: true })
    } catch (e) {
      if (signal.aborted) return
      dock.dataset.state = 'error'
      edit(
        e.name === 'TypeError' || e.name === 'TimeoutError'
          ? '未能从 ' + (predicted(id) ? 'AlphaFold DB' : 'RCSB') + ' 获取坐标，请核对编号或网络。'
          : e.message
      )
    } finally {
      if (!signal.aborted) $('#paperBusy').hidden = true
    }
  }

  function open(target) {
    if (panel) close()
    panel = target
    $('#paperRemove').hidden = !panel.manual
    large = false
    pressed(expand, false)
    pressed(panel.button, true)
    pressed(panel.row, true)
    panel.rec.node.append(dock)
    dock.hidden = false
    dock.dataset.state = target.id ? 'loading' : 'review'
    resize.observe(panel.rec.node)
    match()
    dock.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  evidence.onsubmit = (e) => {
    e.preventDefault()
    const id = structureId(input.value)
    if (!id) {
      error.hidden = false
      error.textContent = '请输入 PDB（6IV9）、UniProt（P69905）或 AlphaFold（AF-P69905-F1）编号。'
      return
    }
    panel.id = id
    changed(panel)
    dock.dataset.state = 'loading'
    match()
  }
  $('#paperEdit').onclick = () => {
    if (evidence.hidden) edit()
    else {
      evidence.hidden = true
      position()
    }
  }
  $('#paperReset').onclick = () => engine?.home()
  $('#paperRemove').onclick = () => {
    if (!panel?.manual) return
    const selected = panel
    close()
    remove(selected)
  }
  $('#paperReturn').onclick = () => close(true)
  $('#paperZoomOut').onclick = () => engine?.zoom(false)
  $('#paperZoomIn').onclick = () => engine?.zoom(true)
  $('#paperStyle').onchange = (e) => {
    const wanted = e.target.value
    const actual = engine.setStyle(wanted)
    e.target.value = actual
    if (actual !== wanted) {
      help.textContent = '已用丝带'
      help.title = '结构过大，无法使用该显示方式。'
    } else {
      panel.style = actual
      help.textContent = !result.aligned ? '默认方向' : result.warning ? '视角需核对' : '拖动旋转'
      help.title = result.warning
    }
  }
  expand.onclick = () => {
    large = !large
    pressed(expand, large)
    position()
    dock.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  return {
    open,
    close,
    destroy,
    refresh() {
      if (!panel || evidence.hidden) return
      const previous = input.value
      edit()
      if (previous) input.value = previous
    },
    get active() {
      return panel
    },
    escape() {
      if (!panel) return false
      if (!evidence.hidden && ready) {
        evidence.hidden = true
        position()
      } else close(true)
      return true
    }
  }
}
