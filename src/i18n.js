import english from './english.json' with { type: 'json' }

export const demoLink = () => 'https://xujp264.github.io/FigOrbit/?lang=' + language + '#paper'
const storageKey = 'figorbit.language'
const attributes = ['aria-label', 'title', 'alt', 'placeholder', 'data-error']
const skip = 'script, style, template, pre, .paper-text, [translate="no"]'
const chinese = /[\u3400-\u9fff]/
let language = 'en'

// Keep identifiers, scores and internal evidence in their original form. Only the
// presentation layer uses this dictionary, including messages composed at runtime.
const fragments = new RegExp(
  Object.keys(english)
    .sort((a, b) => b.length - a.length)
    .map((key) => key.replace(/[.*+?^$()|[\]\\]/g, '\\$&'))
    .join('|'),
  'g'
)
export function inEnglish(text) {
  if (!chinese.test(text)) return text
  const key = text.trim().replace(/\s+/g, ' ')
  if (Object.hasOwn(english, key)) return text.replace(text.trim(), () => english[key])
  return text
    .replace(/^标注 (?=\d)/, 'Reported ')
    .replace(/^(.*) 标注$/, '$1 reported angle')
    .replace(/(\d+) 已关联/g, '$1 linked')
    .replace(/图注编号顺序 · 第\s*(\d+)\s*行/g, 'Caption order · Row $1')
    .replace(/(\d+) 页未识别/g, (_, n) => n + (n === '1' ? ' page skipped' : ' pages skipped'))
    .replace(/ +。/g, '。')
    .replace(/文中第 (\d+) 页/g, 'Text on page $1')
    .replace(/第 (\d+) 页/g, 'Page $1')
    .replace(/(\d+) 页 ·/g, '$1 pages ·')
    .replace(/图 ([\w.-]+) 图注/g, 'Fig. $1 caption')
    .replace(/图 ([\w.-]+)，(\w+) (\S+)视图/g, 'Fig. $1, $2 · $3 view')
    .replace(/匹配 ([\w-]+) 的视角…/g, 'Matching the view for $1…')
    .replace(/使用第一个模型，读取 (\d+) 个骨架点。/g, 'Read $1 backbone sites from the first model.')
    .replace(/(\d+) 个(候选|投影|视图|预测参考|区域|关联)/g, (_, n, term) => {
      const word = {
        候选: 'candidate',
        投影: 'projection',
        视图: 'view',
        预测参考: 'prediction',
        区域: 'region',
        关联: 'link'
      }[term]
      return n + ' ' + word + (n === '1' ? '' : 's')
    })
    .replace(/(\d+) region(s?)，新增/g, '$1 region$2. Added')
    .replace(/(\d+) 视图 ·/g, '$1 views ·')
    .replace(/(正文|图注|本页|全文|存档线索)提及/g, 'Mentioned in $1')
    .replace(fragments, (key) => english[key])
    .replace(/。/g, '. ')
    .replace(/ +$/, '')
    .replace(/Top choice from(?=\S)/g, 'Top choice from ')
    .replace(/[、，]/g, ', ')
    .replace(/([a-z])\.(?=[A-Z])/g, '$1. ')
    .replace(/(\d+) pages ·/g, (_, n) => n + (n === '1' ? ' page ·' : ' pages ·'))
    .replace(/ +([.,])/g, '$1')
}

export const localize = (text) => (language === 'en' ? inEnglish(text) : text)

// Quotes come from documents and database records. Bind their length separately
// so they stay verbatim even when they contain words also used in the UI.
const quotes = new WeakMap()
export function withQuote(el, prefix, quote, attr = 'textContent') {
  quotes.set(el, { attr, quote })
  el[attr] = prefix + quote
}

// Bind to text nodes, never to the serialized HTML. Replacing a label releases
// its old source automatically. The WebGL stage and PDF text layer stay intact.
const labels = new WeakMap()
function render(el, target, attr) {
  const isText = attr === 'textContent'
  const current = isText ? target.data : target.getAttribute(attr)
  const saved = labels.get(target)
  const previous = saved?.get(attr)
  if (!current || (!previous && !chinese.test(current))) return
  let source = previous?.source
  if (!previous || current !== previous.rendered) source = current
  const binding = quotes.get(el)
  const tail = binding?.attr === attr && source.endsWith(binding.quote) ? binding.quote : ''
  const rendered = localize(source.slice(0, source.length - tail.length)) + tail
  const fields = saved || new Map()
  fields.set(attr, { source, rendered })
  labels.set(target, fields)
  if (current === rendered) return
  if (isText) target.data = rendered
  else target.setAttribute(attr, rendered)
}
function visit(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    if (node.parentElement) render(node.parentElement, node, 'textContent')
    return
  }
  if (node.nodeType !== Node.ELEMENT_NODE || node.matches(skip)) return
  for (const key of attributes) if (node.hasAttribute(key)) render(node, node, key)
  for (const child of node.childNodes) visit(child)
}

function choose(value) {
  language = value === 'zh' ? 'zh' : 'en'
  const isEnglish = language === 'en'
  document.documentElement.lang = isEnglish ? 'en' : 'zh-CN'
  for (const button of document.querySelectorAll('.language')) {
    button.title = button.ariaLabel = isEnglish ? 'Switch to Chinese' : '切换为英文'
    const label = button.querySelector('span')
    label.textContent = isEnglish ? '中文' : 'EN'
    label.lang = isEnglish ? 'zh-CN' : 'en'
  }
  document.title = localize('FigOrbit · 蛋白质结构阅读器')
  visit(document.body)
}

export function installLanguages() {
  let initial = new URL(location.href).searchParams.get('lang')
  if (!['en', 'zh'].includes(initial)) {
    try {
      initial = localStorage.getItem(storageKey)
    } catch {
      /* Restricted storage. */
    }
  }
  choose(initial)
  document.querySelector('#startup').remove()
  for (const button of document.querySelectorAll('.language')) {
    button.onclick = () => {
      choose(language === 'en' ? 'zh' : 'en')
      try {
        localStorage.setItem(storageKey, language)
      } catch {
        /* Session only. */
      }
      const url = new URL(location.href)
      if (url.searchParams.has('lang') && /^https?:$/.test(url.protocol)) {
        url.searchParams.set('lang', language)
        history.replaceState(history.state, '', url)
      }
    }
  }
  // New dialogs, status messages and PDF controls all use the same UI bindings.
  // No characterData observation: updating a text node cannot trigger another pass.
  const observer = new MutationObserver((changes) => {
    if (language !== 'en') return
    for (const change of changes) {
      if (!change.target.isConnected || change.target.closest(skip)) continue
      if (change.type === 'attributes') render(change.target, change.target, change.attributeName)
      else for (const node of change.addedNodes) visit(node)
    }
  })
  observer.observe(document.body, { childList: true, subtree: true, attributeFilter: attributes })
}
