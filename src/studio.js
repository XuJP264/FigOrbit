import { $, $$, download } from './util.js'
import { loadStructure } from './structure.js'
import { predicted, structureId, loadPrediction } from './alphafold.js'
import { polymers, contacts, superpose, mapSequence, recordsCSV } from './studio-analysis.js'
import { StudioView } from './studio-view.js'
import { figureEditor } from './studio-figure.js'

const tr = (en, zh) => (document.documentElement.lang === 'en' ? en : zh)
const node = (tag, text) => Object.assign(document.createElement(tag), { textContent: text })
const input = (kind, label) =>
  Object.assign(document.createElement('input'), { type: kind, ariaLabel: label })
const proteins = (m) =>
  m.chains.filter((c) => c.kind === 'protein').sort((a, b) => b.res.length - a.res.length)
const options = (select, labels, index = 0) => {
  select.replaceChildren(...labels.map((label, i) => new Option(label, String(i))))
  select.selectedIndex = index
}
async function source(arg) {
  if (!arg) throw Error(tr('Enter an ID or choose a local file.', '请输入编号或选择本地文件。'))
  let model
  if (typeof arg === 'string') {
    const id = structureId(arg)
    if (!id) throw Error(tr('Check the PDB or UniProt ID.', '请检查 PDB 或 UniProt 编号。'))
    model = await (predicted(id) ? loadPrediction(id) : loadStructure(id))
  } else {
    const ext = arg.name.split('.').pop().toLowerCase()
    if (!['pdb', 'ent', 'mmcif', 'cif'].includes(ext) || arg.size > 35 * 1024 * 1024)
      throw Error('PDB / mmCIF · 35 MB max.')
    const structure = await NGL.autoLoad(new Blob([arg]), {
      ext: ext.endsWith('cif') ? 'cif' : 'pdb',
      firstModelOnly: true
    })
    model = { id: arg.name.slice(0, 40), local: true, structure }
  }
  model.chains = polymers(model.structure)
  if (model.chains.length > 96) {
    model.structure.dispose()
    throw Error('Maximum 96 polymer chains.')
  }
  if (!model.chains.length) {
    model.structure.dispose()
    throw Error(tr('No polymer chain in model 1.', '模型 1 没有可用的聚合物链。'))
  }
  return model
}
const label = (m) =>
  m.local
    ? tr('Local', '本地')
    : predicted(m.id)
      ? tr('Predicted', '预测')
      : tr('PDB · experimental', 'PDB · 实验')
const description = (m) => m.id + ' · ' + label(m)
export function setupStudios(pause, readerId) {
  const root = $('#lab'),
    paper = $('#paper')
  let view,
    models = [],
    alignment,
    rows = [],
    focusRow,
    parts = [],
    busy = false,
    timer,
    fileIndex,
    fromReader
  const fields = [$('#sID'), $('#sOther')],
    files = []
  const progress = (msg) => {
    $('#sBusy').textContent = msg
    $('#sBusy').hidden = !msg
  }
  const warn = (msg) => {
    clearTimeout(timer)
    $('#sAlert').textContent = msg
    $('#sAlert').hidden = false
    timer = setTimeout(() => ($('#sAlert').hidden = true), 5400)
  }
  async function run(task) {
    if (busy) return
    busy = true
    $('#sAlert').hidden = true
    root.setAttribute('aria-busy', 'true')
    progress(tr('Preparing view…', '正在准备视图…'))
    try {
      await task()
    } catch (e) {
      warn(e.message || String(e))
    } finally {
      root.removeAttribute('aria-busy')
      progress('')
      busy = false
      if (location.hash !== activeHash) route()
    }
  }
  const figure = figureEditor(tr, run)
  let activeHash
  function lang() {
    for (const el of $$('[data-zh]')) {
      el.dataset.en ??= el.textContent
      el.textContent = tr(el.dataset.en, el.dataset.zh)
    }
    const f = !$('#fLayout').hidden
    $('#sHeading').textContent = f
      ? tr('Figure studio', '论文作图工作台')
      : tr('Structure studio', '蛋白质结构工作台')
    $('#sDesc').textContent = f
      ? tr(
          'Arrange your views, refine labels and export at print size.',
          '排布视图、编辑图注，按印刷尺寸导出。'
        )
      : tr(
          'Inspect contacts in one complex or compare two protein chains.',
          '载入一个复合物查看链间接触，或载入两份结构比较蛋白链。'
        )
    $('#toStudio').title = tr('Open in Structure studio', '在结构工作台打开')
    $('#sLabel').placeholder = tr('Label (optional)', '自定义文字（可选）')
    if (models.length) {
      names()
      info()
      hint()
    }
    if (f) figure.show()
  }
  new MutationObserver(lang).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['lang']
  })
  function hint(text) {
    $('#sHint').textContent =
      text ||
      tr(
        'Drag to rotate · Scroll to zoom · Click a residue to label it',
        '拖动旋转 · 滚轮缩放 · 点击残基添加标注'
      )
  }
  function names() {
    $('#sNames').textContent = models.map(description).join('  /  ')
  }
  function addPin(p, r, label) {
    if (!p.visible) throw Error(tr('Show this chain first.', '请先显示所选链。'))
    if (view.pins.length >= 8) throw Error(tr('Clear labels before adding more.', '请先清除已有标注。'))
    view.pin(p, r, label)
    hint(r.label)
  }
  function layers() {
    names()
    const host = $('#sLayers')
    host.replaceChildren()
    for (const part of view.parts) {
      const box = node('div', '')
      box.className = 'layer'
      const name = (alignment ? part.tag + ' · ' : '') + part.chain.key
      const visible = input('checkbox', name),
        color = input('color', name + ' color'),
        alpha = input('range', name + ' opacity')
      visible.checked = part.visible
      visible.onchange = () => {
        part.visible = visible.checked
        view.update(part)
      }
      color.value = part.color
      color.oninput = () => {
        part.color = color.value
        view.update(part)
      }
      Object.assign(alpha, { min: 5, max: 100, step: 5, value: part.opacity * 100 })
      alpha.oninput = () => {
        part.opacity = Number(alpha.value) / 100
        view.update(part)
      }
      const tag = node('span', name)
      tag.title = part.model.id + ' · ' + part.chain.res.length
      box.append(visible, color, tag, alpha)
      host.append(box)
    }
    options(
      $('#sChain'),
      view.parts.map((p) => p.tag + ' · ' + p.chain.id)
    )
  }
  function reset() {
    if (!view) return
    view.resetMarks()
    if (focusRow) {
      for (const p of view.parts) {
        p.opacity = p.priorOpacity
        view.update(p)
      }
      focusRow = null
      layers()
      view.home()
    }
    $('#sRows [aria-pressed=true]')?.removeAttribute('aria-pressed')
    hint()
  }
  function focus(i) {
    reset()
    const row = rows[i]
    if (!row) return
    focusRow = row
    for (const p of view.parts) {
      p.priorOpacity = p.opacity
      p.opacity = 0.1
      if (parts.includes(p)) p.visible = true
      view.update(p)
    }
    layers()
    view.pair(...parts, row)
    const button = $('#sRows').children[i]
    button.setAttribute('aria-pressed', 'true')
    button.scrollIntoView({ block: 'nearest' })
    hint(
      [row.l.label, row.a.name, '↔', row.r.label, row.b.name, '·', row.distance.toFixed(2), 'Å'].join(
        ' '
      )
    )
  }
  function info() {
    const cmp = !!alignment
    $('#sAnalysis').textContent = cmp
      ? tr('Chain alignment', '蛋白链叠合')
      : tr('Chain contacts', '链间接触')
    $('#sScore').replaceChildren(
      node('b', cmp ? alignment.rmsd.toFixed(2) + ' Å' : String(rows.length)),
      cmp ? '   Cα RMSD' : tr('  residue pairs', '  对残基')
    )
    if (cmp)
      $('#sScore').append(
        node(
          'div',
          rows.length +
            ' Cα · ' +
            (100 * alignment.identity).toFixed(1) +
            '% ' +
            tr('identity', '序列一致性')
        )
      )
    $('#sExplain').textContent = cmp
      ? tr(
          'Cα distances in alignment order. Click a bar or row to inspect. Separate models do not imply contacts.',
          '按比对顺序显示 Cα 间距。点击柱线或列表放大。叠合的独立模型不能推断接触。'
        )
      : models[0].chains.length === 1
        ? tr(
            'Only one chain. Load a complex to see interchain contacts.',
            '只有一条链。请载入多链复合物查看接触。'
          )
        : tr(
            'Minimum heavy-atom distances in model 1. Proximity alone does not imply a bond. Click a row to zoom in.',
            '模型 1 内的最短重原子距离。接近不代表成键。点击下方任一行放大。'
          )
    if (cmp)
      $('#sExplain').prepend('0 – ' + Math.max(...rows.map((r) => r.distance)).toFixed(2) + ' Å · ')
  }
  function table() {
    info()
    const svg = $('#sPlot')
    svg.toggleAttribute('hidden', !alignment)
    if (alignment) {
      const max = Math.max(...rows.map((r) => r.distance), 1)
      svg.ariaLabel = '0 – ' + max.toFixed(2) + ' Å'
      const step = 250 / rows.length
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      path.setAttribute(
        'd',
        rows.map((r, i) => 'M' + i * step + ' 60v-' + (r.distance / max) * 57).join('')
      )
      path.setAttribute('stroke', '#6253cd')
      path.setAttribute('stroke-width', Math.max(0.6, step * 0.8))
      path.setAttribute('fill', 'none')
      svg.replaceChildren(path)
      svg.onclick = (e) =>
        focus(
          Math.floor(((e.clientX - svg.getBoundingClientRect().left) / svg.clientWidth) * rows.length)
        )
    }
    $('#sCsv').disabled = !rows.length
    $('#sRows').replaceChildren(
      ...rows.map((r, i) => {
        const b = node('button', '')
        b.append(
          node('span', r.l.label),
          node('span', r.r.label),
          node('b', r.distance.toFixed(2) + ' Å')
        )
        b.title = r.a.name + ' ↔ ' + r.b.name
        b.onclick = () => focus(i)
        return b
      })
    )
    $('#sRows').scrollTop = 0
  }
  const selects = [$('#sA'), $('#sB')]
  function evaluate() {
    reset()
    const [a, b] = selects.map((el) => el.selectedIndex)
    if (alignment) {
      const c = proteins(models[0])[a],
        d = proteins(models[1])[b]
      let next
      try {
        next = superpose(c, d, NGL)
      } catch (e) {
        selects.forEach((el, i) => (el.selectedIndex = proteins(models[i]).indexOf(view.parts[i].chain)))
        throw e
      }
      const [l, r] = view.parts
      l.chain = c
      r.chain = d
      r.comp.setTransform(next.matrix)
      r.matrix = next.matrix
      alignment = next
      view.render($('#sStyle').value)
      view.home()
      layers()
      rows = next.pairs
      parts = view.parts
    } else {
      parts = [view.parts[a], view.parts[b]]
      rows = []
      if (parts.every(Boolean)) {
        try {
          rows = contacts(parts[0].chain, parts[1].chain, $('#sCut').valueAsNumber)
        } finally {
          table()
        }
        return
      }
    }
    table()
  }
  async function load(args) {
    const next = []
    let fit
    try {
      for (const arg of args) next.push(await source(arg))
      if (next.length === 2) {
        const chains = next.map((m) => proteins(m)[0])
        if (!chains.every(Boolean))
          throw Error(tr('Both models need a protein chain.', '每个模型都需要一条蛋白链。'))
        fit = superpose(...chains, NGL)
      }
    } catch (e) {
      for (const m of next) m.structure.dispose()
      throw e
    }
    view.clear()
    models = next
    alignment = fit
    focusRow = null
    $('#sCut').value = 4
    $('#sStyle').value = 'cartoon'
    $('#sThreshold').hidden = !!fit || models[0].chains.length < 2
    $('#sSelectors').hidden = !fit && models[0].chains.length < 2
    fields.forEach((field, i) => {
      const model = models[i]
      files[i] = model?.local ? args[i] : null
      field.value = model?.id || ''
      const choices = fit ? proteins(model) : models[0].chains
      options(
        selects[i],
        choices.map((c) => c.key),
        fit ? 0 : i
      )
      if (model) view.add(model, fit ? [choices[0]] : choices, i ? 'II' : 'I', i ? fit.matrix : null)
    })
    view.render()
    view.home()
    layers()
    hint()
    if (fit) {
      parts = view.parts
      rows = fit.pairs
      table()
    } else evaluate()
    $('#sCapture').disabled = false
    $('#sStyle').disabled = $('#sPin').disabled = $('#sFind').disabled = false
  }
  function structure() {
    if (!view)
      view = new StudioView($('#sCanvas'), $('#sInk'), (p, r) => {
        try {
          addPin(p, r)
        } catch (e) {
          warn(e.message)
        }
      })
    view.resize()
  }
  function route() {
    if (busy) return
    activeHash = location.hash
    const f = activeHash === '#figure',
      s = ['#studio', '#cas13'].includes(activeHash)
    root.hidden = !(s || f)
    document.body.classList.toggle('inLab', s || f)
    $('#sLayout').hidden = !s
    $('#fLayout').hidden = !f
    $('#sBack').hidden = !paper.dataset.parked
    $('#sCapture').hidden = !s
    $('#fRead').hidden = $('#fSave').hidden = !f
    for (const a of $$('#studioTabs a')) {
      if (a.hash === (s ? '#studio' : f ? '#figure' : '#reader')) a.setAttribute('aria-current', 'page')
      else a.removeAttribute('aria-current')
    }
    if (root.hidden) {
      if (paper.dataset.parked) {
        delete paper.dataset.parked
        if (!paper.open) paper.showModal()
      }
      window.dispatchEvent(new Event('resize'))
      return
    }
    pause()
    lang()
    if (s)
      run(async () => {
        structure()
        if (fromReader) {
          const id = fromReader
          fromReader = null
          await load([id])
        } else if (activeHash === '#cas13') await load(['6IV9'])
        else if (!models.length) await load([readerId() || '6IV9'])
      })
  }
  window.addEventListener('hashchange', route)
  $('#brand').addEventListener('click', () => {
    if (!root.hidden) location.hash = 'reader'
  })
  $('#toStudio').onclick = () => {
    fromReader = $('#paperDock').dataset.displayed
    if (!fromReader) return
    paper.dataset.parked = '1'
    paper.close()
    location.hash = 'studio'
    route()
  }
  paper.addEventListener('close', () => {
    if (!paper.dataset.parked && root.hidden) $('#sBack').hidden = true
  })
  fields.forEach((field, i) => (field.oninput = () => (files[i] = null)))
  $('#sForm').onsubmit = (e) => {
    e.preventDefault()
    const args = fields.map((field, i) => files[i] || field.value.trim())
    run(() => load(args[1] ? args : args.slice(0, 1)))
  }
  $('#sCompare').onclick = () => run(() => load(['6IV9', '6E9F']))
  $('#sLocal').onclick = () => {
    fileIndex = 0
    $('#sFile').click()
  }
  $('#sLocal2').onclick = () => {
    fileIndex = 1
    $('#sFile').click()
  }
  function openFiles(list, i) {
    if (!list.length) return
    if (list.length > 2) return warn(tr('Select one or two files.', '请选择 1 或 2 个文件。'))
    run(() => load(i === 1 && list.length === 1 ? [files[0] || fields[0].value.trim(), list[0]] : list))
  }
  $('#sFile').onchange = (e) => {
    openFiles([...e.target.files], fileIndex)
    e.target.value = ''
  }
  root.ondragover = (e) => {
    e.preventDefault()
    e.stopPropagation()
    root.classList.add('dragging')
  }
  root.ondragleave = (e) => {
    if (!root.contains(e.relatedTarget)) root.classList.remove('dragging')
  }
  root.ondrop = (e) => {
    root.classList.remove('dragging')
    e.preventDefault()
    e.stopPropagation()
    const list = [...e.dataTransfer.files]
    if (list.length === 1 && /\.json$/i.test(list[0].name)) figure.open(list[0])
    else if (!$('#sLayout').hidden) openFiles(list, 0)
    else warn(tr('Open a figure project (.json).', '请拖入排图项目 (.json)。'))
  }
  $('#sStyle').onchange = (e) => view.render(e.target.value)
  for (const [i, el] of selects.entries())
    el.onchange = () =>
      run(() => {
        const other = selects[1 - i]
        if (!alignment && el.selectedIndex === other.selectedIndex) {
          other.selectedIndex = models[0].chains.findIndex(
            (c) => c.id !== models[0].chains[el.selectedIndex].id
          )
        }
        evaluate()
      })
  $('#sCut').onchange = () => run(evaluate)
  $('#sCsv').onclick = () =>
    download(
      new Blob([recordsCSV(rows)], { type: 'text/csv' }),
      alignment ? 'alignment.csv' : 'contacts.csv'
    )
  $('#sReset').onclick = reset
  $('#sHome').onclick = () => {
    if (focusRow) reset()
    view.home()
  }
  $('#sTurn').onclick = () => view.turn([0, 1, 0], Math.PI / 2)
  $('#sPlus').onclick = () => view.zoom(0.8)
  $('#sMinus').onclick = () => view.zoom(1.25)
  $('#sPin').onclick = () =>
    run(() => {
      const p = view.parts[$('#sChain').selectedIndex]
      const r = p.chain.res.find((r) => r.number === $('#sNum').value.trim().toUpperCase())
      if (!r) throw Error(tr('Residue number not found in this chain.', '这条链中没有找到该残基编号。'))
      addPin(p, r, $('#sLabel').value.trim())
    })
  $('#sFind').onclick = () =>
    run(() => {
      const p = view.parts[$('#sChain').selectedIndex]
      if (!p.visible) throw Error(tr('Show this chain first.', '请先显示所选链。'))
      const { res } = mapSequence($('#sSeq').value, [p.chain])
      view.flag(p, res)
      hint(res[0].label + ' – ' + res.at(-1).label)
    })
  async function snapshot(title, caption) {
    const shot = await view.capture()
    return { ...shot, title, caption }
  }
  $('#sCapture').disabled = $('#sStyle').disabled = $('#sPin').disabled = $('#sFind').disabled = true
  $('#sCapture').onclick = () =>
    run(async () => {
      const title = models
        .map((m) => m.id)
        .join(' / ')
        .slice(0, 65)
      const caption = focusRow
        ? $('#sHint').textContent
        : alignment
          ? 'Cα RMSD ' + alignment.rmsd.toFixed(2) + ' Å · ' + rows.length + ' pairs'
          : models.map(description).join(' / ') + ' · ' + view.style
      figure.add(await snapshot(title, caption.slice(0, 95)))
      location.hash = 'figure'
    })
  $('#sDemo').onclick = async () => {
    if (!(await figure.canReplace())) return
    run(async () => {
      $('#sLayout').hidden = false
      $('#fLayout').hidden = true
      structure()
      const shots = []
      const step = (n) => progress(tr('Rendering Cas13d', '正在渲染 Cas13d') + '  ' + n + ' / 4')
      step(1)
      await load(['6IV9'])
      view.zoom(0.83)
      shots.push(await snapshot('UrCas13d with crRNA', '6IV9 · A, protein  /  B, crRNA'))
      step(2)
      await load(['6E9F'])
      view.turn([0, 1, 0], Math.PI / 2)
      view.zoom(0.84)
      shots.push(
        await snapshot('EsCas13d with two RNAs', '6E9F · A, protein  /  B, crRNA  /  C, target RNA')
      )
      step(3)
      focus(Math.floor(rows.length / 2))
      view.zoom(1.35)
      shots.push(
        await snapshot(
          'A–B contact in 6E9F',
          'Closest heavy atoms · ' + focusRow.a.name + ' to ' + focusRow.b.name + ' · model 1'
        )
      )
      step(4)
      await load(['6IV9', '6E9F'])
      view.zoom(0.85)
      shots.push(
        await snapshot(
          'Cas13d homologs aligned',
          rows.length + ' Cα pairs · RMSD ' + alignment.rmsd.toFixed(2) + ' Å · global fit'
        )
      )
      figure.replace(shots)
      location.hash = 'figure'
    }).finally(() => {
      if (location.hash === '#figure') route()
    })
  }
  lang()
  route()
}
