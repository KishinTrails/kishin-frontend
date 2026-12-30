<template>
  <AppShell
    title="Workout"
    section="workout"
    refreshable
    @refresh="(done) => load().finally(done)"
  >
    <template #subnav>
      <WorkoutTabs active="session" />
    </template>

    <p
      v-if="error"
      class="card error"
      role="alert"
    >
      {{ error }}
    </p>
    <section
      v-if="loading"
      class="card"
    >
      <SkeletonBlock :lines="4" />
    </section>

    <template v-else-if="workout">
      <section class="card">
        <h1>{{ workout.routine_name }}</h1>
        <p class="subtitle">
          Started {{ formatUtc(workout.started_at) }} · {{ formatSetCount(counts) }}
        </p>
        <p
          v-if="pending"
          class="notice"
          role="status"
        >
          {{ pending }} {{ pending === 1 ? 'change is' : 'changes are' }} kept on this device and will be sent when the server answers.
        </p>
        <SessionStats :workout="workout" />
      </section>

      <ExerciseCard
        v-for="item in workout.exercises"
        :key="item.id"
        :item="item"
        :body-weight-kg="workout.body_weight_kg"
        :busy="busy"
        @save="(field, id, value) => onSave(item, field, id, value)"
        @add-set="onAddSet(item)"
        @replace="(exerciseId) => onReplace(item, exerciseId)"
      />

      <section class="card finish">
        <template v-if="finishing">
          <p v-if="openSets.length">
            {{ openSets.length }} {{ openSets.length === 1 ? 'set is' : 'sets are' }} not entered and will count as not done.
          </p>
          <RpeSlider
            v-if="workout.asks_rpe"
            v-model="rpe"
          />
          <div class="form-buttons">
            <button
              type="button"
              class="link-button"
              @click="finishing = false"
            >
              Cancel
            </button>
            <button
              type="button"
              class="primary-button confirm-finish"
              :disabled="busy"
              @click="onFinish"
            >
              Finish
            </button>
          </div>
        </template>
        <template v-else-if="deleting">
          <p>Delete this workout and its numbers?</p>
          <div class="form-buttons">
            <button
              type="button"
              class="link-button"
              @click="deleting = false"
            >
              Keep it
            </button>
            <button
              type="button"
              class="primary-button confirm-delete"
              :disabled="busy"
              @click="onDelete"
            >
              Delete
            </button>
          </div>
        </template>
        <div
          v-else
          class="form-buttons"
        >
          <button
            type="button"
            class="link-button delete"
            @click="deleting = true"
          >
            Delete the workout
          </button>
          <button
            type="button"
            class="primary-button begin-finish"
            :disabled="counts.sets_done === 0"
            @click="onBeginFinish"
          >
            Finish…
          </button>
        </div>
      </section>

      <RestBar
        v-if="resting"
        :seconds-left="secondsLeft"
        :next="nextSet"
        @skip="skip"
      />
    </template>

    <template v-else-if="!error">
      <p
        v-if="!shownRoutines.length"
        class="card"
      >
        No routine{{ trainingId ? ' for this training' : '' }}. Import one on the server with <code>kishin routine import</code>.
      </p>
      <RoutineCard
        v-for="routine in shownRoutines"
        :key="routine.id"
        :routine="routine"
        :busy="busy"
        @start="onStart(routine)"
        @changed="loadRoutines"
      />
    </template>
  </AppShell>
</template>

<script setup lang="ts">
/**
 * WorkoutPage.vue — The Session tab of the workout pages (`/workout`). Without an open workout it
 * lists the routines; with one it shows a card per exercise, where each number is saved as it is
 * entered, the elapsed time and the weight lifted, the rest countdown, and the buttons that finish or delete the workout. `?training=<id>`,
 * the link of the plan page, starts the workout for that training and lists only its routines.
 * Does not own: storing and sending the numbers (`composables/useWorkoutSession.ts`), the countdown
 * (`composables/useRestTimer.ts`), or past workouts (`WorkoutHistoryPage.vue`).
 */
import { onIonViewWillEnter } from '@ionic/vue';
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppShell from '@/components/AppShell.vue';
import RpeSlider from '@/components/plan/RpeSlider.vue';
import SkeletonBlock from '@/components/SkeletonBlock.vue';
import ExerciseCard from '@/components/workout/ExerciseCard.vue';
import RestBar from '@/components/workout/RestBar.vue';
import RoutineCard from '@/components/workout/RoutineCard.vue';
import SessionStats from '@/components/workout/SessionStats.vue';
import WorkoutTabs from '@/components/workout/WorkoutTabs.vue';
import { useRestTimer } from '@/composables/useRestTimer';
import { useWorkoutSession } from '@/composables/useWorkoutSession';
import { notify } from '@/services/feedbackService';
import { fetchPlan } from '@/services/planService';
import { unlockAudio } from '@/services/restAlarm';
import type { EntryField, EntryValue } from '@/services/workoutQueue';
import { fetchRoutines, workoutErrorText, type Routine, type WorkoutExercise } from '@/services/workoutService';
import { RPE_START } from '@/utils/planProgress';
import { formatSetCount, formatUtc, isSetDone, isSetNumberDone, isSetOpen, SIDE_LABELS } from '@/utils/workoutFormat';

const route = useRoute();
const router = useRouter();
const session = useWorkoutSession();
const { workout, pending } = session;
const { secondsLeft, resting, start: startRest, skip } = useRestTimer();

const routines = ref<Routine[]>([]);
/** The type of the training named in the address, once the plan is read. */
const trainingType = ref<string | null>(null);
const loading = ref(true);
const busy = ref(false);
const error = ref('');
const finishing = ref(false);
const deleting = ref(false);
const rpe = ref(RPE_START);

const trainingId = computed(() => Number(route.query.training) || undefined);

const shownRoutines = computed(() =>
  trainingId.value && trainingType.value
    ? routines.value.filter((routine) => routine.training_type === trainingType.value)
    : routines.value,
);

const allSets = computed(() =>
  (workout.value?.exercises ?? []).flatMap((item) => item.sets.map((set) => ({ item, set }))),
);
/** The sets neither entered nor skipped. */
const openSets = computed(() => allSets.value.filter(({ item, set }) => isSetOpen(item.exercise, set)));
const counts = computed(() => {
  const skipped = allSets.value.filter(({ set }) => set.skipped).length;
  return {
    sets_done: allSets.value.filter(({ item, set }) => isSetDone(item.exercise, set)).length,
    set_count: allSets.value.length - skipped,
    sets_skipped: skipped,
  };
});

/** The first set still to do, for example `Example Press, set 2`; empty when there is none. */
const nextSet = computed(() => {
  const next = openSets.value[0];
  if (!next) return '';
  return [`${next.item.exercise.name}, set ${next.set.set_number}`, SIDE_LABELS[next.set.side].toLowerCase()].filter(Boolean).join(', ');
});

/** Loads the routines, and the type of the training named in the address. */
async function loadRoutines(): Promise<void> {
  routines.value = await fetchRoutines();
  if (!trainingId.value) return;
  const plan = await fetchPlan().catch(() => null);
  trainingType.value = plan?.weeks.flatMap((week) => week.trainings).find((item) => item.id === trainingId.value)?.type ?? null;
}

/** Loads the open workout, or the routines when none is open. */
async function load(): Promise<void> {
  error.value = '';
  try {
    await session.load();
    if (!workout.value) await loadRoutines();
  } catch (caught) {
    error.value = workoutErrorText(caught);
  } finally {
    loading.value = false;
  }
}

/**
 * Runs an action of a button, showing the reason when it fails.
 *
 * @param action - The action
 */
async function run(action: () => Promise<void>): Promise<void> {
  busy.value = true;
  try {
    await action();
  } catch (caught) {
    void notify(workoutErrorText(caught), 'error');
  } finally {
    busy.value = false;
  }
}

/**
 * Starts a workout of a routine.
 *
 * @param routine - The routine
 */
const onStart = (routine: Routine): Promise<void> => run(async () => {
  unlockAudio();
  finishing.value = false;
  deleting.value = false;
  await session.start(routine.id, trainingId.value);
});

/** Gives a running rest the set that comes next now, or ends it when no set is left. */
function updateRest(): void {
  if (!resting.value) return;
  if (nextSet.value) startRest(secondsLeft.value, `Next: ${nextSet.value}`);
  else skip();
}

/**
 * Adds a set to an exercise.
 *
 * @param item - The exercise
 */
const onAddSet = (item: WorkoutExercise): Promise<void> => run(async () => {
  await session.addSet(item.id);
  updateRest();
});

/**
 * Puts another exercise in the place of one.
 *
 * @param item - The exercise
 * @param exerciseId - The exercise to do instead
 */
const onReplace = (item: WorkoutExercise, exerciseId: number): Promise<void> => run(async () => {
  await session.replace(item.id, exerciseId);
  updateRest();
});

/**
 * Stores a number, a skip or a note. When a number completes a set on every side, the rest starts,
 * except after the last set of the workout. Skipping a set starts no rest.
 *
 * @param item - The exercise
 * @param field - What changed
 * @param id - The set, or the exercise of the workout for a note
 * @param value - The new value
 */
function onSave(item: WorkoutExercise, field: EntryField, id: number, value: EntryValue): void {
  const number = item.sets.find((set) => field !== 'note' && set.id === id)?.set_number;
  const before = number === undefined || isSetNumberDone(item, number);
  void session.save(field, id, value);
  if (field === 'skipped') {
    updateRest();
    return;
  }
  if (before || number === undefined) return;
  const current = workout.value?.exercises.find((exercise) => exercise.id === item.id);
  if (!current || !isSetNumberDone(current, number)) return;
  if (nextSet.value) {
    unlockAudio();
    startRest(item.rest_sec, `Next: ${nextSet.value}`);
  } else {
    skip();
  }
}

/** Opens the finish form, with what the server knows now: the run may have been marked done since. */
const onBeginFinish = (): Promise<void> => run(async () => {
  rpe.value = RPE_START;
  await session.load();
  finishing.value = workout.value !== null;
});

/** Finishes the workout and shows it in the history. */
const onFinish = (): Promise<void> => run(async () => {
  const { workout: finished, targets_changed: changed } = await session.finish(workout.value!.asks_rpe ? rpe.value : null);
  finishing.value = false;
  skip();
  const targets = changed === 1 ? '1 target updated' : `${changed} targets updated`;
  void notify(changed ? `Workout finished, ${targets}.` : 'Workout finished.');
  await router.push(`/workout/history/${finished.id}`);
});

/** Deletes the workout and shows the routines. */
const onDelete = (): Promise<void> => run(async () => {
  await session.remove();
  deleting.value = false;
  skip();
  await loadRoutines();
});

onMounted(load);

// Ionic keeps the page while another one is open.
onIonViewWillEnter(() => {
  if (!loading.value) void load();
});
</script>

<style scoped>
h1 {
  margin: 0;
  font-size: 1.4rem;
}

.subtitle {
  margin: 4px 0 0;
  color: var(--c-muted);
}

.notice {
  margin: 8px 0 0;
  color: var(--c-accent-2);
}

.finish p {
  margin: 0 0 12px;
}
</style>
