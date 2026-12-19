const $ = (id) => document.getElementById(id)
const { results, bootstrap, predictions, assets } = JSON.parse($('data').textContent)
const methods = ['independent', 'joint']
const labels = ['独立匹配', '联合匹配']
const pairs = results.records.flatMap((record) =>
  record.pairs.map((p) => ({ ...p, pdb: record.pdb, title: record.title, colors: record.colors }))
)
const prediction = new Map(predictions.map((p) => [p.reference + p.method, p]))
const examples = pairs.filter((p) =>
  p.views.every((v) => methods.every((k) => prediction.has(v.filename + k)))
)
const fmt = (n) => (Number.isFinite(n) ? Number(n.toFixed(2)).toString() : '—')
const deg = (n) => (Number.isFinite(n) ? n.toFixed(1) + '°' : '—')
const status = (n) => (Number.isFinite(n) && n <= 15 ? 'good' : 'bad')
const worst = (m) => Math.max(...m.absoluteDeg)
const hits = (m) => m.absoluteDeg.filter((a) => status(a) === 'good').length
const measure = (n) => '<span class="' + status(n) + '">' + deg(n) + '</span>'
const escapeText = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
let active = pairs.find((p) => p.id === '1AO6_x135') ?? pairs[0],
  visible = pairs

const metrics = [
  ['absolutePercent', '单幅绝对朝向', (m) => hits(m), pairs.length * 2],
  ['bothPercent', '两幅均达标', (m) => Number(hits(m) === 2), pairs.length],
  ['relativeSO3Percent', '相对旋转', (m) => Number(status(m.relativeSO3Deg) === 'good'), pairs.length]
]
$('summary').innerHTML =
  '<div><b>PyMOL · 已知相机</b><strong>' +
  results.records.length +
  ' 个结构 · ' +
  pairs.length +
  ' 对图</strong><small>误差 ≤ 15° 的比例　独立 → 联合</small></div>' +
  metrics
    .map(([key, label, count, n]) => {
      const counts = methods.map((k) => pairs.reduce((s, p) => s + count(p[k]), 0))
      return (
        '<div>' +
        label +
        '<strong>' +
        fmt((counts[0] * 100) / n) +
        '% <em>→</em> <b>' +
        fmt((counts[1] * 100) / n) +
        '%</b></strong><small>' +
        counts[0] +
        ' / ' +
        n +
        '　→　' +
        counts[1] +
        ' / ' +
        n +
        '</small></div>'
      )
    })
    .join('')

for (const r of results.records) $('pdb').add(new Option(r.pdb, r.pdb))
function select(p) {
  active = p
  const list = $('pairs')
  list.innerHTML = visible
    .map(
      (v, i) =>
        '<button class="row" data-id="' +
        v.id +
        '" aria-pressed="' +
        (p === v) +
        '"><strong>' +
        v.pdb +
        (examples.includes(v) ? '<i title="可查看预测图"></i>' : '') +
        '</strong><span>' +
        v.axis.toUpperCase() +
        ' · ' +
        v.degrees +
        '°</span>' +
        methods.map((k) => measure(worst(v[k]))).join('') +
        '</button>'
    )
    .join('')
  for (const [i, b] of [...list.children].entries()) b.onclick = () => select(visible[i])
  $('count').textContent = visible.length + ' / ' + pairs.length
  $('prev').disabled = !p || visible.indexOf(p) < 1
  $('next').disabled = !p || visible.indexOf(p) === visible.length - 1
  if (!p) {
    $('heading').textContent = '未找到视图对'
    $('title').textContent = ''
    $('story').innerHTML = '请调整筛选条件。 <button id="clear">显示全部</button>'
    $('clear').onclick = () => {
      $('pdb').value = $('filter').value = ''
      filter()
    }
    for (const id of ['renders', 'metrics', 'hues']) $(id).replaceChildren()
    return
  }
  const selected = list.querySelector('[aria-pressed="true"]')
  list.scrollTop +=
    selected.getBoundingClientRect().top -
    list.getBoundingClientRect().top -
    (list.clientHeight - selected.clientHeight) / 2
  $('heading').textContent = p.pdb + '　' + p.axis.toUpperCase() + ' 轴 · ' + p.degrees + '°'
  $('title').textContent = p.title
  const a = p.independent,
    j = p.joint
  const right = hits(j)
  if (status(j.relativeSO3Deg) === 'bad' && status(j.residualDeg) === 'good') {
    $('story').textContent =
      '联合匹配的夹角只差 ' +
      deg(j.residualDeg) +
      '，但完整旋转相差 ' +
      deg(j.relativeSO3Deg) +
      '。转角大小接近，旋转轴的方向仍可能出错。'
  } else if (right < 2 && status(j.relativeSO3Deg) === 'good') {
    $('story').textContent =
      '相对旋转只差 ' +
      deg(j.relativeSO3Deg) +
      '，但' +
      (right === 0
        ? '两幅图的绝对朝向都错了。两个相机可以一起转错方向。'
        : '有一幅图的绝对朝向误差超过了 15°。')
  } else if (right === 2 && hits(a) < 2) {
    $('story').textContent =
      '独立匹配时有 ' + (2 - hits(a)) + ' 幅图的朝向误差超过 15°。加入夹角约束后，两幅图都达标了。'
  } else {
    $('story').textContent =
      '联合匹配后，' +
      right +
      ' 幅图的绝对误差在 15° 以内。A 到 B 的完整旋转与参考相差 ' +
      deg(j.relativeSO3Deg) +
      '。'
  }
  const full = examples.includes(p)
  $('renders').className = full ? '' : 'two'
  const panels = []
  function frame(v, i, k) {
    const entry = k ? prediction.get(v.filename + k) : null
    const file = entry?.filename ?? v.filename
    const letter = i ? 'B' : 'A'
    const error = k ? p[k].absoluteDeg[i] : null
    const label = letter + ' · ' + (k ? labels[methods.indexOf(k)] + ' · ' + deg(error) : '参考图')
    panels.push({ label, file })
    return (
      '<button class="frame" aria-label="放大 ' +
      label +
      '"><img src="' +
      assets[file] +
      '" alt="' +
      label +
      '"><span class="tag">' +
      letter +
      '</span>' +
      (k ? '<span class="error ' + status(error) + '">' + deg(error) + '</span>' : '') +
      '</button>'
    )
  }
  $('renders').innerHTML = full
    ? [null, ...methods]
        .map(
          (k, i) =>
            '<section class="column"><div class="caption">' +
            ['参考图', ...labels][i] +
            '</div>' +
            p.views.map((v, j) => frame(v, j, k)).join('') +
            '</section>'
        )
        .join('')
    : p.views
        .map(
          (v, i) =>
            '<section class="column"><div class="caption">参考图 ' +
            (i ? 'B' : 'A') +
            '</div>' +
            frame(v, i, null) +
            '</section>'
        )
        .join('')
  document.querySelectorAll('.frame').forEach(
    (button, i) =>
      (button.onclick = () => {
        const { label, file } = panels[i]
        modal(p.id + ' · ' + label, '<img src="' + assets[file] + '" alt="' + label + '">')
      })
  )
  $('metrics').innerHTML =
    '<table><thead><tr><th>方法</th><th>绝对 A</th><th>绝对 B</th><th>相对旋转</th><th>夹角残差</th><th>取色覆盖</th></tr></thead><tbody>' +
    methods
      .map((k, i) => {
        const m = p[k]
        return (
          '<tr><td>' +
          labels[i] +
          '</td>' +
          [...m.absoluteDeg, m.relativeSO3Deg, m.residualDeg]
            .map((v) => '<td>' + measure(v) + '</td>')
            .join('') +
          '<td>' +
          m.colors.filter((c) => c.reliable).length +
          ' / ' +
          m.colors.length +
          '</td></tr>'
        )
      })
      .join('') +
    '</tbody></table><p>' +
    (full
      ? '预测图使用估计相机和参考链颜色重绘，点击图片可放大。'
      : '此对仅提供参考图，选择带蓝点的视图对可查看预测图。') +
    '夹角残差只比较转角大小，联合匹配使用了给定夹角。</p>'
  $('hues').innerHTML =
    '<b>链色相误差</b> 独立 → 联合 ' +
    a.colors
      .map((c, i) => {
        const hue = (x) => (x?.reliable ? deg(x.hueDeg) : '—')
        return (
          '<span class="swatch"><i style="background:' +
          p.colors[c.chain] +
          '"></i>' +
          escapeText(c.chain) +
          '　' +
          hue(c) +
          ' → ' +
          hue(j.colors[i]) +
          '</span>'
        )
      })
      .join('') +
    '<small>— 未采用估色</small>'
}

function filter() {
  const test = {
    render: (p) => examples.includes(p),
    gain: (p) => hits(p.joint) > hits(p.independent),
    loss: (p) => hits(p.joint) < hits(p.independent),
    fail: (p) => hits(p.joint) < 2
  }[$('filter').value]
  visible = pairs.filter((p) => (!$('pdb').value || p.pdb === $('pdb').value) && (!test || test(p)))
  select(visible.includes(active) ? active : visible[0])
}
$('pdb').onchange = $('filter').onchange = filter
$('prev').onclick = () => select(visible[visible.indexOf(active) - 1])
$('next').onclick = () => select(visible[visible.indexOf(active) + 1])
function modal(title, content) {
  $('modaltitle').textContent = title
  $('detail').innerHTML = content
  $('modal').showModal()
}
$('close').onclick = () => $('modal').close()
function hueSummary() {
  return methods
    .map((k, i) => {
      const all = pairs.flatMap((p) => p[k].colors)
      const calls = all.filter((c) => c.reliable)
      const good = calls.filter((c) => status(c.hueDeg) === 'good')
      return (
        labels[i] +
        '在 ' +
        all.length +
        ' 个链样本中对 ' +
        calls.length +
        ' 个给出颜色，其中 ' +
        good.length +
        ' 个色相误差不超过 15°。'
      )
    })
    .join('')
}
$('guide').onclick = () =>
  modal(
    '如何理解相机误差',
    '<h3>单幅朝向与相对旋转</h3><p>单幅误差衡量估计相机与真实相机之间的最小三维旋转角。相对误差比较从 A 到 B 的完整旋转，包含轴向。即使两台相机各自偏差很大，它们之间的相对旋转仍可能正确。</p>' +
      '<h3>夹角与颜色</h3><p>夹角残差仅衡量预测夹角与输入夹角相差多少。取色覆盖表示获得可靠颜色的链数占总链数的比例。色相误差按色环上的最短距离计算。色块表示参考颜色。</p><p>' +
      hueSummary() +
      '</p>' +
      '<h3>按结构重采样</h3><p>以 PDB 为单位进行 ' +
      bootstrap.replicates.toLocaleString('zh-CN') +
      ' 次配对重采样。表中为达标率之差（联合减独立），单位为百分点。仅描述当前合成图集，真实论文中还会遇到裁切、标注和不同渲染风格。</p>' +
      '<table><tr><th>指标</th><th>差值</th><th>95% 区间</th></tr>' +
      metrics
        .map(([key, label]) => {
          const d = bootstrap.intervals[key]?.delta
          return d
            ? '<tr><td>' +
                label +
                '</td><td>' +
                fmt(d.estimate) +
                '</td><td>[' +
                fmt(d.low) +
                ', ' +
                fmt(d.high) +
                ']</td></tr>'
            : ''
        })
        .join('') +
      '</table><h3>图像来源</h3><p>由公开 PDB 坐标在 PyMOL 中渲染，图像宽度 ' +
      results.width +
      ' 像素，随机种子 ' +
      results.seed +
      '。三组预测图在评分后选出，用于展示不同误差模式。预测图保留参考配色，仅展示估计朝向。</p>'
  )
$('download').onclick = () => {
  const el = document.createElement('a')
  el.href = URL.createObjectURL(
    new Blob([JSON.stringify({ results, bootstrap, predictions })], { type: 'application/json' })
  )
  el.download = 'FigOrbit-Cameras.json'
  el.click()
  setTimeout(() => URL.revokeObjectURL(el.href), 5000)
}
select(active)
