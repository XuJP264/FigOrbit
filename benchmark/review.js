import { $, $$, drawIcons, download } from '../src/util.js'
import { loadStructure } from '../src/structure.js'
import { MolecularView } from '../src/viewer.js'
import { sceneData } from '../src/export.js'
import { angle } from '../src/match.js'

// Coordinates are local. Keep the report offline even if an asset is missing.
globalThis.offlineOnly = () => {
  throw Error('缺少离线坐标')
}
const { replay, quality } = assets.analysis
let joint = false,
  paint = true
const { stats: s, papers, threshold } = assets.results
const fmt = (n) => (Number.isFinite(n) ? n.toFixed(1) + '°' : '未匹配')
const pass = (v) => Number.isFinite(v) && v <= threshold
const put = (id, t) => ($(id).textContent = t)
const toggle = (id, flag) => $(id).setAttribute('aria-pressed', String(flag))
const numbering = (i) => String(i).padStart(2, '0')
const entries = papers.flatMap((p) =>
  p.pairs.map((pair) => {
    const group = replay.groups.find(
      (g) => g.pdb === p.pdb && g.pairs.some((e) => e.a === pair.a && e.b === pair.b)
    )
    const after = group.pairs.find((e) => e.a === pair.a && e.b === pair.b).after
    const indices = [pair.a, pair.b].map((i) => group.views.find((v) => v.index === i).poseIndex)
    return { p, pair, group, after, indices }
  })
)
const residual = (entry) => (joint ? entry.after.error : entry.pair.error)
const initial = () => (joint ? [...current.indices] : [0, 0])
const recommended = () => choices.every((n, i) => n === initial()[i])
const selectedColors = () =>
  joint && paint && recommended() && current.group.colors
    ? current.group.colors.map((c) => c.color)
    : null
const labelFor = (level) => ({ ok: '可用', warn: '提醒', reject: '拦截' })[level]

let density = false,
  rows = [],
  current,
  side = 0,
  choices = [0, 0],
  generation = 0,
  viewer
drawIcons()
put('#intro', s.papers + ' 篇论文  /  ' + s.views + ' 个视图  /  ' + s.all.total + ' 对角度')
put('#atomic', '模型与表面 · ' + s.modelViews)
put('#density', '密度图 · ' + (s.views - s.modelViews))
put(
  '#scope',
  '按公开许可和可读的角度标签选取 ' +
    s.papers +
    ' 篇论文。同一视图可能出现在两对中。所有论文均独立于内置 Cas13d 样例，样本为人工选取，不代表所有论文。'
)
put(
  '#baseline',
  '模型与表面组中有 ' +
    s.model.within +
    '/' +
    s.model.total +
    ' 对在阈值内。若两次方向独立且均匀随机，理论上约为 ' +
    s.model.expectedCount.toFixed(1) +
    ' 对。密度图用原子坐标近似，单列为压力测试，未重建密度。7ADO 的图注只说明表面表示，无法确认生成表面的具体方式。'
)
put(
  '#ids',
  '原版全文规则在 ' +
    s.withID +
    '/' +
    s.papers +
    ' 篇中包含目标，' +
    s.ambiguous +
    ' 篇有多个候选。看过这些样例后增设的存档规则在 ' +
    s.recordHit +
    ' 篇中找到目标，其中 ' +
    s.uniqueRecord +
    ' 篇只提取出目标。两种结果均未检验自动绑定子图的正确率。'
)
put(
  '#regions',
  '对出版方原图运行彩色区域检测，' +
    s.proposed +
    ' 个候选框中有 ' +
    s.located +
    ' 个和指定视图一对一匹配，交并比至少为 0.5。未标记的其他区域可能也有结构，无法统计精确率。'
)
const controlRows = quality.counts.filter((c) => c.group === 'schematic')
put(
  '#negative',
  '单独选取 ' +
    s.controls +
    ' 张彩色示意图。手工提供同文 PDB 和选框后，有 ' +
    s.controlsWithPoses +
    ' 张也返回了候选。新版先检查图像，原图默认拦截 ' +
    controlRows[0].reject +
    ' 张，压缩到最长边 300 像素并按 JPEG 质量 68 编码后拦截 ' +
    controlRows[1].reject +
    ' 张、提醒 ' +
    controlRows[1].warn +
    ' 张。规则参考了这些样例。'
)
$('#guide').onclick = () => {
  if (!$('#examples').childElementCount)
    for (const p of papers) {
      if (!p.control) continue
      const a = document.createElement('a'),
        c = document.createElement('canvas'),
        img = new Image()
      a.href = 'https://doi.org/' + p.doi
      a.target = '_blank'
      a.rel = 'noopener'
      const [, , w, h] = p.control.rect
      c.width = 340
      c.height = Math.round((340 * h) / w)
      img.onload = () => c.getContext('2d').drawImage(img, ...p.control.rect, 0, 0, c.width, c.height)
      img.src = assets.images[p.pdb]
      a.append(
        c,
        p.control.name +
          ' · ' +
          labelFor(
            quality.examples.find((e) => e.group === 'schematic' && e.id === p.pdb).results.original
              .level
          ),
        document.createElement('br'),
        p.citation + ' · ' + p.control.figure
      )
      $('#examples').append(a)
    }
  $('#sheet').showModal()
}
$$('[data-close]').forEach((b) => (b.onclick = () => b.closest('dialog').close()))
$('#json').onclick = () =>
  download(
    new Blob([JSON.stringify(assets.results, null, 2)], { type: 'application/json' }),
    'FigOrbit-results.json'
  )
$('#dataV3').onclick = () =>
  download(
    new Blob([JSON.stringify(assets.analysis, null, 2)], { type: 'application/json' }),
    'FigOrbit-v3-results.json'
  )
const label = (name) =>
  name
    .split('-')
    .map(
      (w) =>
        ({
          left: '左',
          middle: '中',
          center: '中',
          right: '右',
          side: '侧面',
          front: '正面',
          back: '背面',
          bottom: '下',
          top: '上',
          density: '密度',
          model: '模型',
          axial: '轴向'
        })[w] || w
    )
    .join(' · ')
function mode(next, target, start = 0) {
  density = next
  toggle('#atomic', !density)
  toggle('#density', density)
  toggle('#independent', !joint)
  toggle('#joint', joint)
  put(
    '#summaryNote',
    joint
      ? '已使用论文标角进行排序。残差衡量与输入条件的一致性，无法验证绝对朝向。'
      : '逐图独立匹配。比较相对转角时，仍需检查模型的朝向、旋转轴与可见链。'
  )
  const stats = joint ? replay.stats[density ? 'density' : 'model'].after : density ? s.density : s.model
  put('#pass', stats.within + ' / ' + stats.total)
  put('#median', fmt(stats.median))
  const filter = $('#filter').value
  rows = entries.filter(
    (entry) =>
      entry.pair.density === density &&
      (filter === 'all' || (filter === 'hit') === pass(residual(entry)))
  )
  $('#list').replaceChildren()
  rows.forEach(({ p, pair }, i) => {
    const button = document.createElement('button')
    button.className = 'item'
    const badge = document.createElement('span'),
      id = document.createElement('b'),
      ref = document.createElement('span'),
      err = document.createElement('strong')
    badge.textContent = numbering(i + 1)
    id.textContent = p.pdb
    ref.textContent = pair.reference + '°'
    err.textContent = fmt(residual(rows[i]))
    err.className = pass(residual(rows[i])) ? 'ok' : 'miss'
    button.append(badge, id, ref, err)
    button.title =
      p.figure +
      ' · ' +
      p.views[pair.a].name +
      ' → ' +
      p.views[pair.b].name +
      ' · 角度残差 ' +
      err.textContent
    button.onclick = () => select(i)
    $('#list').append(button)
  })
  select(Math.max(0, rows.indexOf(target)), start)
}
function select(i, start = 0) {
  const index = (i + rows.length) % rows.length
  current = rows[index]
  choices = initial()
  side = start
  put('#index', numbering(index + 1) + ' / ' + numbering(rows.length))
  $$('.item').forEach((btn, j) => btn.setAttribute('aria-pressed', String(index === j)))
  const list = $('#list'),
    active = list.children[index]
  if (!active) return
  if (
    active.offsetTop < list.scrollTop ||
    active.offsetTop + active.offsetHeight > list.scrollTop + list.clientHeight
  )
    list.scrollTop = Math.max(0, active.offsetTop - list.clientHeight / 3)
  if (
    active.offsetLeft < list.scrollLeft ||
    active.offsetLeft + active.offsetWidth > list.scrollLeft + list.clientWidth
  )
    list.scrollLeft = Math.max(0, active.offsetLeft - list.clientWidth / 4)
  const { p, pair } = current
  put('#pdb', p.pdb)
  $('#pdb').href = 'https://www.rcsb.org/structure/' + p.pdb
  $('#orig').href = p.imageUrl
  put('#fig', p.figure)
  $('#source').href = 'https://doi.org/' + p.doi
  put('#source span', p.citation)
  put('#title', p.title)
  put('#credit', p.citation + ' · ' + p.figure + ' · CC BY 4.0')
  put('#first', 'A · ' + label(p.views[pair.a].name))
  put('#second', 'B · ' + label(p.views[pair.b].name))
  put('#chains', p.chains.length + ' 条链')
  put('#evidence', p.evidence)
  const record = [...new Set(p.records.map((e) => e.id))]
  put(
    '#records',
    '存档线索  ' +
      (record
        .map((id) => id + ' (p. ' + p.records.findLast((e) => e.id === id).page + ')')
        .join('   ·   ') || '无')
  )
  if ($('#image').src !== assets.images[p.pdb]) $('#image').src = assets.images[p.pdb]
  showSide(side)
}
function displayAngle() {
  const { p, pair } = current
  const a = p.views[pair.a].poses[choices[0]],
    b = p.views[pair.b].poses[choices[1]]
  const n = a && b ? angle(a.r, b.r) : null
  const error = n == null ? null : Math.abs(pair.reference - n)
  const first = recommended()
  put('#ref', pair.reference + '°')
  put(
    '#combination',
    first
      ? joint
        ? '联合转角'
        : '首选转角'
      : 'A' + (choices[0] + 1) + ' × B' + (choices[1] + 1) + ' 转角'
  )
  put('#prediction', fmt(n))
  put('#error', fmt(error))
  put('#status', error == null ? '无结果' : pass(error) ? '15° 以内' : '超过 15°')
  $('#status').className = pass(error) ? 'ok' : 'miss'
  $('#reset').hidden = first
  put('#reset', joint ? '恢复推荐' : '恢复首选')
  const { colors = [], warning } = current.group
  const supported = colors.filter((c) => c.reliable).length
  $('#palette').hidden = !joint || !first
  put('#palette', paint ? '已取色 ' + supported + '/' + colors.length : '默认色')
  toggle('#palette', paint)
  $('#palette').title = '切换自动取色 / 默认色'
  $('#chains').hidden = joint && first
  const qualityResult = quality.examples.find((e) => e.id === p.pdb && e.view === selectedView().name)
    ?.results.original
  const issue = qualityResult?.level !== 'ok' ? qualityResult?.reason : ''
  const context = joint
    ? '独立首选 ' +
      fmt(pair.predicted) +
      '  ·  联合推荐 ' +
      fmt(current.after.predicted) +
      '  ·  同组 ' +
      current.group.views.length +
      ' 个视图。' +
      warning
    : ''
  put('#methodInfo', [context, issue].filter(Boolean).join(' '))
  $('#methodInfo').hidden = !context && !issue
}
function selectedView() {
  return current.p.views[side ? current.pair.b : current.pair.a]
}
function drawPaper() {
  const v = selectedView(),
    img = $('#image')
  if (!img.complete || !img.naturalWidth) return
  const [, , w, h] = v.rect
  const crop = $('#crop')
  crop.width = w
  crop.height = h
  crop.getContext('2d').drawImage(img, ...v.rect, 0, 0, w, h)
  crop.setAttribute('aria-label', current.p.figure + ' · ' + label(v.name) + ' 论文裁图')
}
$('#image').onload = drawPaper
function updatePose() {
  $$('#poses button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === choices[side])))
  displayAngle()
  if (viewer?.model?.id === current.p.pdb && viewer.result === selectedView()) {
    const colors = selectedColors()
    if (viewer.model.groups.some((g, i) => g.color !== (colors?.[i] ?? g.baseColor)))
      viewer.setPalette(colors)
    viewer.home(choices[side])
  }
}
function showSide(i) {
  side = i
  toggle('#first', i === 0)
  toggle('#second', i === 1)
  const v = selectedView()
  drawPaper()
  put(
    '#viewInfo',
    (v.density ? '冷冻电镜密度' : v.surface ? '表面或叠加' : '原子模型') +
      ' · ' +
      v.rect.slice(2).join(' × ') +
      ' px'
  )
  $('#poses').replaceChildren()
  v.poses.forEach((_, k) => {
    const b = document.createElement('button')
    b.textContent = k + 1
    b.setAttribute('aria-label', '候选 ' + (k + 1))
    b.onclick = () => {
      choices[side] = k
      updatePose()
    }
    $('#poses').append(b)
  })
  updatePose()
  loadView(current.p, v)
}
async function loadView(p, v) {
  const key = ++generation
  const loading = $('#loading')
  loading.hidden = false
  loading.textContent = '载入坐标…'
  for (const b of $$('.modelControl')) b.disabled = true
  try {
    if (!v.poses.length) throw Error(v.failure || '未得到视角')
    if (!viewer) {
      viewer = new MolecularView()
      viewer.showLabels = false
    }
    const model = viewer.model?.id === p.pdb ? viewer.model : await loadStructure(p.pdb)
    if (key !== generation) {
      if (model !== viewer.model) model.structure.dispose()
      return
    }
    const colors = selectedColors()
    if (viewer.model === model) {
      viewer.result = v
      if (
        viewer.style !== $('#style').value ||
        model.groups.some((g, i) => g.color !== (colors?.[i] ?? g.baseColor))
      ) {
        viewer.setPalette(colors, false)
        viewer.setStyle($('#style').value)
      }
    } else viewer.show(model, v, $('#style').value, choices[side], colors)
    viewer.home(choices[side])
    for (const b of $$('.modelControl')) b.disabled = false
    loading.hidden = true
  } catch (e) {
    if (key === generation) loading.textContent = e.message + ' 仍可浏览论文图和角度数据。'
  }
}
for (const b of $$('#home,#style,#export')) b.classList.add('modelControl')
$('#home').onclick = updatePose
$('#style').onchange = () => viewer.setStyle($('#style').value)
$('#export').onclick = () =>
  download(
    new Blob([JSON.stringify(sceneData(viewer), null, 2)], { type: 'application/json' }),
    current.p.pdb + '-' + selectedView().name + '.mvsj'
  )
$('#reset').onclick = () => {
  choices = initial()
  updatePose()
}
function changeMode(next) {
  joint = next
  $('#filter').value = 'all'
  mode(density, current, side)
}
$('#joint').onclick = () => changeMode(true)
$('#independent').onclick = () => changeMode(false)
$('#palette').onclick = () => {
  paint = !paint
  viewer?.setPalette(selectedColors())
  displayAngle()
}
$('#first').onclick = () => showSide(0)
$('#second').onclick = () => showSide(1)
$('#switch').onclick = () => showSide(1 - side)
$('#prev').onclick = () => select(rows.indexOf(current) - 1)
$('#next').onclick = () => select(rows.indexOf(current) + 1)
$('#filter').onchange = () => mode(density, current)
$('#atomic').onclick = () => mode(false)
$('#density').onclick = () => mode(true)
$('#full').onclick = () => {
  const { p, pair } = current
  put('#regionsMap', '')
  p.views.forEach((v, k) => {
    const [x, y, w, h] = v.rect,
      [W, H] = p.size,
      b = document.createElement('button')
    const active = pair.a === k || pair.b === k
    b.textContent = pair.a === k ? 'A' : pair.b === k ? 'B' : ''
    b.title = label(v.name)
    b.setAttribute('aria-label', p.pdb + ' ' + label(v.name))
    b.className = active ? 'mapped' : ''
    Object.assign(b.style, {
      left: (x / W) * 100 + '%',
      top: (y / H) * 100 + '%',
      width: (w / W) * 100 + '%',
      height: (h / H) * 100 + '%'
    })
    b.onclick = () => {
      const entry = active ? current : entries.find((e) => e.p === p && [e.pair.a, e.pair.b].includes(k))
      $('#original').close()
      if (active) {
        showSide(pair.a === k ? 0 : 1)
        return
      }
      $('#filter').value = 'all'
      mode(entry.pair.density, entry)
      if (entry.pair.b === k) showSide(1)
    }
    $('#regionsMap').append(b)
  })
  $('#original').showModal()
}
// Start at the first entry in accession order, including failures.
mode(false)
