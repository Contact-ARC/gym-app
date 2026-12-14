import { test } from 'node:test'
import assert from 'node:assert/strict'
import { suggestNext, barSetupFor, isSmith, barChoices } from '../src/lib/training.js'

const profile = { unit: 'kg', increments: { upper: 2.5, lower: 5 }, bar: 20 }
const hist = (load, reps, extra = {}) => [{ sets: reps.map(r => ({ load, unit: 'kg', reps: r, ...extra })) }]

test('0.17: a weight change is a suggestion, with last time\'s weight to keep', () => {
  const ex = { id: 'db-curl', logType: 'weight', equipment: ['dumbbells'] }
  const item = { sets: 3, repRange: [8, 12] }
  const up = suggestNext({ item, exercise: ex, history: hist(12, [12, 12, 12]), profile })
  assert.equal(up.kind, 'up')
  assert.ok(up.load > 12)
  assert.deepEqual(up.prev, { load: 12, reps: 12 })
  // Same weight: nothing to keep apart from it
  const same = suggestNext({ item, exercise: ex, history: hist(12, [10, 9, 9]), profile })
  assert.equal(same.kind, 'same')
  assert.equal(same.prev, undefined)
  // Deload week: the lighter weight is offered, last time's is kept
  const dl = suggestNext({ item, exercise: ex, history: hist(12, [10, 9, 9]), profile, deload: true })
  assert.equal(dl.kind, 'deload')
  assert.ok(dl.load < 12)
  assert.equal(dl.prev.load, 12)
})

test('0.17: pull-ups at bodyweight keep going on reps; weight is only offered', () => {
  const ex = { id: 'pull-up', logType: 'bodyweight', equipment: ['pull-up bar'] }
  const s = suggestNext({ item: { sets: 3, repRange: [6, 10] }, exercise: ex, history: hist(0, [10, 10, 10]), profile })
  assert.equal(s.kind, 'up')
  assert.deepEqual(s.prev, { load: 0, reps: 10 })
  assert.equal(s.load, 2.5)
  assert.match(s.text, /keep adding reps/)
})

test('0.17: bands step up a level', () => {
  const ex = { id: 'band-row', logType: 'bodyweight', equipment: ['resistance band'], resistance: { kind: 'band', min: 1, max: 5 } }
  const item = { sets: 3, repRange: [10, 15] }
  const up = suggestNext({ item, exercise: ex, history: hist(0, [15, 15, 15], { level: 2 }), profile })
  assert.equal(up.level, 3)
  assert.deepEqual(up.prev, { load: 0, reps: 15, level: 2 })
  const top = suggestNext({ item, exercise: ex, history: hist(0, [15, 15, 15], { level: 5 }), profile })
  assert.equal(top.level, undefined) // no stronger band to offer
  const same = suggestNext({ item, exercise: ex, history: hist(0, [12, 11, 11], { level: 2 }), profile })
  assert.equal(same.level, 2)
  assert.match(same.text, /Same band/)
})

test('0.17: EZ and Smith bar weights per gym, 0 = plates only', () => {
  const ez = { logType: 'weight', equipment: ['EZ bar'] }
  const smith = { logType: 'weight', equipment: ['Smith machine'] }
  assert.ok(isSmith(smith))
  assert.deepEqual(barSetupFor(smith, profile), { bar: 0, hasBar: true, ez: true, kind: 'smith' })
  assert.deepEqual(barSetupFor(ez, { ...profile, bars: { ez: 8.5 } }), { bar: 8.5, hasBar: true, ez: false, kind: 'ez' })
  assert.deepEqual(barSetupFor(smith, { ...profile, bars: { smith: 15 } }), { bar: 15, hasBar: true, ez: false, kind: 'smith' })
  assert.equal(barSetupFor({ logType: 'weight', equipment: ['Smith machine'], loadUnit: 'pin' }, profile), null)
  assert.deepEqual(barChoices('kg', [20, 8.5, 0]), [20, 15, 10, 8.5, 5, 0])
})

test('0.17: band-assisted pull-ups go down a band', () => {
  const ex = { id: 'band-assisted-pull-up', logType: 'bodyweight', resistance: { kind: 'band', min: 1, max: 5, assist: true } }
  const item = { sets: 3, repRange: [5, 8] }
  const s = suggestNext({ item, exercise: ex, history: hist(0, [8, 8, 8], { level: 3 }), profile })
  assert.equal(s.level, 2)
  assert.deepEqual(s.prev, { load: 0, reps: 8, level: 3 })
  const last = suggestNext({ item, exercise: ex, history: hist(0, [8, 8, 8], { level: 1 }), profile })
  assert.equal(last.level, undefined)
  assert.match(last.text, /without it/)
})
