<script setup lang="ts">
/**
 * TrainingCard.vue — One training of a plan week and its completion.
 * A run shows its target and, once done, the Garmin activity and RPE that completed it. "Done…"
 * opens a form, as wide as the row of cards, listing the week's unlinked running activities as
 * choices and an RPE slider (1–10, unset until moved). Yoga is one button: a tap anywhere on the
 * card ticks or unticks it. Cross-training and leg day are shown by `GymTraining.vue`.
 * A done training gets a tinted card and a round seal (済 in the ukiyo-e theme, ✓ in the standard
 * one), stamped with a short animation when it becomes done while the card is shown.
 * Server refusals (for example a run too short) are shown as returned, under the card and in a
 * toast; every saved change shows a toast too (`services/feedbackService.ts`).
 * Does not own: reloading the plan; it emits `changed` after every successful change.
 */
import { computed, ref, watch } from 'vue';
import type { ActivitySummary } from '@/services/athleteService';
import {
  completeTraining,
  fetchCandidates,
  PlanApiError,
  uncompleteTraining,
  type PlanTraining,
} from '@/services/planService';
import { notify } from '@/services/feedbackService';
import { formatDateTime, formatDuration } from '@/utils/athleteFormat';
import { trainingLabel } from '@/utils/planProgress';
import GymTraining from './GymTraining.vue';
import RpeSlider from './RpeSlider.vue';
import RunPicker from './RunPicker.vue';

const props = defineProps<{
  training: PlanTraining
}>();

const emit = defineEmits<{
  (event: 'changed'): void
}>();

/** The trainings done at the gym, shown by `GymTraining`. */
const GYM_TYPES = new Set(['CROSS_TRAINING', 'LEG_DAY']);

const formOpen = ref(false);
const candidates = ref<ActivitySummary[]>([]);
const candidatesLoaded = ref(false);
const selectedActivity = ref('');
const rpe = ref<number | null>(null);
const busy = ref(false);
const error = ref('');
const stamped = ref(false);

const done = computed(() => props.training.completion !== null);
const label = computed(() => trainingLabel(props.training.type));
const gym = computed(() => GYM_TYPES.has(props.training.type));

// The seal is stamped when the training becomes done, not when a done card first appears.
watch(done, (isDone, wasDone) => {
  stamped.value = isDone && !wasDone;
});

const target = computed(() => {
  const parts: string[] = [];
  if (props.training.target_distance_km) parts.push(`${props.training.target_distance_km} km`);
  if (props.training.target_duration_sec) parts.push(`${Math.round(props.training.target_duration_sec / 60)} min`);
  const segment = props.training.segments[0];
  if (segment && segment.rpe_min !== null && segment.rpe_max !== null) parts.push(`RPE ${segment.rpe_min}–${segment.rpe_max}`);
  return parts.join(' · ');
});

/**
 * Runs a request, keeping the error text the server gave.
 *
 * @param action - The request
 * @param saved - Toast shown when it succeeds; none when omitted. A failure always shows a toast.
 * @returns True when it succeeded
 */
async function run(action: () => Promise<unknown>, saved?: string): Promise<boolean> {
  busy.value = true;
  error.value = '';
  try {
    await action();
    if (saved) void notify(saved);
    return true;
  } catch (caught) {
    error.value = caught instanceof PlanApiError ? caught.detail : 'The request failed.';
    void notify(error.value, 'error');
    return false;
  } finally {
    busy.value = false;
  }
}

/** Opens the completion form of a run and loads its candidates. */
async function openForm(): Promise<void> {
  formOpen.value = true;
  candidatesLoaded.value = false;
  selectedActivity.value = '';
  rpe.value = null;
  await run(async () => {
    candidates.value = await fetchCandidates(props.training.id);
  });
  candidatesLoaded.value = true;
}

/** Sends the run's completion. */
async function submitRun(): Promise<void> {
  if (!selectedActivity.value || rpe.value === null) return;
  const ok = await run(
    () => completeTraining(props.training.id, { activity_id: selectedActivity.value, rpe: rpe.value! }),
    `${label.value} done.`,
  );
  if (ok) {
    formOpen.value = false;
    emit('changed');
  }
}

/** Ticks or unticks a tick item. */
async function toggleTick(): Promise<void> {
  const wasDone = done.value;
  const ok = await run(
    () => (wasDone ? uncompleteTraining(props.training.id) : completeTraining(props.training.id)),
    wasDone ? `${label.value} unticked.` : `${label.value} ticked.`,
  );
  if (ok) emit('changed');
}

/** Removes a run's completion. */
async function undo(): Promise<void> {
  if (await run(() => uncompleteTraining(props.training.id), `${label.value} marked not done.`)) emit('changed');
}
</script>

<template>
  <article
    class="training-card"
    :class="{ done, open: formOpen, tick: training.is_tick && !gym }"
  >
    <span
      v-if="done"
      class="seal"
      :class="{ stamped }"
      aria-hidden="true"
    >
      <span class="seal-kanji">済</span>
      <span class="seal-check">✓</span>
    </span>

    <GymTraining
      v-if="gym"
      v-model:open="formOpen"
      :training="training"
      @changed="emit('changed')"
    />

    <button
      v-else-if="training.is_tick"
      type="button"
      class="tick-toggle"
      :aria-pressed="done"
      :disabled="busy"
      @click="toggleTick"
    >
      <span
        class="check"
        aria-hidden="true"
      >✓</span>
      <span class="name">{{ trainingLabel(training.type) }}</span>
      <span class="tick-hint">{{ done ? 'Done · tap to undo' : 'Tap when done' }}</span>
    </button>

    <template v-else>
      <header>
        <span class="name">{{ trainingLabel(training.type) }}</span>
        <span
          v-if="target"
          class="target"
        >{{ target }}</span>
      </header>

      <div
        v-if="training.completion"
        class="completion"
      >
        <p v-if="training.completion.activity">
          {{ training.completion.activity.name ?? training.completion.activity.activity_id }}
          <span v-if="training.completion.activity.start_time"> · {{ formatDateTime(training.completion.activity.start_time) }}</span>
        </p>
        <p class="figures">
          <template v-if="training.completion.activity">
            <span v-if="training.completion.activity.distance_km !== null">{{ training.completion.activity.distance_km.toFixed(2) }} km</span>
            <span v-if="training.completion.activity.moving_sec !== null">{{ formatDuration(training.completion.activity.moving_sec) }}</span>
          </template>
          <span v-if="training.completion.rpe !== null">RPE {{ training.completion.rpe }}</span>
        </p>
        <button
          type="button"
          class="link-button"
          :disabled="busy"
          @click="undo"
        >
          Undo
        </button>
      </div>

      <button
        v-else-if="!formOpen"
        type="button"
        class="primary-button"
        @click="openForm"
      >
        Done…
      </button>

      <form
        v-else
        @submit.prevent="submitRun"
      >
        <RunPicker
          v-model="selectedActivity"
          :candidates="candidates"
          :loaded="candidatesLoaded"
        />

        <RpeSlider v-model="rpe" />

        <div class="form-buttons">
          <button
            type="button"
            class="link-button"
            @click="formOpen = false"
          >
            Cancel
          </button>
          <button
            type="submit"
            class="primary-button"
            :disabled="busy || !selectedActivity || rpe === null"
          >
            Save
          </button>
        </div>
      </form>
    </template>

    <p
      v-if="error"
      class="error"
      role="alert"
    >
      {{ error }}
    </p>
  </article>
</template>

<style scoped>
.training-card {
  position: relative;
  padding: 10px 12px;
  border: 1px solid var(--c-border);
  border-radius: 8px;
  transition: background-color 0.2s, border-color 0.2s;
}

.training-card.open {
  grid-column: 1 / -1;
}

.training-card.done {
  border-color: var(--c-accent);
  background: color-mix(in srgb, var(--c-accent) 12%, transparent);
}

header {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-right: 44px;
}

.name {
  font-weight: 700;
  color: var(--c-text);
}

.target {
  color: var(--c-muted);
  font-size: 0.85rem;
}

/* Seal */
.seal {
  position: absolute;
  top: 8px;
  right: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: 2px solid var(--c-seal);
  border-radius: 50%;
  color: var(--c-seal);
  font-weight: 700;
  transform: rotate(-12deg);
  --c-seal: var(--c-accent);
}

.theme-ukiyo .seal {
  --c-seal: #B5442C;
  background: color-mix(in srgb, #B5442C 10%, transparent);
  font-size: 1.1rem;
}

.seal-kanji,
.theme-ukiyo .seal-check {
  display: none;
}

/* The kanji alone is drawn in a Japanese serif (mincho) font, as a carved seal; Latin text never is. */
.theme-ukiyo .seal-kanji {
  display: inline;
  font-family: "Noto Serif CJK JP", "Source Han Serif JP", "Hiragino Mincho ProN", "Yu Mincho", serif;
}

.seal.stamped {
  animation: stamp 0.35s ease-out;
}

@keyframes stamp {
  0% { opacity: 0; transform: scale(2.2) rotate(-12deg); }
  70% { opacity: 1; transform: scale(0.9) rotate(-12deg); }
  100% { transform: scale(1) rotate(-12deg); }
}

@media (prefers-reduced-motion: reduce) {
  .seal.stamped {
    animation: none;
  }
}

/* Tick items */
.training-card.tick {
  padding: 0;
}

.tick-toggle {
  display: grid;
  grid-template-columns: auto 1fr;
  grid-template-rows: auto auto;
  align-items: center;
  column-gap: 12px;
  width: 100%;
  padding: 10px 52px 10px 12px;
  border: none;
  border-radius: 8px;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.tick-toggle:hover {
  background: color-mix(in srgb, var(--c-accent) 6%, transparent);
}

.tick-toggle:focus-visible {
  outline: 2px solid var(--c-accent);
  outline-offset: -2px;
}

.check {
  grid-row: 1 / 3;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border: 2px solid var(--c-border);
  border-radius: 50%;
  color: transparent;
  font-weight: 700;
  transition: background-color 0.15s, border-color 0.15s, color 0.15s;
}

.done .check {
  border-color: var(--c-accent);
  background: var(--c-accent);
  color: var(--c-card-bg);
}

.tick-hint {
  color: var(--c-muted);
  font-size: 0.8rem;
}

/* Completed run */
.completion {
  margin-top: 6px;
}

.completion p {
  margin: 2px 0;
  color: var(--c-text);
  font-size: 0.9rem;
}

.figures {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  font-variant-numeric: tabular-nums;
}

/* Completion form */
form {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 10px;
}

.error {
  margin: 6px 0 0;
  font-size: 0.85rem;
}

@media (max-width: 640px) {
  .tick-toggle {
    min-height: 44px;
  }
}
</style>
