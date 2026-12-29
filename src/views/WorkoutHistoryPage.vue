<template>
  <AppShell
    title="Workout"
    section="workout"
    refreshable
    @refresh="(done) => load().finally(done)"
  >
    <template #subnav>
      <WorkoutTabs active="history" />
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
      <SkeletonBlock height="200px" />
    </section>
    <p
      v-else-if="!workouts.length && !error"
      class="card"
    >
      No finished workout.
    </p>

    <section
      v-if="exercises.length"
      class="card"
    >
      <label class="choice">
        Exercise
        <select v-model="exerciseId">
          <option
            v-for="exercise in exercises"
            :key="exercise.id"
            :value="exercise.id"
          >
            {{ exercise.name }}
          </option>
        </select>
      </label>
      <template v-if="history">
        <p
          v-if="new Set(days).size < 2"
          class="muted"
        >
          The charts need workouts with this exercise on two different days.
        </p>
        <div
          v-else
          class="charts"
        >
          <LineChart
            v-for="chart in charts"
            :key="chart.title"
            :title="chart.title"
            :x="days"
            :series="[{ name: chart.title, values: chart.values }]"
            :format-x="formatDayNumber"
            :format-y="chart.format"
          />
        </div>
      </template>
    </section>

    <section
      v-if="workouts.length"
      class="card"
    >
      <h2>Workouts</h2>
      <ol>
        <li
          v-for="item in workouts"
          :key="item.id"
        >
          <router-link :to="`/workout/history/${item.id}`">
            <span class="routine">{{ item.routine_name }}</span>
            <span class="muted">{{ formatUtc(item.started_at) }} · {{ item.sets_done }}/{{ item.set_count }} sets</span>
          </router-link>
        </li>
      </ol>
      <button
        v-if="more"
        type="button"
        class="link-button"
        @click="loadMore"
      >
        Show older workouts
      </button>
    </section>
  </AppShell>
</template>

<script setup lang="ts">
/**
 * WorkoutHistoryPage.vue — The History tab of the workout pages (`/workout/history`): for one
 * exercise, charts of its volume and heaviest weight per workout, or of its repetitions or seconds
 * when it has no weight; then the list of finished workouts.
 * Does not own: one workout in detail (`WorkoutDetailPage.vue`) or the open one (`WorkoutPage.vue`).
 */
import { onIonViewWillEnter } from '@ionic/vue';
import { computed, onMounted, ref, watch } from 'vue';
import AppShell from '@/components/AppShell.vue';
import LineChart from '@/components/athlete/LineChart.vue';
import SkeletonBlock from '@/components/SkeletonBlock.vue';
import WorkoutTabs from '@/components/workout/WorkoutTabs.vue';
import {
  fetchExerciseHistory,
  fetchExercises,
  fetchWorkouts,
  workoutErrorText,
  type Exercise,
  type ExerciseHistory,
  type WorkoutSummary,
} from '@/services/workoutService';
import { addDays, longDate, todayIso } from '@/utils/activityGrid';
import { formatUtc, formatWeight } from '@/utils/workoutFormat';

const PAGE_SIZE = 30;
const DAY_MS = 86_400_000;

const workouts = ref<WorkoutSummary[]>([]);
const exercises = ref<Exercise[]>([]);
const exerciseId = ref<number | null>(null);
const history = ref<ExerciseHistory | null>(null);
const loading = ref(true);
const error = ref('');
const more = ref(false);
let fetched = 0;

/** The workout days as days since 1970-01-01, the x axis of the charts. */
const days = computed(() =>
  (history.value?.sessions ?? []).map((session) => Date.parse(todayIso(new Date(`${session.started_at}Z`))) / DAY_MS),
);

/**
 * A day number as a date.
 *
 * @param dayNumber - Days since 1970-01-01
 * @returns For example `Tue 3 Mar 2026`
 */
const formatDayNumber = (dayNumber: number): string => longDate(addDays('1970-01-01', Math.round(dayNumber)));

const charts = computed(() => {
  const value = history.value;
  if (!value) return [];
  const { exercise, sessions } = value;
  const volumes = sessions.map((session) => session.volume);
  if (exercise.load === 'BODYWEIGHT') {
    const seconds = exercise.measure === 'SECONDS';
    return [{
      title: seconds ? 'Seconds per workout' : 'Repetitions per workout',
      values: volumes,
      format: (amount: number) => (seconds ? `${Math.round(amount)} s` : String(Math.round(amount))),
    }];
  }
  return [
    {
      title: exercise.measure === 'SECONDS' ? 'Volume per workout (seconds × kg)' : 'Volume per workout (repetitions × kg)',
      values: volumes,
      format: (volume: number) => String(Math.round(volume)),
    },
    {
      title: exercise.load === 'ASSISTED' ? 'Least assistance per workout' : 'Heaviest weight per workout',
      values: sessions.map((session) => session.best_weight_kg),
      format: formatWeight,
    },
  ];
});

/** Adds the next page of workouts to the list; an open workout is left out. */
async function loadMore(): Promise<void> {
  try {
    const page = await fetchWorkouts(PAGE_SIZE, fetched);
    fetched += page.length;
    more.value = page.length === PAGE_SIZE;
    workouts.value = [...workouts.value, ...page.filter((item) => item.finished_at !== null)];
  } catch (caught) {
    error.value = workoutErrorText(caught);
  }
}

/** Loads the history of the chosen exercise. */
async function loadHistory(): Promise<void> {
  const id = exerciseId.value;
  if (id === null) return;
  try {
    const loaded = await fetchExerciseHistory(id);
    if (id === exerciseId.value) history.value = loaded;
  } catch (caught) {
    error.value = workoutErrorText(caught);
  }
}

/** Loads the page again from the first workout, keeping the chosen exercise. */
async function load(): Promise<void> {
  error.value = '';
  workouts.value = [];
  fetched = 0;
  try {
    const [, loaded] = await Promise.all([loadMore(), fetchExercises()]);
    exercises.value = loaded;
    if (!loaded.some((exercise) => exercise.id === exerciseId.value)) {
      history.value = null;
      exerciseId.value = loaded[0]?.id ?? null;
    } else {
      await loadHistory();
    }
  } catch (caught) {
    error.value = workoutErrorText(caught);
  } finally {
    loading.value = false;
  }
}

watch(exerciseId, loadHistory);
onMounted(load);

// Ionic keeps the page while another one is open: a workout may have been finished since.
onIonViewWillEnter(() => {
  if (!loading.value) void load();
});
</script>

<style scoped>
h2 {
  margin: 0 0 6px;
  font-size: 1rem;
}

.choice {
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: 600;
}

.choice select {
  flex: 1;
  min-width: 0;
  max-width: 24em;
  height: 40px;
  border: 1px solid var(--c-border);
  border-radius: 6px;
  background: var(--c-card-bg);
  color: var(--c-text);
  font: inherit;
}

.charts {
  display: grid;
  gap: 16px;
  margin-top: 12px;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
}

.muted {
  color: var(--c-muted);
  font-size: 0.85rem;
}

ol {
  margin: 0;
  padding: 0;
  list-style: none;
}

li a {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 2px 12px;
  padding: 10px 0;
  border-top: 1px solid var(--c-border);
  color: var(--c-text);
  text-decoration: none;
}

.routine {
  font-weight: 600;
}
</style>
