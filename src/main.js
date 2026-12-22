import { setupStudios } from './studio.js'
import { setupAtlas } from './atlas-browser.js'
import trpcImage from '../benchmark/sets/b/6g1k.jpg'
import example from '../benchmark/sets/b/6g1k.json'
import { makeSession, letter, pixels, analysisData, warnings } from './workspace.js'
import { inspectFigure } from './quality.js'
import fig1 from '../data/fig1.png'
import fig7 from '../data/fig7.png'
import { panels, cases } from './case.js'
import { $, $$, drawIcons, crop, toast, download } from './util.js'
import { loadStructure, estimate } from './structure.js'
import { MolecularView } from './viewer.js'
import { saveImage, saveScene } from './export.js'
import { library, editLabels, applyProject, restoreCamera } from './projects.js'
import { setupImport } from './import.js'
import { paperSample } from './paper-sample.js'
import { demoLink, installLanguages, localize } from './i18n.js'

installLanguages()
const figures = { 1: new Image(), 7: new Image(), trpc: new Image() }
figures.trpc.src = trpcImage
figures[1].src = fig1
figures[7].src = fig7
const sheet = $('#sheet')
const slots = []
let viewer,
  session,
  active,
  ticket = 0,
  spinning = false
const pressed = (button, value) => button.setAttribute('aria-pressed', String(value))
const styles = { cylinder: '圆柱', cartoon: '丝带', surface: '表面', backbone: '骨架' }
function modal(title, html, large = false) {
  sheet.classList.toggle('large', large)
  $('#heading').textContent = title
  $('#body').innerHTML = html
  sheet.showModal()
  sheet.scrollTop = 0
  drawIcons()
}
for (const el of $$('dialog')) {
  el.querySelector('.close').onclick = () => el.close()
  el.onclick = (e) => {
    const b = el.getBoundingClientRect()
    if (
      e.target === el &&
      (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
    )
      el.close()
  }
}
function spin(value) {
  if (value === spinning) return
  spinning = value
  viewer.stage.setSpin(value)
  pressed($('#play'), value)
  $('#play').innerHTML = value
    ? '<i data-lucide="pause"></i>暂停旋转'
    : '<i data-lucide="play"></i>自动旋转'
  drawIcons()
}
function selectGroup(k) {
  if (!viewer.model) return
  if (viewer.focus === k) k = -1
  viewer.highlight(k)
  $$('#legend button').forEach((b, i) => pressed(b, k === i))
  $('#clear').disabled = k === -1
}
function displayPalette() {
  const s = session,
    colors = s.colors(s.choice)
  return s.model.groups.map((g, i) => {
    g.baseName ??= g.name
    g.name = s.edits[i].name || g.baseName
    return s.edits[i].color || (s.auto ? colors[i].color : s.defaults[i])
  })
}
function legend() {
  $('#legend').replaceChildren()
  $('#partTitle').textContent = viewer.model.known ? '结构域与 RNA' : '分子链'
  $('#focusInfo').hidden = true
  $('#clear').disabled = true
  viewer.model.groups.forEach((g, i) => {
    const b = document.createElement('button')
    b.innerHTML = '<span class="swatch"></span><span></span><i data-lucide="focus"></i>'
    b.children[0].style.background = g.color
    if (g.name !== g.baseName) b.children[1].translate = false
    b.children[1].textContent = g.name
    b.title =
      g.detail +
      ' · ' +
      (session.edits[i].color
        ? '手动配色'
        : session.auto && session.colors(session.choice)[i].reliable
          ? '自动取色'
          : '默认色') +
      ' ' +
      g.color
    b.disabled = !g.count
    b.onclick = () => selectGroup(i)
    pressed(b, false)
    $('#legend').append(b)
  })
  drawIcons()
}
function colorStatus() {
  const colors = session.colors(session.choice)
  const count = colors.filter((c) => c.reliable).length
  $('#edit').textContent = session.edits.some((e) => e.name || e.color) ? '已编辑 · 修改' : '编辑标注'
  $('#colors').textContent = '已取色 ' + count + ' / ' + colors.length + ' ›'
  $('#colors').ariaLabel = '查看取色依据，' + count + ' 个分组有支持'
  pressed($('#estimated'), session.auto)
  pressed($('#default'), !session.auto)
}
function setAuto(value) {
  if (!session || session.auto === value) return
  session.auto = value
  viewer.setPalette(displayPalette())
  if (viewer.focus >= 0) selectGroup(-1)
  legend()
  colorStatus()
}
function matchBar() {
  const { items, options, choice } = session
  const multi = items.length > 1
  $('#reviewBar').hidden = !multi
  const option = options[choice]
  $('#viewTabs').replaceChildren()
  items.forEach((v, i) => {
    const b = document.createElement('button')
    b.textContent = letter(i)
    b.ariaLabel = '查看视图 ' + letter(i)
    pressed(b, active === v)
    b.onclick = () => visit(v)
    $('#viewTabs').append(b)
  })
  const measurements = option.edges.map((e) => e.name + '  ' + e.value.toFixed(1) + '°')
  $('#relation').textContent = '估计  ' + measurements.join('  ·  ')
  $('#relation').title = option.edges
    .map((e) => e.name + ' 论文标注 ' + e.target + '°，偏差 ' + e.error.toFixed(1) + '°')
    .join(' / ')
  $('#solution').replaceChildren(...options.map((v, i) => new Option(v.name, String(i))))
  $('#solution').value = String(choice)
  const issues = warnings(session)
  $('#alertBadge').hidden = !issues.length
  $('#alertBadge').title = issues.join('  ')
  $('#alertBadge').textContent = items.some((v) => v.quality?.overridden)
    ? '已跳过拦截 · 查看'
    : issues.some((t) => t.includes('翻面'))
      ? '可能翻面 · 查看'
      : option.edges.some((e) => e.error > 15)
        ? '转角不符 · 查看'
        : issues.some((t) => t.includes('接近'))
          ? '多解 · 复核'
          : '选区提醒 · 查看'
  $('#method').textContent = multi
    ? '标注 ' + option.edges.map((e) => e.target + '°').join(' / ') + ' · 详情'
    : '匹配详情'
  colorStatus()
}
function renderStrip(item) {
  const strip = $('#strip')
  const list = item.demo ? slots.filter((v) => v.pageKey === item.pageKey) : session.items
  strip.replaceChildren()
  strip.hidden = list.length < 2
  strip.classList.toggle('two', list.length === 2)
  strip.classList.toggle('three', list.length === 3)
  list.forEach((v, i) => {
    const b = document.createElement('button')
    const { width, height } = v.canvas
    b.append(
      crop(v.canvas, [0, 0, width, height], 200),
      item.demo ? v.figure + ' · ' + v.view : '视图 ' + letter(i)
    )
    b.onclick = () => {
      if (session.items.includes(v)) visit(v)
      else showDemo(v)
    }
    pressed(b, v === item)
    strip.append(b)
  })
}
function visit(item) {
  ++ticket
  $('#loading').hidden = true
  renderPanel(item)
}
function renderPanel(item) {
  spin(false)
  const { model, results, items, choice, options } = session
  const i = items.indexOf(item),
    result = results[i]
  const style = active === item && viewer.model === model ? viewer.style : item.style
  viewer.show(model, result, style, options[choice].indices[i], displayPalette())
  active = item
  $('#crop').replaceChildren(item.canvas)
  $('#original').title = '恢复所选候选视角'
  $('#figureName').hidden = !item.demo
  $('#switchFigure').value = item.pageKey || '1'
  $('#startPaper').hidden = !item.demo
  $('#pageName').hidden = !!item.demo
  $('#pageName').textContent = item.page ? '第 ' + item.page + ' 页' : '选区'
  const trpc = item.pageKey === 'trpc'
  $('#title').textContent = model.known
    ? cases[model.id].title
    : model.id === '6G1K'
      ? '斑马鱼 TRPC4 四聚体'
      : 'PDB ' + model.id + ' 结构'
  $('#pdbId').textContent = model.id
  $('#pdb').href = 'https://www.rcsb.org/structure/' + model.id
  $('#customSource').textContent = item.name || ''
  for (const id of ['#source', '#credit']) $(id).hidden = !item.demo
  for (const id of ['#caseActions', '#customSource']) $(id).hidden = item.demo
  $('#source a').href = trpc
    ? 'https://doi.org/10.7554/eLife.36615'
    : 'https://doi.org/10.1038/s41467-019-10507-3'
  $('#source a').innerHTML =
    (trpc
      ? 'Vinayagam et al. <em>·</em> eLife <em>·</em> 2018'
      : 'Zhang et al. <em>·</em> Nature Communications <em>·</em> 2019') +
    ' <i data-lucide="arrow-up-right"></i>'
  $('#attribution').textContent = trpc
    ? '图源 Vinayagam et al. (2018), Fig. 2，选区展示'
    : '图源 Zhang et al. (2019), Fig. 1 & 7，选区展示'
  renderStrip(item)
  $$('#styles button').forEach((b) => pressed(b, b.dataset.style === style))
  $('#another').hidden = !!item.fromProject
  $('#library').disabled = $('#edit').disabled = $('#export').disabled = false
  $('#problem').hidden = true
  $('[data-style=cylinder]').disabled = !model.hasProtein
  matchBar()
  legend()
  // Adding view and palette controls can resize the viewport. Fit at the
  // final size so the first frame and the Home action use the same center.
  viewer.stage.handleResize()
  viewer.home()
}
async function prepare(items, angles, job, start = items[0], state = null) {
  const id = start.id
  const model = viewer.model?.id === id ? viewer.model : await loadStructure(id)
  try {
    if (job !== ticket) return
    const results = await Promise.all(
      items.map(async (item) => {
        if (item.cached) return item.cached
        const result = await estimate(model, item.canvas, item.style)
        if (item.demo) item.cached = result
        return result
      })
    )
    if (job !== ticket || (state ? !$('#shelf') || !sheet.open : !start.demo && !$('#importer').open))
      return
    const next = makeSession(model, items, results, angles)
    next.colors(0)
    if (session) next.auto = session.auto
    if (state) applyProject(next, state)
    session = next
    renderPanel(start)
    if (state) {
      restoreCamera(viewer, state)
      pressed($('#label'), viewer.showLabels)
      $$('#styles button').forEach((b) => pressed(b, b.dataset.style === state.style))
      if (state.focus >= 0) selectGroup(state.focus)
    }
  } finally {
    if (model !== viewer.model) model.structure.dispose()
  }
}
async function showDemo(item) {
  if (!viewer || !item) return
  const job = ++ticket
  const items = slots.filter((v) => v.pageKey === item.pageKey && v.figure === item.figure)
  const angles = item.pageKey === 'trpc' ? [90, 180] : items.length === 2 ? [90] : []
  $('#loading span').textContent =
    items.length > 1 ? '正在联合匹配 ' + items.length + ' 个视图' : '正在匹配论文视角'
  $('#loading').hidden = items.every((v) => v.cached)
  try {
    await prepare(items, angles, job, item)
  } catch (e) {
    if (job === ticket) {
      if (active) $('#switchFigure').value = active.pageKey || '1'
      problem(e)
    }
  } finally {
    if (job === ticket) $('#loading').hidden = true
  }
}
function problem(e) {
  console.error(e)
  $('#problem').hidden = false
  $('#problem').textContent = e.message || '结构无法载入，请检查浏览器的 WebGL 支持。'
  $('#loading').hidden = true
}
function goHome() {
  if (!active) return
  spin(false)
  viewer.home()
  if (viewer.focus >= 0) selectGroup(-1)
  if (innerWidth <= 900) $('#scene').scrollIntoView({ block: 'center', behavior: 'smooth' })
}
function expand(value) {
  $('#scene').classList.toggle('full', value)
  document.body.style.overflow = value ? 'hidden' : ''
  $('#full').innerHTML = value ? '<i data-lucide="minimize"></i>' : '<i data-lucide="maximize"></i>'
  $('#full').ariaLabel = $('#full').title = value ? '退出全屏' : '全屏'
  drawIcons()
}
function toggleMenu(value) {
  $('#exportMenu').hidden = !value
  $('#export').setAttribute('aria-expanded', String(value))
}
function controls() {
  $('#library').onclick = () => {
    spin(false)
    library({
      modal,
      session,
      active,
      viewer,
      slots,
      restore: async ({ items, angles, state }) => {
        $('#loading').hidden = true
        await prepare(items, angles, ++ticket, items[state.selected], state)
      }
    })
  }
  $('#edit').onclick = () => {
    const current = session
    editLabels(modal, current, (edits) => {
      if (current !== session) return
      session.edits = edits
      const focus = viewer.focus
      viewer.focus = -1
      viewer.setPalette(displayPalette())
      legend()
      if (focus >= 0) selectGroup(focus)
      colorStatus()
      viewer.annotate()
    })
  }

  $('#brand').onclick = $('#demo').onclick = () => showDemo(slots[0])
  $('#home').onclick = $('#original').onclick = goHome
  $('#play').onclick = () => spin(!spinning)
  $('#viewport').addEventListener('pointerdown', () => spin(false))
  $('#plus').onclick = () => viewer.zoom(true)
  $('#minus').onclick = () => viewer.zoom(false)
  $('#label').onclick = () => {
    viewer.showLabels = !viewer.showLabels
    pressed($('#label'), viewer.showLabels)
    viewer.annotate()
  }
  $('#clear').onclick = () => selectGroup(-1)
  $('#full').onclick = () => expand(!$('#scene').classList.contains('full'))
  $$('#styles button').forEach(
    (b) =>
      (b.onclick = () => {
        if (!active) return
        viewer.setStyle(b.dataset.style)
        $$('#styles button').forEach((el) => pressed(el, b === el))
      })
  )
  $('#export').onclick = () => toggleMenu($('#exportMenu').hidden)
  document.addEventListener('click', (e) => {
    if (!$('#exportWrap').contains(e.target)) toggleMenu(false)
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
      toggleMenu(false)
      if ($('#scene').classList.contains('full')) expand(false)
    }
  })
  $('#png').onclick = async () => {
    spin(false)
    toggleMenu(false)
    try {
      await saveImage(viewer)
    } catch (e) {
      toast('无法保存图像。' + e.message)
    }
  }
  $('#mvs').onclick = () => {
    spin(false)
    toggleMenu(false)
    saveScene(viewer)
  }
  $('#switchFigure').onchange = (e) => showDemo(slots.find((s) => s.pageKey === e.target.value))
  $('#expand').onclick = () => {
    if (!active) return
    const figure = figures[active.pageKey]
    modal(
      active.pageKey === 'trpc'
        ? 'Vinayagam et al. (2018) · Figure 2'
        : active.demo
          ? 'Zhang et al. (2019) · Figure ' + active.pageKey
          : '导入的选区',
      '',
      true
    )
    const img = new Image()
    img.src = active.demo ? figure.src : active.canvas.toDataURL()
    img.alt = active.demo ? '论文完整插图 ' + active.pageKey : '导入图片的选区'
    const area = document.createElement('div')
    area.className = 'original-figure'
    area.append(img)
    if (active?.demo) {
      for (const item of slots.filter((s) => s.pageKey === active.pageKey)) {
        const b = document.createElement('button'),
          [x, y, w, h] = item.rect
        b.title = b.ariaLabel = '打开图 ' + item.figure + ' · ' + item.view
        Object.assign(b.style, {
          left: (100 * x) / figure.width + '%',
          top: (100 * y) / figure.height + '%',
          width: (100 * w) / figure.width + '%',
          height: (100 * h) / figure.height + '%'
        })
        b.onclick = () => {
          sheet.close()
          showDemo(item)
        }
        area.append(b)
      }
    }
    $('#body').append(area)
    if (active.demo) {
      const foot = document.createElement('p')
      foot.className = 'sub'
      foot.textContent = '点选虚线框，打开对应的三维结构。'
      $('#body').append(foot)
    }
  }
  $('#details').onclick = $('#colors').onclick = $('#alertBadge').onclick = details
  $('#solution').onchange = () => chooseSolution(Number($('#solution').value))
  $('#estimated').onclick = () => setAuto(true)
  $('#default').onclick = () => setAuto(false)
  $('#analysis').onclick = () => {
    toggleMenu(false)
    download(
      new Blob([JSON.stringify(analysisData(session), null, 2)], { type: 'application/json' }),
      viewer.model.id + '-match.json'
    )
  }
  $('#shareDemo').onclick = async () => {
    const url = demoLink()
    try {
      await navigator.clipboard.writeText(url)
      toast('已复制 Cas13d 示例链接，不含你的文件。')
    } catch {
      window.prompt(localize('请复制以下示例链接'), url)
    }
  }
  $('#guide').onclick = () =>
    modal(
      '使用指南',
      '<p><b>在 PDF 原文里旋转</b><br>点击「打开 PDF」或「试读 Cas13d 示例」。点击原文里的 3D 框，拖动即可旋转。紫色为实验结构，青色为预测模型，橙色为推测匹配。点编号可以查看图注与依据，或更换模型。漏掉的图可用「框选」补充。视角为估计值。按 Esc 返回，关闭 PDF 后不保留临时改动。</p>' +
        '<p><b>从论文图开始</b><br>点原图右上角展开，选择虚线框查看对应的三维结构。左上方的 Fig. 1 菜单可以切到 Fig. 7。拖动旋转，滚轮缩放，右键平移。点击原图或「论文视角」随时复位。选择 TRPC4 可查看三视图示例。</p>' +
        '<p><b>读懂颜色与标注</b><br>点选结构域高亮，其他区域会暂时变灰。再次点选恢复。标注线连接到靠近各域中心的已建模骨架点。</p>' +
        '<p><b>试自己的论文</b><br>导入 PDF 或截图，点选或框选一个白底、彩色的完整分子视图，然后确认 PDB 编号。支持粘贴截图和图注。带圆点的编号有存档线索，点选后可核对 PDF 页码和上下文。非示例结构按链取色。灰度图和空白选区会被拦截，疑似示意图需要确认。</p><p><b>联合匹配</b><br>选择 A 并确认编号，点「固定 A，继续选择 B」，填写论文中 A 到 B 的转角，再选 B。可以再固定 B 选择 C。两到三幅图应为同一结构和配色。在结果中切换独立与联合方案，核对原图和三维模型。角度只用于约束，不代表绝对方向已验证。</p><p><b>自动取色</b><br>按可见链或已知结构域投影采样。点「已取色」查阅各组证据，也可改用默认色。</p>' +
        '<p><b>编辑与续读</b><br>点「编辑标注」修改名称或颜色。手动颜色优先，可在编辑中还原。用「我的项目」保存或下载含选区的文件，稍后可从当前视角继续。项目不含整份 PDF 或外部坐标。</p>' +
        '<p><b>保存视角</b><br>导出 PNG，或把 MVSJ 文件拖进 <a href="https://molstar.org/viewer/" target="_blank" rel="noopener">Mol* Viewer</a>。后者会联网加载坐标，显示风格可能略有不同。</p>' +
        '<p><b>键盘操作</b><br>聚焦模型后按方向键旋转，＋ / － 缩放，Home 复位，Esc 退出全屏。</p>'
    )
  $('#about').onclick = () => {
    modal(
      '数据与开源许可',
      '<p><b>示例论文</b><br>Zhang et al. (2019). Two HEPN domains dictate CRISPR RNA maturation and target cleavage in Cas13d. <i>Nature Communications</i> 10, 2544. <a target="_blank" rel="noopener" href="https://doi.org/10.1038/s41467-019-10507-3">原文</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>。保留原图 1、7，选区展示和配准。</p>' +
        '<p><b>三视图示例</b><br>Vinayagam et al. (2018). Electron cryo-microscopy structure of the canonical TRPC4 ion channel. eLife 7:e36615. <a href="https://elifesciences.org/articles/36615#fig2" target="_blank" rel="noopener">图 2</a>，CC BY 4.0，按子图裁剪。使用公开的 <a href="https://www.rcsb.org/structure/6G1K" target="_blank" rel="noopener">6G1K</a> 坐标。</p>' +
        '<p><b>坐标</b><br><a href="https://www.rcsb.org/structure/6IV9" target="_blank" rel="noopener">PDB 6IV9</a>，Zhang B., Ye Y.M., Ye W.W. &amp; OuYang S.Y.，以及 <a href="https://www.rcsb.org/structure/6E9F" target="_blank" rel="noopener">PDB 6E9F</a>，Zhang C. &amp; Lyumkis D. · wwPDB，CC0。仅绘制聚合物。6E9F 的结构域范围据 <a href="https://doi.org/10.1016/j.cell.2018.09.001" target="_blank" rel="noopener">Zhang et al. (2018)</a> 图 1A。</p>' +
        '<p>FigOrbit 源代码采用 MIT 许可。使用 NGL、PDF.js、Lucide 构建。PDF、图注和截图在本机处理。导入其他编号时浏览器会向 RCSB 请求相应坐标。</p><details><summary>代码与依赖许可文本</summary></details>'
    )
    $('#body details').append($('#licenses').content.cloneNode(true))
  }
}
function details() {
  if (!active) return
  const { choice, items, options, model, results } = session
  const selected = options[choice]
  const palette = session.colors(choice)
  const multi = items.length > 1
  const source =
    active.pageKey === 'trpc'
      ? '图 2b 的 TRPC4 四聚体对应 6G1K。四重对称性可造成多解。'
      : active.pageKey === '7'
        ? '图 ' + active.figure + ' 明示 ' + model.id + '，已人工核对。'
        : active.demo
          ? '图 1 根据同文图 7b 的标注人工选定 6IV9。文中还列出了 6IV8。'
          : '导入时指定 ' + model.id + '。请核对构象和组装体。'
  modal('匹配与配色依据', '')
  const body = $('#body')
  function paragraph(title, message) {
    const p = document.createElement('p'),
      strong = document.createElement('b')
    strong.textContent = title
    p.append(strong, document.createElement('br'), message)
    body.append(p)
    return p
  }
  function table(headers) {
    const el = document.createElement('table'),
      row = el.insertRow()
    headers.forEach((t) => {
      const h = document.createElement('th')
      h.textContent = t
      row.append(h)
    })
    body.append(el)
    return (values) => {
      const r = el.insertRow()
      values.forEach((t) => r.insertCell().append(t))
    }
  }
  const issues = warnings(session)
  if (issues.length) paragraph('核对提醒', issues.join(' ')).className = 'caution'
  paragraph('结构来源', source + ' 使用第一个模型，读取 ' + model.points.length + ' 个骨架点。')
  if (multi) {
    paragraph(
      items.length + ' 视图 · ' + selected.name,
      '按各图的视觉得分和相邻视图的标注转角联合排序。转角用于选择候选，仅凭偏差无法判定绝对方向。拖动模型不会改变下表。'
    )
    const row = table(['视图', '论文角度', '独立首选', '当前组合', '偏差'])
    selected.edges.forEach((e, i) =>
      row([
        e.name,
        e.target + '°',
        options[1].edges[i].value.toFixed(1) + '°',
        e.value.toFixed(1) + '°',
        e.error.toFixed(1) + '°'
      ])
    )
  }
  paragraph(
    '视角候选',
    items
      .map(
        (v, i) =>
          letter(i) +
          ' · ' +
          (results[i].colored ? '色标和轮廓' : '仅轮廓') +
          ' · 候选 ' +
          (selected.indices[i] + 1) +
          '/' +
          results[i].poses.length
      )
      .join('　')
  )
  const actions = document.createElement('div')
  actions.className = 'choices'
  options.forEach((o, i) => {
    const b = document.createElement('button')
    b.textContent = o.name
    pressed(b, i === choice)
    b.onclick = () => {
      sheet.close()
      chooseSolution(i)
    }
    actions.append(b)
  })
  body.append(actions)
  paragraph(
    session.auto ? '自动取色' : '当前显示默认色',
    '按候选视角投影可见骨架点，汇总各图的颜色。取色不足或冲突的分组沿用默认色。下表为投影网格中的有色采样数。' +
      (model.known
        ? '分组范围来自 ' + cases[model.id].legend + '，边界计入前一段。'
        : '按链分组，未推断链内结构域。')
  )
  if (session.edits.some((e) => e.color))
    paragraph('手动配色', '模型以手动颜色为准。下表保留修改前的自动取色依据。')
  const swatch = (color) => {
    const span = document.createElement('span')
    span.className = 'colorCode'
    const dot = document.createElement('span')
    dot.className = 'swatch'
    dot.style.background = color
    span.append(dot, color.toUpperCase())
    return span
  }
  const row = table(['分组', '默认色', '自动取色', '采样'])
  model.groups.forEach((g, i) => {
    const c = palette[i]
    const group = document.createElement('span')
    if (g.name !== g.baseName) group.translate = false
    group.textContent = g.name
    group.title = g.detail
    row([
      group,
      swatch(session.defaults[i]),
      c.reliable ? swatch(c.color) : '保留默认',
      String(c.support)
    ])
  })
}
function chooseSolution(i) {
  if (!session || !session.options[i]) return
  session.choice = i
  visit(active)
}

async function init() {
  drawIcons()
  await Promise.all(Object.values(figures).map((f) => f.decode()))
  const trpc = example.views.slice(3).map((v, i) => ({
    figure: '2b',
    id: '6G1K',
    view: ['左', '中', '右'][i],
    pageKey: 'trpc',
    style: 'cartoon',
    rect: v.rect
  }))
  for (const item of [...panels, ...trpc]) {
    const canvas = crop(figures[item.pageKey], item.rect)
    canvas.setAttribute('role', 'img')
    canvas.ariaLabel = '图 ' + item.figure + '，' + item.id + ' ' + item.view + '视图'
    slots.push({ ...item, canvas, demo: true, quality: inspectFigure(pixels(canvas)) })
  }
  $('#crop').append(slots[0].canvas)
  controls()
  const openPaper = setupImport(
    async ({ items, angles }) => {
      const job = ++ticket
      $('#loading').hidden = true
      await prepare(items, angles, job)
    },
    async () =>
      new File(
        [await (await fetch(trpcImage)).blob()],
        'TRPC4 · Vinayagam et al. 2018 · Fig. 2 · CC BY 4.0.jpg',
        { type: 'image/jpeg' }
      ),
    () => spin(false)
  )
  setupAtlas()
  const preview = () => openPaper(paperSample(figures[1], figures[7]))
  $('#samplePaper').onclick = $('#tryPaper').onclick = preview
  viewer = new MolecularView()
  setupStudios(() => spin(false), () => viewer.model?.id)
  function fromLink() {
    if (location.hash === '#paper' && !document.querySelector('dialog[open]')) preview()
  }
  window.addEventListener('hashchange', fromLink)
  fromLink()
  await showDemo(slots[0])
}
init().catch(problem)
