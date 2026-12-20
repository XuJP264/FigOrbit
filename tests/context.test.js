import test from 'node:test'
import assert from 'node:assert/strict'
import { contextIndex, linkContext } from '../src/paper-context.js'
import { paperIndex } from '../src/paper-ids.js'
const page = (text, number = 1) => ({
  number,
  width: 1200,
  height: 1600,
  items: [{ text, x: 25, y: 1260, w: 900, h: 16 }]
})
const create = (text, rec, rect = [100, 130, 320, 280]) => ({
  match: { id: '', figure: '3', caption: text, fullCaption: text, choices: [] },
  rec,
  id: '',
  rect,
  inset: 'frame'
})
const subject =
  'Human PRKCG. AlphaFold provided the model of PRKCG in Figure 3. PRKCG PRKCG PRKCG PRKCG.'
test('body, caption, organism and geometry agree on the right-hand reference', () => {
  const caption =
    'Figure 3. Regional model of PRKCG. The left model is the mutant and the right model is the wild-type.'
  const rec = page(caption, 2)
  const index = contextIndex([page(subject), rec])
  const panels = [create(caption, rec), create(caption, rec, [550, 130, 320, 280])]
  linkContext(panels, index)
  assert.equal(panels[0].id, '')
  assert.equal(panels[1].id, 'AF-P05129-F1')
  assert.equal(panels[1].match.page, 1)
  assert.match(panels[1].match.context.body, /AlphaFold/)
  assert.match(panels[1].match.snippet, /right/)
})
test('ambiguous species and two equally supported genes require review', () => {
  const caption = 'Figure 3. Protein structure model of PRKCG and SCN5A.'
  const rec = page(caption, 2)
  for (const body of [
    'Mouse and human AlphaFold model of PRKCG and SCN5A.',
    'Human AlphaFold model of PRKCG and SCN5A. PRKCG and SCN5A.'
  ]) {
    const p = create(caption, rec)
    linkContext([p], contextIndex([page(body), rec]))
    assert.equal(p.id, '')
  }
})
test('no silent substitution for archived, manual, template, trajectory or multimer evidence', () => {
  const rec = page('Figure 3', 2)
  for (const extra of ['homology model', 'RMSD', 'multimer', 'template', 'mutant protein structure']) {
    const p = create('Figure 3. Protein structure of PRKCG. ' + extra, rec)
    linkContext([p], contextIndex([page(subject), rec]))
    assert.equal(p.id, '')
  }
  for (const patch of [{ manual: true }, { id: '6IV9' }, { match: { choices: [{ id: '6IV9' }] } }]) {
    const p = Object.assign(create('Structure of PRKCG.', rec), patch)
    linkContext([p], () => {
      throw Error('must not rank')
    })
    assert.equal(p.id, patch.id || '')
  }
})
test('known isoform-only result does not become a clickable canonical prediction', () => {
  const p = create('Figure 3. Predicted structure of FAT3.', page(''))
  p.id = p.match.id = 'AF-Q8TDW7-F1'
  linkContext([p], () => [])
  assert.equal(p.id, '')
  assert.match(p.match.reason, /完整规范单体/)
})
test('join a standalone caption number to the paragraph below the image', () => {
  const rec = page('FIGURE 5')
  rec.items[0].w = 70
  rec.items.push({
    text: 'The three-dimensional structure of human PRKCG.',
    x: 25,
    y: 1280,
    w: 760,
    h: 16
  })
  const result = paperIndex([rec])(1, [410, 780, 300, 320], { prediction: true })
  assert.match(result.fullCaption, /PRKCG/)
})
