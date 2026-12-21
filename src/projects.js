import { localize } from './i18n.js'
import { $, crop, download, toast } from './util.js'
import { normalizeId } from './pdb.js'
import { inspectFigure } from './quality.js'
import { pixels, letter } from './workspace.js'

const schema = 'FigOrbit/project/1',
  limit = 64 * 1024 * 1024
const styles = new Set(['cylinder', 'cartoon', 'surface', 'backbone'])
function check(ok) {
  if (!ok) throw Error('项目格式、图片或相机参数无效，请使用 FigOrbit 导出的 .figorbit 文件。')
}
function vector(v, n) {
  return Array.isArray(v) && v.length === n && v.every((x) => Number.isFinite(x) && Math.abs(x) < 1e6)
}
function encode(name, s, active, viewer) {
  const { model, items, options, choice, auto, edits } = s
  const camera = {
    rotation: viewer.v.rotationGroup.quaternion.toArray(),
    target: viewer.ctrl.position.toArray().map((x) => -x),
    zoom: viewer.ctrl.getCameraDistance() / viewer.fit()
  }
  // No file paths, page text, PDF bytes or source URL.
  const record = {
    schema,
    name: name.trim().slice(0, 72) || model.id,
    id: model.id,
    saved: new Date().toISOString(),
    views: items.map((i) => ({
      image: i.canvas.toDataURL('image/png'),
      style: i.style,
      page: i.page || null,
      demo: i.demo ? [i.pageKey, i.figure, i.view] : null,
      overridden: !!i.quality?.overridden,
      conflict: !!i.quality?.conflict
    })),
    angles: options[0].edges.map((e) => e.target),
    selected: items.indexOf(active),
    choice,
    auto,
    edits,
    camera,
    style: viewer.style,
    focus: viewer.focus,
    labels: viewer.showLabels
  }
  const text = JSON.stringify(record)
  if (new Blob([text]).size > limit) throw Error('项目超过 64 MB，请缩小选区。')
  return { record, text }
}
async function decodeImage(data) {
  check(typeof data === 'string' && data.startsWith('data:image/png;base64,iVBORw0KGgo'))
  const bytes = Uint8Array.from(atob(data.slice(22)), (c) => c.charCodeAt(0))
  const info = new DataView(bytes.buffer)
  for (const offset of [16, 20]) check(info.getUint32(offset) > 0 && info.getUint32(offset) <= 1800)
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
  const result = crop(bitmap, [0, 0, bitmap.width, bitmap.height])
  bitmap.close()
  return result
}
async function decode(text, slots) {
  const p = JSON.parse(text)
  check(p?.schema === schema && typeof p.id === 'string' && p.id && normalizeId(p.id) === p.id)
  const { views, angles, selected, camera } = p
  check(
    typeof p.name === 'string' &&
      p.name.length <= 72 &&
      Array.isArray(views) &&
      views.length >= 1 &&
      views.length <= 3
  )
  check(Number.isInteger(selected) && !!views[selected] && Number.isInteger(p.choice) && p.choice >= 0)
  check(
    styles.has(p.style) &&
      Number.isInteger(p.focus) &&
      typeof p.labels === 'boolean' &&
      typeof p.auto === 'boolean'
  )
  check(
    Array.isArray(angles) &&
      angles.length === views.length - 1 &&
      angles.every((x) => Number.isFinite(x) && x >= 0 && x <= 180)
  )
  check(
    vector(camera?.rotation, 4) &&
      Math.abs(Math.hypot(...camera.rotation) - 1) < 1e-5 &&
      vector(camera.target, 3)
  )
  check(Number.isFinite(camera.zoom) && camera.zoom > 0 && camera.zoom < 1000)
  check(
    Array.isArray(p.edits) &&
      p.edits.length < 97 &&
      p.edits.every(
        (e) =>
          e &&
          (e.color === undefined || (typeof e.color === 'string' && /^#[a-f0-9]{6}$/i.test(e.color))) &&
          (e.name === undefined || (typeof e.name === 'string' && e.name.trim() && e.name.length <= 24))
      )
  )
  const items = await Promise.all(
    views.map(async (v) => {
      check(styles.has(v.style))
      if (v.demo) {
        const orig = slots.find(
          (s) =>
            s.id === p.id &&
            s.style === v.style &&
            JSON.stringify([s.pageKey, s.figure, s.view]) === JSON.stringify(v.demo)
        )
        check(orig)
        return orig
      }
      const canvas = await decodeImage(v.image),
        quality = inspectFigure(pixels(canvas))
      check(quality.level !== 'reject' || (quality.canOverride && v.overridden === true))
      if (v.conflict === true)
        Object.assign(quality, { level: 'warn', conflict: true, reason: '原项目有编号冲突，请复核。' })
      quality.overridden = v.overridden === true
      return {
        id: p.id,
        canvas,
        quality,
        style: v.style,
        name: p.name,
        fromProject: true,
        page: Number.isSafeInteger(v.page) && v.page > 0 ? v.page : null
      }
    })
  )
  check(items.every((i) => !!i.demo === !!items[0].demo) && new Set(items).size === items.length)
  return { items, angles, state: p }
}
export function applyProject(s, p) {
  check(s.model.groups.length === p.edits.length && p.focus >= -1 && p.focus < s.model.groups.length)
  check(s.options[p.choice] && (p.style !== 'cylinder' || s.model.hasProtein))
  s.edits = p.edits.map(({ name, color }) => ({ name, color }))
  s.choice = p.choice
  s.auto = p.auto
}
export function restoreCamera(viewer, state) {
  viewer.setStyle(state.style)
  viewer.showLabels = state.labels
  const { rotation, target, zoom } = state.camera
  viewer.ctrl.rotate(new NGL.Quaternion(...rotation).normalize())
  viewer.ctrl.center(target)
  viewer.ctrl.distance(zoom * viewer.fit())
  viewer.annotate()
}

// Save the full project and its small catalog entry in a single transaction.
async function store(action, key, value) {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('figorbit-library', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('index')
      req.result.createObjectStore('projects')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(
        ['index', 'projects'],
        ['list', 'read'].includes(action) ? 'readonly' : 'readwrite'
      )
      const index = tx.objectStore('index'),
        projects = tx.objectStore('projects')
      let output
      tx.oncomplete = () => resolve(output?.result)
      tx.onabort = () => reject(tx.error)
      if (action === 'list') output = index.getAll()
      if (action === 'read') output = projects.get(key)
      if (action === 'remove') {
        index.delete(key)
        projects.delete(key)
      }
      if (action === 'add') {
        const { id, saved, name, views } = value.record
        index.add({ id, saved, name, count: views.length, key }, key)
        projects.add(value.text, key)
      }
    })
  } finally {
    db.close()
  }
}

export function library({ modal, session, active, viewer, slots, restore }) {
  modal(
    '我的项目',
    '<div id="shelf"><label for="projectName">保存当前视图</label><input id="projectName" maxlength="72"><div class="libraryActions"><button class="primary" id="saveProject">存入本机</button><button class="outline" id="projectFile">下载项目</button></div><p class="sub">项目含选区图片、PDB 编号、视角与标注。分享前请确认图片授权。打开非内置结构会向 RCSB 请求坐标。</p><div class="libraryHead"><b>本机收藏</b><button id="restoreFile" class="plain">打开 .figorbit 文件</button></div><input type="file" id="readProject" accept=".figorbit,application/json" hidden><div id="projectList"></div><div id="projectStatus" role="status"></div></div>'
  )
  const name = $('#projectName'),
    list = $('#projectList'),
    status = $('#projectStatus'),
    save = $('#saveProject'),
    sheet = $('#sheet')
  const snapshot = () => encode(name.value, session, active, viewer)
  name.value =
    session.model.id +
    ' · ' +
    localize(active.figure ? '图 ' + active.figure : '视图 ' + letter(session.items.indexOf(active)))
  async function run(fn) {
    const panel = list.closest('#shelf')
    if (!panel || panel.inert) return
    status.textContent = ''
    panel.inert = true
    try {
      await fn()
    } catch (e) {
      status.textContent =
        e.name === 'Error' ? e.message : '未能读取项目或存储空间不足，请检查文件、网络或尝试下载项目。'
    } finally {
      panel.inert = false
    }
  }
  async function load(text) {
    status.textContent = '正在检查选区并重新匹配…'
    const args = await decode(text, slots)
    if (!sheet.open || !list.isConnected) return
    await restore(args)
    if (list.isConnected) sheet.close()
  }
  $('#restoreFile').onclick = () => $('#readProject').click()
  $('#readProject').onchange = (e) => {
    const f = e.target.files[0]
    e.target.value = ''
    if (f)
      run(async () => {
        check(f.size <= limit)
        await load(await f.text())
      })
  }
  $('#projectFile').onclick = () =>
    run(() => {
      const { text, record } = snapshot()
      download(
        new Blob([text], { type: 'application/json' }),
        record.name.replace(/[^\p{L}\p{N}._-]+/gu, '-') + '.figorbit'
      )
    })
  save.onclick = () =>
    run(async () => {
      const key =
        crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
      await store('add', key, snapshot())
      await refresh()
      status.textContent = '已保存到此浏览器。清除网站数据会移除本机收藏。'
    })
  async function refresh() {
    let records
    try {
      records = await store('list')
    } catch {
      save.disabled = true
      list.textContent = '当前窗口无法使用本机收藏。可下载项目，稍后从文件打开。'
      return
    }
    list.replaceChildren()
    if (!records.length) list.textContent = '还没有收藏的项目。'
    for (const item of records.sort((a, b) => b.saved.localeCompare(a.saved))) {
      const line = document.createElement('div')
      line.innerHTML =
        '<button class="resume"><b translate="no"></b><small></small></button><button class="plain remove">移除</button>'
      const resume = line.firstChild,
        remove = line.lastChild
      resume.firstChild.textContent = item.name
      resume.lastChild.textContent =
        item.id + ' · ' + item.count + ' 个视图 · ' + new Date(item.saved).toLocaleString()
      resume.onclick = () => run(async () => load(await store('read', item.key)))
      remove.onclick = () => {
        if (remove.dataset.confirm)
          run(async () => {
            await store('remove', item.key)
            await refresh()
          })
        else {
          remove.dataset.confirm = 'true'
          remove.textContent = '确认移除'
        }
      }
      list.append(line)
    }
  }
  refresh()
}

export function editLabels(modal, s, apply) {
  modal(
    '编辑标注与颜色',
    '<p class="sub">同组修改会应用到全部视图与导出文件。手动颜色优先于自动取色和默认色。</p><div id="annotations"></div><div class="libraryActions"><button class="primary" id="applyLabels">应用修改</button><button class="outline" id="resetLabels">还原全部</button></div>'
  )
  const rows = s.model.groups.map((g, i) => {
    const row = document.createElement('div')
    row.innerHTML =
      '<label><b></b><small></small></label><input type="text" maxlength="24"><input type="color"><button class="plain">还原</button>'
    const [description, name, color, reset] = row.children
    description.htmlFor = name.id = 'part' + i
    description.firstChild.textContent = g.baseName
    description.lastChild.textContent = g.detail
    color.ariaLabel = g.baseName + ' 颜色'
    name.value = s.edits[i].name || localize(g.baseName)
    color.value = g.color
    let manual = s.edits[i].color
    color.oninput = () => {
      manual = color.value
    }
    reset.onclick = () => {
      name.value = localize(g.baseName)
      color.value = s.auto ? s.colors(s.choice)[i].color : s.defaults[i]
      manual = undefined
    }
    $('#annotations').append(row)
    return {
      reset,
      read: () => ({
        name: name.value.trim() !== localize(g.baseName) ? name.value.trim() || undefined : undefined,
        color: manual
      })
    }
  })
  $('#resetLabels').onclick = () => rows.forEach((r) => r.reset.click())
  $('#applyLabels').onclick = () => {
    $('#sheet').close()
    apply(rows.map((r) => r.read()))
    toast('已应用到本组视图，可在「我的项目」中保存。')
  }
}
