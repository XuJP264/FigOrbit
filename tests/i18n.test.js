import assert from 'node:assert/strict'
import test from 'node:test'
import { inEnglish, withQuote } from '../src/i18n.js'

test('translation preserves accession IDs, decimal measurements and source pages', () => {
  assert.equal(inEnglish('估计  A–B  91.1°'), 'Estimated  A–B  91.1°')
  assert.equal(
    inEnglish('6IV9 · 同名图注 · 图 7b · 第 2 页'),
    '6IV9 · Matching caption · Fig. 7b · Page 2'
  )
  assert.equal(inEnglish('预测 · AF-P69905-F1'), 'Predicted · AF-P69905-F1')
  assert.equal(
    inEnglish('11 页 · 7 个已关联 · 1 个待确认 · 1 页未识别'),
    '11 pages · 7 linked · 1 to review · 1 page skipped'
  )
  assert.equal(inEnglish('图 1c 图注 · …'), 'Fig. 1c caption · …')
})
test('strings from a document are separated from generated messages', () => {
  const el = {}
  withQuote(el, 'PDF 第 2 页 · ', '图注 · 链 A', 'title')
  assert.equal(el.title, 'PDF 第 2 页 · 图注 · 链 A')
})
