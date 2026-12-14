// Workouts other apps or a watch recorded (read from Health Connect) that count toward your streak and your
// weekly goal (0.16.2), like a gym workout does. Only the kinds you pick and only 20 minutes or more, so a phone
// that logs every short walk as a "workout" doesn't keep your streak alive. Walks never count. They don't
// count as gym workouts anywhere else (workout badges, records, progress).

/** What you can pick, with the Health Connect types each covers (see exerciseName in HealthBridgePlugin.kt) */
export const OUTSIDE_KINDS = {
  runs: ['running', 'treadmill'],
  rides: ['biking', 'bike'],
  swims: ['swimming'],
  cardio: ['rower', 'elliptical', 'stairs'],
  strength: ['strength', 'hiit'],
  sports: ['basketball', 'football', 'tennis', 'squash', 'badminton', 'boxing', 'martialArts'],
  climbing: ['climbing'],
  hiking: ['hiking'],
  flow: ['yoga', 'pilates', 'dancing']
}
export const OUTSIDE_DEFAULT = ['runs', 'rides', 'swims', 'cardio', 'strength', 'sports', 'climbing']
export const OUTSIDE_MIN_MINUTES = 20

/** The kinds that count (your pick, or the default if you never changed it) */
export function outsideKinds (settings) {
  const k = settings?.outsideKinds
  return Array.isArray(k) ? k.filter(x => OUTSIDE_KINDS[x]) : OUTSIDE_DEFAULT
}

/** Does this outside workout count? */
export function countsOutside (o, kinds) {
  if (!o || !(o.minutes >= OUTSIDE_MIN_MINUTES)) return false
  return kinds.some(k => OUTSIDE_KINDS[k]?.includes(o.type))
}

/**
 * The ones that count, shaped like finished sessions so the streak and weekly goal can add them in:
 * { id, startedAt, finishedAt, outside: true, type, minutes }. From health.otherLog ({ id: { date, minutes, type } }).
 */
export function countedOutside (otherLog, kinds) {
  const out = []
  for (const [id, o] of Object.entries(otherLog || {})) {
    if (!o?.date || !countsOutside(o, kinds)) continue
    out.push({ id: 'hc:' + id, startedAt: o.date + 'T12:00:00', finishedAt: o.date + 'T12:00:01', outside: true, type: o.type, minutes: o.minutes, sets: [] })
  }
  return out.sort((a, b) => a.startedAt.localeCompare(b.startedAt))
}
