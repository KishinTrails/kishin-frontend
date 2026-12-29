<script setup lang="ts">
/**
 * GymTraining.vue — The content of a cross-training or leg day card. Cross-training has two parts,
 * the run and the upper body, each marked done alone; leg day has one. The run asks for the Garmin
 * activity, or to say that the watch did not record it, and shows the activity's duration only.
 * The part that completes the training asks for the RPE of the whole session. A link starts the
 * workout of the training, continues it or shows it.
 * Does not own: the card and its seal (see `TrainingCard.vue`), or the workout itself.
 */
import { computed, ref } from 'vue';
import type { ActivitySummary } from '@/services/athleteService';
import {
  completeHalf,
  completeTraining,
  fetchCandidates,
  PlanApiError,
  uncompleteHalf,
  uncompleteTraining,
  type HalfName,
  type PlanTraining,
} from '@/services/planService';
import { notify } from '@/services/feedbackService';
import { formatDuration } from '@/utils/athleteFormat';
import { MANUAL_RUN, trainingLabel } from '@/utils/planProgress';
import RpeSlider from './RpeSlider.vue';
import RunPicker from './RunPicker.vue';

/** One line of the card; `half` is null for leg day, which has no halves. */
interface Part {
  half: HalfName | null
  label: string
  done: boolean
  info: string
}

const props = defineProps<{
  training: PlanTraining
}>();

/** Whether the form is open; the card is then as wide as the row. */
const open = defineModel<boolean>('open', { required: true });

const emit = defineEmits<{
  (event: 'changed'): void
}>();

const HALF_LABELS: Record<HalfName, string> = { RUN: 'Run', UPPER_BODY: 'Upper body' };

const formPart = ref<Part | null>(null);
const candidates = ref<ActivitySummary[]>([]);
const candidatesLoaded = ref(false);
const selectedRun = ref('');
const rpe = ref<number | null>(null);
const busy = ref(false);
const error = ref('');

const parts = computed<Part[]>(() => {
  const { completion, halves } = props.training;
  if (!halves.length) return [{ half: null, label: 'Workout', done: completion !== null, info: '' }];
  return halves.map((half) => ({
    half: half.half,
    label: HALF_LABELS[half.half],
    done: half.completed_at !== null,
    info: half.activity?.moving_sec ? formatDuration(half.activity.moving_sec) : '',
  }));
});

/** Whether the strength part is done: leg day, or the upper body of a cross-training. */
const strengthDone = computed(() => parts.value.find((part) => part.half !== 'RUN')?.done ?? false);

const workoutLink = computed(() => {
  const { workout, id } = props.training;
  if (workout && !workout.finished) return { to: '/workout', label: 'Continue the workout' };
  if (workout && strengthDone.value) return { to: `/workout/history/${workout.id}`, label: 'See the workout' };
  return strengthDone.value ? null : { to: `/workout?training=${id}`, label: 'Start the workout' };
});

/**
 * Whether marking a part done completes the training, which then asks for the RPE.
 *
 * @param part - The part
 * @returns True when no other part is left
 */
const completes = (part: Part): boolean => parts.value.every((other) => other.done || other.half === part.half);

const asksRpe = computed(() => formPart.value !== null && completes(formPart.value));

const canSave = computed(() =>
  (formPart.value?.half !== 'RUN' || selectedRun.value !== '') && (!asksRpe.value || rpe.value !== null),
);

/**
 * Runs a request, keeping the error text the server gave.
 *
 * @param action - The request
 * @returns True when it succeeded
 */
async function run(action: () => Promise<unknown>): Promise<boolean> {
  busy.value = true;
  error.value = '';
  try {
    await action();
    return true;
  } catch (caught) {
    error.value = caught instanceof PlanApiError ? caught.detail : 'The request failed.';
    void notify(error.value, 'error');
    return false;
  } finally {
    busy.value = false;
  }
}

/** Closes the form. */
function close(): void {
  open.value = false;
  formPart.value = null;
}

/** Marks the part of the form done. */
async function save(part: Part): Promise<void> {
  const details = {
    ...(part.half === 'RUN' && selectedRun.value !== MANUAL_RUN ? { activity_id: selectedRun.value } : {}),
    ...(completes(part) && rpe.value !== null ? { rpe: rpe.value } : {}),
  };
  const ok = await run(() =>
    part.half ? completeHalf(props.training.id, part.half, details) : completeTraining(props.training.id, { rpe: rpe.value! }),
  );
  if (!ok) return;
  void notify(`${part.half ? part.label : trainingLabel(props.training.type)} done.`);
  close();
  emit('changed');
}

/**
 * Marks a part done: at once when there is nothing to ask, else through the form.
 *
 * @param part - The part
 */
async function begin(part: Part): Promise<void> {
  selectedRun.value = '';
  rpe.value = null;
  if (part.half !== 'RUN' && !completes(part)) {
    await save(part);
    return;
  }
  formPart.value = part;
  open.value = true;
  if (part.half !== 'RUN') return;
  candidates.value = [];
  candidatesLoaded.value = false;
  await run(async () => {
    candidates.value = await fetchCandidates(props.training.id);
  });
  candidatesLoaded.value = true;
}

/**
 * Marks a part not done.
 *
 * @param part - The part
 */
async function undo(part: Part): Promise<void> {
  const { id } = props.training;
  const ok = await run(() => (part.half ? uncompleteHalf(id, part.half) : uncompleteTraining(id)));
  if (!ok) return;
  void notify(`${part.half ? part.label : trainingLabel(props.training.type)} marked not done.`);
  emit('changed');
}
</script>

<template>
  <div class="gym-training">
    <header>
      <span class="name">{{ trainingLabel(training.type) }}</span>
      <span
        v-if="training.completion && training.completion.rpe !== null"
        class="rpe-done"
      >RPE {{ training.completion.rpe }}</span>
    </header>

    <ul>
      <li
        v-for="part in parts"
        :key="part.label"
        class="part"
        :class="{ done: part.done }"
      >
        <span
          class="part-check"
          aria-hidden="true"
        >{{ part.done ? '✓' : '' }}</span>
        <span class="part-label">{{ part.label }}<template v-if="part.info"> · {{ part.info }}</template></span>
        <button
          type="button"
          class="link-button"
          :disabled="busy"
          :aria-label="`${part.label}: ${part.done ? 'undo' : 'mark done'}`"
          @click="part.done ? undo(part) : begin(part)"
        >
          {{ part.done ? 'Undo' : 'Mark done' }}
        </button>
      </li>
    </ul>

    <form
      v-if="open && formPart"
      @submit.prevent="save(formPart)"
    >
      <RunPicker
        v-if="formPart.half === 'RUN'"
        v-model="selectedRun"
        :candidates="candidates"
        :loaded="candidatesLoaded"
        manual
        duration-only
      />
      <RpeSlider
        v-if="asksRpe"
        v-model="rpe"
      />
      <div class="form-buttons">
        <button
          type="button"
          class="link-button"
          @click="close"
        >
          Cancel
        </button>
        <button
          type="submit"
          class="primary-button"
          :disabled="busy || !canSave"
        >
          Save
        </button>
      </div>
    </form>

    <router-link
      v-else-if="workoutLink"
      :to="workoutLink.to"
      class="workout-link"
    >
      {{ workoutLink.label }} ›
    </router-link>

    <p
      v-if="error"
      class="error"
      role="alert"
    >
      {{ error }}
    </p>
  </div>
</template>

<style scoped>
header {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding-right: 44px;
}

.name {
  font-weight: 700;
}

.rpe-done {
  color: var(--c-muted);
  font-size: 0.85rem;
}

ul {
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
}

.part {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
}

.part-check {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: 2px solid var(--c-border);
  border-radius: 50%;
  color: var(--c-card-bg);
  font-size: 0.8rem;
  font-weight: 700;
}

.part.done .part-check {
  border-color: var(--c-accent);
  background: var(--c-accent);
}

.part-label {
  flex: 1;
  font-variant-numeric: tabular-nums;
}

form {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 10px;
}

.workout-link {
  display: inline-block;
  padding: 8px 0 2px;
  color: var(--c-link);
  font-size: 0.9rem;
  font-weight: 600;
}

.error {
  margin: 6px 0 0;
  font-size: 0.85rem;
}
</style>
