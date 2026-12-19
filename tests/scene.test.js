import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MVSData } from 'molstar/lib/commonjs/extensions/mvs/mvs-data.js'
import { sceneData } from '../src/export.js'
import { cases } from '../src/case.js'

test('MolViewSpec scenes validate, preserve camera handedness and use auth numbering', () => {
  for (const id of Object.keys(cases))
    for (const style of ['surface', 'cartoon', 'cylinder', 'backbone']) {
      const model = {
        id,
        groups: cases[id].domains.map((g) => ({ chain: 'A', ...g, count: 1 })),
        hasProtein: true,
        hasRNA: true
      }
      const ctrl = { position: { toArray: () => [-2, -3, -4] }, getCanvasScaleFactor: () => 0.2 }
      const v = {
        rotationGroup: { matrix: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } },
        height: 500
      }
      const scene = sceneData({ model, ctrl, v, focus: -1, showLabels: true, style })
      assert.equal(
        MVSData.validationIssues(JSON.parse(JSON.stringify(scene)), { noExtra: true }),
        undefined
      )
      assert.deepEqual(scene.root.children[1].params.position, [2, 3, -96])
      assert(JSON.stringify(scene).includes('beg_auth_seq_id'))
    }
})
