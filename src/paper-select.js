import { $ } from './util.js'

export function paperSelection(select, beforeStart) {
  const tool = $('#paperMark'),
    hint = $('#paperMarkHint'),
    stack = $('#paperPages')
  const standard = hint.textContent
  const box = document.createElement('div')
  box.className = 'paper-box'
  let enabled = false,
    origin
  function stop() {
    enabled = false
    origin = null
    box.remove()
    hint.hidden = true
    stack.classList.remove('marking')
    tool.setAttribute('aria-pressed', 'false')
  }
  tool.onclick = () => {
    if (enabled) return stop()
    beforeStart()
    enabled = true
    hint.hidden = false
    hint.textContent = standard
    stack.classList.add('marking')
    tool.setAttribute('aria-pressed', 'true')
  }
  function position(e, node) {
    const bounds = node.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (e.clientX - bounds.left) / bounds.width))
    const y = Math.min(1, Math.max(0, (e.clientY - bounds.top) / bounds.height))
    return { x, y }
  }
  stack.addEventListener('pointerdown', (e) => {
    if (!enabled || !e.isPrimary || e.button !== 0) return
    const node = e.target.closest('.paper-page')
    if (!node?.querySelector('.paper-raster')) return
    e.preventDefault()
    stack.setPointerCapture(e.pointerId)
    origin = { node, ...position(e, node), id: e.pointerId }
    node.append(box)
    draw(e)
  })
  function draw(e) {
    if (!origin || e.pointerId !== origin.id) return
    const p = position(e, origin.node)
    const r = [
      Math.min(origin.x, p.x),
      Math.min(origin.y, p.y),
      Math.abs(p.x - origin.x),
      Math.abs(p.y - origin.y)
    ]
    ;['left', 'top', 'width', 'height'].forEach((attr, i) => (box.style[attr] = r[i] * 100 + '%'))
    return r
  }
  stack.addEventListener('pointermove', draw)
  stack.addEventListener('pointercancel', stopIfDrawing)
  stack.addEventListener('lostpointercapture', stopIfDrawing)
  function stopIfDrawing(e) {
    if (e.pointerId === origin?.id) stop()
  }
  stack.addEventListener('pointerup', (e) => {
    const r = draw(e)
    if (!r) return
    const node = origin.node
    if (r[2] * node.clientWidth < 14 || r[3] * node.clientHeight < 14) {
      hint.textContent = '选框过小。请按住并拖动框选完整视图。'
      origin = null
      box.remove()
      return
    }
    stop()
    select(+node.dataset.page, r)
  })
  return {
    stop,
    get enabled() {
      return enabled
    }
  }
}
