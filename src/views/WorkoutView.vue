<template>
  <div v-if="session" class="wk" :style="{ ...plateVars, '--dock-h': dockH + 'px' }">
    <!-- Header -->
    <header class="wk-head">
      <button class="icon-btn" :aria-label="editingFinished ? t('Back to the summary') : t('Back to home (workout keeps running)')" @click="leave">
        <Icon :name="editingFinished ? 'back' : 'close'" />
      </button>
      <div class="grow wk-title">
        <div class="t-h3 truncate">{{ editingFinished ? t('Editing workout') : sessionTitle(session) }}</div>
        <div class="t-tiny t-muted t-num">
          <template v-if="editingFinished">{{ fmtDate(session.startedAt) }}</template>
          <template v-else-if="allOpen">{{ elapsed }}<span class="sep" />{{ tn(doneSets, '{n} climb', '{n} climbs') }}</template>
          <template v-else>{{ elapsed }}<span class="sep" />{{ t('{a} of {b} sets', { a: doneSets, b: plannedSets }) }}</template>
          <!-- More than one gym: where this workout is, tap to change -->
          <template v-if="manyGyms"><span class="sep" /><button class="gym-at" :aria-label="t('Gym: {gym}. Change', { gym: gymHere })" @click="gymPickOpen = true"><Icon name="place" :size="13" />{{ gymHere }}</button></template>
        </div>
      </div>
      <button class="icon-btn" :aria-label="t('Workout options')" @click="menuOpen = true"><Icon name="more" /></button>
      <button v-if="editingFinished" class="btn btn-sm btn-primary" @click="leave">{{ t('Done') }}</button>
      <button v-else class="btn btn-sm btn-primary" @click="finishOpen = true">{{ t('Finish') }}</button>
    </header>
    <div class="wk-progress" role="progressbar" :aria-valuenow="doneSets" :aria-valuemax="plannedSets">
      <div :style="{ width: progressPct + '%' }" />
    </div>
    <!-- Training together: who's in and whose turn it is -->
    <TogetherBar v-if="isTogether" :bar-change="myBarChange" @open="togetherOpen = true" />

    <!-- Exercise strip -->
    <div v-if="items.length" class="strip" role="tablist" :aria-label="t('Exercises')">
      <button
        v-for="(e, ei) in entries" :key="ei" :ref="(el) => (chips[ei] = el)"
        class="chip" role="tab" :aria-selected="e.indices.includes(current)"
        :class="{ on: e.indices.includes(current), complete: entryComplete(e), ss: e.indices.length > 1 }"
        @click="goEntry(ei)"
      >
        <span class="chip-n t-num">{{ ei + 1 }}</span>
        <Icon v-if="e.indices.length > 1" name="superset" :size="16" class="chip-link" />
        <span class="chip-name">{{ e.indices.map(i => shortName(items[i].exerciseId)).join(' + ') }}</span>
        <Icon v-if="entryComplete(e)" name="checkBold" :size="15" class="chip-check" />
        <span v-else-if="e.indices.every(isOpen)" class="chip-count t-num">{{ entryDone(e) }}</span>
        <span v-else class="chip-count t-num">{{ entryDone(e) }}/{{ entryTotal(e) }}</span>
      </button>
    </div>

    <!-- Empty free session -->
    <main v-if="!items.length" class="wk-empty page no-nav">
      <p class="t-h2">{{ t('What are you training?') }}</p>
      <p class="t-muted t-small">{{ t("Add the exercises as you go. They're saved like any other workout.") }}</p>
      <button class="btn btn-primary btn-lg btn-block" @click="addOpen = true"><Icon name="plus" />{{ t('Add an exercise') }}</button>
    </main>

    <!-- Current exercise -->
    <main v-else class="wk-main" @touchstart.passive="swipeStart" @touchend.passive="swipeEnd">
      <!-- First workout only: how the screen works -->
      <div v-if="!state.data.tips.workout && !editingFinished" class="tip">
        <div class="grow t-small">
          <b>{{ t('Tips:') }}</b> {{ t('swipe left or right to switch exercises. Tap a logged set to change it. Hold − or + to change numbers quickly.') }}
        </div>
        <button class="btn btn-sm btn-soft" @click="dismissTip">{{ t('Got it') }}</button>
      </div>

      <div v-if="group" class="ss-card" :key="'ss' + group.indices[0]">
        <div class="ss-head t-small">
          <Icon name="superset" :size="18" />
          <span><b>{{ t('Superset.') }}</b> {{ t('One set of each, back to back, then rest {t}.', { t: restShort(groupRest) }) }}</span>
        </div>
        <div class="ss-tabs" role="tablist" :aria-label="t('Exercises in this superset')">
          <button
            v-for="(gi, k) in group.indices" :key="gi" class="ss-tab" role="tab"
            :aria-selected="gi === current" :class="{ on: gi === current, done: isComplete(gi) }"
            @click="go(gi, 'swap')"
          >
            <span class="ss-letter">{{ letters[k] }}</span>
            <span class="ss-name">{{ shortName(items[gi].exerciseId) }}</span>
            <Icon v-if="isComplete(gi)" name="checkBold" :size="15" />
          </button>
        </div>
        <div class="ss-grid t-num" :style="{ gridTemplateColumns: `28px repeat(${groupRounds}, minmax(0, 1fr))` }" :aria-label="t('Rounds')">
          <span />
          <span v-for="r in groupRounds" :key="'h' + r" class="ss-rh">{{ t('Round {n}', { n: r }) }}</span>
          <template v-for="(gi, k) in group.indices" :key="'row' + gi">
            <span class="ss-letter sm">{{ letters[k] }}</span>
            <button
              v-for="r in groupRounds" :key="gi + ':' + r" class="ss-cell"
              :class="{ done: !!planLogged(gi)[r - 1], now: gi === current && r === planLogged(gi).length + 1, off: r > rowCount(gi) }"
              :disabled="!planLogged(gi)[r - 1] && gi === current"
              :aria-label="planLogged(gi)[r - 1] ? t('Edit {x}, round {n}', { x: letters[k], n: r }) : t('{x}, round {n}', { x: letters[k], n: r })"
              @click="planLogged(gi)[r - 1] ? openEdit(planLogged(gi)[r - 1]) : go(gi, 'swap')"
            >{{ planLogged(gi)[r - 1] ? setText(planLogged(gi)[r - 1]) : (gi === current && r === planLogged(gi).length + 1 ? t('now') : '') }}</button>
          </template>
        </div>
        <div class="ss-rounds">
          <button v-if="canRemoveRound" class="btn btn-soft btn-sm" @click="removeRound"><Icon name="minus" :size="18" />{{ t('Round') }}</button>
          <button class="btn btn-soft btn-sm" @click="addRound"><Icon name="plus" :size="18" />{{ t('Round') }}</button>
        </div>
      </div>

      <Transition :name="slideDir" mode="out-in">
        <section :key="current + ':' + item.exerciseId" class="ex">
          <div class="row ex-top">
            <button v-if="thumb" class="thumb" :aria-label="t('Show {what} full screen', { what: name(item.exerciseId) })" @click="photosOpen = true">
              <img :src="thumb" alt="" @error="(e) => (e.target.parentElement.style.display = 'none')">
            </button>
            <div class="grow">
              <h1 class="t-title ex-name" :class="{ 'in-ss': !!group, long: name(item.exerciseId).length > 22 }" role="link" tabindex="0" :aria-label="t('How to do {name}', { name: name(item.exerciseId) })" @click="openExercise('how')" @keydown.enter="openExercise('how')">{{ nameHead }}<span class="name-tail">{{ nameTail }}<Icon name="chevronRight" :size="22" class="name-go" /></span></h1>
              <div class="t-small t-muted ex-meta">
                <span v-if="isClimbEx">{{ t('Log every climb as you go') }}</span>
                <span v-else>{{ prescription({ ...item, sets: rowCount(current) }, ex) }}</span>
                <span v-if="restSecs">{{ restLabel(restSecs) }}</span>
                <span v-if="item.exerciseId !== item.originalExerciseId" class="t-faint">{{ t('replaces {name}', { name: name(item.originalExerciseId) }) }}</span>
                <span v-if="item.track" class="t-faint">{{ t('beginner version') }}</span>
              </div>
            </div>
            <div class="ex-acts">
              <button class="icon-btn" :aria-label="t('Your progress with this exercise')" @click="openExercise('progress')"><Icon name="trendUp" /></button>
              <button class="icon-btn" :aria-label="t('Exercise options')" @click="exMenuOpen = true"><Icon name="more" /></button>
            </div>
          </div>

          <ClimbPanel v-if="isClimbEx" ref="climbPanel" :session-id="session.id" :item-index="current" :exercise-id="item.exerciseId" />
          <template v-else>
          <div v-if="targetLine || session.easy || machine.length || notInGym" class="tags">
            <button v-if="notInGym && !logged(current).length" class="pill pill-warn" @click="swapOpen = true">
              <Icon name="alert" :size="16" />{{ t('Not in your gym') }} · <b>{{ t('Swap') }}</b>
            </button>
            <span v-if="targetLine" class="pill" :class="{ 'pill-warn': session.plan?.deload }">{{ targetLine }}</span>
            <span v-if="session.easy" class="pill pill-warn"><Icon name="deload" :size="16" />{{ t('Lighter day') }}</span>
            <button v-for="r in machine" :key="r.label" class="pill ms" @click="msOpen = true">
              {{ r.label }} <b class="t-num">{{ r.value }}</b>
            </button>
          </div>

          <!-- This machine has settings at another gym, none here yet -->
          <div v-if="!machine.length && settingsElsewhere" class="from-gym">
            <span class="grow t-small"><b>{{ t('At {gym}:', { gym: settingsElsewhere.name }) }}</b> <span class="t-num">{{ settingsElsewhere.rows.map(r => `${r.label} ${r.value}`).join(' · ') }}</span></span>
            <button class="btn btn-sm btn-soft" @click="useSettingsElsewhere">{{ t('Use') }}</button>
            <button class="btn btn-sm btn-ghost" @click="changeSettingsElsewhere">{{ t('Change') }}</button>
          </div>

          <!-- 0.17: the app suggests; your weight only changes when you tap Use -->
          <div v-if="adjustNow" class="hint adj" :class="`k-${adjustNow.kind}`" role="status">
            <Icon :name="adjustNow.kind" :size="18" />
            <span class="grow">{{ adjustText }}</span>
            <button v-if="adjustDiffers" class="btn btn-sm btn-soft use-btn" @click="useAdjust">{{ t('Use') }}</button>
          </div>
          <div v-else class="hint" :class="`k-${sugg.kind}`">
            <Icon :name="suggIcon" :size="18" />
            <span class="grow">{{ sugg.text }}</span>
            <button v-if="suggDiffers" class="btn btn-sm btn-soft use-btn" @click="useSugg">{{ t('Use {what}', { what: suggWhat }) }}</button>
          </div>
          <p v-if="state.data.exerciseNotes[item.exerciseId]" class="t-small mini-note">
            <Icon name="note" :size="16" /> {{ state.data.exerciseNotes[item.exerciseId] }}
          </p>
          <p v-if="tx(item, 'notes')" class="t-small t-muted mini-note">{{ tx(item, 'notes') }}</p>

          <!-- Training together on one bar: a shared warm-up and the order of weights -->
          <SharedBarCard v-if="sharedPlan" :shared="sharedPlan" :members="together.members" :me-id="me" :unit="unit" />
          <div v-if="othersHere.length" class="others t-small">
            <div v-for="o in othersHere" :key="o.id" class="row other"><b>{{ o.name }}</b><span class="t-muted t-num">{{ o.text }}</span></div>
          </div>

          <!-- Warm-up: first exercise for a muscle (see warmupKind), when the routine asks, or picked from ⋯ -->
          <div v-if="showWarmup && !sharedPlan" class="warm card">
            <button class="warm-head" :aria-expanded="warmOpen" @click="warmOpen = !warmOpen">
              <span class="grow">
                <b>{{ warmKind === 'feeler' ? t('Feeler set') : t('Warm-up') }}</b>
                <span v-if="warmPlan" class="t-small t-muted">{{ t('plates per side') }}</span>
              </span>
              <span class="t-small t-muted t-num">{{ warmDoneCount }}/{{ warmups.length }}</span>
              <Icon :name="warmOpen ? 'minus' : 'plus'" :size="20" />
            </button>
            <div v-if="warmOpen" class="warm-list">
              <button
                v-for="(w, k) in warmups" :key="k" class="warm-row" :class="{ on: warmDone(k) }"
                :aria-pressed="warmDone(k)" @click="toggleWarm(k)"
              >
                <span class="tick"><Icon v-if="warmDone(k)" name="checkBold" :size="16" /></span>
                <span class="grow t-num wv">{{ w.text || fmtLoad(w.load, unit) }} × {{ w.reps }}</span>
                <span v-if="w.todo" class="wdo t-num" :class="{ quiet: !w.change }">{{ w.todo }}</span>
              </button>
              <div v-if="warmFinal" class="warm-row final">
                <span class="tick"><Icon name="up" :size="16" /></span>
                <span class="grow"><span class="t-num wv">{{ fmtLoad(warmFinal.load, unit) }}</span> <span class="t-small t-muted">{{ t('working sets') }}</span></span>
                <span v-if="warmFinal.change" class="wdo t-num">{{ warmFinal.change }}</span>
              </div>
              <!-- Back from 0.8: what a feeler set is, and that warm-ups don't touch records -->
              <p class="t-tiny t-muted warm-foot">
                <template v-if="warmKind === 'feeler'">{{ t('Your muscles are warm, but this is their first time with weight today.') + ' ' }}</template>
                {{ t("Warm-ups aren't counted in your records.") }}
              </p>
            </div>
          </div>

          <!-- Sets -->
          <div v-if="!group" class="sets" :aria-label="t('Sets')">
            <button
              v-for="s in logged(current)" :key="s.id" class="set done" :class="{ extra: !fillsPlannedSet(s), pr: prSets.has(s.id), fresh: s.id === freshSet }"
              :aria-label="(prSets.has(s.id) ? t('Record') + '. ' : '') + t('{name}: {value}. Tap to edit', { name: setName(s), value: setText(s) })" @click="openEdit(s)"
            >
              <span class="set-n"><Icon v-if="prSets.has(s.id)" name="trophy" :size="15" /><template v-else>{{ setBadge(s) }}</template></span>
              <span class="t-num set-v">{{ setText(s) }}</span>
            </button>
            <div
              v-for="k in Math.max(0, rowCount(current) - planLogged(current).length)" :key="'p' + k"
              class="set" :class="{ next: k === 1 }"
            >
              <span class="set-n">{{ planLogged(current).length + k }}</span>
              <span class="set-v t-faint">{{ k === 1 ? t('next') : '' }}</span>
            </div>
            <button class="set add" :aria-label="t('Add a set')" @click="addSet"><Icon name="plus" :size="20" /></button>
          </div>
          <p v-if="lastSameSet" class="t-small t-muted last-line">
            {{ t('Set {n} last time:', { n: planLogged(current).length + 1 }) }} <b class="t-num">{{ lastSameSet }}</b>
          </p>

          <!-- Inputs -->
          <div class="inputs">
            <div v-if="showLoad">
              <Stepper v-model="draft.load" :label="loadLabel" :unit="unitText" :step="inc" :min="0" :floor="barFloor" :decimals="unit !== 'pin'" />
              <p v-if="plateLine" class="t-small t-muted plate-line t-num">{{ plateLine }}</p>
              <button v-if="oldPins" class="link-btn t-small pins-note" @click="msOpen = true">
                <Icon name="info" :size="16" />{{ t('Your earlier sets here are pin numbers. Turn them into {unit}', { unit }) }}
              </button>
            </div>

            <CardioFields v-if="isCardio" :c="draft" :unit="profile.unit" />
            <Stepper v-else-if="isTimed && timedInMin" v-model="draftMinutes" :label="t('Minutes')" :step="0.5" :min="0" :decimals="true" />
            <Stepper v-else-if="isTimed" v-model="draft.seconds" :label="t('Seconds')" :step="5" :min="0" :format="(v) => String(Math.round(v))" />
            <div v-else-if="split" class="split">
              <Stepper v-model="draft.repsL" :label="t('Left reps')" :step="1" :min="0" size="md" />
              <Stepper v-model="draft.repsR" :label="t('Right reps')" :step="1" :min="0" size="md" />
            </div>
            <Stepper v-else v-model="draft.reps" class="reps-input" :label="ex?.perSide ? t('Reps per side') : t('Reps')" :step="1" :min="0" />
            <!-- Bikes and rowers: level or damper; bands: which band (1 = lightest) -->
            <Stepper v-if="resistance" v-model="draft.level" :label="levelLabel" :step="1" :min="resistance.min" :max="resistance.max" size="md" />
            <button v-if="ex?.perSide && !isTimed" class="link-btn t-small" @click="toggleSplit">
              {{ split ? t('Same reps on both sides') : t('Different reps on each side?') }}
            </button>

            <div v-if="isCardio" />
            <div v-else-if="isTimed" class="hold">
              <button class="btn btn-soft btn-block" @click="toggleHold">
                <Icon :name="hold.running ? 'stop' : 'play'" />
                {{ hold.running ? t('Stop at {n} s', { n: hold.elapsed }) : t('Time it') }}
              </button>
            </div>

            <template v-else>
              <div>
                <div class="label rir-label">{{ t('Reps left in the tank') }} <span class="t-faint">{{ t('(optional)') }}</span></div>
                <Segmented v-model="draft.rir" :options="rirOptions" allow-none :label="t('Reps left in the tank')" />
              </div>
              <div class="types" role="group" :aria-label="t('Mark this set as')">
                <span class="t-tiny t-muted">{{ t('Mark as') }}</span>
                <button
                  v-for="o in typeOptions" :key="o.value" class="type-chip" :class="{ on: draft.type === o.value }"
                  :aria-pressed="draft.type === o.value" @click="draft.type = draft.type === o.value ? null : o.value"
                >{{ o.label }}</button>
              </div>
            </template>
          </div>
          </template>
        </section>
      </Transition>
    </main>

    <!-- Android won't show the rest notifications: say so once, with a way to fix it -->
    <div v-if="notifyProblem.status && !notifyProblem.dismissed && state.data.settings.restNotify" class="notif-warn" role="alert">
      <Icon name="bell" :size="20" />
      <span class="grow t-small">{{ notifyText(notifyProblem.status) }}</span>
      <button class="btn btn-sm btn-primary" @click="openNotificationSettings()">{{ t('Turn on') }}</button>
      <button class="icon-btn sm" :aria-label="t('Close')" @click="notifyProblem.dismissed = true"><Icon name="close" :size="20" /></button>
    </div>

    <!-- Bottom dock: rest timer + log button -->
    <div v-if="items.length" ref="dockEl" class="dock">
      <Transition name="fade">
        <div v-if="rest.endsAt && !editingFinished" class="rest" :class="{ done: rest.done }">
          <div class="rest-bar"><div :style="{ width: restPct + '%' }" /></div>
          <div class="row">
            <div class="grow">
              <div class="t-num rest-time">{{ rest.done ? t('Go') : mmss(rest.remaining) }}</div>
              <div class="t-tiny rest-next truncate">{{ rest.done ? t('Rest over') : t('Resting') }}<template v-if="rest.label">{{ t(', then {what}', { what: rest.label }) }}</template></div>
            </div>
            <button class="btn btn-sm rest-btn" :disabled="rest.remaining <= 15" @click="addRest(-15)">−15</button>
            <button class="btn btn-sm rest-btn" @click="addRest(30)">+30</button>
            <button class="btn btn-sm rest-btn strong" @click="stopRest">{{ rest.done ? t('OK') : t('Skip') }}</button>
          </div>
        </div>
      </Transition>
      <div v-if="editingFinished || !allDone || !isComplete(current)" class="row log-row">
        <button
          v-if="!rest.endsAt && !editingFinished && manualRest" class="btn btn-lg rest-now"
          :aria-label="t('Start a {t} rest', { t: restShort(manualRest) })" @click="startManualRest"
        >
          <Icon name="timer" /><span class="t-num">{{ restShort(manualRest) }}</span>
        </button>
        <button v-if="isClimbEx" class="btn btn-lg btn-plate log grow" :disabled="!climbPanel?.canLog" @click="climbPanel?.log()">
          <Icon name="check" />{{ t('Log climb') }}
        </button>
        <button v-else class="btn btn-lg btn-plate log grow" :disabled="!canLog" @click="logNow">
          <Icon name="check" />{{ logLabel }}
        </button>
      </div>
      <button v-else class="btn btn-lg btn-block btn-primary log" @click="finishOpen = true">
        <Icon name="trophy" />{{ t('Finish workout') }}
      </button>
    </div>

    <!-- Workout menu -->
    <Sheet v-model="menuOpen" :title="t('Workout')">
      <div class="group">
        <button class="group-row" @click="menuOpen = false; addOpen = true"><Icon name="plus" /><span class="grow">{{ t('Add an exercise') }}</span></button>
        <button v-if="inCrew && !editingFinished" class="group-row" @click="menuOpen = false; togetherOpen = true">
          <Icon name="team" />
          <div class="grow">
            <div>{{ isTogether ? t('Training together') : t('Train together') }}</div>
            <div class="t-tiny t-muted">{{ isTogether ? t('Code {code} · {n} in', { code: together.code, n: together.members.length }) : t('Share this workout with up to 3 people from your crew') }}</div>
          </div>
        </button>
        <button v-if="!editingFinished" class="group-row" @click="toggleEasy">
          <Icon name="deload" />
          <div class="grow">
            <div>{{ session.easy ? t('Back to a normal day') : t('Feeling rough? Make today lighter') }}</div>
            <div class="t-tiny t-muted">{{ session.easy ? t('Restores the sets and weights') : t("About 10% lighter and one set fewer on exercises you haven't started") }}</div>
          </div>
        </button>
        <div class="group-row notes-row">
          <textarea v-model="sessionNotes" class="field" rows="2" :placeholder="t('Notes about this session')" :aria-label="t('Session notes')" @blur="saveSessionNotes" />
        </div>
        <button class="group-row t-err" @click="menuOpen = false; discardOpen = true"><Icon name="trash" /><span class="grow">{{ editingFinished ? t('Delete this workout') : t('Discard this workout') }}</span></button>
      </div>
    </Sheet>

    <!-- Exercise menu -->
    <Sheet v-model="exMenuOpen" :title="name(item?.exerciseId)">
      <div class="group">
        <button class="group-row" @click="exMenuOpen = false; swapOpen = true"><Icon name="swap" /><span class="grow">{{ t('Swap for another exercise') }}</span></button>
        <button class="group-row" @click="exMenuOpen = false; infoOpen = true"><Icon name="info" /><span class="grow">{{ t('How to do it') }}</span></button>
        <button class="group-row" @click="exMenuOpen = false; msOpen = true"><Icon name="settings" /><span class="grow">{{ t('Machine settings') }}</span></button>
        <button class="group-row" @click="exMenuOpen = false; openNote()"><Icon name="note" /><span class="grow">{{ state.data.exerciseNotes[item.exerciseId] ? t('Edit your note') : t('Add a note for next time') }}</span></button>
        <button v-if="canWarm" class="group-row" @click="toggleWarmup"><Icon name="up" /><span class="grow">{{ showWarmup ? t('Hide warm-up sets') : t('Warm-up sets') }}</span></button>
      </div>
      <!-- Sets of this exercise; in a superset, rounds of the whole thing. One line each, the sheet stays open -->
      <div class="group ex-sets">
        <div class="group-row cnt-row">
          <span class="grow">{{ t('Sets') }} <b class="t-num">{{ rowCount(current) }}</b></span>
          <button class="icon-btn cnt-btn" :disabled="!canRemoveSet(current)" :aria-label="t('Remove a set')" @click="removeSet"><Icon name="minus" /></button>
          <button class="icon-btn cnt-btn" :aria-label="t('Add a set')" @click="addSet"><Icon name="plus" /></button>
        </div>
        <div v-if="group" class="group-row cnt-row">
          <span class="grow">{{ t('Rounds') }} <b class="t-num">{{ groupRounds }}</b></span>
          <button class="icon-btn cnt-btn" :disabled="!canRemoveRound" :aria-label="t('Remove a round')" @click="removeRound"><Icon name="minus" /></button>
          <button class="icon-btn cnt-btn" :aria-label="t('Add a round')" @click="addRound"><Icon name="plus" /></button>
        </div>
      </div>
      <!-- Skip it for this workout only (undo in the toast); with sets already logged, just drop the rest -->
      <div v-if="canRemoveExercise" class="group ex-sets">
        <button class="group-row danger-row" @click="removeExercise">
          <Icon name="close" /><span class="grow">{{ logged(current).length ? t('Skip the remaining sets') : t('Remove from this workout') }}</span>
        </button>
      </div>
    </Sheet>

    <SwapSheet
      v-model="swapOpen" mode="workout" :exercise-id="item?.exerciseId || ''"
      :original-id="item?.originalExerciseId || ''" @swap="({ id }) => doSwap(id)"
    />
    <ExercisePicker v-model="addOpen" :title="t('Add an exercise')" allow-create @pick="doAdd" />
    <MachineSettingsSheet v-if="item" v-model="msOpen" :exercise-id="item.exerciseId" :prefill="msPrefill" />
    <GymPickSheet v-model="gymPickOpen" :session-id="session.id" />
    <TogetherSheet v-model="togetherOpen" />

    <PhotoViewer v-model="photosOpen" :photos="workoutPhotos" :title="name(item?.exerciseId)" />

    <!-- Quick look at how to do the current exercise -->
    <Sheet v-model="infoOpen" :title="name(item?.exerciseId)">
      <ExerciseDetails v-if="ex" :ex="ex" in-sheet />
      <RouterLink :to="`/exercise/${item?.exerciseId}?tab=progress`" class="btn btn-ghost btn-block full-link" @click="infoOpen = false">
        {{ t('Your progress with this exercise') }}
      </RouterLink>
    </Sheet>

    <!-- Note -->
    <Sheet v-model="noteOpen" :title="name(item?.exerciseId)">
      <label class="label" for="ex-note">{{ t('Your note, shown every time you do this exercise') }}</label>
      <textarea id="ex-note" v-model="noteText" class="field" rows="3" :placeholder="t('Grip, cues, how it felt')" />
      <template #actions>
        <button class="btn btn-soft btn-lg" @click="noteOpen = false">{{ t('Cancel') }}</button>
        <button class="btn btn-primary btn-lg" @click="saveNote">{{ t('Save note') }}</button>
      </template>
    </Sheet>

    <!-- Edit a logged set -->
    <Sheet v-model="editOpen" :title="editing ? setName(editing) : ''">
      <div v-if="editing" class="inputs">
        <Stepper v-if="showLoad" v-model="editDraft.load" :label="loadLabel" :unit="unitText" :step="inc" :min="0" :floor="barFloor" :decimals="unit !== 'pin'" size="md" />
        <CardioFields v-if="isCardio" :c="editDraft" :unit="profile.unit" size="md" />
        <Stepper v-else-if="isTimed && timedInMin" v-model="editMinutes" :label="t('Minutes')" :step="0.5" :min="0" :decimals="true" size="md" />
        <Stepper v-else-if="isTimed" v-model="editDraft.seconds" :label="t('Seconds')" :step="5" :min="0" size="md" />
        <Stepper v-if="resistance" v-model="editDraft.level" :label="levelLabel" :step="1" :min="resistance.min" :max="resistance.max" size="md" />
        <div v-else-if="editDraft.repsL != null" class="split">
          <Stepper v-model="editDraft.repsL" :label="t('Left reps')" :step="1" :min="0" size="md" />
          <Stepper v-model="editDraft.repsR" :label="t('Right reps')" :step="1" :min="0" size="md" />
        </div>
        <Stepper v-else v-model="editDraft.reps" :label="t('Reps')" :step="1" :min="0" size="md" />
        <template v-if="!isTimed">
          <div>
            <div class="label rir-label">{{ t('Reps left in the tank') }}</div>
            <Segmented v-model="editDraft.rir" :options="rirOptions" allow-none :label="t('Reps left in the tank')" />
          </div>
          <div>
            <div class="label rir-label">{{ t('This set was') }}</div>
            <Segmented v-model="editDraft.type" :options="editTypeOptions" :label="t('Set type')" />
          </div>
        </template>
      </div>
      <p v-if="confirmingDelete" class="note note-warn t-body confirm-q" role="alert">{{ t('Delete this set?') }}</p>
      <template #actions>
        <template v-if="confirmingDelete">
          <button class="btn btn-soft btn-lg" @click="confirmingDelete = false">{{ t('No') }}</button>
          <button class="btn btn-danger btn-lg" @click="removeEditing"><Icon name="trash" />{{ t('Yes, delete') }}</button>
        </template>
        <template v-else>
          <button class="btn btn-danger btn-lg" @click="confirmingDelete = true"><Icon name="trash" />{{ t('Delete') }}</button>
          <button class="btn btn-primary btn-lg" @click="saveEdit">{{ t('Save') }}</button>
        </template>
      </template>
    </Sheet>

    <!-- Finish + check-in -->
    <Sheet v-model="finishOpen" :title="t('Finish workout?')">
      <p class="t-body">
        {{ t('You logged {a} of {b} planned sets.', { a: doneSets, b: plannedSets }) }}
        <span v-if="doneSets < plannedSets" class="t-muted">{{ t("Sets you didn't log just won't be recorded.") }}</span>
      </p>
      <template v-if="doneSets">
        <div class="label check-label">{{ t('How hard was it?') }} <span class="t-faint">{{ t('(optional)') }}</span></div>
        <Segmented v-model="rating.effort" :options="effortOptions" allow-none :label="t('How hard was it?')" />
        <div class="label check-label">{{ t('Your energy today') }}</div>
        <Segmented v-model="rating.energy" :options="energyOptions" allow-none :label="t('Energy')" />
      </template>
      <template #actions>
        <button class="btn btn-soft btn-lg" @click="finishOpen = false">{{ t('Keep going') }}</button>
        <button v-if="doneSets" class="btn btn-primary btn-lg" @click="finish">{{ t('Finish') }}</button>
        <button v-else class="btn btn-danger btn-lg" @click="discard">{{ t('Discard') }}</button>
      </template>
    </Sheet>

    <!-- Discard / delete -->
    <Sheet v-model="discardOpen" :title="editingFinished ? t('Delete this workout?') : t('Discard this workout?')">
      <p class="t-body">{{ tn(doneSets, "The {n} logged set from this session will be deleted. This can't be undone.", "All {n} logged sets from this session will be deleted. This can't be undone.") }}</p>
      <template #actions>
        <button class="btn btn-soft btn-lg" @click="discardOpen = false">{{ t('Keep it') }}</button>
        <button class="btn btn-danger btn-lg" @click="discard">{{ editingFinished ? t('Delete') : t('Discard') }}</button>
      </template>
    </Sheet>
  </div>

  <div v-else class="page no-nav">
    <p class="t-h2">{{ t('This workout no longer exists') }}</p>
    <RouterLink to="/" class="btn btn-primary btn-lg btn-block" style="margin-top: 20px">{{ t('Go home') }}</RouterLink>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Icon from '../ui/Icon.vue'
import Sheet from '../ui/Sheet.vue'
import Stepper from '../ui/Stepper.vue'
import Segmented from '../ui/Segmented.vue'
import ExercisePicker from '../ui/ExercisePicker.vue'
import ClimbPanel from '../ui/ClimbPanel.vue'
import SwapSheet from '../ui/SwapSheet.vue'
import MachineSettingsSheet from '../ui/MachineSettingsSheet.vue'
import GymPickSheet from '../ui/GymPickSheet.vue'
import TogetherBar from '../ui/TogetherBar.vue'
import TogetherSheet from '../ui/TogetherSheet.vue'
import SharedBarCard from '../ui/SharedBarCard.vue'
import { together, noteLoad } from '../lib/together.js'
import { loadsOn, sharedBar, barChange, currentSets } from '../lib/togetherPlan.js'
import { inCrew, me } from '../lib/crew.js'
import { activeGyms, gymName, gymById, sessionGymId } from '../lib/climbing.js'
import CardioFields from '../ui/CardioFields.vue'
import { cardioOf, cardioText, cardioStart } from '../lib/cardio.js'
import ExerciseDetails from '../ui/ExerciseDetails.vue'
import PhotoViewer from '../ui/PhotoViewer.vue'
import { plateStyle } from '../ui/plates.js'
import { toast, hideToast } from '../ui/toast.js'
import {
  state, persist, getSession, exercisesById, imageUrl, suggestionFor, historyFor, historyHere, logSet, machineSettingsElsewhere, setMachineSettings, updateSet, deleteSet,
  swapExercise, addItemToSession, finishSession, discardSession, deleteSession, setExerciseNote, setEasyDay, markSessionEdited
} from '../store.js'
import { t, tn, tx } from '../i18n/index.js'
import {
  unitFor, incrementFor, fmtLoad, fillsPlannedSet, SET_TYPES, platesPerSide, warmupSets, platesFor, nextSetAdjust,
  warmupKind, warmupSize, isWorkSet, bestE1RM, heaviest, canDoAtGym, barSetupFor, plateWarmups, warmStepFor, isStackMachine
} from '../lib/training.js'
import { prescription, restLabel, dayTitle, mmss, fmtDate, sessionTitle, plateText, plateChangeText, fmtSecs, levelText } from '../lib/format.js'
import { effectiveRest, supersetNext } from '../lib/supersets.js'
import { rest, startRest, stopRest, addRest, notifyProblem } from '../lib/restTimer.js'
import { tap, buzz, keepAwake, openNotificationSettings } from '../lib/native.js'
import { notifyText } from '../lib/notifyText.js'

const route = useRoute()
const router = useRouter()
const session = computed(() => getSession(route.params.id))
const items = computed(() => session.value?.items || [])
const editingFinished = computed(() => !!session.value?.finishedAt)
const name = (id) => tx(exercisesById.value[id], 'name') || id || ''
const plateVars = computed(() => plateStyle(session.value?.dayIndex ?? -1))

// ── Current exercise ───────────────────────────────────────
const startAt = session.value?.currentIndex != null && !session.value.items[session.value.currentIndex]?.skipped ? session.value.currentIndex : firstIncomplete()
const current = ref(Math.min(startAt, Math.max(0, items.value.length - 1)))
const item = computed(() => items.value[current.value])
const ex = computed(() => exercisesById.value[item.value?.exerciseId])
// Climbing: open-ended (no planned sets), logged with its own panel
const isClimbEx = computed(() => ex.value?.logType === 'climb')
const isOpen = (i) => exercisesById.value[items.value[i]?.exerciseId]?.logType === 'climb'
const climbPanel = ref(null)
const slideDir = ref('slide-next')

function go (i, dir) {
  if (i < 0 || i >= items.value.length || i === current.value) return
  slideDir.value = dir || (i > current.value ? 'slide-next' : 'slide-prev')
  current.value = i
  tap()
}
watch(current, (i) => {
  if (session.value) { session.value.currentIndex = i; persist() }
  nextTick(() => chips[entryOf(i)]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }))
})

// ── Strip entries: a superset is one entry ─────────────────
const entries = computed(() => {
  const out = []
  let prev = -1 // the last exercise still in the workout (removed ones don't split a superset)
  items.value.forEach((it, i) => {
    if (hidden(i)) return
    const last = out[out.length - 1]
    if (it.group && last?.group === it.group && last.indices[last.indices.length - 1] === prev) last.indices.push(i)
    else out.push({ group: it.group || null, indices: [i] })
    prev = i
  })
  return out
})
const entryOf = (i) => entries.value.findIndex(e => e.indices.includes(i))
const entryComplete = (e) => e.indices.every(isComplete)
// Supersets count rounds; single exercises count sets
const entryDone = (e) => (e.indices.length > 1 ? Math.min(...e.indices.map(i => planLogged(i).length)) : planLogged(e.indices[0]).length)
const entryTotal = (e) => Math.max(...e.indices.map(rowCount))
function goEntry (ei, dir) {
  const e = entries.value[ei]
  if (!e) return
  if (e.indices.includes(current.value)) return
  go(e.indices.find(i => !isComplete(i)) ?? e.indices[0], dir)
}

const group = computed(() => {
  const e = entries.value[entryOf(current.value)]
  return e && e.indices.length > 1 ? e : null
})
const letters = ['A', 'B', 'C', 'D', 'E']
const groupRounds = computed(() => (group.value ? Math.max(...group.value.indices.map(rowCount)) : 0))
const groupRest = computed(() => (group.value ? effectiveRest(items.value, group.value.indices[group.value.indices.length - 1]) : 0))
const thumb = computed(() => (ex.value?.images?.[0] ? imageUrl(ex.value.images[0]) : ''))
const infoOpen = ref(false)
const photosOpen = ref(false)
// The name with its last word kept together with the › (so the arrow never sits alone on a line)
const nameHead = computed(() => { const n = name(item.value?.exerciseId) || ''; const i = n.lastIndexOf(' '); return i < 0 ? '' : n.slice(0, i + 1) })
const nameTail = computed(() => { const n = name(item.value?.exerciseId) || ''; const i = n.lastIndexOf(' '); return i < 0 ? n : n.slice(i + 1) })
const workoutPhotos = computed(() => (ex.value?.images || []).map((img, i) => ({
  src: imageUrl(img),
  alt: i === 0 ? t('{name}, start position', { name: name(ex.value.id) }) : t('{name}, end position', { name: name(ex.value.id) })
})))
// The exercise's own page (the workout keeps running): the name opens how to do it, the arrow your progress.
// The photo opens the exercise's photos full screen, without leaving the workout.
function openExercise (tab = 'how') {
  if (item.value) router.push(`/exercise/${item.value.exerciseId}?tab=${tab}`)
}

const chips = []
const shortName = (id) => name(id)
  .replace(/^(Barbell|Dumbbell|Cable|Machine|Smith Machine|EZ-Bar)\s+/i, '')
  .replace(/\s+(con|en)\s+(barra( EZ)?|mancuernas?|polea|máquina|multipower)$/i, '')
const restShort = (secs) => (secs < 60 ? `${secs} s` : secs % 60 === 0 ? `${secs / 60} min` : mmss(secs))

// ── Sets ───────────────────────────────────────────────────
const logged = (i) => (session.value?.sets || []).filter(s => s.itemIndex === i && s.exerciseId === items.value[i]?.exerciseId)
const planLogged = (i) => logged(i).filter(fillsPlannedSet)
const rowCount = (i) => {
  const it = items.value[i]
  if (!it) return 0
  if (it.skipped || isOpen(i)) return planLogged(i).length
  const planned = Math.max(1, (it.sets || 1) + (it.extraSets || 0) - (it.removedSets || 0))
  return Math.max(planned, planLogged(i).length)
}
function isComplete (i) { return !!items.value[i]?.skipped || (!isOpen(i) && planLogged(i).length >= rowCount(i)) }
// Removed from this workout before logging anything: gone from the strip, the counts and the round order
const hidden = (i) => !!items.value[i]?.skipped && !logged(i).length
const plannedSets = computed(() => items.value.reduce((t, _, i) => t + rowCount(i), 0))
const doneSets = computed(() => (session.value?.sets || []).filter(fillsPlannedSet).length)
const progressPct = computed(() => (plannedSets.value ? Math.min(100, (doneSets.value / plannedSets.value) * 100) : 0))
const allDone = computed(() => items.value.length > 0 && items.value.every((_, i) => isComplete(i)))
const allOpen = computed(() => items.value.length > 0 && items.value.every((_, i) => isOpen(i)))

function firstIncomplete () {
  const s = getSession(route.params.id)
  if (!s) return 0
  const idx = s.items.findIndex((it, i) => {
    if (it.skipped) return false
    const n = s.sets.filter(x => x.itemIndex === i && x.exerciseId === it.exerciseId && fillsPlannedSet(x)).length
    return n < (it.sets || 1) + (it.extraSets || 0) - (it.removedSets || 0)
  })
  return idx < 0 ? 0 : idx
}

// One exercise's sets (in a superset, just that exercise's row)
function bumpSet (i, by) {
  const it = items.value[i]
  if (!it) return
  if (by > 0) it.extraSets = (it.extraSets || 0) + 1
  else if ((it.extraSets || 0) > 0) it.extraSets--
  else it.removedSets = (it.removedSets || 0) + 1
}
const canRemoveSet = (i) => rowCount(i) > Math.max(1, planLogged(i).length)
function addSet () { bumpSet(current.value, 1); persist() }
function removeSet () { if (canRemoveSet(current.value)) { bumpSet(current.value, -1); persist() } }

// The whole superset, a round at a time: every exercise gets one more (or one fewer) set. Uneven rows are
// brought level when adding; removing takes the last round off the longest rows.
const canRemoveRound = computed(() => !!group.value && group.value.indices.some(i => rowCount(i) === groupRounds.value && canRemoveSet(i)))
function addRound () {
  if (!group.value) return
  const target = groupRounds.value + 1
  for (const i of group.value.indices) while (rowCount(i) < target) bumpSet(i, 1)
  persist()
}
function removeRound () {
  if (!canRemoveRound.value) return
  const top = groupRounds.value
  for (const i of group.value.indices) if (rowCount(i) === top && canRemoveSet(i)) bumpSet(i, -1)
  persist()
}

// ── Units, labels, plan ────────────────────────────────────
const profile = computed(() => state.data.profile)
const unit = computed(() => unitFor(ex.value, profile.value))
const inc = computed(() => incrementFor(ex.value, profile.value))
const isTimed = computed(() => !!item.value?.durationSec || isCardio.value)
const isCardio = computed(() => ex.value?.logType === 'cardio')
const isBodyweight = computed(() => ex.value?.logType === 'bodyweight')
// 0.17: weighted exercises you can also do with just your bodyweight (lunges, split squats…): 0 = bodyweight
const bwOk = computed(() => isBodyweight.value || !!ex.value?.bodyweightOk)
// Resistance bands: reps and which band, no weight
const isBand = computed(() => ex.value?.resistance?.kind === 'band')
const showLoad = computed(() => (!isTimed.value || !!ex.value?.loadable) && !isBand.value)
const loadLabel = computed(() => {
  if (unit.value === 'pin') return t('Pin')
  if (isBodyweight.value) return t('Added weight')
  if (ex.value?.bodyweightOk) return t('Weight (0 = bodyweight)')
  if (barSetup.value?.ez) return t('Plates, not the bar')
  if (isCardio.value) return t('Weight you carry')
  if (ex.value?.incrementGroup === 'dumbbell') {
    // One kettlebell (a swing) is just its weight; anything with dumbbells is per hand
    const eq = (ex.value.equipment || []).join(' ')
    return /kettlebell/i.test(eq) && !/dumbbell/i.test(eq) ? t('Kettlebell') : t('Each dumbbell')
  }
  return t('Weight')
})
const unitText = computed(() => (unit.value === 'pin' ? t('position on the stack') : unit.value))
const restSecs = computed(() => effectiveRest(items.value, current.value))
const groupMates = computed(() => items.value
  .map((it, i) => ({ it, i }))
  .filter(({ it, i }) => it.group && it.group === item.value?.group && i !== current.value)
  .map(({ it }) => it.exerciseId))
const machine = computed(() => state.data.machineSettings[item.value?.exerciseId] || [])
// ── Training together ──
const togetherOpen = ref(false)
const isTogether = computed(() => !!together.value && !editingFinished.value && session.value?.together === together.value.id && together.value.status !== 'done')
// This exercise's place in the shared day (null: one of your own, or not together)
const tgItem = computed(() => (isTogether.value ? item.value?.tg ?? null : null))
const othersLoads = computed(() => (tgItem.value == null ? {} : loadsOn(together.value.log, tgItem.value, unit.value === 'pin' ? profile.value.unit : unit.value)))
// One bar for everyone on it: built from your weight now and what the others logged or are about to lift
const sharedPlan = computed(() => {
  const b = barSetup.value
  // Sharing a bar only makes sense when you take turns on it (0.16: turns can be off)
  if (tgItem.value == null || !b || together.value.state?.turns === false) return null
  const lifters = together.value.members.map(m => ({ id: m.id, load: m.id === me.value ? draft.value.load : othersLoads.value[m.id]?.load }))
  return sharedBar(lifters, b.bar, platesFor(profile.value), { stepRef: warmStepFor(unit.value) })
})
// Your turn on a shared bar: what to change from whoever went before you
const myBarChange = computed(() => {
  const sp = sharedPlan.value
  if (!sp || together.value.state?.turn !== me.value) return null
  const prev = currentSets(together.value.log).filter(x => x.item === tgItem.value && x.member !== me.value).sort((a, b) => (b.rev ?? 1e15) - (a.rev ?? 1e15))[0]
  return prev ? barChange(sp, prev.member, me.value) : null
})
// Machines: the others' settings and weight on it
const othersHere = computed(() => {
  if (tgItem.value == null || barSetup.value) return []
  return together.value.members.filter(m => m.id !== me.value && othersLoads.value[m.id]).map(m => {
    const o = othersLoads.value[m.id]
    const bits = [...(o.ms || []).map(r => `${r.label} ${r.value}`), o.load ? fmtLoad(o.load, unit.value === 'pin' ? profile.value.unit : unit.value) : ''].filter(Boolean)
    return { id: m.id, name: m.name, text: bits.join(' · ') }
  }).filter(o => o.text)
})

// ── Gyms ──
const manyGyms = computed(() => activeGyms(state.data.settings).length > 1)
const gymHere = computed(() => gymName(gymById(state.data.settings, sessionGymId(session.value, state.data.settings))))
const gymPickOpen = ref(false)
// Settings for this machine from another gym: use them as they are, or change them for this one
const settingsElsewhere = computed(() => (editingFinished.value || !item.value ? null : machineSettingsElsewhere(item.value.exerciseId)[0] || null))
const msPrefill = ref(null)
function useSettingsElsewhere () {
  setMachineSettings(item.value.exerciseId, settingsElsewhere.value.rows)
  toast(t('Machine settings saved'))
}
function changeSettingsElsewhere () {
  msPrefill.value = settingsElsewhere.value.rows
  msOpen.value = true
}
// A machine you used to log by pin, now logged in kg: offer to convert the old sets
const oldPins = computed(() => isStackMachine(ex.value) && unit.value !== 'pin' &&
  historyHere(item.value.exerciseId, session.value.id).some(h => h.sets.some(s => s.unit === 'pin')))

const targetLine = computed(() => {
  const p = session.value?.plan
  if (!p || isTimed.value) return ''
  if (p.deload) return t('Deload: easy sets, 3+ reps left')
  if (p.rir == null) return ''
  return p.rir === 0 ? t('Target: take sets close to failure') : tn(p.rir, 'Target: leave {n} rep in the tank', 'Target: leave {n} reps in the tank')
})

const rirOptions = [0, 1, 2, 3, 4].map(n => ({ label: n === 4 ? '4+' : String(n), value: n }))
const typeOptions = computed(() => [
  { label: t('Warm-up'), value: 'warmup' }, { label: t('Drop set'), value: 'drop' }, { label: t('To failure'), value: 'failure' }, { label: t('Max reps'), value: 'amrap' }
])
const editTypeOptions = computed(() => [
  { label: t('Normal'), value: null }, { label: t('Warm-up'), value: 'warmup' }, { label: t('Drop'), value: 'drop' },
  { label: t('Failure'), value: 'failure' }, { label: t('Max reps'), value: 'amrap' }
])

function repsText (s) {
  if (s.repsL != null && s.repsR != null && s.repsL !== s.repsR) return `${s.repsL}/${s.repsR}`
  return String(s.reps)
}
function setText (s) {
  if (s.cardio) return cardioText(s, profile.value.unit)
  if (s.seconds) return (s.load ? t('{load} for {s}', { load: s.load, s: fmtSecs(s.seconds) }) : fmtSecs(s.seconds)) + levelText(s)
  if (s.levelKind === 'band') return `× ${repsText(s)}${levelText(s)}`
  const load = s.unit === 'pin' ? `P${s.load}` : (s.load ? String(s.load) : t('BW'))
  return `${load} × ${repsText(s)}`
}
function setBadge (s) {
  if (s.type === 'warmup' || s.type === 'drop') return t('set|' + SET_TYPES[s.type].short)
  return planLogged(current.value).findIndex(x => x.id === s.id) + 1
}
function setName (s) {
  if (s.type === 'warmup') return t('Warm-up set')
  if (s.type === 'drop') return t('Drop set')
  return t('Set {n}', { n: planLogged(current.value).findIndex(x => x.id === s.id) + 1 })
}

// ── Suggestions (frozen per slot so they don't shift mid-workout) ──
const suggCache = reactive({})
const sugg = computed(() => {
  if (isClimbEx.value) return { text: '', kind: 'same' }
  const key = `${current.value}:${item.value?.exerciseId}`
  if (!suggCache[key] && item.value) suggCache[key] = suggestionFor(item.value, session.value.id)
  return suggCache[key] || { text: '', kind: 'same' }
})
const suggIcon = computed(() => ({ up: 'up', down: 'down', deload: 'deload', start: 'start' }[sugg.value.kind] || 'same'))

// The suggestion as a "Use" button, when it differs from what's filled in (before the first set)
const suggDiffers = computed(() => {
  const s = sugg.value
  if (!s.prev || editingFinished.value || planLogged(current.value).length) return false
  const d = draft.value
  return (s.load != null && s.load !== d.load) || (s.reps != null && !isTimed.value && s.reps !== d.reps) || (s.level != null && s.level !== d.level)
})
const suggWhat = computed(() => {
  const s = sugg.value
  if (s.level != null && isBand.value) return t('band {n}', { n: s.level })
  if (s.load == null) return ''
  return unit.value === 'pin' ? `P${s.load}` : fmtLoad(s.load, unit.value)
})
function useSugg () {
  const s = sugg.value
  const d = draft.value
  if (s.load != null) d.load = s.load
  if (s.reps != null && !isTimed.value) d.reps = s.reps
  if (s.seconds != null && isTimed.value) d.seconds = s.seconds
  if (s.level != null) d.level = s.level
  tap()
}

// ── Weight for the next set, from how the last one went ──
const adjust = reactive({})
const adjustNow = computed(() => {
  const a = adjust[`${current.value}:${item.value?.exerciseId}`]
  return a && a.set === planLogged(current.value).length + 1 ? a : null
})
const adjustDiffers = computed(() => !!adjustNow.value && (adjustNow.value.load !== draft.value.load || adjustNow.value.reps !== draft.value.reps))
function useAdjust () {
  const a = adjustNow.value
  if (!a) return
  draft.value.load = a.load
  draft.value.reps = a.reps
  tap()
}
const adjustText = computed(() => {
  const a = adjustNow.value
  if (!a) return ''
  const next = `${fmtLoad(a.load, unit.value)} × ${a.reps}`
  const n = a.set - 1
  switch (a.why) {
    case 'easy': return tn(a.rir, 'Set {s} had {n} rep left (aim: {target}). Go up to {next}.', 'Set {s} had {n} reps left (aim: {target}). Go up to {next}.', { s: n, target: a.target, next })
    case 'hard': return a.rir === 0
      ? t('Set {s} went to failure (aim: {target} left). Drop to {next}.', { s: n, target: a.target, next })
      : tn(a.rir, 'Set {s} had only {n} rep left (aim: {target}). Drop to {next}.', 'Set {s} had only {n} reps left (aim: {target}). Drop to {next}.', { s: n, target: a.target, next })
    case 'under': return t('Set {s}: {did} reps, under the {lo}–{hi} range. Drop to {next}.', { s: n, did: a.did, lo: a.range[0], hi: a.range[1], next })
    case 'over': return t('Set {s}: {did} reps, over the {lo}–{hi} range. Go up to {next}.', { s: n, did: a.did, lo: a.range[0], hi: a.range[1], next })
  }
  return ''
})

// Same set number last time you did this exercise
const lastSameSet = computed(() => {
  if (editingFinished.value || !item.value) return ''
  const prev = historyHere(item.value.exerciseId, session.value.id)[0]
  const s = prev?.sets.filter(fillsPlannedSet)[planLogged(current.value).length]
  if (!s) return ''
  return setText(s) + (s.rir != null ? t(', {n} left', { n: s.rir }) : '')
})

// ── Draft values per exercise slot ─────────────────────────
const drafts = reactive({})
const draft = computed(() => {
  const key = `${current.value}:${item.value?.exerciseId}`
  if (!drafts[key]) {
    const done = planLogged(current.value)
    const last = done[done.length - 1]
    const s = sugg.value
    // 0.17: what you did last time when the app would change it (its suggestion has a Use button)
    const keep = s.prev
    drafts[key] = {
      // Nothing to go on: a bar lift starts at the bar
      load: last ? last.load : (keep ? keep.load : (s.load ?? (isBodyweight.value || isBand.value ? 0 : barFloor.value))),
      reps: last ? last.reps : (keep?.reps ?? s.reps ?? null),
      repsL: last?.repsL ?? null,
      repsR: last?.repsR ?? null,
      seconds: last ? last.seconds : (keep?.seconds ?? s.seconds ?? item.value?.durationSec?.[0] ?? null),
      rir: null,
      type: null,
      // Cardio: speed (km/h) and incline from your last bout, or a sensible start
      ...(isCardio.value ? cardioDraft(last) : {}),
      // Bikes, rowers: the level (or damper) you used last time
      level: resistance.value ? (last?.level ?? keep?.level ?? s.level ?? lastLevel(last)) : null
    }
  }
  return drafts[key]
})
// Bikes and other minute-long timed sets: entered in minutes, kept in seconds
const timedInMin = computed(() => ex.value?.timeUnit === 'min')
const minutesOf = (obj) => computed({
  get: () => (obj().seconds == null ? null : Math.round((obj().seconds / 60) * 100) / 100),
  set: (v) => { obj().seconds = v == null ? null : Math.round(v * 60) }
})
const draftMinutes = minutesOf(() => draft.value)
const editMinutes = minutesOf(() => editDraft)
function cardioDraft (last) {
  let prev = last?.cardio ? last : null
  if (!prev) for (const h of historyFor(item.value.exerciseId, session.value.id)) { prev = h.sets.find(x => x.cardio); if (prev) break }
  const start = cardioStart(ex.value)
  return { speed: prev?.cardio.speed ?? start.speed, incline: prev?.cardio.incline ?? start.incline }
}
// Cardio machines with a difficulty level or damper ("resistance" in the exercise data: bikes 1–40, rowers 1–10)
const resistance = computed(() => {
  const r = ex.value?.resistance
  return r ? { kind: r.kind || 'level', min: r.min ?? 1, max: r.max ?? (r.kind === 'band' ? 5 : 40) } : null
})
const levelLabel = computed(() => (resistance.value?.kind === 'damper' ? t('Damper') : resistance.value?.kind === 'band' ? t('Band (1 = lightest)') : t('Level')))
function lastLevel (last) {
  if (last?.level != null) return last.level
  for (const h of historyFor(item.value.exerciseId, session.value.id)) {
    const s = h.sets.find(x => x.level != null)
    if (s) return s.level
  }
  return null
}
const split = computed(() => !!ex.value?.perSide && draft.value.repsL != null)
function toggleSplit () {
  const d = draft.value
  if (split.value) { d.reps = Math.min(d.repsL ?? 0, d.repsR ?? 0) || d.reps; d.repsL = null; d.repsR = null }
  else { d.repsL = d.reps; d.repsR = d.reps }
}

// Barbell and EZ bar lifts: how they're loaded (null for dumbbells, machines…)
const barSetup = computed(() => (ex.value?.logType === 'weight' && unit.value !== 'pin' ? barSetupFor(ex.value, profile.value) : null))
// The + and − buttons don't go below the bar (typing still can)
const barFloor = computed(() => (barSetup.value?.bar > 0 ? barSetup.value.bar : null))
// Plate breakdown for the weight you're about to lift
const plateLine = computed(() => {
  const b = barSetup.value
  if (!b || draft.value.load == null) return ''
  const bar = b.bar
  if (draft.value.load < bar) return t('Lighter than the {w} bar', { w: `${bar} ${unit.value}` })
  // The working weight after a warm-up: the same plates the warm-up built up to
  const plan = warmPlan.value
  const r = plan && Math.abs(plan.final.load - draft.value.load) < 0.001
    ? { perSide: plan.final.perSide, remainder: 0, achieved: plan.final.load }
    : platesPerSide(draft.value.load, bar, platesFor(profile.value))
  if (!r.perSide.length) return t('Just the bar')
  const extra = Math.abs(r.remainder) > 0.001 ? t(' (closest: {w})', { w: fmtLoad(r.achieved, unit.value) }) : ''
  return (b.ez ? t('Each side: {plates}, plus the bar', { plates: plateText(r.perSide) }) : t('Each side: {plates}', { plates: plateText(r.perSide) })) + extra
})

// ── Warm-ups ───────────────────────────────────────────────
// Exercises you've already logged sets of in this workout, and whether they had weight on them
const doneBefore = computed(() => {
  const out = new Map()
  for (const s of session.value?.sets || []) {
    if (s.itemIndex === current.value || !isWorkSet(s) || (!s.reps && !s.seconds)) continue
    const e = exercisesById.value[s.exerciseId]
    if (!e) continue
    const weighted = (e.logType === 'weight' || e.logType === 'bodyweight') && s.load > 0
    const prev = out.get(s.exerciseId)
    out.set(s.exerciseId, { exercise: e, weighted: weighted || !!prev?.weighted })
  }
  return [...out.values()]
})
const warmKey = computed(() => `${current.value}:${item.value?.exerciseId}`)
const canWarm = computed(() => !editingFinished.value && ex.value?.logType === 'weight')
// What to show: your choice from ⋯ first, then the routine's, then the muscle rule
const warmKind = computed(() => {
  if (!canWarm.value || !item.value) return null
  const pick = session.value.warmupPick?.[warmKey.value]
  const sized = () => warmupKind({ exercise: ex.value, item: item.value, before: doneBefore.value }) || warmupSize(ex.value, item.value) || 'light'
  if (pick === false) return null
  if (pick === true) return sized()
  if (item.value.warmup === false) return null
  if (item.value.warmup === true) return sized()
  return warmupKind({ exercise: ex.value, item: item.value, before: doneBefore.value })
})
const warmBase = computed(() => planLogged(current.value)[0]?.load ?? draft.value.load)
// Bar lifts: warm up with the plates of the working weight (see plateWarmups)
const warmPlan = computed(() => {
  const kind = warmKind.value
  const b = barSetup.value
  if (!kind || !b || !warmBase.value) return null
  return plateWarmups(warmBase.value, b.bar, platesFor(profile.value), kind, { stepRef: warmStepFor(unit.value), hasBar: b.hasBar })
})
const warmups = computed(() => {
  const kind = warmKind.value
  if (!kind) return []
  if (warmPlan.value) {
    return warmPlan.value.sets.map(w => {
      const change = plateChangeText(w)
      return {
        ...w,
        // The EZ bar's own weight isn't counted, so its bar-only warm-up is "0 kg": say what it is
        text: barSetup.value.ez && !w.load ? t('Bar only') : '',
        change,
        // What to do for this step: the plates to put on (or "Empty bar" for the first one)
        todo: change || (!w.perSide.length ? t('Empty bar') : '')
      }
    })
  }
  // Pin-stack machines have no real weight: describe it
  if (unit.value === 'pin') {
    const lighter = t('A few pins lighter')
    const half = t('About half the pins')
    return ({ full: [[half, 8], [lighter, 5]], light: [[half, 6], [lighter, 4]], feeler: [[lighter, 6]] }[kind] || [])
      .map(([text, reps]) => ({ load: null, text, reps, label: '' }))
  }
  const w = warmBase.value
  if (!w) return []
  return warmupSets(w, inc.value, 0, null, kind)
})
// After the last warm-up: what goes on for the working sets
const warmFinal = computed(() => {
  const f = warmPlan.value?.final
  if (!f) return null
  return { load: f.load, change: plateChangeText(f) }
})
const showWarmup = computed(() => !!warmKind.value && warmups.value.length > 0)
function toggleWarmup () {
  exMenuOpen.value = false
  const s = session.value
  const on = !showWarmup.value
  s.warmupPick = { ...(s.warmupPick || {}), [warmKey.value]: on }
  if (on && !warmups.value.length) {
    delete s.warmupPick[warmKey.value]
    toast(warmBase.value ? t("That's light enough to go straight to your working sets.") : t('Enter the weight you\'re working up to first.'))
    return
  }
  warmOpen.value = on
  persist()
}
const warmOpen = ref(true)
const warmDone = (k) => !!session.value.warmups?.[warmKey.value]?.includes(k)
const warmDoneCount = computed(() => warmups.value.filter((_, k) => warmDone(k)).length)
function toggleWarm (k) {
  const s = session.value
  s.warmups = s.warmups || {}
  const list = s.warmups[warmKey.value] || []
  s.warmups[warmKey.value] = list.includes(k) ? list.filter(x => x !== k) : [...list, k]
  persist(); tap()
  if (warmDoneCount.value === warmups.value.length) setTimeout(() => { warmOpen.value = false }, 400)
}
watch(current, () => { warmOpen.value = planLogged(current.value).length === 0 })

// ── Logging ────────────────────────────────────────────────
// Weighted exercises need a real weight (a 0 here would be saved as a bodyweight set and skew the history)
const needsWeight = computed(() => showLoad.value && !bwOk.value && !isTimed.value && !(draft.value.load > 0))
const canLog = computed(() => {
  if (isTimed.value) return draft.value.seconds > 0
  const loadOk = !showLoad.value || bwOk.value || draft.value.load > 0
  const repsOk = split.value ? (draft.value.repsL > 0 || draft.value.repsR > 0) : draft.value.reps > 0
  return loadOk && repsOk
})
const logLabel = computed(() => {
  if (needsWeight.value) return unit.value === 'pin' ? t('Set the pin first') : t('Set the weight first')
  if (draft.value.type === 'drop') return t('Log drop set')
  const n = planLogged(current.value).length + 1
  if (n > rowCount(current.value)) return t('Log an extra set')
  if (group.value) return t('Log {x}, round {n}', { x: letters[group.value.indices.indexOf(current.value)], n })
  return t('Log set {n}', { n })
})

function logNow () {
  if (!canLog.value) return
  const i = current.value
  const it = item.value
  const d = draft.value
  const sideReps = split.value ? { repsL: d.repsL ?? 0, repsR: d.repsR ?? 0 } : {}
  const row = logSet(session.value.id, {
    exerciseId: it.exerciseId,
    itemIndex: i,
    setIndex: planLogged(i).length,
    load: showLoad.value ? (d.load ?? (bwOk.value ? 0 : null)) : (isBand.value ? 0 : null),
    unit: unit.value,
    reps: isTimed.value ? null : (split.value ? Math.min(d.repsL ?? 0, d.repsR ?? 0) : d.reps),
    ...sideReps,
    seconds: isTimed.value ? d.seconds : null,
    ...(isCardio.value ? { cardio: cardioOf(d) } : {}),
    ...(resistance.value && d.level != null ? { level: d.level, ...(isBand.value ? { levelKind: 'band' } : {}) } : {}),
    rir: isTimed.value ? null : d.rir,
    ...(d.type ? { type: d.type } : {})
  })
  const wasDrop = d.type === 'drop'
  const wasWarm = d.type === 'warmup'
  const slot = `${i}:${it.exerciseId}`
  // The next set of this exercise: suggest a weight from how this one went (not after drop, failure or max-rep sets)
  if (!editingFinished.value && !d.type && planLogged(i).length < rowCount(i)) {
    const adj = nextSetAdjust({
      load: row.load, reps: row.reps, rir: row.rir, repRange: it.repRange,
      targetRir: session.value.plan?.deload ? 3 : (session.value.plan?.rir ?? 2),
      inc: inc.value, unit: unit.value, logType: ex.value?.logType,
      // Barbell lifts: only weights you can load with your plates
      ...(barSetup.value ? { bar: barSetup.value.bar, plates: platesFor(profile.value) } : {})
    })
    if (adj) {
      // 0.17: a suggestion with a Use button; the next set keeps this set's weight until you take it
      adjust[slot] = { ...adj, set: planLogged(i).length + 1, rir: row.rir, did: row.reps, range: it.repRange, target: session.value.plan?.deload ? 3 : (session.value.plan?.rir ?? 2) }
    } else delete adjust[slot]
  } else delete adjust[slot]
  d.rir = null
  d.type = null
  if (wasDrop) {
    const work = planLogged(i)
    if (work.length) d.load = work[work.length - 1].load // back to the working weight
  }
  if (wasWarm) {
    // Back to the working set: your last one today, or the suggestion
    const work = planLogged(i)
    const last = work[work.length - 1]
    const s = sugg.value
    if (last) { d.load = last.load; d.reps = last.reps; d.seconds = last.seconds }
    else { const k = s.prev || s; d.load = k.load ?? d.load; d.reps = k.reps ?? d.reps }
  }
  if (planLogged(i).length === 1) warmOpen.value = false
  const record = prSets.value.has(row.id)
  freshSet.value = row.id
  setTimeout(() => { if (freshSet.value === row.id) freshSet.value = null }, 1200)
  buzz(record ? 220 : 30)
  const undo = { actionLabel: t('Undo'), action: () => { deleteSet(session.value.id, row.id); delete adjust[slot]; stopRest(); go(i) } }
  const logMsg = wasDrop ? t('Drop set of {name} logged', { name: name(it.exerciseId) })
    : wasWarm ? t('Warm-up set of {name} logged', { name: name(it.exerciseId) })
      : t('Set {n} of {name} logged', { n: planLogged(i).length, name: name(it.exerciseId) })
  toast(record ? '🏆 ' + t('New record!') + ' ' + logMsg : logMsg, undo)
  // Drop sets and warm-ups: no rest and no moving on; the planned sets are still to do
  if (editingFinished.value || wasDrop || wasWarm) return

  // Where to next, and what the rest timer should say
  const e = entries.value[entryOf(i)]
  const firstOpenAfter = (from) => {
    const after = items.value.findIndex((_, j) => j > from && !isComplete(j))
    const any = items.value.findIndex((_, j) => !isComplete(j))
    return after >= 0 ? after : (any >= 0 ? any : i)
  }
  let next = i
  let secs = effectiveRest(items.value, i)
  let sameGroup = false
  if (e.indices.length > 1) {
    // Superset: round by round (A1 B1 C1, rest, A2 B2 C2 …); rest only when a round is finished
    const counts = Object.fromEntries(e.indices.map(j => [j, planLogged(j).length]))
    const rows = Object.fromEntries(e.indices.map(j => [j, rowCount(j)]))
    const res = supersetNext(e.indices, i, counts, rows)
    if (!res.done) {
      next = res.next
      sameGroup = true
      secs = res.rest ? groupRest.value : 0
    } else {
      next = firstOpenAfter(e.indices[e.indices.length - 1])
      secs = groupRest.value
    }
  } else if (isComplete(i)) {
    next = firstOpenAfter(i)
  }
  const label = sameGroup
    ? t('{name}, round {n}', { name: name(items.value[next].exerciseId), n: planLogged(next).length + 1 })
    : t('{name}, set {n}', { name: name(items.value[next].exerciseId), n: planLogged(next).length + 1 })
  if (secs && !allDone.value) startRest(secs, allDone.value ? '' : label)
  else stopRest()
  // In a superset, say what comes next so the round order is obvious
  if (e.indices.length > 1) {
    const L = (j) => letters[e.indices.indexOf(j)]
    const doneMsg = t('{x}, round {n} logged.', { x: L(i), n: planLogged(i).length })
    const nextMsg = sameGroup
      ? (secs ? t('Round done. Rest, then {x}, round {n}.', { x: L(next), n: planLogged(next).length + 1 }) : t('Now {x}, round {n}.', { x: L(next), n: planLogged(next).length + 1 }))
      : t('Superset done.')
    toast(doneMsg + ' ' + nextMsg, undo)
  }
  if (next !== i) setTimeout(() => go(next, sameGroup ? 'swap' : 'slide-next'), sameGroup ? 120 : 350)
}

// ── Records set in this workout ─────────────────
const prSets = computed(() => {
  const out = new Set()
  if (!item.value) return out
  const pin = unit.value === 'pin'
  const toUnit = pin ? 'pin' : profile.value.unit // pins and weights are never compared
  const hist = historyHere(item.value.exerciseId, session.value.id).flatMap(h => h.sets).filter(isWorkSet)
  let bestE = pin ? 0 : bestE1RM(hist, toUnit)
  let bestH = heaviest(hist, toUnit)
  if (!bestE && !bestH) return out // first time: that's the baseline, not a record
  for (const s of logged(current.value).filter(isWorkSet)) {
    const e = pin ? 0 : bestE1RM([s], toUnit)
    const h = heaviest([s], toUnit)
    if ((bestE > 0 && e > bestE + 1e-9) || (bestH > 0 && h > bestH + 1e-9)) out.add(s.id)
    bestE = Math.max(bestE, e)
    bestH = Math.max(bestH, h)
  }
  return out
})
const freshSet = ref(null)

// ── Keep the controls clear of the dock (rest timer + log button) ──
const dockEl = ref(null)
const dockH = ref(170)
let dockObs = null
watch(dockEl, (el) => {
  dockObs?.disconnect()
  if (!el || typeof ResizeObserver === 'undefined') return
  dockObs = new ResizeObserver(() => { dockH.value = Math.round(el.getBoundingClientRect().height) })
  dockObs.observe(el)
}, { immediate: true })
onBeforeUnmount(() => dockObs?.disconnect())
/** When the rest timer appears, scroll just enough that weight and reps aren't under it. */
function keepInputsInView () {
  const el = document.querySelector('.wk-main .reps-input') || document.querySelector('.wk-main .inputs')
  if (!el) return
  const limit = window.innerHeight - dockH.value - 12
  const diff = el.getBoundingClientRect().bottom - limit
  if (diff > 0) window.scrollBy({ top: diff, behavior: 'smooth' })
}
watch(() => rest.endsAt, (v, old) => { if (v && !old) setTimeout(keepInputsInView, 260) })

// Rest by hand: the timer button next to Log starts this exercise's rest (the superset's, inside one)
const manualRest = computed(() => {
  if (!item.value) return 0
  if (group.value) return groupRest.value || item.value.restSec || 90
  return effectiveRest(items.value, current.value) || item.value.restSec || 90
})
function startManualRest () {
  tap()
  const n = planLogged(current.value).length + 1
  startRest(manualRest.value, n <= rowCount(current.value) ? t('{name}, set {n}', { name: name(item.value.exerciseId), n }) : '')
}

// ── Edit a logged set ──────────────────────────────────────
const editOpen = ref(false)
const editing = ref(null)
const editDraft = reactive({ load: null, reps: null, repsL: null, repsR: null, seconds: null, rir: null, type: null, speed: null, incline: null, level: null })
const confirmingDelete = ref(false)
function openEdit (s) {
  // A set of the other exercise in a superset: switch to it, so the weight unit and steps match
  if (s.itemIndex != null && s.itemIndex !== current.value) go(s.itemIndex, 'swap')
  confirmingDelete.value = false
  editing.value = s
  Object.assign(editDraft, {
    load: s.load, reps: s.reps, repsL: s.repsL ?? null, repsR: s.repsR ?? null, seconds: s.seconds, rir: s.rir ?? null, type: s.type ?? null,
    speed: s.cardio?.speed ?? null, incline: s.cardio?.incline ?? null, level: s.level ?? null
  })
  editOpen.value = true
}
// Close first, then save: the sheet reacts at once whatever the phone's storage is doing
function saveEdit () {
  const { speed, incline, level, ...patch } = editDraft
  if (level != null) patch.level = level
  if (editing.value.cardio) patch.cardio = cardioOf({ seconds: patch.seconds, speed, incline })
  if (patch.repsL != null && patch.repsR != null) patch.reps = Math.min(patch.repsL, patch.repsR)
  if (!patch.type) { delete patch.type; delete editing.value.type }
  editOpen.value = false
  tap()
  updateSet(session.value.id, editing.value.id, patch)
  toast(t('Set updated'))
}
function removeEditing () {
  const id = editing.value.id
  editOpen.value = false
  confirmingDelete.value = false
  buzz(30)
  deleteSet(session.value.id, id)
  toast(t('Set deleted'))
}

// ── Timed holds ────────────────────────────────────────────
const hold = reactive({ running: false, startedAt: 0, elapsed: 0 })
let holdTimer = null
function toggleHold () {
  if (hold.running) {
    clearInterval(holdTimer)
    hold.running = false
    draft.value.seconds = hold.elapsed
    buzz(60)
  } else {
    hold.running = true
    hold.startedAt = Date.now()
    hold.elapsed = 0
    holdTimer = setInterval(() => { hold.elapsed = Math.floor((Date.now() - hold.startedAt) / 1000) }, 250)
    tap()
  }
}
watch(current, () => { if (hold.running) { clearInterval(holdTimer); hold.running = false } })

// ── Remove an exercise from this workout (tired, no treadmill free…) ──
// Only this session: the routine keeps it. Logged sets stay; Undo in the toast brings it straight back.
const canRemoveExercise = computed(() => !!item.value && !editingFinished.value && !isTogether.value &&
  (logged(current.value).length > 0 || entries.value.length > 1 || (group.value?.indices.length || 0) > 1))
function removeExercise () {
  const i = current.value
  const it = items.value[i]
  if (!it) return
  const hadSets = logged(i).length > 0
  it.skipped = true
  persist()
  exMenuOpen.value = false
  tap()
  // Move on to what's left: the next unfinished exercise, else any, else the nearest one still shown
  const open = items.value.findIndex((_, j) => j > i && !isComplete(j))
  const any = items.value.findIndex((_, j) => !isComplete(j))
  const shown = entries.value.flatMap(e => e.indices)
  const to = open >= 0 ? open : any >= 0 ? any : (hidden(i) ? (shown.filter(j => j < i).pop() ?? shown[0]) : i)
  if (to != null && to !== i) go(to, 'slide-next')
  const msg = hadSets ? t('{name}: remaining sets skipped', { name: name(it.exerciseId) }) : t('{name} removed from this workout', { name: name(it.exerciseId) })
  toast(msg, { actionLabel: t('Undo'), action: () => { delete it.skipped; persist(); nextTick(() => go(i, 'slide-prev')) }, ms: 6000 })
}

// ── Swipe between exercises ────────────────────────────────
let sx = 0; let sy = 0; let st = 0
function swipeStart (e) {
  const t = e.touches[0]; sx = t.clientX; sy = t.clientY; st = Date.now()
}
function swipeEnd (e) {
  const t = e.changedTouches[0]
  const dx = t.clientX - sx; const dy = t.clientY - sy
  if (e.target.closest?.('.inputs, .sets, .seg, .warm, .tags, .ss-card')) return // don't hijack controls
  if (Math.abs(dx) > 70 && Math.abs(dy) < 50 && Date.now() - st < 600) {
    const ei = entryOf(current.value)
    if (dx < 0) goEntry(ei + 1, 'slide-next')
    else goEntry(ei - 1, 'slide-prev')
  }
}

// ── Swap / add ─────────────────────────────────────────────
const swapOpen = ref(false)
const addOpen = ref(false)
const msOpen = ref(false)
// Converted this machine's old pin sets (or changed its plate): start the weight from the new numbers
watch(msOpen, (open) => {
  if (open) return
  msPrefill.value = null
  const key = `${current.value}:${item.value?.exerciseId}`
  if (drafts[key] && drafts[key].load == null && !planLogged(current.value).length) { delete suggCache[key]; delete drafts[key] }
})
const notInGym = computed(() => !!ex.value && !canDoAtGym(ex.value, state.data.settings.equipment))
// Moved gym: machines start from what you did at this one
watch(() => session.value && sessionGymId(session.value, state.data.settings), (now, was) => { if (was && now !== was) resetSuggestions() })
function resetSuggestions () {
  Object.keys(suggCache).forEach(k => delete suggCache[k])
  // Forget drafts for slots you haven't logged yet so they pick up the new suggestion
  Object.keys(drafts).forEach(k => { const i = Number(k.split(':')[0]); if (!logged(i).length) delete drafts[k] })
}
function doSwap (id) {
  const was = name(item.value.exerciseId)
  swapExercise(session.value.id, current.value, id)
  resetSuggestions()
  toast(t('Swapped {a} for {b}', { a: was, b: name(id) }))
}
function doAdd (id) {
  addItemToSession(session.value.id, id)
  go(items.value.length - 1, 'slide-next')
}

// ── Lighter day ────────────────────────────────────────────
function toggleEasy () {
  const on = !session.value.easy
  setEasyDay(session.value.id, on)
  resetSuggestions()
  menuOpen.value = false
  toast(on ? t('Lighter day: weights and sets reduced') : t('Back to the normal plan'))
}

// ── Notes, tips ────────────────────────────────────────────
const noteOpen = ref(false)
const noteText = ref('')
function openNote () { noteText.value = state.data.exerciseNotes[item.value.exerciseId] || ''; noteOpen.value = true }
function saveNote () { setExerciseNote(item.value.exerciseId, noteText.value.trim()); noteOpen.value = false; toast(t('Note saved')) }
const sessionNotes = ref(session.value?.notes || '')
function saveSessionNotes () { if (session.value) { session.value.notes = sessionNotes.value; persist() } }
function dismissTip () { state.data.tips.workout = true; persist() }

// ── Header clock ───────────────────────────────────────────
const now = ref(Date.now())
let clock = null
onMounted(() => {
  clock = setInterval(() => { now.value = Date.now() }, 1000)
  if (!editingFinished.value) keepAwake(true)
  nextTick(() => chips[entryOf(current.value)]?.scrollIntoView({ inline: 'center', block: 'nearest' }))
  // Started from Home's "Train together": open the sheet straight away
  if (route.query.together && inCrew.value && !isTogether.value && !editingFinished.value) {
    togetherOpen.value = true
    router.replace({ query: {} })
  }
})
onBeforeUnmount(() => { clearInterval(clock); clearInterval(holdTimer); keepAwake(false) })
const elapsed = computed(() => {
  if (!session.value) return ''
  const s = Math.max(0, Math.floor((now.value - new Date(session.value.startedAt)) / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`
})
const restPct = computed(() => (rest.total ? 100 - (rest.remaining / rest.total) * 100 : 0))

// ── Leave / finish / discard ───────────────────────────────
const menuOpen = ref(false)
const exMenuOpen = ref(false)
const finishOpen = ref(false)
const discardOpen = ref(false)
const rating = reactive({ effort: null, energy: null })
const effortOptions = computed(() => [1, 2, 3, 4, 5].map(n => ({ label: [t('Easy'), '2', '3', '4', t('effort|Max')][n - 1], value: n })))
const energyOptions = computed(() => [1, 2, 3, 4, 5].map(n => ({ label: [t('Low'), '2', '3', '4', t('High')][n - 1], value: n })))

function leave () {
  saveSessionNotes()
  if (editingFinished.value) {
    markSessionEdited(route.params.id)
    toast(t('Changes saved'))
    // Came from the summary? Step back to it, so Back afterwards doesn't land on the editor again
    if (window.history.state?.back === `/summary/${route.params.id}`) router.back()
    else router.replace(`/summary/${route.params.id}`)
  } else router.push('/')
}
function finish () {
  saveSessionNotes()
  stopRest()
  hideToast()
  finishSession(session.value.id, { ...rating })
  finishOpen.value = false
  router.replace(`/summary/${route.params.id}`)
}
function discard () {
  const wasFinished = editingFinished.value
  stopRest()
  if (wasFinished) deleteSession(session.value.id)
  else discardSession(session.value.id)
  finishOpen.value = false
  discardOpen.value = false
  router.replace(wasFinished ? '/history' : '/')
  toast(wasFinished ? t('Workout deleted') : t('Workout discarded'))
}
// Training together: tell the others what you're about to lift here (and your machine settings), for the plan
// above. Kept last: it runs straight away, and the draft it reads depends on values declared all through this
// file. Only reads the draft when you're actually training together.
watch(() => (tgItem.value == null ? null : [tgItem.value, draft.value?.load, machine.value.length]), (v) => {
  if (!v || !(draft.value?.load > 0) || ex.value?.logType !== 'weight') return
  noteLoad(tgItem.value, draft.value.load, unit.value, machine.value.length ? machine.value : null)
}, { immediate: true })
</script>

<style scoped>
.wk { min-height: 100vh; display: flex; flex-direction: column; }

.wk-head {
  position: sticky; top: 0; z-index: 10;
  display: flex; align-items: center; gap: 4px;
  padding: calc(var(--safe-top) + 6px) 10px 6px 4px;
  background: var(--paper);
}
.gym-at { display: inline-flex; align-items: center; gap: 3px; color: var(--ink-2); font-weight: 600; text-decoration: underline; text-decoration-color: var(--line); text-underline-offset: 3px; }
.others { margin-top: 10px; display: grid; gap: 4px; padding: 10px 12px; border-radius: 12px; background: var(--card-2); }
.other { gap: 8px; }
.from-gym { display: flex; align-items: center; gap: 8px; margin-top: 12px; padding: 10px 12px; border-radius: 12px; background: var(--card-2); }
.wk-title { padding: 0 4px; }
.sep { display: inline-block; width: 4px; height: 4px; border-radius: 50%; background: var(--ink-3); margin: 0 8px; vertical-align: middle; }
.wk-progress { height: 3px; background: var(--line); }
.wk-progress > div { height: 100%; background: var(--plate-bg); transition: width 300ms ease; }

.strip {
  display: flex; gap: 8px; overflow-x: auto; padding: 12px 16px 4px;
  scrollbar-width: none; scroll-snap-type: x proximity;
}
.strip::-webkit-scrollbar { display: none; }
.chip {
  flex: 0 0 auto; scroll-snap-align: center;
  display: inline-flex; align-items: center; gap: 8px;
  height: 40px; padding: 0 12px 0 6px; border-radius: 20px;
  background: var(--card); color: var(--ink-2);
  font-size: 15px; font-weight: 600; max-width: 220px;
}
.chip-n {
  width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center;
  background: var(--card-2); font-size: 15px; font-weight: 700; color: var(--ink-2);
}
.chip-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chip-count { font-size: 14px; color: var(--ink-3); }
.chip.on { background: var(--ink); color: var(--paper); }
.chip.on .chip-n { background: var(--plate-bg); color: var(--plate-fg); }
.chip.on .chip-count { color: var(--paper); opacity: 0.7; }
.chip.complete:not(.on) .chip-n { background: var(--ok-soft); color: var(--ok); }
.chip-check { color: var(--ok); }
.chip.on .chip-check { color: var(--paper); }

.wk-main { flex: 1 1 auto; padding: 8px 16px calc(var(--dock-h, 170px) + 28px); overflow-x: hidden; }
.wk-empty { display: flex; flex-direction: column; gap: 14px; justify-content: center; text-align: left; }

.tip .btn { white-space: nowrap; }
.tip { display: flex; gap: 12px; align-items: center; margin-top: 8px; padding: 12px 12px 12px 16px; border-radius: 14px; background: var(--card); border: 1.5px dashed var(--line); }

.ex-top { align-items: flex-start; margin-top: 8px; gap: 8px; }
.ex-top h1 { margin-top: 4px; cursor: pointer; }
.name-tail { white-space: nowrap; }
.name-go { display: inline-block; vertical-align: -3px; margin-left: 2px; color: var(--ink-3); }
/* Long names: two lines at most, a little smaller, so weight and reps stay high on the screen */
.ex-name { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.ex-name.long { font-size: 25px; }
.ex-top h1.in-ss { font-size: 24px; }
.thumb { flex: 0 0 auto; width: 64px; height: 48px; margin-top: 4px; border-radius: 10px; overflow: hidden; background: var(--card-2); }
.thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ex-acts { display: flex; flex: 0 0 auto; margin-right: -8px; }
.ex-acts .icon-btn { width: 40px; }
.full-link { margin-top: 18px; }

/* Superset: one card that shows both exercises and the rounds */
.ss-rounds { display: flex; justify-content: flex-end; gap: 8px; margin-top: 10px; }
.ex-sets { margin-top: 12px; }
.cnt-row { gap: 6px; }
.cnt-btn { background: var(--card-2); width: 40px; height: 40px; }
.cnt-btn:disabled { opacity: 0.35; }
.danger-row { color: var(--err); }
.ss-card { margin-top: 10px; padding: 12px; border-radius: 16px; background: var(--card); border: 2px solid var(--plate-bg); }
.ss-head { display: flex; gap: 8px; align-items: flex-start; color: var(--ink-2); padding: 0 4px; }
.ss-head b { color: var(--ink); }
.ss-tabs { display: flex; gap: 6px; margin-top: 10px; }
.ss-tab {
  flex: 1 1 0; min-width: 0; display: flex; align-items: center; gap: 8px;
  min-height: 48px; padding: 0 10px 0 6px; border-radius: 12px;
  background: var(--card-2); color: var(--ink-2); font-weight: 600; font-size: 15px; text-align: left;
}
.ss-tab.on { background: var(--ink); color: var(--paper); }
.ss-tab.done:not(.on) { color: var(--ok); }
.ss-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ss-letter {
  flex: 0 0 auto; width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center;
  font-family: var(--font-num); font-weight: 700; font-size: 17px;
  background: var(--card); color: var(--ink);
}
.ss-tab.on .ss-letter { background: var(--plate-bg); color: var(--plate-fg); }
.ss-letter.sm { width: 24px; height: 24px; font-size: 14px; background: var(--card-2); align-self: center; }
.ss-grid { display: grid; gap: 6px; margin-top: 12px; align-items: center; }
.ss-rh { font-family: var(--font); font-size: 12px; font-weight: 600; color: var(--ink-3); text-align: center; }
.ss-cell {
  min-height: 38px; border-radius: 10px; font-size: 16px; font-weight: 600;
  border: 1.5px dashed var(--line); color: var(--ink-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 4px;
}
.ss-cell.done { border: 1.5px solid transparent; background: var(--ok-soft); color: var(--ink); }
.ss-cell.now { border: 1.5px solid var(--ink); color: var(--ink); font-family: var(--font); font-size: 13px; }
.ss-cell.off { visibility: hidden; }
.chip-link { margin-left: -4px; }
.chip.ss { max-width: 280px; }
.ex-meta { display: flex; flex-wrap: wrap; gap: 4px 14px; margin-top: 4px; }
.tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
.pill.ms b { color: var(--ink); }

.superset { display: flex; gap: 8px; align-items: flex-start; margin-top: 12px; color: var(--ink-2); }
.hint {
  display: flex; gap: 10px; align-items: flex-start;
  margin-top: 14px; padding: 12px 14px; border-radius: 14px;
  background: var(--card); font-size: 15px; line-height: 1.4;
}
.hint .icon { margin-top: 1px; color: var(--ink-2); }
.hint.k-up .icon { color: var(--ok); }
.hint.k-down .icon, .hint.k-deload .icon { color: var(--warn); }
.notif-warn {
  position: fixed; left: 12px; right: 12px; z-index: 30; top: calc(var(--safe-top) + 64px);
  display: flex; align-items: center; gap: 8px; padding: 10px 8px 10px 14px; border-radius: 14px;
  background: var(--warn-soft); color: var(--ink); box-shadow: var(--shadow-float);
  max-width: 616px; margin: 0 auto;
}
.notif-warn .icon-btn.sm { width: 36px; height: 36px; }
.hint.adj.k-up { background: var(--ok-soft); }
.hint { flex-wrap: wrap; }
.hint .grow { flex: 1 1 60%; min-width: 0; }
.use-btn { flex: 0 0 auto; margin-left: auto; align-self: center; white-space: nowrap; }
.hint.adj.k-down { background: var(--warn-soft); }
.mini-note { display: flex; gap: 6px; align-items: flex-start; margin: 10px 2px 0; }

.warm { margin-top: 14px; overflow: hidden; }
.warm-head { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 48px; padding: 0 16px; text-align: left; }
.warm-head b { margin-right: 8px; }
.warm-list { padding: 0 8px 8px; }
.warm-foot { margin: 6px 8px 2px; }
.warm-row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 42px; padding: 0 8px; border-radius: 10px; text-align: left; }
.warm-row:active { background: var(--press); }
.tick { width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; border: 2px solid var(--line); color: #fff; flex: 0 0 auto; }
.warm-row.on .tick { background: var(--ok); border-color: var(--ok); }
.warm-row.on .wv { color: var(--ink-3); text-decoration: line-through; }
.wv { font-size: 18px; font-weight: 600; }
.wdo { font-size: 15px; font-weight: 600; color: var(--ink); white-space: nowrap; }
.wdo.quiet { font-weight: 500; color: var(--ink-3); }
.warm-row.on .wdo { color: var(--ink-3); font-weight: 500; }
.warm-row { min-height: 46px; }
.warm-row.final { cursor: default; }
.warm-row.final:active { background: none; }
.warm-row.final .tick { border-style: dashed; color: var(--ink-3); }

.sets { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
.set {
  display: inline-flex; align-items: center; gap: 8px;
  height: 44px; padding: 0 14px 0 6px; border-radius: 22px;
  background: transparent; border: 1.5px dashed var(--line);
  font-size: 16px; font-weight: 600;
}
.set-n {
  width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center;
  font-family: var(--font-num); font-size: 16px; font-weight: 700; color: var(--ink-3);
}
.set-v { font-size: 19px; }
.set.done { background: var(--ok-soft); border: 1.5px solid transparent; color: var(--ink); }
.set.done .set-n { background: var(--ok); color: #fff; }
.set.done.extra { background: var(--card-2); }
.set.done.extra .set-n { background: var(--ink-2); }
.set.next { border-style: solid; border-color: var(--ink-3); }
/* A record: gold */
.set.done.pr { background: var(--warn-soft); box-shadow: inset 0 0 0 1.5px var(--warn); }
.set.done.pr .set-n { background: var(--warn); color: #fff; }
/* Just logged: the chip fills in; a record also glows once */
.set.fresh { animation: setIn 420ms cubic-bezier(.2,.8,.3,1.2); }
.set.fresh.pr { animation: setIn 420ms cubic-bezier(.2,.8,.3,1.2), prGlow 1100ms ease-out; }
@keyframes setIn { from { transform: scale(0.82); opacity: 0.3; } to { transform: scale(1); opacity: 1; } }
@keyframes prGlow { 0% { box-shadow: inset 0 0 0 1.5px var(--warn), 0 0 0 0 rgba(242, 179, 61, 0.7); } 100% { box-shadow: inset 0 0 0 1.5px var(--warn), 0 0 0 14px rgba(242, 179, 61, 0); } }
@media (prefers-reduced-motion: reduce) { .set.fresh, .set.fresh.pr { animation: none; } }
.set.next .set-n { color: var(--ink); }
.set.add { padding: 0; width: 44px; justify-content: center; color: var(--ink-2); }
.set.done:active, .set.add:active { transform: scale(0.96); }
.last-line { margin: 10px 2px 0; }

.inputs { display: flex; flex-direction: column; gap: 18px; margin-top: 22px; }
.plate-line { text-align: center; margin-top: 6px; }
.pins-note { display: flex; align-items: center; gap: 6px; margin: 6px auto 0; text-align: left; }
.split { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.link-btn { align-self: center; margin-top: -8px; padding: 6px 10px; color: var(--ink-2); text-decoration: underline; text-underline-offset: 3px; }
.rir-label { text-align: left; }
.types { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: -4px; }
.types .t-tiny { margin-right: 4px; }
.type-chip { min-height: 36px; padding: 0 12px; border-radius: 18px; font-size: 14px; font-weight: 600; color: var(--ink-2); border: 1.5px solid var(--line); }
.type-chip.on { background: var(--ink); border-color: var(--ink); color: var(--paper); }
.notes-row { padding: 10px 12px; }
.check-label { margin-top: 18px; }

/* Dock: rest timer + log button, always under the thumb */
.dock {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 20;
  padding: 10px 16px calc(var(--safe-bottom) + 12px);
  background: linear-gradient(to top, var(--paper) 78%, rgba(0,0,0,0));
  max-width: 640px; margin: 0 auto;
}
.log { box-shadow: var(--shadow-float); min-width: 0; }
.confirm-q { margin-top: 14px; font-weight: 600; }
.log-row { gap: 10px; flex-wrap: nowrap; }
.rest-now { flex: 0 0 auto; padding: 0 16px; gap: 6px; background: var(--card); color: var(--ink); box-shadow: var(--shadow-float); }
.rest-now .t-num { font-size: 20px; font-weight: 700; }
.rest {
  margin-bottom: 10px; padding: 0 12px 12px; border-radius: 16px; overflow: hidden;
  background: var(--ink); color: var(--paper);
  box-shadow: var(--shadow-float);
}
.rest.done { background: var(--ok); color: #fff; }
.rest-bar { height: 4px; margin: 0 -12px 10px; background: rgba(255,255,255,0.15); }
.rest-bar > div { height: 100%; background: var(--plate-bg); transition: width 250ms linear; }
.rest.done .rest-bar > div { background: #fff; }
.rest-time { font-size: 40px; font-weight: 700; line-height: 1; }
.rest-next { opacity: 0.75; margin-top: 2px; }
.rest-btn { background: rgba(255,255,255,0.12); color: inherit; padding: 0 12px; min-height: 42px; }
.rest-btn.strong { background: rgba(255,255,255,0.22); }
:root[data-theme="dark"] .rest:not(.done) .rest-btn { background: rgba(21,32,46,0.10); }
:root[data-theme="dark"] .rest:not(.done) .rest-btn.strong { background: rgba(21,32,46,0.18); }

/* Slide between exercises */
.swap-enter-active, .swap-leave-active { transition: opacity 110ms ease; }
.swap-enter-from, .swap-leave-to { opacity: 0; }
.slide-next-enter-active, .slide-next-leave-active,
.slide-prev-enter-active, .slide-prev-leave-active { transition: transform 180ms ease, opacity 180ms ease; }
.slide-next-enter-from, .slide-prev-leave-to { transform: translateX(28px); opacity: 0; }
.slide-next-leave-to, .slide-prev-enter-from { transform: translateX(-28px); opacity: 0; }

/* Short phones: tighter rest panel and spacing so the controls stay visible while resting */
@media (max-height: 720px) {
  .ex-top { margin-top: 2px; }
  .hint { margin-top: 10px; padding: 10px 12px; }
  .sets { margin-top: 12px; }
  .inputs { gap: 12px; margin-top: 14px; }
  .rest { padding: 0 10px 8px; margin-bottom: 8px; }
  .rest-bar { margin-bottom: 8px; }
  .rest-time { font-size: 30px; }
  .rest-next { display: none; }
  .rest-btn { min-height: 38px; padding: 0 10px; }
  .log { min-height: 52px; }
}
</style>
