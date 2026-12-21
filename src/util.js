import {
  createIcons,
  ArrowUpRight,
  BookOpen,
  PanelLeft,
  ScanLine,
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleQuestionMark,
  Download,
  Expand,
  FileImage,
  FileUp,
  Focus,
  FolderOpen,
  Image,
  Languages,
  Layers,
  Link2,
  LoaderCircle,
  LockKeyhole,
  Maximize,
  Minimize,
  Minus,
  Mouse,
  MousePointerClick,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Scan,
  ScanSearch,
  Tags,
  X
} from 'lucide'
const icons = {
  ArrowUpRight,
  BookOpen,
  PanelLeft,
  ScanLine,
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleQuestionMark,
  Download,
  Expand,
  FileImage,
  FileUp,
  Focus,
  FolderOpen,
  Image,
  Languages,
  Layers,
  Link2,
  LoaderCircle,
  LockKeyhole,
  Maximize,
  Minimize,
  Minus,
  Mouse,
  MousePointerClick,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Scan,
  ScanSearch,
  Tags,
  X
}

export const $ = (sel) => document.querySelector(sel)
export const $$ = (sel) => [...document.querySelectorAll(sel)]
export const drawIcons = () =>
  createIcons({ icons, attrs: { 'aria-hidden': true, 'stroke-width': 1.8 } })

export async function inflate(base64, type) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Blob([await new Response(stream).arrayBuffer()], { type })
}

export function crop(source, [x, y, w, h], limit = 1800) {
  const canvas = document.createElement('canvas'),
    k = Math.min(1, limit / Math.max(w, h))
  canvas.width = Math.round(w * k)
  canvas.height = Math.round(h * k)
  canvas.getContext('2d').drawImage(source, x, y, w, h, 0, 0, canvas.width, canvas.height)
  return canvas
}

export function download(blob, name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

let timer
export function toast(message) {
  clearTimeout(timer)
  $('#toast').textContent = message
  $('#toast').hidden = false
  timer = setTimeout(() => ($('#toast').hidden = true), 3600)
}
