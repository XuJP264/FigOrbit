import { rememberPanel } from './paper-library.js'
import { withQuote } from './i18n.js'
import { $, crop } from './util.js'
import { drawRanking, clickSuggestion } from './paper-compare.js'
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
    notice = $('#paperNotice'),
    suggestion = $('#paperSuggestion'),
    error = $('#paperError'),
    expand = $('#paperExpand'),
    chain = $('#paperChain'),
    help = $('#paperHelp')
  let panel,
    displayed,
    engine,
    work,
    large = false,
    ready = false,
    result
  const clouds = new Map()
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
    clouds.clear()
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
      (id === displayed?.id && result?.prediction ? result.prediction + '。' : '') +
      'AlphaFold DB 当前版本的单体预测，仅供参考。无法保证与原图的构象、突变或复合物相同。pLDDT 衡量局部预测置信度。配色来自图像或默认样式。'
  }
  input.oninput = () => source(structureId(input.value))
  function describe(item) {
    source(item?.id || '')
    const note = $('#paperAI')
    note.hidden = !panel.ai || panel.corrected
    if (!note.hidden)
      withQuote(
        note,
        '本机视觉模型 · ',
        [
          panel.ai.figure,
          panel.ai.reason,
          ...panel.ai.records.map(
            (r) => r.id + ' ' + (r.title || '') + (r.resolution ? ' · ' + r.resolution + ' Å' : '')
          )
        ].join('\n')
      )
    $('#paperReason').textContent = item?.id
      ? item.id + ' · ' + item.source + (item.page ? ' · 第 ' + item.page + ' 页' : '')
      : panel.match.choices.length || panel.match.predictions?.length
        ? (panel.match.reason || '编号证据不足') + '，请核对后选择'
        : '可补充 PDB 或 UniProt 编号'
    const caption = item?.caption || panel.match.caption
    $('#paperCaption').hidden = !caption
    withQuote($('#paperCaption'), '', caption?.slice(0, 500) || '')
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
    const excerpt = item?.snippet
    $('#paperSnippet').hidden = !!caption && (!excerpt || caption.includes(excerpt))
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
    notice.hidden = true
    input.value = displayed?.id || panel.id
    const choices = [...panel.match.choices, ...(panel.match.predictions || [])]
    const active =
      !panel.corrected && panel.match.id && panel.match.id === panel.id
        ? panel.match
        : choices.find((c) => c.id === panel.id)
    describe(displayed || active || (panel.id ? { id: panel.id, source: '手动指定' } : null))
    const list = $('#paperChoices')
    list.replaceChildren()
    for (const c of choices) {
      const b = document.createElement('button')
      b.type = 'button'
      withQuote(b, '第 ' + c.page + ' 页 · ', c.snippet || '', 'title')
      b.textContent = predicted(c.id) ? '预测 · ' + c.id : c.id
      pressed(b, c.id === input.value)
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
    const layers = $('#paperLayers')
    layers.hidden = true
    layers.replaceChildren()
    dock.dataset.overlays = ''
    work?.abort()
    work = new AbortController()
    const { signal } = work
    const target = panel
    delete target.opened
    let id = target.id
    result = null
    displayed = null
    dock.dataset.origin = ''
    dock.dataset.state = 'loading'
    dock.dataset.saved = ''
    dock.dataset.fit = ''
    dock.dataset.compared = ''
    dock.dataset.preview = 'false'
    dock.dataset.displayed = ''
    notice.hidden = true
    $('#paperRetry').hidden = false
    suggestion.hidden = true
    $('#paperOrigin').textContent = ''
    $('#paperEdit strong').textContent = '正在读图注…'
    $('#paperEdit').title = ''
    $('#paperBusy').hidden = false
    $('#paperBusy span').textContent = target.compareIds ? '正在比对图注与结构…' : '正在读图注…'
    evidence.hidden = true
    controls(false)
    position()
    try {
      const proposed = !id && !target.manual ? await clickSuggestion(target, signal, clouds) : null
      signal.throwIfAborted()
      // A user-triggered batch comparison can finish while this click is pending.
      id = target.id || proposed?.id
      if (!id) {
        dock.dataset.state = 'review'
        if (target.manual) return edit()
        $('#paperEdit strong').textContent = '暂无匹配'
        $('#paperNotice p').textContent = target.compareIds
          ? '没有找到足够接近的三维结构。请检查网络，或查看其他候选。'
          : /叠合|多个构象|组合模型|参考模型/.test(target.match.reason)
            ? '这幅图可能包含多个结构，单个模型无法完整还原。'
            : '图注和正文没有提供足够的结构线索。可以继续看下一幅图。'
        $('#paperRetry').hidden = !target.compareIds
        notice.hidden = false
        return
      }
      const preview = !target.id || !!target.local
      displayed = target.local
        ? target.match
        : preview
          ? proposed
          : target.corrected
            ? { id, source: '手动指定' }
            : target.match
      dock.dataset.preview = String(preview)
      dock.dataset.displayed = id
      dock.dataset.origin = predicted(id) ? 'af' : 'pdb'
      $('#paperOrigin').textContent = predicted(id) ? '预测' : '实验'
      $('#paperEdit strong').textContent = id
      $('#paperEdit').title = originLabel(id) + ' · ' + id + ' · 查看依据'
      suggestion.hidden = !preview
      suggestion.title = displayed.source
      $('#paperBusy span').textContent = '匹配 ' + id + ' 的视角…'
      const image = await getDocument().draw(target.rec)
      signal.throwIfAborted()
      if (!image) throw Error('此页无法读取。')
      const canvas = crop(image, target.rect)
      engine ??= new PaperModel(viewport)
      const outcome = await engine.show({
        id,
        canvas,
        style: target.style,
        signal,
        evidence: displayed,
        citationCheck:
          target.manual || target.corrected || target.atlas ? undefined : target.citationCheck,
        overlay: target.corrected ? [] : target.overlay
      })
      signal.throwIfAborted()
      result = outcome
      dock.dataset.overlays = result.layers
        .slice(1)
        .map((x) => x.id)
        .join(',')
      for (const layer of result.layers) {
        const b = document.createElement('button')
        b.textContent = layer.id
        b.style.color = layer.color
        b.title = '显示或隐藏叠合结构'
        pressed(b, true)
        b.onclick = () => {
          const visible = b.getAttribute('aria-pressed') !== 'true'
          if (!visible && layers.querySelectorAll('[aria-pressed=true]').length === 1) return
          layer.comp.setVisibility(visible)
          pressed(b, visible)
        }
        layers.append(b)
      }
      if (result.failed.length) {
        const msg = document.createElement('span')
        msg.textContent = '未能叠合 ' + result.failed.join(', ')
        layers.append(msg)
      }
      layers.hidden = !layers.childElementCount
      chainView()
      $('#paperStyle').value = result.style
      help.textContent = !result.aligned ? '默认方向' : result.warning ? '视角需核对' : '拖动旋转'
      help.title = result.warning || '按住左键旋转，滚轮缩放。自动取色 ' + result.colors + ' 组。'
      dock.dataset.fit = String(result.visualFit)
      dock.dataset.compared = String(
        target.match.comparison?.ranked.filter((r) => Number.isFinite(r.silhouette)).length || 0
      )
      target.saved = rememberPanel(getDocument().sha, target, id, result)
      dock.dataset.saved = String(target.saved)
      if (target.saved || target.local) {
        help.textContent = target.local ? '本机自动匹配' : '已存本机'
        help.title = '自动匹配，可在结构图索引中导出或清除。'
      }
      target.opened = [id, ...result.layers.slice(1).map((x) => x.id)]
      dock.dataset.state = 'ready'
      controls(true)
      viewport.focus({ preventScroll: true })
    } catch (e) {
      if (signal.aborted) return
      dock.dataset.state = 'error'
      if (panel.manual || panel.corrected) return edit(e.message)
      suggestion.hidden = true
      notice.hidden = false
      $('#paperNotice p').textContent =
        e.name === 'TypeError' || e.name === 'TimeoutError'
          ? '未能从 ' + (predicted(id) ? 'AlphaFold DB' : 'RCSB') + ' 获取坐标，请核对编号或网络。'
          : e.message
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
  $('#paperInspect').onclick = () => edit()
  $('#paperRetry').onclick = () => match()
  suggestion.onclick = () => edit()
  $('#paperEdit').onclick = () => {
    if (evidence.hidden) edit()
    else {
      evidence.hidden = true
      position()
    }
  }
  function chainView() {
    chain.hidden = !result.chainChoice
    help.hidden = !chain.hidden
    if (chain.hidden) return
    chain.textContent = result.chain ? '链 ' + result.chain + ' ▾' : '全部链 ▾'
    chain.title = result.chain ? '按图注和外形推测显示单链。点击查看全部链。' : '点击查看单链。'
    chain.dataset.chain = result.chain || ''
  }
  chain.onclick = () => {
    Object.assign(result, engine.toggleChain())
    chainView()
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
      if (!panel) return
      if (
        panel.id &&
        !panel.corrected &&
        evidence.hidden &&
        (dock.dataset.state === 'review' || dock.dataset.preview === 'true')
      )
        return match()
      if (evidence.hidden) return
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
