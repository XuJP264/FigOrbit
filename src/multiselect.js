import { $, crop } from './util.js'
import { letter, pixels } from './workspace.js'
import { inspectFigure } from './quality.js'

function overlap(a, b) {
  const [x, y, w, h] = a,
    [u, v, W, H] = b
  const area =
    Math.max(0, Math.min(x + w, u + W) - Math.max(x, u)) *
    Math.max(0, Math.min(y + h, v + H) - Math.max(y, v))
  return area / (w * h + W * H - area)
}

// Store previously selected crops rather than retaining entire PDF pages.
// No sampled bytes or filenames are sent when looking up coordinates.
export function selectionQueue({ getState, clear, refresh }) {
  const pinned = []
  let localIds = [],
    mismatch = ''
  let current, quality
  const box = $('#quality'),
    override = $('#override')
  const reset = () => {
    localIds = []
    mismatch = ''
    current = null
    quality = null
    box.hidden = true
    override.checked = false
  }
  const mark = () => {
    const { generation, page, canvas } = getState()
    const layer = $('#fixedRects')
    layer.replaceChildren()
    pinned.forEach(({ rect, generation: key, page: n }, i) => {
      if (key !== generation || page !== n) return
      const [x, y, w, h] = rect
      const b = document.createElement('span')
      b.textContent = letter(i)
      Object.assign(b.style, {
        left: (x / canvas.width) * 100 + '%',
        top: (y / canvas.height) * 100 + '%',
        width: (w / canvas.width) * 100 + '%',
        height: (h / canvas.height) * 100 + '%'
      })
      layer.append(b)
    })
  }
  function check() {
    reset()
    const { canvas, region, generation, page } = getState()
    if (!region || region[2] < 1 || region[3] < 1) return
    const duplicate = pinned.some(
      (p) => p.generation === generation && p.page === page && overlap(region, p.rect) > 0.7
    )
    current = crop(canvas, region)
    quality = duplicate
      ? {
          level: 'reject',
          canOverride: false,
          code: 'duplicate',
          reason: '这个位置已固定。请选择另一个观察方向。'
        }
      : inspectFigure(pixels(current))
    box.hidden = false
    box.dataset.level = quality.level
    $('#qualityReason').textContent = quality.reason
    $('#overrideRow').hidden = quality.level !== 'reject' || !quality.canOverride
  }
  const validAngles = () =>
    pinned.every(
      (p) =>
        p.input.value.trim() !== '' && Number.isFinite(p.input.valueAsNumber) && p.input.validity.valid
    )
  const canMatch = () =>
    Boolean(
      current &&
      quality &&
      (!mismatch || override.checked) &&
      (quality.level !== 'reject' || (quality.canOverride && override.checked)) &&
      validAngles()
    )
  function item() {
    const { generation, page, region, style, name, id } = getState()
    return {
      id,
      canvas: current,
      rect: region,
      generation,
      page,
      style,
      name,
      quality: {
        ...quality,
        ...(mismatch ? { level: 'warn', reason: mismatch + ' ' + quality.reason, conflict: true } : {}),
        overridden: override.checked
      }
    }
  }
  function update(busy, id) {
    const n = pinned.length
    const old = mismatch
    mismatch =
      current && id && localIds.length === 1 && localIds[0] !== id
        ? '选区或图注提到 ' + localIds[0] + '，与指定的 ' + id + ' 不同。'
        : ''
    if (mismatch !== old) override.checked = false
    if (quality) {
      const canConfirm = quality.level !== 'reject' || quality.canOverride
      box.dataset.level = mismatch ? 'reject' : quality.level
      $('#qualityReason').textContent =
        mismatch + (mismatch && quality.level === 'ok' ? '' : quality.reason)
      $('#overrideRow').hidden = !canConfirm || (!mismatch && quality.level !== 'reject')
      $('#consent').textContent = mismatch ? '已核对结构和编号，继续匹配' : '确认为三维结构，仍要尝试'
    }
    const ready = !busy && !!id && canMatch()
    $('#pickTitle').textContent = '选择视图 ' + letter(n)
    $('#pin').hidden = n >= 2
    $('#pin').disabled = !ready
    $('#pin').textContent = '固定 ' + letter(n) + '，继续选择 ' + letter(n + 1)
    $('#applyLabel').textContent = n ? '联合匹配 ' + (n + 1) + ' 个视图' : '匹配三维结构'
    $('#apply').disabled = !ready
    $('#pinboard').hidden = !n
    $('#id').readOnly = n > 0
    $('#candidates').hidden = n > 0
    $('#candidateText').textContent = n
      ? '沿用 ' + id + '。如需更换编号，请先撤回已固定的视图。'
      : $('#candidateText').textContent
  }
  $('#pin').onclick = () => {
    if (!canMatch() || !getState().id) return
    const i = pinned.length
    if (i >= 2) return
    const part = item()
    const entry = document.createElement('div'),
      label = document.createElement('label'),
      input = document.createElement('input')
    const { width, height } = part.canvas
    input.type = 'number'
    input.min = 0
    input.max = 180
    input.step = 'any'
    input.required = true
    input.placeholder = '角度'
    input.id = 'angle' + i
    input.setAttribute('aria-label', letter(i) + ' 到 ' + letter(i + 1) + ' 的标注转角')
    input.oninput = refresh
    label.htmlFor = input.id
    label.textContent = letter(i) + ' → ' + letter(i + 1) + ' 标注'
    entry.append(crop(part.canvas, [0, 0, width, height], 110), label, input, '°')
    $('#pinned').append(entry)
    pinned.push({ ...part, input })
    clear('填写论文标注的转角（0–180°），再选同一结构的另一个视图。')
    mark()
    input.focus()
  }
  $('#undoPin').onclick = () => {
    if (!pinned.length) return
    pinned.pop()
    $('#pinned').lastElementChild.remove()
    clear('已撤回，请重新选择视图 ' + letter(pinned.length) + '。')
    mark()
  }
  override.onchange = refresh
  return {
    evidence(ids) {
      localIds = ids
    },
    mark,
    check,
    reset,
    update,
    canMatch,
    clearAll() {
      pinned.length = 0
      $('#pinned').replaceChildren()
      reset()
      mark()
    },
    get id() {
      return pinned[0]?.id
    },
    get payload() {
      return {
        items: [...pinned.map(({ input, ...p }) => p), item()],
        angles: pinned.map((p) => p.input.valueAsNumber)
      }
    }
  }
}
