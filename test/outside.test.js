import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countedOutside, countsOutside, outsideKinds, OUTSIDE_DEFAULT } from '../src/lib/outside.js'
import { weekStreak } from '../src/lib/stats.js'

test('outside workouts: kinds, 20 minutes, walks never', () => {
  const kinds = OUTSIDE_DEFAULT
  assert.equal(countsOutside({ type: 'running', minutes: 25 }, kinds), true)
  assert.equal(countsOutside({ type: 'biking', minutes: 20 }, kinds), true)
  assert.equal(countsOutside({ type: 'running', minutes: 15 }, kinds), false) // too short
  assert.equal(countsOutside({ type: 'walking', minutes: 90 }, kinds), false) // walks never
  assert.equal(countsOutside({ type: 'yoga', minutes: 60 }, kinds), false) // off by default
  assert.equal(countsOutside({ type: 'yoga', minutes: 60 }, ['flow']), true)
  assert.equal(countsOutside({ type: 'other', minutes: 60 }, kinds), false)
  assert.deepEqual(outsideKinds({}), OUTSIDE_DEFAULT)
  assert.deepEqual(outsideKinds({ outsideKinds: ['runs', 'nope'] }), ['runs'])
  assert.deepEqual(outsideKinds({ outsideKinds: [] }), [])
})

test('outside workouts keep the streak going', () => {
  // Week of 2 Nov: one gym session + one 40 min run; week of 9 Nov: two gym sessions
  const sessions = [
    { id: 'a', startedAt: '2026-11-03T18:00:00', finishedAt: '2026-11-03T19:00:00', sets: [] },
    { id: 'b', startedAt: '2026-11-10T18:00:00', finishedAt: '2026-11-10T19:00:00', sets: [] },
    { id: 'c', startedAt: '2026-11-12T18:00:00', finishedAt: '2026-11-12T19:00:00', sets: [] }
  ]
  const log = { r1: { date: '2026-11-05', minutes: 40, type: 'running' }, w1: { date: '2026-11-06', minutes: 50, type: 'walking' } }
  const today = new Date('2026-11-13T12:00:00')
  assert.equal(weekStreak(sessions, today, 2).weeks, 1) // gym only: the first week falls short
  const all = [...sessions, ...countedOutside(log, OUTSIDE_DEFAULT)]
  assert.equal(weekStreak(all, today, 2).weeks, 2) // the run makes it 2 weeks
  assert.equal(countedOutside(log, OUTSIDE_DEFAULT).length, 1) // the walk doesn't count
})
