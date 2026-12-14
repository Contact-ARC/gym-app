<template>
  <div class="page">
    <header class="home-head">
      <div class="grow">
        <div class="t-small t-muted">{{ weekdayDate() }}</div>
        <h1 class="t-title">{{ greeting }}</h1>
      </div>
      <button class="icon-btn" :class="{ spin: state.routineStatus.loading }" :aria-label="t('Check for a new routine')" @click="refresh">
        <Icon name="refresh" />
      </button>
      <RouterLink to="/settings" class="icon-btn" :aria-label="t('Settings')"><Icon name="settings" /></RouterLink>
    </header>
    <div v-if="routine" class="row meta">
      <span class="pill">{{ tx(routine, 'title') }}</span>
      <span class="pill">{{ t('Week {n}', { n: currentWeek }) }}</span>
      <span v-if="isDeloadWeek" class="pill pill-warn"><Icon name="deload" :size="16" />{{ t('Deload week') }}</span>
      <span v-else-if="todayPlan.rir != null" class="pill">{{ t('Leave {n} in the tank', { n: todayPlan.rir }) }}</span>
      <span v-if="beginner" class="pill">{{ t('Beginner track') }}</span>
    </div>

    <!-- Status messages -->
    <div class="stack notes">
      <button v-if="updateAvailable" class="note note-info row note-btn" @click="openUrl(updateAvailable.downloadUrl)">
        <Icon name="download" />
        <div class="grow">
          <div class="t-h3">{{ t('App update {v} is ready', { v: updateAvailable.version }) }}</div>
          <div v-if="tx(updateAvailable, 'notes')" class="t-small t-muted">{{ tx(updateAvailable, 'notes') }}</div>
        </div>
        <Icon name="chevronRight" class="chev" />
      </button>

      <div v-if="!routine && !state.routineStatus.loading" class="note note-warn">
        <div class="t-h3">{{ t('No routine yet') }}</div>
        <p class="t-small">{{ t('Connect to the internet once to download this month\'s routine.') }}</p>
        <p v-if="state.routineStatus.error" class="t-tiny t-muted err-line">{{ state.routineStatus.error }}</p>
        <div class="row" style="margin-top: 12px">
          <button class="btn btn-sm btn-primary" @click="refresh">{{ t('Try again') }}</button>
          <RouterLink to="/settings" class="btn btn-sm btn-ghost">{{ t('Settings') }}</RouterLink>
        </div>
      </div>
      <div v-else-if="routineWarning" class="t-small t-muted row offline">
        <Icon name="offline" :size="18" />
        <span class="grow">{{ routineWarning.kind === 'offline'
          ? t("No connection, so the app couldn't check for a new routine. Using the one saved {when}.", { when: relativeDay(routineWarning.fetchedAt) })
          : t("Couldn't check for a new routine. Using the one saved {when}. Details in Settings.", { when: relativeDay(routineWarning.fetchedAt) }) }}</span>
      </div>

      <!-- 0.16: a crewmate is training together right now -->
      <RouterLink v-for="o in joinable" :key="o.id" :to="`/crew/together/${o.id}`" class="note row note-btn tg-note">
        <Icon name="team" />
        <div class="grow t-small"><b>{{ hostName(o.host) }}</b> {{ t('is training together') }}<span v-if="o.plan?.name" class="t-muted"> · {{ (i18n.lang === 'es' && o.plan.nameEs) || o.plan.name }}</span></div>
        <span class="btn btn-sm btn-primary">{{ t('Join') }}</span>
      </RouterLink>

      <RouterLink v-if="needsBackup" to="/settings#backup" class="note note-warn row note-btn">
        <div class="grow t-small">
          {{ daysSinceBackup == null ? t("Your workouts aren't saved off this phone yet.") : t('Last backup off this phone was {n} days ago.', { n: daysSinceBackup }) }}
          <b>{{ t('Back up now') }}</b>
        </div>
        <Icon name="chevronRight" class="chev" />
      </RouterLink>

<div v-if="editNotice" class="note note-info row">
        <Icon name="adjust" />
        <div class="grow t-small">
          {{ tn(editNotice.skipped, 'Day {id} changed this month: {n} of your changes to it no longer applies, the rest are kept.', 'Day {id} changed this month: {n} of your changes to it no longer apply, the rest are kept.', { id: editNotice.dayId }) }}
        </div>
        <button class="btn btn-sm btn-soft" @click="dismissEditNotice">{{ t('OK') }}</button>
      </div>

      <RouterLink v-for="p in endingSoon" :key="p.id" :to="`/plan/${p.id}`" class="note note-warn row note-btn">
        <Icon name="range" />
        <div class="grow t-small"><b>{{ p.name }}</b>: {{ planStatus(p).toLowerCase() }}. <b>{{ t('Extend') }}</b></div>
        <Icon name="chevronRight" class="chev" />
      </RouterLink>

      <RouterLink v-if="reportMonth" :to="`/report/${reportMonth}`" class="note row note-btn report-note">
        <Icon name="report" />
        <div class="grow">
          <div class="t-h3">{{ t('Your {month} report', { month: monthName(reportMonth, { month: 'long' }) }) }}</div>
          <div class="t-small t-muted">{{ t('Workouts, records and biggest gains') }}</div>
        </div>
        <Icon name="chevronRight" class="chev" />
      </RouterLink>
    </div>

    <!-- Workout in progress -->
    <RouterLink v-if="activeSession" :to="`/workout/${activeSession.id}`" class="card hero live" :style="plateStyle(activeSession.dayIndex ?? -1)">
      <div class="row">
        <PlateBadge :index="activeSession.dayIndex ?? -1" :label="activeSession.dayId === 'free' ? '+' : activeSession.dayId" size="lg" />
        <div class="grow">
          <div class="t-small t-muted">{{ t('Workout in progress') }}</div>
          <div class="t-h2">{{ sessionTitle(activeSession) }}</div>
          <div class="t-small t-muted">
            {{ tn(activeSession.sets.length, '{n} set logged', '{n} sets logged') }}<template v-if="startedEarlier">{{ ' · ' + t('started {when}', { when: relativeDay(activeSession.startedAt) }) }}</template>
          </div>
        </div>
      </div>
      <span class="btn btn-lg btn-block btn-plate hero-btn"><Icon name="play" />{{ t('Continue') }}</span>
    </RouterLink>

    <!-- Next up -->
    <section v-else-if="nextDay" class="card hero" :style="plateStyle(nextIndex)">
      <div class="row">
        <PlateBadge :index="nextIndex" :label="nextDay.id" size="lg" />
        <div class="grow">
          <div class="t-small t-muted">{{ t('Next up') }}<template v-if="nextDay.source === 'mine'">{{ ' · ' + t('Yours') }}</template></div>
          <h2 class="t-h2">{{ dayTitle(tx(nextDay, 'name'), nextDay.id) }}</h2>
          <div class="t-small t-muted">{{ tn(nextDay.items.length, '{n} exercise', '{n} exercises') }}<template v-if="nextDay.estMinutes">{{ t(', about {n} min', { n: nextDay.estMinutes }) }}</template></div>
        </div>
        <!-- 0.16.1: start it with your crew, tucked in the corner -->
        <button v-if="inCrew" class="icon-btn hero-tg" :aria-label="t('Start with your crew')" :title="t('Start with your crew')" @click="start(nextDay.key, true)"><Icon name="team" /></button>
      </div>
      <ul class="ex-list">
        <li v-for="(it, i) in nextItems" :key="i" class="row" :class="{ lack: nextGaps.has(it.ref) }">
          <Icon v-if="nextGaps.has(it.ref)" name="alert" :size="18" class="lack-ic" :aria-label="t('Not in your gym')" />
          <span class="grow truncate">{{ exName(nextOnce[it.ref]?.from === it.exerciseId ? nextOnce[it.ref].to : it.exerciseId) }}</span>
          <span class="t-num t-muted">{{ prescription({ ...it, sets: plannedSetsFor(it, i, todayPlan) }, exercisesById[it.exerciseId]) }}</span>
        </li>
      </ul>
      <RouterLink v-if="nextGaps.size" :to="`/day/${nextDay.key}`" class="note note-warn t-small gap-link row">
        <span class="grow">{{ tn(nextGaps.size, '{n} exercise needs equipment your gym doesn\'t have. Tap to swap it.', '{n} exercises need equipment your gym doesn\'t have. Tap to swap them.') }}</span>
        <Icon name="chevronRight" :size="20" />
      </RouterLink>
      <div class="row hero-actions">
        <RouterLink :to="`/day/${nextDay.key}`" class="btn btn-lg btn-soft">{{ t('Details') }}</RouterLink>
        <button class="btn btn-lg btn-plate grow" @click="start(nextDay.key)"><Icon name="play" />{{ startLabel(nextDay) }}</button>
      </div>
    </section>

    <div v-if="!activeSession" class="row free">
      <button class="btn btn-soft grow" @click="startFree"><Icon name="plus" />{{ t('Free session') }}</button>
      <button class="btn btn-soft grow" @click="climbOpen = true"><Icon name="climb" />{{ t('Climbing') }}</button>
    </div>

    <ChallengeCard :compact="challengeStarted" />
    <GoalCard />

    <!-- This week -->
    <section v-if="routine || finishedSessions.length">
      <h2 class="section-h">{{ t('This week') }}</h2>
      <div class="card card-pad week">
        <div class="week-row">
          <div v-for="d in week" :key="d.key" class="wd" :class="{ on: d.on, out: d.out, today: d.today, future: d.future }" :title="d.out ? t('A workout from another app') : null">
            <span class="wd-dot"><Icon v-if="d.out" name="run" :size="16" /><Icon v-else-if="d.on" name="checkBold" :size="16" /></span>
            <span class="wd-l">{{ d.label }}</span>
          </div>
        </div>
        <div v-if="streak.weeks || streak.thisWeek" class="row streak" :class="{ safe: streak.safe }">
          <Icon name="fire" :size="20" />
          <span class="grow t-small">
            <b v-if="streak.weeks">{{ tn(streak.weeks, '{n}-week streak', '{n}-week streak') }}. </b>
            <template v-if="streak.safe">{{ t('This week counts.') }}</template>
            <template v-else>{{ tn(streak.min - streak.thisWeek, '{n} more workout this week keeps it going.', '{n} more workouts this week keep it going.') }}</template>
          </span>
        </div>
        <!-- 0.14: today from Health Connect -->
        <RouterLink v-if="todayHealth" to="/body" class="row hc-today t-small">
          <Icon name="walk" :size="18" />
          <span class="grow">
            <template v-if="todayHealth.steps != null">{{ t('{n} steps today', { n: fmtNum(todayHealth.steps, 0) }) }}</template>
            <template v-if="todayHealth.steps != null && todayHealth.sleep != null"> · </template>
            <template v-if="todayHealth.sleep != null">{{ t('{t} sleep', { t: fmtHm(todayHealth.sleep) }) }}</template>
          </span>
          <Icon name="chevronRight" :size="18" class="t-muted" />
        </RouterLink>
        <div class="t-small t-muted week-sum">
          <span>
            <template v-if="weekGoal">{{ weekGoalDone ? t('{a} of {b} workouts this week: weekly goal done.', { a: streak.thisWeek, b: weekGoal }) : t('{a} of {b} workouts this week.', { a: streak.thisWeek, b: weekGoal }) }}</template>
            <template v-else>{{ weekCount === 0 ? t('No workouts yet this week.') : tn(weekCount, '{n} workout this week.', '{n} workouts this week.') }}</template>
          </span>
          <RouterLink to="/history" class="link">{{ t('History') }}</RouterLink>
        </div>
      </div>
    </section>

    <!-- This month's days: the routine's (with your changes) and yours -->
    <section v-if="days.length || routineReplaced">
      <h2 class="section-h">{{ t('This month\'s days') }}</h2>
      <div v-if="routineReplaced" class="note note-info row replaced">
        <Icon name="mine" />
        <span class="grow t-small">{{ t("You're using your own days instead of this month's routine.") }}</span>
        <button class="btn btn-sm btn-soft" @click="restore"><Icon name="restore" :size="18" />{{ t('Restore') }}</button>
      </div>
      <div class="group">
        <RouterLink v-for="(d, i) in days" :key="d.key" :to="`/day/${d.key}`" class="group-row">
          <PlateBadge :index="i" :label="d.id" />
          <div class="grow">
            <div class="t-h3 truncate">{{ dayTitle(tx(d, 'name'), d.id) }}</div>
            <div class="tags-row day-sub">
              <span v-if="d.source === 'mine'" class="tag tag-mine">{{ t('Yours') }}</span>
              <span v-else-if="mixedDays" class="tag">{{ t('tag|Routine') }}</span>
              <span v-if="d.edited" class="tag tag-edit">{{ t('Edited') }}</span>
              <span v-if="d.pendingChange" class="tag tag-edit">{{ t('Changed') }}</span>
              <span v-if="gymGaps[d.key]" class="tag tag-lack">{{ t('Needs a swap') }}</span>
              <span class="t-small t-muted">{{ lastDone[d.key] ? t('Done {when}', { when: lastDone[d.key] }) : tn(d.items.length, '{n} exercise', '{n} exercises') }}</span>
            </div>
          </div>
          <span v-if="i === nextIndex && !activeSession" class="pill">{{ t('pill|Next') }}</span>
          <Icon name="chevronRight" class="chev" />
        </RouterLink>
      </div>
    </section>

    <!-- My routines: your own days and saved copies, in use or waiting -->
    <section>
      <div class="row sec-row">
        <h2 class="section-h grow">{{ t('My routines') }}</h2>
        <RouterLink v-if="state.data.plans.length" to="/routines" class="btn btn-sm btn-ghost">{{ t('All') }}</RouterLink>
      </div>
      <div v-if="state.data.plans.length" class="group">
        <PlanRow v-for="p in plansShown" :key="p.id" :plan="p" />
        <RouterLink v-if="state.data.plans.length > plansShown.length" to="/routines" class="group-row t-small t-muted">
          <span class="grow">{{ tn(state.data.plans.length - plansShown.length, '{n} more', '{n} more') }}</span>
          <Icon name="chevronRight" class="chev" />
        </RouterLink>
      </div>
      <RouterLink v-else to="/routines" class="card card-pad row empty-mine">
        <Icon name="routines" />
        <div class="grow">
          <div class="t-h3">{{ t('Make the routine yours') }}</div>
          <div class="t-small t-muted">{{ t('Build your own days, or save one of this month\'s days to keep it.') }}</div>
        </div>
        <Icon name="chevronRight" class="chev" />
      </RouterLink>
    </section>


    <Sheet v-model="climbOpen" :title="t('Climbing session')">
      <p class="t-small t-muted">{{ t('Log each climb as you go: grade, wall, flash or not, tries and time. You can add the other kind, or any exercise, during the session.') }}</p>
      <template v-if="climbGymList.length > 1">
        <div class="label mt-s">{{ t('Where are you climbing?') }}</div>
        <div class="gym-pick" role="radiogroup" :aria-label="t('Gym')">
          <button
            v-for="g in climbGymList" :key="g.id" class="gym-chip" :class="{ on: g.id === climbGym }" role="radio" :aria-checked="g.id === climbGym"
            @click="climbGym = g.id"
          ><Icon name="place" :size="16" />{{ gymName(g) }}</button>
        </div>
      </template>
      <div class="group climb-kinds">
        <button class="group-row" @click="startClimb('boulder')">
          <Icon name="climb" />
          <div class="grow"><div class="t-h3">{{ t('Bouldering') }}</div><div class="t-tiny t-muted">{{ t('Problems · {g}', { g: gradeHint('boulder') }) }}</div></div>
          <Icon name="chevronRight" class="chev" />
        </button>
        <button class="group-row" @click="startClimb('route')">
          <Icon name="climb" />
          <div class="grow"><div class="t-h3">{{ t('Rope climbing') }}</div><div class="t-tiny t-muted">{{ t('Top rope or lead · {g}', { g: gradeHint('route') }) }}</div></div>
          <Icon name="chevronRight" class="chev" />
        </button>
      </div>
      <p class="t-tiny t-muted mt-s">{{ t('Add the gyms you climb at, and how each one grades, in Settings, Gyms.') }}</p>
    </Sheet>
  </div>
</template>

<script setup>
import { signedIn } from '../lib/account.js'
import { inCrew, board, refreshBoard } from '../lib/crew.js'
import { inTogether, openTogether, refreshOpenTogether } from '../lib/together.js'
import { syncState } from '../lib/sync.js'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import Icon from '../ui/Icon.vue'
import PlateBadge from '../ui/PlateBadge.vue'
import ChallengeCard from '../ui/ChallengeCard.vue'
import GoalCard from '../ui/GoalCard.vue'
import PlanRow from '../ui/PlanRow.vue'
import Sheet from '../ui/Sheet.vue'
import { systemFor, systemLabel, systemOptionLabel, isColour, activeGyms, currentGymId, gymName } from '../lib/climbing.js'
import { plateStyle } from '../ui/plates.js'
import {
  state, routine, days, currentWeek, isDeloadWeek, todayPlan, updateAvailable, refreshRoutines,
  activeSession, exercisesById, startSession, startFreeSession, startClimbSession, finishedSessions, daysSinceBackup,
  trackItem, streak, routineWarning, nextDay, nextDayIndex, routineReplaced, restoreRoutine, isPlanActive, dismissEditNotice, gymGaps, outsideWorkouts } from '../store.js'
import { openUrl } from '../lib/native.js'
import { prescription, relativeDay, dayTitle, weekdayDate, monthName, sessionTitle, planStatus, fmtNum, fmtHm } from '../lib/format.js'
import { weeklyTarget } from '../lib/goals.js'
import { daysBetween } from '../lib/routines.js'
import { dateKey, plannedSetsFor } from '../lib/training.js'
import { monthKey, shiftMonth, sessionsInMonth } from '../lib/stats.js'
import { toast } from '../ui/toast.js'
import { t, tn, tx, locale, i18n } from '../i18n/index.js'

const router = useRouter()

const greeting = computed(() => {
  const h = new Date().getHours()
  const part = h < 6 ? t('Late session') : h < 12 ? t('Good morning') : h < 19 ? t('Good afternoon') : t('Good evening')
  const n = state.data.profile.name
  return n ? `${part}, ${n}` : part
})
const beginner = computed(() => state.data.profile.level === 'beginner')
// A workout left open from an earlier day: say so, so it's finished or discarded rather than continued by mistake
const startedEarlier = computed(() => activeSession.value && dateKey(activeSession.value.startedAt) !== state.today)
// The challenge's description is for the start of the month; after the first workout just show progress
const challengeStarted = computed(() => !!routine.value && sessionsInMonth(state.data.sessions, routine.value.month).length > 0)

const nextIndex = nextDayIndex
const nextItems = computed(() => (nextDay.value?.items || []).map(trackItem))
const exName = (id) => tx(exercisesById.value[id], 'name') || id
const nextGaps = computed(() => new Set((gymGaps.value[nextDay.value?.key] || []).map(g => g.ref)))
const nextOnce = computed(() => state.data.oneTimeSwaps?.[nextDay.value?.key] || {})

// When each of this month's days was last done (repo days: this month's routine; yours: this month)
const lastDone = computed(() => {
  void state.today // re-word "today"/"yesterday" when the date changes
  const out = {}
  const month = state.today.slice(0, 7)
  for (const s of finishedSessions.value) {
    const key = s.dayKey || (s.dayId && s.dayId !== 'free' ? `r-${s.dayId}` : null)
    if (!key || out[key]) continue
    const fits = key.startsWith('r-') ? s.routineMonth === routine.value?.month : dateKey(s.startedAt).slice(0, 7) === month
    if (fits) out[key] = relativeDay(s.startedAt)
  }
  return out
})
const startLabel = (d) => (d.source === 'mine' ? t('Start workout') : t('Start day {id}', { id: d.id }))

// My routines on Home: the ones in use first, then the most recent
const plansShown = computed(() => [...state.data.plans]
  .sort((a, b) => Number(isPlanActive(b)) - Number(isPlanActive(a)) || String(b.createdAt).localeCompare(String(a.createdAt)))
  .slice(0, 4))
const endingSoon = computed(() => state.data.plans.filter(p => isPlanActive(p) && p.use.until === 'date' && daysBetween(state.today, p.use.endsOn) <= 3))
const editNotice = computed(() => state.data.editNotices[0] || null)
function restore () {
  restoreRoutine()
  toast(t("Back to this month's routine. Your days are still in My routines."))
}

// Monday-first week strip
const week = computed(() => {
  const trained = new Set(finishedSessions.value.map(s => dateKey(s.startedAt)))
  // A run or ride from another app that counts toward the streak (0.16.2): its own dot
  const outside = new Set(outsideWorkouts.value.map(o => o.startedAt.slice(0, 10)))
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday); d.setDate(monday.getDate() + i)
    const key = dateKey(d)
    return {
      key,
      label: d.toLocaleDateString(locale(), { weekday: 'narrow' }).toUpperCase(),
      on: trained.has(key) || outside.has(key),
      out: !trained.has(key) && outside.has(key),
      today: key === dateKey(today),
      future: d > today
    }
  })
})
const weekCount = computed(() => week.value.filter(d => d.on).length)
// 0.14: your "workouts per week" goal, shown here now that the streak only needs 2
const weekGoal = computed(() => weeklyTarget(state.data.goals))
const weekGoalDone = computed(() => weekGoal.value && streak.value.thisWeek >= weekGoal.value)
// Today's steps and last night's sleep, when Health Connect gives them
const todayHealth = computed(() => {
  const h = state.data.health
  if (!h?.on || !h.read) return null
  const steps = (h.steps || []).find(d => d.date === state.today)?.count ?? null
  const sleep = (h.sleep || []).find(d => d.date === state.today)?.minutes ?? null
  return steps == null && sleep == null ? null : { steps, sleep }
})

// Exports off the phone: every 2 weeks, or every 5 weeks while automatic backups are working
// Only label days "Routine" when some of them are yours, so the tag tells them apart
const mixedDays = computed(() => days.value.some(d => d.source === 'mine'))
const needsBackup = computed(() => {
  if (finishedSessions.value.length < 3) return false
  // Signed in and saving: your data is already off the phone (account sync, 0.12)
  if (signedIn.value && !syncState.error) return false
  const autoOk = state.data.settings.autoBackup !== 'off' && state.data.autoBackup.where === 'documents' && !state.data.autoBackup.lastError
  const limit = autoOk ? 35 : 14
  return daysSinceBackup.value == null ? !autoOk || finishedSessions.value.length >= 12 : daysSinceBackup.value >= limit
})

// First week of a month: link to last month's report
const reportMonth = computed(() => {
  const today = new Date(state.today + 'T12:00:00')
  if (today.getDate() > 7) return null
  const last = shiftMonth(monthKey(today), -1)
  return sessionsInMonth(state.data.sessions, last).length ? last : null
})

async function refresh () {
  await refreshRoutines()
  if (!state.routineStatus.error) toast(t('Routine is up to date'))
  else toast(state.routineStatus.errorKind === 'offline' ? t("No connection. Try again when you're online.") : t("Couldn't check: {e}", { e: state.routineStatus.error }))
}
// together: start it and open "Train together" in the workout straight away
function start (key, withCrew = false) {
  const id = startSession(key)
  if (id) router.push(withCrew ? `/workout/${id}?together=1` : `/workout/${id}`)
}
// Crewmates training together right now that you could join (not when you're already in one)
const joinable = computed(() => (inCrew.value && !inTogether.value ? openTogether.value.slice(0, 2) : []))
const hostName = (id) => board.members.find(m => m.id === id)?.name || t('Someone')
if (inCrew.value) refreshOpenTogether().then(() => { if (openTogether.value.length && !board.fetchedAt) refreshBoard() })
const climbOpen = ref(false)
const climbGymList = computed(() => activeGyms(state.data.settings))
const climbGym = ref(currentGymId(state.data.settings))
watch(climbOpen, (o) => { if (o) climbGym.value = currentGymId(state.data.settings) })
function startClimb (kind) {
  climbOpen.value = false
  const id = startClimbSession(kind, climbGym.value)
  if (id) router.push(`/workout/${id}`)
}
const gradeHint = (kind) => {
  const sys = systemFor(kind, state.data.settings, climbGym.value)
  return isColour(sys) ? systemLabel(sys, state.data.settings) : systemOptionLabel(kind, sys)
}
function startFree () {
  const id = startFreeSession(t('Free session'))
  if (id) router.push(`/workout/${id}`)
}
</script>

<style scoped>
.home-head { display: flex; align-items: flex-start; gap: 8px; margin-top: 8px; }
.home-head h1 { margin-top: 2px; }
.meta { flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.notes { margin-top: 16px; }
.notes:empty { display: none; }
.note-btn { width: 100%; text-align: left; }
.err-line { margin-top: 6px; word-break: break-word; }
.offline { gap: 8px; }

.hero { display: block; padding: 18px; margin-top: 18px; }
.hero h2 { margin: 2px 0; }
.ex-list { list-style: none; margin: 16px 0 4px; }
.ex-list li { padding: 8px 0; font-size: 16px; border-top: 1px solid var(--line); gap: 12px; }
.hero-actions { margin-top: 14px; gap: 10px; }
.hero-actions .btn-soft { flex: 0 0 auto; padding-left: 18px; padding-right: 18px; }
.hero-actions .btn-plate { white-space: nowrap; min-width: 0; }
.hero-tg { align-self: flex-start; flex: 0 0 auto; margin: -4px -6px 0 0; background: var(--card-2); border-radius: 50%; }
.tg-note { background: var(--card); gap: 10px; }
.ex-list .t-num { white-space: nowrap; }
.ex-list li.lack { color: var(--warn); gap: 8px; }
.lack-ic { flex: 0 0 auto; }
.gap-link { margin-top: 10px; gap: 8px; align-items: center; color: var(--ink); }
.tag-lack { background: var(--warn-soft); color: var(--warn); }
.hero-btn { margin-top: 16px; }
.live { border: 2px solid var(--plate-bg); }

.week-row { display: flex; justify-content: space-between; }
.wd { display: flex; flex-direction: column; align-items: center; gap: 6px; width: 40px; }
.wd-dot {
  width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center;
  background: var(--card-2); color: var(--paper);
}
.wd.on .wd-dot { background: var(--ink); }
.wd.out .wd-dot { background: var(--card-2); color: var(--ink); box-shadow: inset 0 0 0 2px var(--ink); }
.wd.today .wd-dot { box-shadow: 0 0 0 2px var(--card), 0 0 0 4px var(--ink-3); }
.wd.future .wd-dot { background: transparent; border: 1.5px dashed var(--line); }
.wd-l { font-size: 13px; font-weight: 600; color: var(--ink-2); }
.wd.today .wd-l { color: var(--ink); }
.week-sum { margin-top: 14px; display: flex; justify-content: space-between; gap: 12px; }
.link { font-weight: 600; color: var(--ink); text-decoration: underline; text-underline-offset: 3px; display: inline-block; padding: 12px 4px; margin: -12px -4px; }

.streak { gap: 10px; margin-top: 14px; padding: 10px 12px; border-radius: var(--r-ctl); background: var(--warn-soft); color: var(--warn); }
.hc-today { gap: 10px; margin-top: 10px; padding: 10px 12px; border-radius: var(--r-ctl); background: var(--card-2); color: inherit; text-decoration: none; }
.streak .t-small { color: var(--ink); }
.streak.safe { background: var(--ok-soft); color: var(--ok); }
.report-note { background: var(--card); }
.free { margin-top: 10px; gap: 10px; }
.climb-kinds { margin-top: 12px; background: var(--card-2); }
.gym-pick { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
.gym-chip { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 14px; border-radius: 20px; background: var(--card-2); color: var(--ink-2); font-weight: 600; font-size: 15px; }
.gym-chip.on { background: var(--ink); color: var(--paper); }
.climb-kinds .group-row { text-align: left; }
.mt-s { margin-top: 10px; }
.day-sub { margin-top: 3px; }
.replaced { margin-bottom: 10px; gap: 10px; }
.sec-row { align-items: flex-end; }
.sec-row .btn { margin-bottom: 4px; }
.empty-mine { gap: 14px; }
.spin :deep(svg) { animation: spin 900ms linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
