import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

const [, , source, output] = process.argv
if (!source || !output) throw new Error('Usage: node benchmark/reader/report.mjs input.json output.html')
const dataset = JSON.parse(readFileSync(source, 'utf8'))
if (!Array.isArray(dataset.groups) || !dataset.groups.length)
  throw new Error('Expected non-empty groups')
for (const group of dataset.groups) {
  if (!Array.isArray(group.papers)) throw new Error('Expected papers')
  for (const paper of group.papers) {
    if (!Array.isArray(paper.rows)) throw new Error('Expected rows')
    for (const row of paper.rows)
      for (const v of [row.before, row.after])
        if (typeof v?.found !== 'boolean' || (!v.found && v.id))
          throw new Error('Invalid detection status')
  }
}

// The dataset is inert JSON. Keep HTML tokens out of the raw-text parser,
// and use textContent for every label, article title, ID and evidence string.
const safe = JSON.stringify(dataset)
  .replaceAll('&', '\\u0026')
  .replaceAll('<', '\\u003c')
  .replaceAll('>', '\\u003e')

function showReport() {
  const $ = (id) => document.getElementById(id)
  const data = JSON.parse($('dataset').textContent)
  const el = (tag, cls, content) => {
    const node = document.createElement(tag)
    if (cls) node.className = cls
    if (content != null) node.textContent = content
    return node
  }
  const reasons = new Map([
    ['hit', '编号正确'],
    ['wrong', '编号不符'],
    ['review', '待确认'],
    ['miss', '未检出'],
    ['unsupported', '已关联，无法核实'],
    ['unknown', '未关联，无唯一参考']
  ])
  const kinds = new Map([
    ['whole', '整体结构'],
    ['density', '密度图'],
    ['partial', '局部结构'],
    ['multi', '多结构'],
    ['other', '其他图像'],
    ['unclear', '存疑'],
    ['target', '预选视图']
  ])
  function state(row, v) {
    if (!v.found) return 'miss'
    if (!row.id) return v.id ? 'unsupported' : 'unknown'
    if (!v.id) return 'review'
    return v.id === row.id ? 'hit' : 'wrong'
  }
  function totals(rows, version) {
    const counts = new Map([...reasons.keys()].map((key) => [key, 0]))
    let known = 0
    for (const r of rows) {
      const s = state(r, r[version])
      counts.set(s, counts.get(s) + 1)
      if (r.id) known++
    }
    const correct = counts.get('hit')
    const verifiable = correct + counts.get('wrong')
    const assigned = verifiable + counts.get('unsupported')
    return {
      counts,
      known,
      correct,
      assigned,
      metrics: [
        [assigned, rows.length],
        [correct, verifiable],
        [correct, assigned],
        [correct, known]
      ]
    }
  }
  const definitions = [
    ['自动关联覆盖率', '给出编号 ÷ 全部视图'],
    ['可核实关联的准确率', '正确 ÷ 有唯一参考的关联'],
    ['全部关联的确认比例', '正确 ÷ 所有关联（含无法核实）'],
    ['全流程命中率', '正确 ÷ 有唯一参考的全部视图']
  ]
  function meter([n, d], version) {
    const pct = d ? (100 * n) / d : null
    const num = el('div', 'num ' + version)
    num.append(el('b', '', d ? pct.toFixed(1) + '%' : '—'), el('span', '', n + ' / ' + d))
    return num
  }
  function chart(before, after) {
    $('metrics').replaceChildren()
    definitions.forEach(([name, caption], i) => {
      const row = el('div', 'metric')
      const label = el('div', 'name')
      label.append(el('b', '', name), el('small', '', caption))
      const bars = el('div', 'bars')
      bars.setAttribute('aria-hidden', 'true')
      for (const [src, cls] of [
        [before, 'old'],
        [after, 'new']
      ]) {
        const [n, d] = src.metrics[i]
        const track = el('div', 'track ' + cls)
        const bar = el('i')
        bar.style.width = (d ? (100 * n) / d : 0) + '%'
        track.append(bar)
        bars.append(track)
      }
      if (i === 0) bars.append(el('i', 'target'))
      row.append(label, bars, meter(before.metrics[i], 'old'), meter(after.metrics[i], 'new'))
      $('metrics').append(row)
    })
  }
  const tabs = $('tabs')
  let group, filter, all
  const query = $('query')
  function switchGroup(i) {
    group = data.groups[i]
    Array.from(tabs.children).forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)))
    const rows = group.papers.flatMap((p) => p.rows)
    const before = totals(rows, 'before')
    const after = totals(rows, 'after')
    all = rows.length
    const pages = group.papers.reduce((sum, p) => sum + Number(p.pages), 0)
    const known = after.known
    $('version').textContent = group.version
    $('intro').textContent = group.description
    $('count').textContent =
      group.papers.length +
      ' 篇论文' +
      (pages ? '　' + pages + ' 页' : '') +
      '　' +
      all +
      ' 个视图　' +
      known +
      ' 个有唯一参考'
    const located = rows.filter((r) => r.id && r.after.found).length
    const named = rows.filter((r) => r.id && r.after.id).length
    const flow = $('flow')
    flow.replaceChildren()
    for (const [label, n] of [
      ['有唯一参考', known],
      ['成功定位', located],
      ['自动给出编号', named],
      ['编号正确', after.correct]
    ]) {
      const item = el('div', 'stage')
      item.append(el('strong', '', String(n)), el('span', '', label))
      flow.append(item)
    }
    const gap = Math.ceil(all * 0.9) - after.assigned
    $('goal').textContent =
      all === 0
        ? '当前组没有可统计的视图'
        : gap > 0
          ? '覆盖率达到 90% 还需关联 ' + gap + ' 个视图'
          : '本组覆盖率已达到 90%'
    if (known < Math.ceil(all * 0.9) && gap > 0)
      $('goal').textContent = '按现有标注，最多可确认 ' + ((100 * known) / all).toFixed(1) + '%'
    $('goal').classList.toggle('attained', all > 0 && gap <= 0)
    chart(before, after)
    const legend = $('legend')
    legend.replaceChildren()
    $('strip').replaceChildren()
    const options = [
      ['all', '全部', all],
      ...[...reasons].map(([s, label]) => [s, label, after.counts.get(s)])
    ]
    for (const [s, label, count] of options) {
      const btn = el('button', s)
      btn.append(el('i'), el('span', '', label), el('b', '', count))
      btn.dataset.status = s
      btn.disabled = !count
      btn.addEventListener('click', () => {
        filter = s
        list()
      })
      legend.append(btn)
      if (s !== 'all' && count) {
        const band = el('i', s)
        band.style.width = (100 * count) / all + '%'
        band.title = label + ' · ' + count
        $('strip').append(band)
      }
    }
    clear()
  }
  function rowDetail(r) {
    const box = el('div', 'record')
    const summary = el('div', 'line')
    const s = state(r, r.after)
    const label =
      '第 ' +
      r.page +
      ' 页' +
      (r.figure ? ' · 图 ' + r.figure : '') +
      ' · ' +
      (kinds.get(r.kind) || '视图')
    summary.append(el('strong', 'location', label), el('b', 'status ' + s, reasons.get(s)))
    const values = el('div', 'values')
    for (const [name, v] of [
      ['参考', { found: true, id: r.id }],
      ['旧版', r.before],
      [group.version, r.after]
    ]) {
      const display = v.id || (name === '参考' ? '无唯一编号' : v.found ? '待确认' : '未检出')
      const field = el('span')
      field.append(el('small', '', name), el('b', v.id ? 'id' : '', display))
      values.append(field)
    }
    box.append(summary, values)
    for (const [prefix, text] of [
      ['核对依据', r.evidence],
      [group.version + '线索', r.after.reason]
    ]) {
      if (!text) continue
      const p = el('p')
      p.append(el('span', '', prefix), document.createTextNode(String(text)))
      box.append(p)
    }
    return box
  }
  function paperDetail(p, rows, expand) {
    const box = el('details', 'paper')
    const summary = el('summary')
    const t = totals(rows, 'after')
    const count = el('span', 'summary-count', rows.length + ' 个视图 · ' + t.correct + ' 个正确')
    summary.append(el('strong', '', p.title || p.doi || '未命名论文'), count)
    box.append(summary)
    const inner = el('div', 'records')
    if (p.doi) {
      const link = el('a', 'source', '论文来源　' + p.doi + ' ↗')
      link.href = 'https://doi.org/' + String(p.doi).split('/').map(encodeURIComponent).join('/')
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      inner.append(link)
    }
    for (const r of rows) inner.append(rowDetail(r))
    box.append(inner)
    box.open = expand
    return box
  }
  function list() {
    for (const b of $('legend').children)
      b.setAttribute('aria-pressed', String(b.dataset.status === filter))
    const q = query.value.trim().toLowerCase()
    const results = []
    let visible = 0
    for (const paper of group.papers) {
      const rows = paper.rows.filter((r) => {
        if (filter !== 'all' && state(r, r.after) !== filter) return false
        return (
          !q ||
          [paper.title, paper.doi, r.figure, r.id, r.before.id, r.after.id, r.evidence, r.after.reason]
            .join(' ')
            .toLowerCase()
            .includes(q)
        )
      })
      if (rows.length) results.push({ paper, rows })
      visible += rows.length
    }
    const expanded = visible <= 12 || results.length === 1
    const nodes = results.map(({ paper, rows }) => paperDetail(paper, rows, expanded))
    $('records').replaceChildren(
      ...(nodes.length ? nodes : [el('p', 'empty', '没有符合条件的视图。试试其他筛选条件。')])
    )
    $('shown').textContent = '显示 ' + visible + ' / ' + all + ' 个视图'
    $('clear').hidden = !q && filter === 'all'
    $('expand').disabled = !visible
    $('expand').textContent = expanded && visible ? '全部收起' : '全部展开'
  }
  function clear() {
    filter = 'all'
    query.value = ''
    list()
  }
  $('clear').addEventListener('click', clear)
  query.addEventListener('input', list)
  $('expand').addEventListener('click', () => {
    const nodes = Array.from($('records').querySelectorAll('details'))
    const open = !nodes.every((n) => n.open)
    for (const n of nodes) n.open = open
    $('expand').textContent = open ? '全部收起' : '全部展开'
  })
  $('records').addEventListener(
    'toggle',
    () => {
      const folded = $('records').querySelector('details:not([open])')
      $('expand').textContent = folded ? '全部展开' : '全部收起'
    },
    true
  )
  $('download').addEventListener('click', () => {
    const a = el('a')
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    )
    a.href = url
    a.download = 'FigOrbit-reader-study.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 3000)
  })
  data.groups.forEach((g, i) => {
    const btn = el('button', '', g.name)
    btn.addEventListener('click', () => {
      switchGroup(i)
      if (g.key && /^https?:$/.test(location.protocol))
        history.replaceState(null, '', '#' + encodeURIComponent(g.key))
    })
    tabs.append(btn)
  })
  function openFromLink() {
    const index = data.groups.findIndex((g) => encodeURIComponent(g.key) === location.hash.slice(1))
    switchGroup(Math.max(0, index))
  }
  window.addEventListener('hashchange', openFromLink)
  openFromLink()
}
const html = `<!doctype html>
<html lang="zh-CN"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>FigOrbit · 整篇 PDF 的 PDB 匹配评测</title>
<style>
*{box-sizing:border-box}
:root{--ink:#1e2539;--muted:#58657e;--line:#dfe4ef;--purple:#5846d9;--tint:#efedff;--old:#97a5bd;font:14px/1.6 Inter,Arial,"Microsoft YaHei","PingFang SC",sans-serif;color:var(--ink);background:#f6f7fb;font-variant-numeric:tabular-nums}
body,h1,h2,p{margin:0}
button,input{font:inherit;color:inherit}
button,summary{cursor:pointer}
button{border:none;background:transparent;padding:7px 10px;border-radius:8px}
button:hover:not(:disabled),summary:hover{background:#f2f3fc}
button:disabled{cursor:default;color:#788398}
a{color:var(--purple);text-decoration:none}
a:hover{text-decoration:underline}
:focus-visible{outline:3px solid #8577ed;outline-offset:2px}
header{background:white;border-bottom:1px solid var(--line)}
nav,main{width:min(1100px,calc(100% - 72px));margin:auto}
nav,.brand,.line,.toolbar,.head,#legend,.key,.values{display:flex;align-items:center;gap:12px}
nav{height:66px}
.brand{font-size:20px;font-weight:bold;letter-spacing:-.5px;gap:7px;color:var(--ink)}
.brand:hover{text-decoration:none}
.brand svg{width:35px;height:35px}
.title{border-left:1px solid var(--line);padding-left:16px;color:var(--muted)}
.fill{flex:1}
#download{background:var(--purple);color:#fff;padding:8px 14px;font-weight:600}
#download:hover{background:#4332b4}
main{padding:32px 0 48px}
h1{font-size:clamp(23px,3vw,31px);line-height:1.35;letter-spacing:-.5px}
h2{font-size:18px;line-height:1.4}
#tabs{display:flex;gap:6px;flex-wrap:wrap;margin:18px 0}
#tabs button{background:white;border:1px solid var(--line);font-weight:600;padding:8px 14px}
#tabs button:hover{border-color:#aa9ff9}
#tabs button[aria-pressed=true]{background:var(--purple);border-color:var(--purple);color:white}
#intro,p,small,.summary-count,.num span,.toolbar{color:var(--muted)}
#intro{margin:4px 0 18px;max-width:95ch;overflow-wrap:anywhere}
#count{font-size:14px;color:#39445e;font-weight:600}
.sheet{border:1px solid var(--line);border-radius:15px;background:white;overflow:hidden}
.head,.toolbar{flex-wrap:wrap}
.head{justify-content:space-between;margin:20px 24px 8px}
#goal{color:#8c4c0a;font-size:14px;font-weight:600}
#flow{display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin:10px 14px 19px}
.stage{padding:12px;background:#f5f6fa;border-radius:10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:13px}
.stage strong{font-size:23px;line-height:1.15}
.stage:last-child{background:#e2f6f0;color:#06594c}
@media(max-width:680px){#flow{grid-template-columns:1fr 1fr}.stage{padding:8px;gap:5px}.stage strong{font-size:18px}}
#goal.attained{color:#047069}
#metrics{padding:0 24px}
.metric,.axis{display:grid;align-items:center;grid-template-columns:minmax(200px,235px) minmax(40px,1fr) 110px 110px;column-gap:20px}
.axis{padding:0 24px;font-size:12px;color:var(--muted)}
.axis>span{text-align:right}
.axis>span i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px}
.key{justify-content:space-between}
.metric{padding:12px 0;border-top:1px solid #e9ecf4}
.name b{font-size:15px}
small{display:block;font-size:12px}
.bars{position:relative;display:grid;gap:5px}
.track{background:#f0f2f8;height:8px;border-radius:3px;overflow:hidden}
.track i{display:block;height:100%;border-radius:3px}
.old i{background:var(--old)}
.new i{background:var(--purple)}
.target{position:absolute;left:90%;top:-4px;bottom:-4px;border-left:2px dashed #b77730}
.num{text-align:right;line-height:1.35}
.num b{font-size:20px;letter-spacing:-.3px}
.num.new b{color:var(--purple)}
.num.old b{color:var(--muted);font-size:17px}
.num span{display:block;font-size:12px}
.methods{background:#f8f9ff;color:var(--muted);padding:0 24px;font-size:13px;border-top:1px solid var(--line)}
.methods summary{padding:12px 0;color:#5044b3;font-weight:600}
.methods p{padding-bottom:12px}
.explore{margin-top:28px}
.explore .head{margin:0 0 10px}
#strip{display:flex;gap:0;border-radius:5px;overflow:hidden;background:#eaeef6;height:12px}
#strip i,#legend i{background:var(--tone)}
.hit{--tone:#0a887e;--tag:#006457}
.wrong{--tone:#ca4a42;--tag:#b03832}
.review{--tone:#ce8529;--tag:#96580b}
.miss{--tone:#8493af;--tag:#536586}
.unsupported{--tone:#9178d1;--tag:#6651af}
.unknown{--tone:#b7becd;--tag:#58647d}
#legend{margin:10px 0 16px;flex-wrap:wrap;gap:4px}
#legend button{display:flex;align-items:center;gap:6px;font-size:13px;border:1px solid transparent;padding:6px 8px}
#legend button[aria-pressed=true]{border-color:#b5acf5;background:var(--tint);color:#4836bf}
#legend i{height:9px;width:9px;border-radius:3px}
#legend .all i{display:none}
.toolbar{padding:12px 18px;font-size:13px;gap:8px}
.toolbar button{color:var(--purple)}
input{width:min(350px,100%);padding:8px 12px;border:1px solid #cfd6e4;border-radius:8px;background:white}
.paper{border-top:1px solid var(--line)}
.paper summary{display:grid;grid-template-columns:12px minmax(0,1fr) auto;gap:14px;align-items:center;padding:16px 20px;list-style:none}
.paper summary::-webkit-details-marker{display:none}
.paper summary:before{content:"";height:7px;width:7px;transform:rotate(-45deg);border-right:2px solid #7f8ba5;border-bottom:2px solid #7f8ba5}
.paper[open] summary:before{transform:rotate(45deg)}
.paper[open] summary{background:#f5f4ff}
.summary-count{font-size:13px}
#records{overflow-wrap:anywhere}
.records{padding:0 24px 0 46px}
.source{display:inline-block;margin:10px 0;font-size:13px}
.record{padding:14px 0;border-top:1px solid #e9ecf4}
.line,.values{flex-wrap:wrap;gap:6px 18px}
.status{font-size:13px;color:var(--tag)}
.status:before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:5px;background:var(--tone)}
.values{margin:7px 0}
.values span{display:flex;align-items:baseline;gap:8px;min-width:100px}
.values b{font-size:13px}
.values .id{font:600 14px/1.5 ui-monospace,monospace}
.record p{font-size:13px;line-height:1.7}
.record p span{color:#364461;font-weight:600;margin-right:8px}
.empty{padding:28px;text-align:center}
footer{font-size:12px;color:var(--muted);margin-top:16px}
@media(max-width:800px){
nav,main{width:calc(100% - 36px)}
.metric,.axis{grid-template-columns:minmax(0,1fr) 76px 76px;gap:6px 12px}
.axis{grid-template-columns:1fr 76px 76px}
.axis .key{display:none}
.bars{grid-row:2;grid-column:1/-1}
.track{height:6px}
.num b{font-size:18px}
.head{margin:14px 16px 10px}
.axis,#metrics,.methods{padding:0 16px}
.paper summary{padding:13px 15px;gap:4px 10px}
.paper summary strong{grid-column:2/-1}
.summary-count{grid-column:2/-1}
.records{padding:0 16px}
}
@media(max-width:560px){
nav,main{width:calc(100% - 24px)}
nav{height:56px;gap:8px}
.brand{font-size:18px}
.brand svg{width:30px;height:30px}
.title{display:none}
nav>a,#download{font-size:13px}
#download{padding:7px 9px}
main{padding-top:20px}
#tabs{margin:14px 0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
#tabs button{padding:7px 5px;font-size:13px;overflow-wrap:anywhere}
.head{gap:4px}
.axis,.metric{grid-template-columns:minmax(0,1fr) 57px 61px;column-gap:6px}
.name b{font-size:14px}
small,.num span{font-size:11px}
.num.old b{font-size:14px}
.num.new b{font-size:16px}
.toolbar{padding:12px;gap:4px}
.toolbar input{width:100%}
.toolbar button{padding:6px}
#legend button{padding:5px 6px}
.values{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}
.values span{display:block;min-width:0}
}
</style>
</head>
<body>
<header><nav>
  <a class="brand" href="https://xujp264.github.io/FigOrbit/" aria-label="打开 FigOrbit 阅读器">
    <svg viewBox="0 0 42 42" fill="none" aria-hidden="true">
      <g stroke="#6853e7" stroke-width="4.4">
        <ellipse cx="21" cy="21" rx="19" ry="8.2" transform="rotate(-40 21 21)"/>
        <ellipse cx="21" cy="21" rx="18" ry="8.4" transform="rotate(43 21 21)"/>
      </g>
      <circle cx="33" cy="10" r="4.7" fill="#5c46ee" stroke="white" stroke-width="1.6"/>
    </svg>FigOrbit
  </a>
  <span class="title">整篇 PDF 评测</span>
  <span class="fill"></span>
  <a href="https://github.com/XuJP264/FigOrbit/tree/main/benchmark/reader" target="_blank" rel="noopener">评测方法 ↗</a>
  <button id="download">下载数据</button>
</nav></header>
<main>
  <h1>论文里的结构图，能匹配到正确的 PDB 吗？</h1>
  <div id="tabs" role="group" aria-label="选择评测组"></div>
  <div aria-live="polite" aria-atomic="true">
    <p id="count"></p><p id="intro"></p>
  </div>
  <section class="sheet" aria-label="两版对照">
    <div class="head"><h2>版本对照</h2><span id="goal"></span></div>
    <div id="flow" aria-label="有唯一参考的视图在各步骤的剩余数量"></div>
    <div class="axis"><span></span><div class="key"><span>0%</span><span>50%</span><span>100%</span></div>
      <span class="old"><i></i>旧版</span><span class="new"><i></i><span id="version">新版</span></span></div>
    <div id="metrics"></div>
    <details class="methods">
      <summary>如何理解这些数字？</summary>
      <p>上方四格只追踪有唯一参考的视图。橙色虚线标在覆盖率 90% 的位置。只要给出编号就算关联，给错也算。准确率只看能核实的关联。全部关联的确认比例把无法核实的关联也放进分母。没有适用样本时显示「—」。</p>
      <p>全流程命中率计入漏检和待确认的视图。参考编号由单次 AI 目视审阅、结合图注及论文存档记录整理，未经独立领域专家裁定。叠加图、构象不明或无对应坐标等情况可能没有唯一参考。无法核实的关联不计为正确，也不能直接断定错误。</p>
      <p>旧版为 fc577b5，首轮和二轮分别保留当时构建的原始预测，新版为本次发布版本。每个视图计一次。同一结构的多个角度可能来自同一篇论文。各组可能重叠，请勿相加。只统计候选区域的组无法衡量漏掉的全部结构图。编号正确也不保证组装体、朝向或配色正确。</p>
    </details>
  </section>
  <section class="explore">
    <div class="head"><h2>逐图核对测试结果</h2><small>选择下方类别筛选记录，上方统计保持不变。</small></div>
    <div id="strip" aria-hidden="true"></div>
    <div id="legend" role="group" aria-label="按测试结果筛选"></div>
    <div class="sheet">
      <div class="toolbar">
        <input id="query" type="search" placeholder="搜索论文、DOI、PDB 编号或依据" aria-label="搜索论文、DOI、PDB 编号或依据">
        <span id="shown" aria-live="polite"></span><span class="fill"></span>
        <button id="clear">清除筛选</button><button id="expand">全部展开</button>
      </div>
      <div id="records"></div>
    </div>
    <footer>FigOrbit　·　记录按论文分组，可展开查看编号和核对依据。报告内不含原始 PDF。</footer>
  </section>
</main>
<script type="application/json" id="dataset">${safe}</script>
<script>(${showReport.toString()})()</script>
</body></html>
`
mkdirSync(dirname(output), { recursive: true })
writeFileSync(output, html)
