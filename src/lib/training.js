// Pure training math — no Capacitor. Covered by test/training.test.js.
// Text goes through t() so the suggestions follow the app language (English is the key).
import { t, locale } from '../i18n/index.js'
import { climbsIn, climbRecords, CLIMB_SET_WEIGHT } from './climbing.js'
import { cardioRecords, CARDIO_SET_WEIGHT } from './cardio.js'

export const KG_PER_LB = 0.45359237

export const DEFAULT_INCREMENTS = {
  // machine: one plate on a weight stack (0.9: machines are logged in kg/lb; pin: one position, if you log pins)
  kg: { upper: 2.5, lower: 5, dumbbell: 2, machine: 5, pin: 1 },
  lb: { upper: 5, lower: 10, dumbbell: 5, machine: 10, pin: 1 }
}

export const DEFAULT_PLATES = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25],
  lb: [45, 35, 25, 10, 5, 2.5]
}

export const DEFAULT_BAR = { kg: 20, lb: 45 }
/** Bars to pick from, down to 0 (an EZ bar or handle you don't count), plus a saved one that's something else */
export function barChoices (unit = 'kg', saved = null) {
  const list = unit === 'lb' ? [45, 35, 25, 15, 0] : [20, 15, 10, 5, 0]
  // saved: one weight, or several (your barbell plus EZ / Smith bars you've set, 0.17)
  for (const v of [].concat(saved ?? [])) if (v > 0 && !list.includes(v)) list.push(v)
  return list.sort((a, b) => b - a)
}

const round2 = (x) => Math.round(x * 100) / 100

/** Convert between kg and lb. 'pin' and other units pass through untouched. */
export function convertLoad (value, from, to) {
  if (value == null || from === to) return value
  if (from === 'kg' && to === 'lb') return value / KG_PER_LB
  if (from === 'lb' && to === 'kg') return value * KG_PER_LB
  return value
}

/** Round to the nearest multiple of `inc` (or down, if mode === 'down'). */
/**
 * Round `value` to `from` ± whole increments: a stack that goes 12.5, 17.5, 22.5 stays on its own steps.
 */
export function roundFrom (value, from, inc, mode = 'nearest') {
  if (from == null || !isFinite(from)) return roundToIncrement(value, inc, mode)
  return round2(from + roundToIncrement(value - from, inc, mode))
}
export function roundToIncrement (value, inc, mode = 'nearest') {
  if (value == null || !isFinite(value)) return null
  if (!inc || inc <= 0) return round2(value)
  const steps = value / inc
  const n = mode === 'down' ? Math.floor(steps + 1e-9) : Math.round(steps)
  return round2(n * inc)
}

/**
 * Estimated one-rep max.
 * Reps-in-reserve are added to the rep count (10 reps @ 2 RIR ≈ a 12-rep max effort).
 * Uses the average of Epley and Brzycki up to 10 effective reps, Epley alone above that.
 * Accuracy drops off past ~12 reps — treat high-rep estimates as rough.
 */
export function estimate1RM (load, reps, rir = 0) {
  if (!load || !reps || load <= 0 || reps <= 0) return 0
  const eff = reps + (rir || 0)
  if (eff === 1) return round2(load)
  const epley = load * (1 + eff / 30)
  const est = eff > 10 ? epley : (epley + load * 36 / (37 - eff)) / 2
  return Math.round(est * 10) / 10 // estimates don't deserve more precision than 0.1
}

/** Inverse of estimate1RM: load you should manage for `reps` with `rir` in reserve. */
export function loadForReps (oneRM, reps, rir = 0) {
  if (!oneRM || !reps) return 0
  const eff = reps + (rir || 0)
  if (eff === 1) return round2(oneRM)
  // Exactly undoes estimate1RM, which multiplies the load by the average of the two formulas' factors
  const epley = 1 + eff / 30
  if (eff > 10) return round2(oneRM / epley)
  const brzycki = 36 / (37 - eff)
  return round2(oneRM / ((epley + brzycki) / 2))
}

/** Weight-stack machines are logged by weight, unless you chose pin numbers (Settings). */
export const logsPins = (profile) => profile?.machineUnit === 'pin'
export const isStackMachine = (exercise) => exercise?.loadUnit === 'pin'
/** Planned and logged in minutes: cardio, and timed exercises marked "timeUnit": "min" (bikes, SkiErg) */
export const inMinutes = (exercise) => exercise?.logType === 'cardio' || exercise?.timeUnit === 'min'
// Machines differ from gym to gym (stacks, pulleys, sleds), so their history, records and suggestions are kept
// per gym. A kilo of barbell or dumbbell is the same anywhere.
const GYM_BOUND_TAGS = new Set(['cable', 'smith', 'legpress', 'legcurl', 'legext', 'hacksquat', 'hipmachine', 'calfmachine', 'pressmachine', 'pecdeck', 'assisted'])
export function gymBound (exercise) {
  if (!exercise || exercise.logType !== 'weight') return false
  return isStackMachine(exercise) || equipmentTags(exercise).some(t => GYM_BOUND_TAGS.has(t))
}

/**
 * Smallest load jump for an exercise given the user's profile. Weight-stack machines: the plate on that
 * machine's stack (profile.machineSteps[id], set from the machine's settings) or the usual one.
 */
export function incrementFor (exercise, profile) {
  const unit = profile?.unit || 'kg'
  const inc = profile?.increments || DEFAULT_INCREMENTS[unit]
  if (isStackMachine(exercise)) {
    if (logsPins(profile)) return inc.pin || 1
    return profile?.machineSteps?.[exercise.id] || inc.machine || DEFAULT_INCREMENTS[unit].machine
  }
  return inc[exercise?.incrementGroup || 'upper'] || DEFAULT_INCREMENTS[unit].upper
}

/** The unit a set for this exercise is logged in. */
export function unitFor (exercise, profile) {
  if (isStackMachine(exercise) && logsPins(profile)) return 'pin'
  return profile?.unit || 'kg'
}

/** A set counts toward weights in `toUnit`: pin sets only toward pins, weights only toward weights. */
export const sameScale = (s, toUnit) => (s?.unit === 'pin') === (toUnit === 'pin')

function mostCommonLoad (sets) {
  const counts = new Map()
  for (const s of sets) {
    if (s.load == null) continue
    counts.set(s.load, (counts.get(s.load) || 0) + 1)
  }
  let best = null
  let bestCount = 0
  for (const [load, c] of counts) {
    if (c > bestCount || (c === bestCount && load > best)) { best = load; bestCount = c }
  }
  return best
}

function avg (arr) {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0
}

/**
 * Double-progression suggestion for the next session.
 *
 * @param {object}   args.item       routine item ({ sets, repRange:[lo,hi] } or { sets, durationSec:[lo,hi] })
 * @param {object}   args.exercise   exercise definition
 * @param {object[]} args.history    previous sessions for this exercise, newest first: [{ date, sets:[{load,unit,reps,seconds,rir}] }]
 * @param {object}   args.profile    { unit, increments }
 * @param {boolean}  args.deload     deload week → lighter suggestion (~90%)
 * @param {number}   args.loadFactor explicit multiplier (e.g. 0.9) for deload weeks or a "rough day"
 * @param {string}   args.reason     short label for why it's lighter ("Deload week", "Lighter day")
 * @returns {{ load:number|null, reps:number|null, seconds:number|null, unit:string, text:string, kind:string,
 *   prev?: { load, reps, level? } }}
 *   0.17: load/reps (and level for bands) are the app's suggestion; `prev` is what you'd do keeping last time's weight.
 *   The workout fills in `prev` when there is one and offers the suggestion with a Use button: it never changes
 *   your weight by itself (you may be pushing heavier for fewer reps, or it's a deload week).
 */
export function suggestNext ({ item, exercise, history = [], profile, deload = false, loadFactor = null, reason = '' }) {
  const factor = loadFactor ?? (deload ? 0.9 : 1)
  const why = reason || (deload ? t('Deload week') : t('Lighter day'))
  // Warm-ups and drop sets don't say anything about your working weight
  const unit = unitFor(exercise, profile)
  // Pin numbers say nothing about kg (and the reverse), so only sets on the same scale count
  const otherScale = history.some(h => h.sets.some(x => x.load != null && x.load > 0 && !sameScale(x, unit)))
  history = history.map(h => ({ ...h, sets: h.sets.filter(isWorkSet).filter(x => x.type !== 'drop' && (x.load == null || sameScale(x, unit))) })).filter(h => h.sets.length)
  const inc = incrementFor(exercise, profile)
  const logType = exercise?.logType || 'weight'
  // Resistance bands (0.17): logged as reps with the band's level, no weight
  const band = exercise?.resistance?.kind === 'band'
  // Barbell lifts: suggest totals you can load with your plates (Tools → Plates)
  const setup = logType === 'weight' && unit !== 'pin' ? barSetupFor(exercise, profile) : null
  const onBar = !!setup
  const bar = onBar ? setup.bar : null
  const plates = onBar ? platesFor(profile) : null
  /** A lighter weight than `ref` around `value`: loadable on a barbell (or `ref` if nothing lighter is). */
  const lighter = (value, ref) => {
    if (!onBar || value == null) return value
    let v = snapToPlates(value, bar, plates)
    if (v == null || v >= ref - 1e-9) v = snapToPlates(Math.min(value, ref - 0.01), bar, plates, 'down')
    return v == null || v >= ref - 1e-9 ? ref : v
  }

  // ── Cardio (treadmill) ────────────────────────────────
  if (logType === 'cardio') {
    const [lo, hi] = (item?.durationSec || [1200, 1800]).map(x => Math.round(x / 60))
    const last = history[0]?.sets.find(s => s.cardio)
    if (!last) return { load: null, reps: null, seconds: lo * 60, unit, kind: 'start', text: t('Start with {n} minutes at a pace you could keep talking at.', { n: lo }) }
    const mins = Math.round((last.seconds || 0) / 60)
    if (mins < hi) {
      return { load: last.load ?? null, reps: null, seconds: Math.min(hi, mins + 5) * 60, unit, kind: 'same', text: t('Last time {n} minutes. Go a bit longer: {m}.', { n: mins, m: Math.min(hi, mins + 5) }) }
    }
    return { load: last.load ?? null, reps: null, seconds: hi * 60, unit, kind: 'up', text: t('You did the full {n} minutes. Make it a little harder: faster, steeper or (walking) carry more.', { n: hi }) }
  }

  // ── Timed in minutes (bikes, SkiErg: "timeUnit": "min") ───
  if (item?.durationSec && inMinutes(exercise)) {
    const [lo, hi] = item.durationSec.map(x => Math.round(x / 60))
    const step = Math.max(1, Math.round((hi - lo) / 2))
    const last = history[0]?.sets.find(s => s.seconds)
    if (!last) return { load: null, reps: null, seconds: lo * 60, unit, kind: 'start', text: t('Start with {n} minutes at a pace you could keep talking at.', { n: lo }) }
    const mins = Math.round((last.seconds || 0) / 60)
    if (mins < hi) {
      const m = Math.min(hi, Math.max(lo, mins + step))
      return { load: null, reps: null, seconds: m * 60, unit, kind: 'same', text: t('Last time {n} minutes. Go a bit longer: {m}.', { n: mins, m }) }
    }
    return { load: null, reps: null, seconds: hi * 60, unit, kind: 'up', text: t('You did the full {n} minutes. Make it a little harder: push the pace or the resistance.', { n: hi }) }
  }

  // ── Timed holds/carries ───────────────────────────────
  if (item?.durationSec) {
    const [lo, hi] = item.durationSec
    const last = history[0]
    const secs = last ? last.sets.map(s => s.seconds).filter(Boolean) : []
    const lastLoad = last ? mostCommonLoad(last.sets) : null
    if (!secs.length) {
      return { load: lastLoad, reps: null, seconds: lo, unit, kind: 'start', text: t('Start at {lo}s and build toward {hi}s.', { lo, hi }) }
    }
    const minSecs = Math.min(...secs)
    if (minSecs >= hi) {
      const nextLoad = logType === 'time' && lastLoad != null ? roundToIncrement(lastLoad + inc, inc) : lastLoad
      return {
        load: nextLoad, reps: null, seconds: lo, unit, kind: 'up', ...(nextLoad !== lastLoad ? { prev: { load: lastLoad, seconds: hi } } : {}),
        text: lastLoad != null
          ? t('Held {hi}s on every set — add load and restart at {lo}s.', { lo, hi })
          : t('Held {hi}s on every set — make it harder (load or harder variation) and restart at {lo}s.', { lo, hi })
      }
    }
    const target = Math.min(hi, minSecs + 5)
    return { load: lastLoad, reps: null, seconds: target, unit, kind: 'same', text: t('Last shortest set: {a}s. Aim for {b}s.', { a: minSecs, b: target }) }
  }

  const [lo, hi] = item?.repRange || [8, 12]
  const sessions = history
    .map(h => ({ ...h, sets: h.sets.filter(s => s.reps != null) }))
    .filter(h => h.sets.length)

  if (!sessions.length) {
    const text = band
      ? t('No history yet — pick a band you could do ~{n} reps with, then do {lo}–{hi} reps. Set its level (1 = lightest).', { lo, hi, n: hi + 2 })
      : logType === 'bodyweight'
      ? t('No history yet — do {lo}–{hi} reps leaving 1–2 in the tank. Add weight once {hi} is easy.', { lo, hi })
      : otherScale && unit !== 'pin'
        ? t('Your earlier sets here are pin numbers. Pick the weight on the stack you could lift ~{n} times, then do {lo}–{hi} reps.', { lo, hi, n: hi + 2 })
        : t('No history yet — pick a weight you could lift ~{n} times, then do {lo}–{hi} reps.', { lo, hi, n: hi + 2 })
    return { load: logType === 'bodyweight' ? 0 : null, reps: lo, seconds: null, unit, kind: 'start', text }
  }

  const last = sessions[0]
  // Keep the load you actually used; only re-round if you've switched kg <-> lb since
  const norm = (load, from) => {
    if (load == null) return null
    const f = from || unit
    return f === unit ? load : roundToIncrement(convertLoad(load, f, unit), inc)
  }
  const lastLoad = norm(mostCommonLoad(last.sets), last.sets.find(s => s.unit)?.unit)
  const atLoad = last.sets.filter(s => s.load == null || Math.abs(norm(s.load, s.unit) - lastLoad) < 0.01)
  const reps = atLoad.map(s => s.reps)
  const rirs = atLoad.map(s => s.rir).filter(r => r != null)
  const targetSets = item?.sets || reps.length
  const lastStr = `${lastLoad ? fmtLoad(lastLoad, unit) : (band ? t('Band') : t('BW'))} × ${reps.join(', ')}`
  // Bands: the band you used last (a level, 1 = lightest)
  const lastLevel = band ? (atLoad.find(x => x.level != null)?.level ?? last.sets.find(x => x.level != null)?.level ?? null) : null
  const levelStr = lastLevel != null ? ' · ' + t('band {n}', { n: lastLevel }) : ''

  let result
  const allTop = reps.length >= targetSets && reps.every(r => r >= hi)
  if (allTop && band && exercise?.resistance?.assist) {
    // Band-assisted (pull-ups): a lighter band is less help, and no band is the goal
    const min = exercise?.resistance?.min ?? 1
    const down = lastLevel != null && lastLevel > min ? lastLevel - 1 : null
    result = down != null
      ? { load: 0, reps: lo, level: down, kind: 'up', prev: { load: 0, reps: hi, level: lastLevel }, text: t('Last: {last}. Hit {hi} on every set → a lighter band for less help: band {n}, aim for {lo}+.', { last: lastStr + levelStr, hi, lo, n: down }) }
      : { load: 0, reps: hi, kind: 'up', text: t('Last: {last}. Hit {hi} on every set with the lightest band → try pull-ups without it.', { last: lastStr + levelStr, hi }) }
  } else if (allTop && band) {
    // Bands: a stronger band, back to the bottom of the range
    const max = exercise?.resistance?.max ?? 5
    const up = lastLevel != null && lastLevel < max ? lastLevel + 1 : null
    result = up != null
      ? { load: 0, reps: lo, level: up, kind: 'up', prev: { load: 0, reps: hi, level: lastLevel }, text: t('Last: {last}. Hit {hi} on every set → step up to band {n}, aim for {lo}+.', { last: lastStr + levelStr, hi, lo, n: up }) }
      : { load: 0, reps: hi, kind: 'up', text: t('Last: {last}. Hit {hi} on every set → a stronger band, or slow each rep down.', { last: lastStr + levelStr, hi }) }
  } else if (allTop && logType === 'bodyweight' && !lastLoad) {
    // Bodyweight: more reps is progress too, so adding weight is only an offer
    result = {
      load: round2(inc), reps: lo, kind: 'up', prev: { load: 0, reps: hi },
      text: t('Last: {last}. Hit {hi} on every set → keep adding reps, or add {jump} (belt, vest or backpack) and aim for {lo}+.', { last: lastStr, hi, lo, jump: fmtLoad(inc, unit) })
    }
  } else if (allTop) {
    const easy = rirs.length && avg(rirs) >= 3
    let load = round2((lastLoad || 0) + (easy ? inc * 2 : inc))
    if (onBar && lastLoad) load = snapToPlates(load, bar, plates, 'up') ?? load
    const jump = round2(load - (lastLoad || 0))
    result = {
      load, reps: lo, kind: 'up', prev: { load: lastLoad, reps: hi },
      text: t(easy ? 'Last: {last}. Hit {hi} on every set with reps to spare → add {jump}, aim for {lo}+.' : 'Last: {last}. Hit {hi} on every set → add {jump}, aim for {lo}+.', { last: lastStr, hi, lo, jump: fmtLoad(jump, unit) })
    }
  } else {
    // Stalled below the range for two sessions at the same load → back off ~10%
    const prev = sessions[1]
    const lastBelow = avg(reps) < lo
    let prevBelow = false
    if (prev && lastBelow) {
      const prevLoad = norm(mostCommonLoad(prev.sets), prev.sets.find(s => s.unit)?.unit)
      const prevAt = prev.sets.filter(s => s.load == null || Math.abs(norm(s.load, s.unit) - prevLoad) < 0.01)
      prevBelow = prevLoad != null && Math.abs(prevLoad - lastLoad) < 0.01 && avg(prevAt.map(s => s.reps)) < lo
    }
    if (lastBelow && prevBelow && lastLoad) {
      result = {
        load: lighter(roundFrom(lastLoad * 0.9, lastLoad, inc, 'down'), lastLoad), reps: lo, kind: 'down', prev: { load: lastLoad, reps: lo },
        text: t('Last: {last}. Below {lo} reps two sessions running → drop ~10% and build back up.', { last: lastStr, lo })
      }
    } else {
      const target = Math.min(hi, Math.max(lo, Math.min(...reps) + 1))
      result = {
        load: lastLoad, reps: target, kind: 'same', ...(band && lastLevel != null ? { level: lastLevel } : {}),
        text: band
          ? t('Last: {last}. Same band — aim for {n}+ on each set.', { last: lastStr + levelStr, n: target })
          : t('Last: {last}. Same weight — aim for {n}+ on each set.', { last: lastStr, n: target })
      }
    }
  }

  if (factor < 1 && result.load) {
    // Deload: the lighter weight is the suggestion; you keep last time's unless you take it
    if (!result.prev) result.prev = { load: result.load, reps: result.reps }
    result.load = lighter(roundFrom(result.load * factor, result.load, inc, 'down'), result.load)
    result.text = t('{why}: {load}, about {pct}% of normal. Stop each set with 3 or more reps left. Last time: {last}.', { why, load: fmtLoad(result.load, unit), pct: Math.round(factor * 100), last: lastStr })
    result.kind = 'deload'
  }
  return { seconds: null, unit, ...result }
}

/**
 * Weight for the next set of the same exercise, from the set you just finished.
 * Uses how many reps you had left (rir) against the plan's target, and the routine's rep range:
 * estimate today's max from that set, then pick the weight that leaves the target reps in reserve.
 * Without a "reps left" answer it only reacts to reps outside the range.
 * Small steps on purpose: up to +5% or −10% per set, and nothing under one weight jump.
 * Pass `bar` and `plates` for barbell lifts to only suggest weights you can load.
 * @returns {{ load:number, reps:number, kind:'up'|'down', why:'easy'|'hard'|'over'|'under' }|null}  null = keep the weight
 */
export function nextSetAdjust ({ load, reps, rir = null, repRange, targetRir = 2, inc, unit, logType = 'weight', bar = null, plates = null }) {
  if (!repRange || !reps || load == null || logType !== 'weight') return null
  const [lo, hi] = repRange
  const tr = targetRir ?? 2
  const targetReps = Math.min(hi, Math.max(lo, reps))
  if (rir == null && reps >= lo && reps <= hi) return null // in range, no effort info: nothing to go on
  const why = rir != null ? null : (reps < lo ? 'under' : 'over')
  // Machine pins aren't weights, so step one pin at a time
  if (unit === 'pin') {
    const up = reps > hi || (rir != null && rir >= tr + 2)
    const down = reps < lo || (rir != null && rir === 0 && reps <= lo)
    if (up === down) return null
    const next = Math.max(1, load + (up ? 1 : -1))
    return next === load ? null : { load: next, reps: targetReps, kind: up ? 'up' : 'down', why: why || (up ? 'easy' : 'hard') }
  }
  if (!(load > 0) || !inc) return null
  const effRir = rir != null ? rir : (reps < lo ? 0 : tr)
  const max = estimate1RM(load, reps, effRir)
  let next = loadForReps(max, targetReps, tr)
  const lo2 = load * 0.9
  next = Math.min(load * 1.05, Math.max(lo2, next))
  if (bar != null && plates) {
    // Barbell: only weights you can load, still within the same limits (often that means keeping the weight)
    if (next > load) {
      next = snapToPlates(next, bar, plates, 'down')
      if (next == null || next <= load + 1e-9) return null
    } else {
      let v = snapToPlates(next, bar, plates)
      if (v != null && v >= load - 1e-9) v = snapToPlates(next, bar, plates, 'down')
      if (v == null || v >= load - 1e-9 || v < lo2 - 1e-9) return null
      next = v
    }
  } else {
    next = roundFrom(next, load, inc, next < load ? 'nearest' : 'down')
    if (Math.abs(next - load) < inc - 1e-9) return null
  }
  const kind = next > load ? 'up' : 'down'
  return { load: next, reps: targetReps, kind, why: why || (kind === 'up' ? 'easy' : 'hard') }
}

export function fmtLoad (load, unit) {
  if (load == null) return '—'
  if (unit === 'pin') return t('pin {n}', { n: load })
  // In the app's language: 102,5 kg in Spanish (no thousands separator: 1000 kg stays short)
  return `${Number(round2(load)).toLocaleString(locale(), { maximumFractionDigits: 2, useGrouping: false })} ${unit}`
}

const PLATE_SCALE = 1000

/**
 * Every per-side weight up to `goal` + one plate that your plates can make, with the fewest plates.
 * Works in whole units of the plates' common divisor (1.25 kg for the standard kg set) so sums are exact.
 * null when the table would be huge (odd plate sets), or there are no plates.
 */
function plateTable (perSide, plates) {
  const ps = [...new Set((plates || []).filter(p => p > 0).map(p => Math.round(p * PLATE_SCALE)))].sort((a, b) => b - a)
  if (!ps.length) return null
  const gcd = (a, b) => (b ? gcd(b, a % b) : a)
  const g = ps.reduce(gcd)
  const units = ps.map(p => p / g)
  const goal = Math.max(0, Math.round(perSide * PLATE_SCALE)) / g
  // The lightest load at or above the goal is never more than one plate past it
  const limit = Math.ceil(goal) + units[0]
  if (limit > 200000) return null
  const count = new Int32Array(limit + 1).fill(-1) // fewest plates for each per-side weight, -1 = can't
  const last = new Int32Array(limit + 1) // the plate added last on that best way
  count[0] = 0
  for (let w = 1; w <= limit; w++) {
    for (const u of units) { // heaviest first: on a tie in plate count, keep the heavier plates
      if (u > w || count[w - u] < 0) continue
      if (count[w] < 0 || count[w - u] + 1 < count[w]) { count[w] = count[w - u] + 1; last[w] = u }
    }
  }
  let below = Math.floor(goal + 1e-9)
  while (below > 0 && count[below] < 0) below--
  let above = Math.ceil(goal - 1e-9)
  while (above <= limit && count[above] < 0) above++
  const toKg = (w) => round2((w * g) / PLATE_SCALE)
  const platesOf = (w) => {
    const out = []
    for (; w > 0; w -= last[w]) out.push(toKg(last[w]))
    return out.sort((a, b) => b - a)
  }
  return { goal, below, above: above > limit ? null : above, toKg, platesOf }
}

/** The plates you have (Tools → Plates), or the standard set for your unit. */
export function platesFor (profile) {
  const p = profile?.plates
  return Array.isArray(p) && p.length ? p : (DEFAULT_PLATES[profile?.unit || 'kg'] || [])
}

/**
 * The loadable barbell totals either side of `target`: { below: ≤ target, above: ≥ target }, null where there's none.
 * Assumes as many pairs of each plate as you need.
 */
export function loadableAround (target, bar, plates) {
  if (target == null || bar == null) return { below: null, above: null }
  if (target < bar - 1e-9) return { below: null, above: round2(bar) }
  const tb = plateTable((target - bar) / 2, plates)
  if (!tb) return { below: round2(bar), above: Math.abs(target - bar) < 1e-9 ? round2(bar) : null }
  return {
    below: round2(bar + 2 * tb.toKg(tb.below)),
    above: tb.above == null ? null : round2(bar + 2 * tb.toKg(tb.above))
  }
}

/** Can this total be loaded on the bar? */
export function isLoadable (load, bar, plates) {
  const { below } = loadableAround(load, bar, plates)
  return below != null && Math.abs(below - load) < 0.005
}

/**
 * Round a barbell weight to a total you can load. mode: 'nearest' (a tie goes lighter), 'down' or 'up'.
 * Returns null when there's nothing that way (lighter than the bar, say).
 */
export function snapToPlates (value, bar, plates, mode = 'nearest') {
  if (value == null) return null
  const { below, above } = loadableAround(value, bar, plates)
  if (mode === 'down') return below
  if (mode === 'up') return above
  if (below == null) return above
  if (above == null) return below
  return (above - value) < (value - below) - 1e-9 ? above : below
}

/**
 * Plates per side of the bar for the loadable total closest to `target` (above or below).
 * Assumes as many pairs of each plate as you need. Of the ways to load that total, uses the fewest
 * plates, preferring the heavier ones. On a tie between a lighter and a heavier total, picks the lighter.
 * @returns {{ perSide:number[], achieved:number, remainder:number, lighter:number|null, heavier:number|null, error?:string }}
 *   remainder = target − achieved (negative when the closest is heavier);
 *   lighter / heavier: the nearest loadable total on the other side of the target, when it isn't exact.
 */
export function platesPerSide (target, bar, plates) {
  const none = { perSide: [], lighter: null, heavier: null }
  if (target == null || bar == null) return { ...none, achieved: bar || 0, remainder: 0 }
  if (target < bar - 1e-9) return { ...none, achieved: bar, remainder: round2(target - bar), error: t('Target is lighter than the bar.') }
  if (Math.abs(target - bar) < 1e-9 || !(plates || []).some(p => p > 0)) {
    return { ...none, achieved: round2(bar), remainder: round2(target - bar) }
  }
  const tb = plateTable((target - bar) / 2, plates)
  if (!tb) return greedyPlates(target, bar, plates)
  const exact = Math.abs(tb.below - tb.goal) < 1e-9
  let pick = tb.below
  let other = null
  if (!exact && tb.above != null) {
    pick = (tb.above - tb.goal) < (tb.goal - tb.below) - 1e-9 ? tb.above : tb.below
    other = pick === tb.above ? tb.below : tb.above
  }
  const perSide = tb.platesOf(pick)
  const achieved = round2(bar + 2 * tb.toKg(pick))
  const remainder = round2(target - achieved)
  const otherTotal = other == null ? null : round2(bar + 2 * tb.toKg(other))
  return {
    perSide, achieved, remainder,
    lighter: remainder < 0 ? otherTotal : null,
    heavier: remainder > 0 ? otherTotal : null
  }
}

/** Fallback for odd plate sets that would need a huge table: heaviest plates first, never over. */
function greedyPlates (target, bar, plates) {
  let rem = round2((target - bar) / 2)
  const perSide = []
  for (const p of [...plates].sort((a, b) => b - a)) {
    while (rem + 1e-9 >= p) { perSide.push(p); rem = round2(rem - p) }
  }
  const achieved = round2(bar + 2 * perSide.reduce((a, b) => a + b, 0))
  return { perSide, achieved, remainder: round2(target - achieved), lighter: null, heavier: null }
}

// Warm-up ramps: [share of the working weight, reps]
const RAMPS = {
  full: [[0.4, 8], [0.6, 5], [0.8, 3]], // heavy first lift for a muscle
  light: [[0.5, 6], [0.75, 4]], // first lift for a muscle, 7–12 reps
  feeler: [[0.55, 6]] // muscle already warm from bodyweight work: one set to feel the weight
}

/**
 * Warm-up ramp toward a working weight. bar = 0 for dumbbells/machines.
 * With `plates` (barbell and EZ bar lifts), the ramp is built from the working weight's own plates
 * (see plateWarmups); opts: { stepRef, hasBar } for that.
 * kind: 'full' (empty bar + 40/60/80%), 'light' (50/75%) or 'feeler' (one set at ~55%).
 * Dumbbells and machines never go under one weight step (`inc`), the lightest you can pick.
 */
export function warmupSets (working, inc, bar = 0, plates = null, kind = 'full', opts = {}) {
  if (!working || working <= 0) return []
  if (plates && (bar > 0 || opts.hasBar)) {
    const plan = plateWarmups(working, bar, plates, kind, opts)
    if (plan) return plan.sets
  }
  const out = []
  if (kind === 'full' && bar > 0 && working > bar) out.push({ load: bar, reps: 10, label: t('Empty bar') })
  for (const [pct, reps] of RAMPS[kind] || RAMPS.full) {
    const load = bar > 0 && plates ? snapToPlates(working * pct, bar, plates) : roundToIncrement(working * pct, inc)
    if (load == null || load <= bar || load >= working) continue
    // Dumbbells/machines: at least the lightest step, and at least one step under the working weight
    if (bar === 0 && inc && (load < inc - 1e-9 || working - load < inc - 1e-9)) continue
    if (out.some(s => s.load === load)) continue
    // With limited plates the weight can land a way off the step, so label what it really is
    const label = kind === 'feeler' ? '' : `${Math.round((bar > 0 && plates ? load / working : pct) * 100)}%` // the card already says "Feeler set"
    out.push({ load, reps, label })
  }
  // A light barbell lift: nothing between the bar and the working weight, so the bar is the warm-up
  if (!out.length && kind !== 'full' && bar > 0 && working > bar) {
    out.push({ load: bar, reps: kind === 'feeler' ? 6 : 10, label: t('Empty bar') })
  }
  return out
}

// ── Warm-ups on a bar, with the plates you'll end up using ──
// Instead of 40/60/80% (which can leave you with a pile of plates you take off again), the ramp is built
// from the plates of the working weight: each warm-up is some of them, and the last step adds the rest.
// 70 kg on a 20 kg bar: 15 + 10 a side, warm up with 10, then 15, then put the 10 back on.
const PLAN_TARGETS = {
  full: { 1: [0.6], 2: [0.5, 0.75], 3: [0.4, 0.6, 0.8] },
  light: { 1: [0.6], 2: [0.5, 0.75] },
  feeler: { 1: [0.55] }
}
const PLAN_REPS = {
  full: { 1: [5], 2: [6, 3], 3: [8, 5, 3] },
  light: { 1: [6], 2: [6, 4] },
  feeler: { 1: [6] }
}
// How much each thing costs when picking a plan (lower is better)
const PLAN_COST = {
  extraPlate: 1.2, // each plate a side more than the fewest that make the working weight
  swap: 0.4, // each plate taken off on the way up (a swap is one off, one on)
  pctOff: 8, // being 10% away from the ideal warm-up costs 0.8
  missing: 1.8, // each warm-up fewer than the ramp wants
  none: 2 // no warm-up between the bar and the working weight at all
}
const sumCounts = (c, units) => c.reduce((n, k, i) => n + k * units[i], 0)
const countOf = (c) => c.reduce((a, b) => a + b, 0)
const moves = (a, b) => a.reduce((n, k, i) => n + Math.abs(k - b[i]), 0)

/** Every way to make `goal` with at most `maxCount` plates (counts per plate size, heaviest first). */
function plateCombos (goal, units, maxCount, limit = 600) {
  const out = []
  const c = new Array(units.length).fill(0)
  const go = (i, left, used) => {
    if (out.length >= limit) return
    if (left === 0) { out.push([...c]); return }
    if (i >= units.length || used >= maxCount) return
    const most = Math.min(Math.floor(left / units[i]), maxCount - used)
    for (let k = most; k >= 0; k--) {
      c[i] = k
      go(i + 1, left - k * units[i], used + k)
    }
    c[i] = 0
  }
  go(0, goal, 0)
  return out
}

/**
 * Warm-ups for a barbell (or EZ bar) lift using only the plates of the working weight.
 * bar: what the bar weighs (0 for an EZ bar, whose weight isn't counted); hasBar: start with the bar alone.
 * kind: 'full' | 'light' | 'feeler'. stepRef: roughly how much weight earns another warm-up (30 kg / 65 lb).
 * Returns null when the plates can't make it (then use warmupSets' percentages), otherwise
 *   { sets: [{ load, reps, label, perSide, add, remove }], final: { load, perSide, add, remove } }
 * perSide: plates on each side for that step; add / remove: what to change from the step before.
 */
export function plateWarmups (working, bar, plates, kind = 'full', { stepRef = 30, hasBar = bar > 0 } = {}) {
  if (!working || working <= 0 || !(plates || []).some(p => p > 0)) return null
  const top = platesPerSide(working, bar, plates)
  if (top.error || !top.perSide.length) return null
  const W = top.achieved
  const ps = [...new Set(plates.filter(p => p > 0).map(p => Math.round(p * PLATE_SCALE)))].sort((a, b) => b - a)
  const gcd = (a, b) => (b ? gcd(b, a % b) : a)
  const g = ps.reduce(gcd)
  const units = ps.map(p => p / g)
  const toKg = (u) => round2((u * g) / PLATE_SCALE)
  const goal = top.perSide.reduce((n, p) => n + Math.round(p * PLATE_SCALE) / g, 0)
  const fewest = top.perSide.length
  const totalOf = (u) => round2(bar + 2 * toKg(u))

  // Barely heavier than the bar (or, on an EZ bar, a couple of small plates): the bar is the warm-up
  const want = (W - bar) < stepRef / 2 ? 0
    : kind === 'feeler' ? 1 : Math.max(1, Math.min(kind === 'light' ? 2 : 3, Math.round((W - bar) / stepRef)))
  let best = null
  for (const combo of plateCombos(goal, units, Math.min(fewest + 3, 8))) {
    // Every part of this stack that a warm-up could be, by its weight a side
    const bySum = new Map()
    const sub = new Array(units.length).fill(0)
    const walk = (i) => {
      if (i === units.length) {
        const u = sumCounts(sub, units)
        if (u > 0 && u < goal) { if (!bySum.has(u)) bySum.set(u, []); bySum.get(u).push([...sub]) }
        return
      }
      for (let k = 0; k <= combo[i]; k++) { sub[i] = k; walk(i + 1) }
      sub[i] = 0
    }
    walk(0)
    const sums = [...bySum.keys()].sort((a, b) => a - b)
    const pct = sums.map(u => totalOf(u) / W)
    for (let m = Math.min(want, sums.length); m >= 0; m--) {
      // The m warm-ups closest to the ideal ramp, lightest first (each heavier than the one before)
      const targets = PLAN_TARGETS[kind]?.[m] || []
      let pick = []
      let off = 0
      if (m) {
        const n = sums.length
        const dp = Array.from({ length: m }, () => new Array(n).fill(Infinity))
        const from = Array.from({ length: m }, () => new Array(n).fill(-1))
        for (let i = 0; i < n; i++) dp[0][i] = Math.abs(pct[i] - targets[0])
        for (let j = 1; j < m; j++) {
          for (let i = j; i < n; i++) {
            for (let k = j - 1; k < i; k++) {
              const v = dp[j - 1][k] + Math.abs(pct[i] - targets[j])
              if (v < dp[j][i]) { dp[j][i] = v; from[j][i] = k }
            }
          }
        }
        let end = -1
        for (let i = 0; i < n; i++) if (end < 0 || dp[m - 1][i] < dp[m - 1][end]) end = i
        off = dp[m - 1][end]
        for (let j = m - 1, i = end; j >= 0; i = from[j][i], j--) pick.unshift(sums[i])
      }
      // Which plates make each warm-up, changing as few as possible from one step to the next
      const steps = pick.map(u => bySum.get(u))
      const empty = new Array(units.length).fill(0)
      let layer = [{ c: empty, cost: 0, path: [] }]
      for (const options of steps) {
        layer = options.map(c => {
          let b = null
          for (const p of layer) { const v = p.cost + moves(p.c, c); if (!b || v < b.cost) b = { c, cost: v, path: [...p.path, c] } }
          return b
        })
      }
      let path = null
      for (const p of layer) { const v = p.cost + moves(p.c, combo); if (!path || v < path.cost) path = { cost: v, path: p.path } }
      const swaps = (path.cost - countOf(combo)) / 2
      const cost = PLAN_COST.extraPlate * (countOf(combo) - fewest) + PLAN_COST.swap * 2 * swaps +
        PLAN_COST.pctOff * off + PLAN_COST.missing * (want - m) + (m === 0 ? PLAN_COST.none : 0)
      // On a tie: fewer plates, then heavier ones (combos come heaviest first)
      if (!best || cost < best.cost - 1e-9) best = { cost, combo, m, pick, path: path.path }
    }
  }
  if (!best) return null

  const platesIn = (c) => c.flatMap((k, i) => new Array(k).fill(toKg(units[i])))
  const diff = (a, b) => ({
    add: b.flatMap((k, i) => new Array(Math.max(0, k - a[i])).fill(toKg(units[i]))),
    remove: a.flatMap((k, i) => new Array(Math.max(0, k - b[i])).fill(toKg(units[i])))
  })
  const sets = []
  if (kind === 'full' && hasBar && W > bar) sets.push({ load: round2(bar), reps: 10, label: t('Empty bar'), perSide: [], add: [], remove: [] })
  let prev = new Array(units.length).fill(0)
  best.path.forEach((c, j) => {
    const load = totalOf(sumCounts(c, units))
    sets.push({
      load, reps: PLAN_REPS[kind]?.[best.m]?.[j] ?? 5,
      label: kind === 'feeler' ? '' : `${Math.round((load / W) * 100)}%`,
      perSide: platesIn(c), ...diff(prev, c)
    })
    prev = c
  })
  // Nothing fits between the bar and the working weight: the bar is the warm-up
  if (!sets.length && hasBar && W > bar) sets.push({ load: round2(bar), reps: kind === 'feeler' ? 6 : 10, label: t('Empty bar'), perSide: [], add: [], remove: [] })
  return { sets, final: { load: W, perSide: platesIn(best.combo), ...diff(prev, best.combo) } }
}

/** How big a warm-up an exercise's working sets call for, ignoring what you've done before it. */
export function warmupSize (exercise, item) {
  const [lo, hi] = item?.repRange || [8, 12]
  if (isBarbellLift(exercise) || hi <= 6) return 'full'
  return lo >= 13 ? null : 'light'
}

/**
 * Which warm-up an exercise gets in this workout: 'full' | 'light' | 'feeler' | null.
 *  - Its main muscles already worked with weight earlier (main or helping muscles of an earlier
 *    exercise): none, they're warm.
 *  - Warmed only by bodyweight work (pull-ups before rows): one feeler set, the first time under load.
 *  - First time for a main muscle: a full ramp for heavy work (barbell lifts or 6 reps or fewer),
 *    a light one for 7–12 reps.
 *  - Isolation (one main muscle, not a barbell lift), core work or 13+ reps: none; the first reps are the warm-up.
 * `before`: [{ exercise, weighted }] for exercises you've logged sets of earlier in this workout.
 */
export function warmupKind ({ exercise, item, before = [] }) {
  if (!exercise || exercise.logType !== 'weight' || !item?.repRange) return null
  const primary = exercise.primary || []
  const loaded = new Set()
  const warmed = new Set()
  for (const b of before) {
    for (const m of [...(b.exercise?.primary || []), ...(b.exercise?.secondary || [])]) {
      warmed.add(m)
      if (b.weighted) loaded.add(m)
    }
  }
  if (primary.length && primary.every(m => loaded.has(m))) return null
  // Isolation (one main muscle) and core work (Pallof press, cable crunch) start light anyway
  const isolation = (primary.length <= 1 || primary.every(m => m === 'abs' || m === 'obliques')) && !isBarbellLift(exercise)
  if (item.repRange[0] >= 13 || isolation) return null
  if (primary.length && primary.every(m => warmed.has(m))) return 'feeler'
  return warmupSize(exercise, item)
}

// ── Set types ───────────────────────────────────────────
// type: undefined/'normal' | 'warmup' | 'drop' | 'failure' | 'amrap'
export const SET_TYPES = {
  drop: { short: 'D', label: 'Drop set' },
  failure: { short: 'F', label: 'To failure' },
  amrap: { short: 'A', label: 'As many as possible' },
  warmup: { short: 'W', label: 'Warm-up' }
}
/** Counts toward records, charts and progression (everything except warm-ups). */
export const isWorkSet = (s) => s && s.type !== 'warmup'
/** Fills one of the planned sets (warm-ups and drop sets are extras). */
export const fillsPlannedSet = (s) => s && s.type !== 'warmup' && s.type !== 'drop'

// ── Session analytics ───────────────────────────────────

export function setVolume (s, toUnit) {
  if (!isWorkSet(s) || !s.reps || s.load == null || s.unit === 'pin') return 0
  return convertLoad(s.load, s.unit, toUnit) * s.reps
}

export function sessionVolume (session, toUnit) {
  return round2((session.sets || []).reduce((t, s) => t + setVolume(s, toUnit), 0))
}

/** Best e1RM among sets (in `toUnit`; with toUnit 'pin', only pin sets, in pins). */
export function bestE1RM (sets, toUnit) {
  let best = 0
  for (const s of sets) {
    if (!isWorkSet(s) || !s.reps || s.load == null || s.load <= 0 || !sameScale(s, toUnit)) continue
    const load = s.unit === 'pin' ? s.load : convertLoad(s.load, s.unit, toUnit)
    best = Math.max(best, estimate1RM(load, s.reps, s.rir || 0))
  }
  return round2(best)
}

export function heaviest (sets, toUnit) {
  let best = 0
  for (const s of sets) {
    if (!isWorkSet(s) || s.load == null || !s.reps || !sameScale(s, toUnit)) continue
    best = Math.max(best, s.unit === 'pin' ? s.load : convertLoad(s.load, s.unit, toUnit))
  }
  return round2(best)
}

/** Load of a set in `toUnit` (pins stay pins, bodyweight counts as 0). */
function loadIn (s, toUnit) {
  if (s.load == null) return 0
  return s.unit === 'pin' ? s.load : round2(convertLoad(s.load, s.unit, toUnit))
}

/**
 * Rep records: the most reps you've done at each weight, keeping only sets
 * nothing else beats (no other set has as much weight AND as many reps). Heaviest first.
 * @param {{load,unit,reps,type,date?}[]} sets
 */
export function repRecords (sets, toUnit) {
  const pts = []
  for (const s of sets) {
    if (!isWorkSet(s) || !s.reps || (s.load != null && !sameScale(s, toUnit))) continue
    pts.push({ load: loadIn(s, toUnit), reps: s.reps, date: s.date || null })
  }
  pts.sort((a, b) => b.load - a.load || b.reps - a.reps || String(a.date).localeCompare(String(b.date)))
  const out = []
  let best = 0
  for (const p of pts) {
    if (p.reps > best) { out.push(p); best = p.reps }
  }
  return out
}

/** Longest timed set (holds, carries) at or above each load. */
export function bestSeconds (sets) {
  let best = 0
  for (const s of sets) if (isWorkSet(s) && s.seconds) best = Math.max(best, s.seconds)
  return best
}

/**
 * PRs set in `session` compared with all `previous` sessions.
 * Types: e1rm (estimated max), load (heaviest set), reps (more reps at a weight than ever at that weight or heavier),
 * time (longest hold).
 * @returns {{ exerciseId:string, type:'e1rm'|'load'|'reps'|'time', value:number, prev:number, load?:number }[]}
 */
export function detectPRs (session, previous, toUnit, { exercisesById = null, gymOf = (s) => s.gymId || s.climbGym || null } = {}) {
  const prs = []
  const ids = [...new Set((session.sets || []).map(s => s.exerciseId))]
  for (const id of ids) {
    const mine = session.sets.filter(s => s.exerciseId === id && isWorkSet(s))
    // Machines: only against the same machine, so the same gym
    const here = exercisesById && gymBound(exercisesById[id]) ? gymOf(session) : undefined
    const before = previous.filter(p => here === undefined || gymOf(p) === here).flatMap(p => (p.sets || []).filter(s => s.exerciseId === id && isWorkSet(s)))
    if (!before.length || !mine.length) continue // first time isn't a PR, it's a baseline
    // Climbs: hardest send and hardest flash, per grade system
    if (mine.some(s => s.climb)) {
      prs.push(...climbRecords(climbsIn(mine), climbsIn(before), id))
      continue
    }
    // Treadmill and other cardio: farthest and longest
    if (mine.some(s => s.cardio)) {
      prs.push(...cardioRecords(mine, before, id))
      continue
    }
    // Machine pins aren't real weights, so an "estimated max" in pins means nothing. Sets on the other scale
    // (pins from before you switched machines to kg) aren't compared at all.
    const pin = mine.some(s => s.unit === 'pin')
    const u = pin ? 'pin' : toUnit
    const e = pin ? 0 : bestE1RM(mine, u); const eb = pin ? 0 : bestE1RM(before, u)
    if (e > eb && eb > 0) prs.push({ exerciseId: id, type: 'e1rm', value: e, prev: eb })
    const h = heaviest(mine, u); const hb = heaviest(before, u)
    if (h > hb && hb > 0) prs.push({ exerciseId: id, type: 'load', value: h, prev: hb })
    // Rep record: heaviest set that beat the best reps ever done at that weight or more
    let rep = null
    for (const s of mine) {
      if (!s.reps || (s.load != null && !sameScale(s, u))) continue
      const l = loadIn(s, u)
      const prevBest = Math.max(0, ...before.filter(b => b.reps && (b.load == null || sameScale(b, u)) && loadIn(b, u) >= l - 0.01).map(b => b.reps))
      if (prevBest > 0 && s.reps > prevBest && (!rep || l > rep.load || (l === rep.load && s.reps > rep.value))) {
        rep = { exerciseId: id, type: 'reps', value: s.reps, prev: prevBest, load: l }
      }
    }
    if (rep) prs.push(rep)
    const t1 = bestSeconds(mine); const t0 = bestSeconds(before)
    if (t1 > t0 && t0 > 0) prs.push({ exerciseId: id, type: 'time', value: t1, prev: t0 })
  }
  return prs
}

/** Hard sets per muscle. Primary muscles count 1, secondary 0.5. A logged climb counts a quarter of that. */
export function setsPerMuscle (sessions, exercisesById) {
  const out = {}
  for (const sess of sessions) {
    for (const s of sess.sets || []) {
      if (!isWorkSet(s) || (!s.reps && !s.seconds && !s.climb)) continue
      const ex = exercisesById[s.exerciseId]
      if (!ex) continue
      const w = s.climb ? CLIMB_SET_WEIGHT : s.cardio ? CARDIO_SET_WEIGHT : 1
      for (const m of ex.primary || []) out[m] = (out[m] || 0) + w
      for (const m of ex.secondary || []) out[m] = (out[m] || 0) + 0.5 * w
    }
  }
  return out
}

// ── Equipment ───────────────────────────────────────────
export const EQUIPMENT = {
  barbell: 'Barbells and plates',
  rack: 'Squat rack or half rack',
  bench: 'Benches',
  dumbbells: 'Dumbbells or kettlebells',
  ezbar: 'EZ bar',
  cable: 'Cable stack or functional trainer',
  smith: 'Smith machine',
  legpress: 'Leg press',
  legcurl: 'Leg curl machine',
  legext: 'Leg extension machine',
  hacksquat: 'Hack squat machine',
  hipmachine: 'Hip abduction and adduction machines',
  calfmachine: 'Seated calf raise machine',
  pressmachine: 'Chest and shoulder press machines',
  pecdeck: 'Pec deck (chest fly and rear delt machine)',
  assisted: 'Assisted pull-up machine',
  preacher: 'Preacher curl bench',
  backext: 'Back extension bench',
  pullup: 'Pull-up bar',
  dips: 'Dip bars',
  box: 'Plyo box or step',
  medball: 'Medicine ball or slam ball',
  ball: 'Exercise ball',
  battlerope: 'Battle rope',
  rower: 'Rowing machine',
  treadmill: 'Treadmill',
  bike: 'Exercise bike (spin, upright or recumbent)',
  airbike: 'Air bike (fan bike)',
  skierg: 'SkiErg',
  hangboard: 'Hangboard',
  bands: 'Resistance bands'
}
/** A typical home setup (0.17): bodyweight needs nothing; these are what most people have at home */
export const HOME_EQUIPMENT = ['dumbbells', 'bands', 'pullup', 'box', 'ball']
// First match wins for each piece of equipment, so the specific machines come first
const EQUIP_RULES = [
  [/resistance band|mini band|loop band/, 'bands'],
  [/hip (ab|ad)duction machine/, 'hipmachine'], [/leg extension/, 'legext'], [/pec deck/, 'pecdeck'],
  [/(chest|shoulder) press machine/, 'pressmachine'], [/hack squat/, 'hacksquat'], [/seated calf/, 'calfmachine'],
  [/assisted pull-up/, 'assisted'], [/back extension/, 'backext'], [/preacher/, 'preacher'], [/dip bars/, 'dips'],
  [/air bike|fan bike|assault bike/, 'airbike'], [/ski ?erg/, 'skierg'], [/bike/, 'bike'],
  [/hangboard/, 'hangboard'], [/battle rope/, 'battlerope'], [/medicine ball(?! or)|slam ball/, 'medball'], [/exercise ball/, 'ball'], [/rowing machine/, 'rower'], [/treadmill/, 'treadmill'],
  [/smith/, 'smith'], [/leg press/, 'legpress'], [/leg curl/, 'legcurl'],
  [/ez bar/i, 'ezbar'], [/barbell|bar pad/, 'barbell'], [/rack/, 'rack'], [/bench/, 'bench'],
  [/dumbbell|kettlebell/, 'dumbbells'], [/cable|pulldown|row station|functional trainer/, 'cable'],
  [/pull-up bar/, 'pullup'], [/plyo box|step/, 'box']
]
/** Canonical equipment an exercise needs, from its free-text equipment list. */
export function equipmentTags (exercise) {
  const tags = new Set()
  for (const raw of exercise?.equipment || []) {
    const e = raw.toLowerCase()
    for (const [re, tag] of EQUIP_RULES) if (re.test(e)) { tags.add(tag); break }
  }
  return [...tags]
}
/** true when every piece of equipment the exercise needs is available (missing = assume available). */
export function canDoAtGym (exercise, available) {
  if (!available) return true
  return equipmentTags(exercise).every(t => available[t] !== false)
}

/** Equipment the exercise needs that is switched off in Settings, Your gym (labels, untranslated). */
export function missingEquipment (exercise, available) {
  if (!available) return []
  return equipmentTags(exercise).filter(t => available[t] === false).map(t => EQUIPMENT[t])
}

/**
 * How well exercise b can stand in for a.
 *  - Muscles: a weighted overlap where a main muscle counts 1 and a secondary one 0.4 (shared ÷ combined,
 *    so muscles only one of them trains pull it down).
 *  - Movement: the same pattern (vertical pull, hinge, chest fly…) adds 0.25. A lat pulldown and a row
 *    work much the same muscles, but only the pulldown moves like a pull-up.
 *  - Same log type (weighted, bodyweight, timed) adds 0.05.
 * level: 'close' needs both the muscles and, when both have one, the same pattern; otherwise at most
 * 'partial'. null when they share no main muscle.
 */
export function exerciseMatch (a, b) {
  const w = (e) => {
    const m = {}
    for (const x of e?.secondary || []) m[x] = 0.4
    for (const x of e?.primary || []) m[x] = 1
    return m
  }
  const wa = w(a); const wb = w(b)
  if (!(a?.primary || []).some(x => (b?.primary || []).includes(x))) return null
  let shared = 0; let all = 0
  for (const m of new Set([...Object.keys(wa), ...Object.keys(wb)])) {
    shared += Math.min(wa[m] || 0, wb[m] || 0)
    all += Math.max(wa[m] || 0, wb[m] || 0)
  }
  const overlap = all ? shared / all : 0
  const known = !!(a.pattern && b.pattern)
  const samePattern = known && a.pattern === b.pattern
  const level = overlap >= 0.55 && (samePattern || !known) ? 'close' : overlap >= 0.4 || samePattern ? 'partial' : 'loose'
  return {
    score: overlap + (samePattern ? 0.25 : 0) + (a.logType && a.logType === b.logType ? 0.05 : 0),
    level
  }
}

/**
 * Exercises your gym can do instead of one it can't: the exercise's own (hand-picked) alternatives
 * first, then the best muscle matches, each group closest first. How often you've done one only breaks ties.
 *   usage: { [exerciseId]: workouts it was in }
 */
export function gymAlternatives (exercise, byId, available, usage = {}, max = 6) {
  if (!exercise) return []
  const ok = (e) => e && e.id !== exercise.id && !e.hidden && canDoAtGym(e, available)
  const score = (e) => exerciseMatch(exercise, e)?.score ?? -1
  // Hand-picked ones first, closest match first (the library's order breaks ties)
  const out = [...new Set(exercise.alternatives || [])].filter(id => ok(byId[id]))
    .map((id, i) => ({ id, i, s: score(byId[id]) }))
    .sort((x, y) => y.s - x.s || x.i - y.i)
    .map(x => x.id)
  if (out.length < max) {
    const ranked = Object.values(byId)
      .filter(e => ok(e) && !out.includes(e.id))
      .map(e => ({ e, m: exerciseMatch(exercise, e) }))
      .filter(x => x.m)
      .sort((x, y) => y.m.score - x.m.score || (usage[y.e.id] || 0) - (usage[x.e.id] || 0) || x.e.name.localeCompare(y.e.name))
    for (const x of ranked) { if (out.length >= max) break; out.push(x.e.id) }
  }
  return out.slice(0, max)
}

/**
 * The list every swap screen shows. Measured against what the routine had (original) when you've
 * already swapped, so going back is one tap and the ranking doesn't drift with each swap.
 *   → [{ id, original?, picked?, level }]  (picked = hand-picked in the library; level from exerciseMatch)
 */
export function swapOptions ({ current, original = null, byId, available, usage = {}, max = 8 }) {
  const base = byId[original] || byId[current]
  if (!base) return []
  const out = []
  if (original && original !== current && canDoAtGym(base, available) && !base.hidden) out.push({ id: original, original: true, level: null })
  const picked = new Set(base.alternatives || [])
  for (const id of gymAlternatives(base, byId, available, usage, max + 2)) {
    if (id === current || out.some(o => o.id === id)) continue
    if (out.length >= max) break
    out.push({ id, picked: picked.has(id), level: exerciseMatch(base, byId[id])?.level || null })
  }
  return out
}

/** Is this loaded on a straight barbell, so a plate breakdown makes sense? */
/** EZ bar lifts: you load plates on it, but its weight isn't counted (they vary a lot, and few are marked). */
export function isEzBar (exercise) {
  if (!exercise || exercise.loadUnit === 'pin') return false
  return /\bez[ -]?bar\b/i.test((exercise.equipment || []).join(' '))
}

/**
 * How a lift is loaded with plates, or null (dumbbells, machines…):
 *   barbell       → { bar: your bar's weight, hasBar: true, ez: false }
 *   EZ bar, Smith → { bar: its weight in your gym setup (profile.bars), hasBar: true, ez: bar === 0, kind }
 *                   0 (the default, "don't know") means the weight you log is the plates only
 */
export function barSetupFor (exercise, profile) {
  if (isBarbellLift(exercise)) {
    const unit = profile?.unit || 'kg'
    return { bar: profile?.bar ?? DEFAULT_BAR[unit] ?? 0, hasBar: true, ez: false, kind: 'barbell' }
  }
  const kind = isEzBar(exercise) ? 'ez' : isSmith(exercise) ? 'smith' : null
  if (!kind) return null
  const bar = Number(profile?.bars?.[kind]) > 0 ? Number(profile.bars[kind]) : 0
  return { bar, hasBar: true, ez: bar === 0, kind }
}

/** Smith machine lifts loaded with plates (0.17: their bar weight can be set per gym) */
export function isSmith (exercise) {
  if (!exercise || exercise.loadUnit === 'pin') return false
  return (exercise.equipment || []).some(e => /smith/i.test(e))
}

/** Roughly how much working weight earns another warm-up step on a bar. */
export const warmStepFor = (unit) => (unit === 'lb' ? 65 : 30)

export function isBarbellLift (exercise) {
  if (!exercise || exercise.loadUnit === 'pin') return false
  const eq = (exercise.equipment || []).join(' ').toLowerCase()
  return /\bbarbell\b/.test(eq) && !/smith|ez bar/i.test(eq)
}

// ── Dates ───────────────────────────────────────────────

export function dateKey (d = new Date()) {
  const dt = typeof d === 'string' || typeof d === 'number' ? new Date(d) : d
  const y = dt.getFullYear()
  const m = String(dt.getMonth() + 1).padStart(2, '0')
  const day = String(dt.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** 1-based week number since the routine's effectiveFrom date. */
export function routineWeek (effectiveFrom, today = new Date()) {
  if (!effectiveFrom) return 1
  const [y, m, d] = effectiveFrom.split('-').map(Number)
  const start = new Date(y, m - 1, d)
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const days = Math.floor((t - start) / 86400000)
  return Math.max(1, Math.floor(days / 7) + 1)
}

/**
 * What applies today: target reps-in-reserve, deload, extra/fewer sets.
 * Routine fields (all optional):
 *   rir: 2                          default target for the whole month
 *   deloadWeek: 4                   legacy shorthand for a deload week
 *   weekPlan: [{ week, rir, focus, deload, setDelta, loadFactor, applyTo }]
 *   datePlan: [{ from, to, rir, focus, deload, setDelta, loadFactor, applyTo }]   (overrides weekPlan)
 * applyTo: 'all' (default) or 'first' (only the first exercise of each day).
 * A deload defaults to one set fewer per exercise and ~90% load.
 */
export function resolvePlan (routine, today = new Date()) {
  const plan = { week: 1, rir: null, focus: '', deload: false, setDelta: 0, loadFactor: 1, applyTo: 'all', source: null }
  if (!routine) return plan
  plan.week = routineWeek(routine.effectiveFrom, today)
  if (routine.rir != null) plan.rir = routine.rir
  const apply = (e, source) => {
    if (!e) return
    if (e.rir != null) plan.rir = e.rir
    if (e.focus) { plan.focus = e.focus; plan.es = e.es?.focus ? { focus: e.es.focus } : undefined }
    if (e.deload) {
      plan.deload = true
      plan.setDelta = e.setDelta ?? -1
      plan.loadFactor = e.loadFactor ?? 0.9
    } else {
      if (e.setDelta != null) plan.setDelta = e.setDelta
      if (e.loadFactor != null) plan.loadFactor = e.loadFactor
    }
    if (e.applyTo) plan.applyTo = e.applyTo
    plan.source = source
  }
  if (routine.deloadWeek && routine.deloadWeek === plan.week) apply({ deload: true }, 'week')
  apply((routine.weekPlan || []).find(w => w.week === plan.week), 'week')
  const key = dateKey(today)
  apply((routine.datePlan || []).find(d => d.from <= key && key <= (d.to || d.from)), 'date')
  return plan
}

/** Planned sets for one routine item after today's plan is applied. */
export function plannedSetsFor (item, index, plan) {
  const base = item?.sets || 1
  if (!plan?.setDelta) return base
  if (plan.applyTo === 'first' && index !== 0) return base
  return Math.max(1, base + plan.setDelta)
}

/**
 * Routine tracks: an item can carry a `beginner` block that overrides it for people on the beginner track:
 *   { exerciseId, sets, repRange, durationSec, restSec, note }
 */
export function applyTrack (item, level) {
  if (!item || level !== 'beginner' || !item.beginner) return item
  const { beginner, ...rest } = item
  const out = { ...rest, ...beginner }
  // Swapping a rep exercise for a timed one (or back) replaces the range type
  if (beginner.durationSec) delete out.repRange
  if (beginner.repRange) delete out.durationSec
  if (beginner.es || rest.es) out.es = { ...(rest.es || {}), ...(beginner.es || {}) }
  out.track = 'beginner'
  return out
}

/** Pick the routine entry in effect today from latest.json's routines list. */
export function pickActiveRoutine (entries, today = dateKey()) {
  const live = (entries || []).filter(e => e.effectiveFrom <= today)
  live.sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
  return live[0] || null
}

/** Simple semver compare: returns 1 if a > b, -1 if a < b, 0 if equal. */
export function compareVersions (a, b) {
  const pa = String(a || '0').split('.').map(n => parseInt(n, 10) || 0)
  const pb = String(b || '0').split('.').map(n => parseInt(n, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0; const y = pb[i] || 0
    if (x > y) return 1
    if (x < y) return -1
  }
  return 0
}
