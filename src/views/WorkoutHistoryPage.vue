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
      v-if="totals.length"
      class="card"
    >
      <BarChart
        title="Weight lifted per week (kg)"
        :bars="weekBars(totalDays)"
        :format="formatCount"
      />
      <StatTiles
        class="records"
        :stats="records"
      />
    </section>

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
        <StatTiles
          class="exercise-records"
          :stats="exerciseRecords"
        />
        <div class="charts">
          <p
            v-if="!volumeDays.length"
            class="muted"
          >
            The volume of an assisted exercise needs a body weight from Withings. These workouts have none.
          </p>
          <BarChart
            v-else
            :title="`${volumeName} per week${volumeUnit}`"
            :bars="weekBars(volumeDays)"
            :format="formatCount"
          />
          <BarChart
            v-if="assisted"
            title="Least assistance per week"
            :bars="toBars(weeklyMaxima(sessionDays('best_weight_kg'), todayIso()))"
            :format="formatWeight"
          />
          <template v-if="new Set(days).size > 1">
            <LineChart
              v-for="chart in weightCharts"
              :key="chart.title"
              :title="chart.title"
              :x="days"
              :series="[{ name: chart.title, values: chart.values }]"
              :format-x="formatDayNumber"
              :format-y="formatWeight"
            />
          </template>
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
            <span class="muted">{{ formatUtc(item.started_at) }} · {{ formatDuration(durationSec(item)) }} · {{ formatTotal(item.total_weight_kg) }} · {{ item.sets_done }}/{{ item.set_count }} sets</span>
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
 * WorkoutHistoryPage.vue — The History tab of the workout pages (`/workout/history`): the weight
 * lifted per week over the last year, with the best workout and week; for one exercise, its best
 * results, its volume per week, and charts of its estimated one-repetition maximum (1RM) and
 * heaviest weight, or least assistance; then the list of finished workouts.
 * Does not own: one workout in detail (`WorkoutDetailPage.vue`), the open one (`WorkoutPage.vue`),
 * or the 1RM formula, which is in the API.
 */
import { onIonViewWillEnter } from '@ionic/vue';
import { computed, onMounted, ref, watch } from 'vue';
import AppShell from '@/components/AppShell.vue';
import BarChart, { type Bar } from '@/components/athlete/BarChart.vue';
import LineChart from '@/components/athlete/LineChart.vue';
import SkeletonBlock from '@/components/SkeletonBlock.vue';
import StatTiles, { type Stat } from '@/components/StatTiles.vue';
import WorkoutTabs from '@/components/workout/WorkoutTabs.vue';
import {
  fetchExerciseHistory,
  fetchExercises,
  fetchTotals,
  fetchWorkouts,
  workoutErrorText,
  type Exercise,
  type ExerciseHistory,
  type ExerciseSession,
  type WorkoutSummary,
  type WorkoutTotal,
} from '@/services/workoutService';
import { addDays, longDate, todayIso, type DayValue } from '@/utils/activityGrid';
import { formatDuration } from '@/utils/athleteFormat';
import { weekLabel, weeklyMaxima, weeklySums } from '@/utils/weeklyTotals';
import { durationSec, formatCount, formatTotal, formatUtc, formatWeight, localDay } from '@/utils/workoutFormat';

const PAGE_SIZE = 30;
const DAY_MS = 86_400_000;

const workouts = ref<WorkoutSummary[]>([]);
const totals = ref<WorkoutTotal[]>([]);
const exercises = ref<Exercise[]>([]);
const exerciseId = ref<number | null>(null);
const history = ref<ExerciseHistory | null>(null);
const loading = ref(true);
const error = ref('');
const more = ref(false);
let fetched = 0;

/** The workout days as days since 1970-01-01, the x axis of the charts. */
const days = computed(() =>
  (history.value?.sessions ?? []).map((session) => Date.parse(localDay(session.started_at)) / DAY_MS),
);

/**
 * A day number as a date.
 *
 * @param dayNumber - Days since 1970-01-01
 * @returns For example `Tue 3 Mar 2026`
 */
const formatDayNumber = (dayNumber: number): string => longDate(addDays('1970-01-01', Math.round(dayNumber)));

/**
 * The entry with the highest value; the earliest one when several are equal.
 *
 * @param entries - Values with their day
 * @returns The entry, or null without entries
 */
const highest = (entries: DayValue[]): DayValue | null =>
  entries.reduce<DayValue | null>((best, entry) => (best === null || entry.value > best.value ? entry : best), null);

/**
 * Weeks as bars.
 *
 * @param weeks - The Monday and the value of each week
 * @returns One bar per week
 */
const toBars = (weeks: { date: string; value: number | null }[]): Bar[] =>
  weeks.map((week) => ({ key: week.date, label: weekLabel(week.date), value: week.value }));

/**
 * The bars of the last 52 weeks, each the sum of its values.
 *
 * @param values - Values with their day
 * @returns One bar per week
 */
const weekBars = (values: DayValue[]): Bar[] => toBars(weeklySums(values, todayIso()));

const totalDays = computed(() =>
  totals.value.map((total) => ({ date: localDay(total.started_at), value: total.total_weight_kg })),
);

const records = computed<Stat[]>(() => {
  const workout = highest(totalDays.value);
  const week = highest(weeklySums(totalDays.value, todayIso()));
  if (!workout || !week) return [];
  return [
    { label: 'Best workout', value: formatTotal(workout.value), note: longDate(workout.date) },
    { label: 'Best week of the year', value: formatTotal(week.value), note: `Week of ${weekLabel(week.date)}` },
    {
      label: 'All workouts',
      value: formatTotal(totalDays.value.reduce((sum, day) => sum + day.value, 0)),
      note: `${totals.value.length} finished`,
    },
  ];
});

/**
 * One number of the chosen exercise per workout, without the workouts that do not have it.
 *
 * @param field - The number
 * @returns The values with their day, oldest first
 */
const sessionDays = (field: 'volume' | 'one_rep_max_kg' | 'best_weight_kg'): DayValue[] =>
  (history.value?.sessions ?? []).flatMap((session: ExerciseSession) => {
    const value = session[field];
    return value === null ? [] : [{ date: localDay(session.started_at), value }];
  });

const volumeDays = computed(() => sessionDays('volume'));
const timed = computed(() => history.value?.exercise.measure === 'SECONDS');
const bodyweight = computed(() => history.value?.exercise.load === 'BODYWEIGHT');
const assisted = computed(() => history.value?.exercise.load === 'ASSISTED');
const weightName = computed(() => (assisted.value ? 'Least assistance' : 'Heaviest weight'));
const volumeName = computed(() => {
  if (!bodyweight.value) return 'Volume';
  return timed.value ? 'Seconds' : 'Repetitions';
});
const volumeUnit = computed(() => {
  if (bodyweight.value) return '';
  return timed.value ? ' (seconds × kg)' : ' (kg)';
});

/** The best results of the chosen exercise, each with its day; a result it does not have is left out. */
const exerciseRecords = computed<Stat[]>(() => {
  const exercise = history.value?.exercise;
  const oneRepMax = highest(sessionDays('one_rep_max_kg'));
  const volume = highest(volumeDays.value);
  const weight = highest(sessionDays('best_weight_kg'));
  const kind = [exercise?.per_dumbbell ? 'per dumbbell' : '', exercise?.load === 'ASSISTED' ? 'with body weight' : ''].filter(Boolean);
  const note = (date: string, ...details: string[]): string => [...details, longDate(date)].join(' · ');
  return [
    ...(oneRepMax ? [{ label: 'Best 1RM (estimated)', value: formatWeight(Number(oneRepMax.value.toFixed(1))), note: note(oneRepMax.date, ...kind) }] : []),
    ...(volume ? [{
      label: `Most ${volumeName.value.toLowerCase()} in a workout`,
      value: volumeUnit.value === ' (kg)' ? formatTotal(volume.value) : formatCount(volume.value),
      note: note(volume.date),
    }] : []),
    ...(weight ? [{ label: weightName.value, value: formatWeight(weight.value), note: note(weight.date, ...(exercise?.per_dumbbell ? ['per dumbbell'] : [])) }] : []),
  ];
});

/**
 * The line charts of the numbers in kg; a bodyweight exercise has none, a timed one no 1RM. The
 * assistance is a bar chart instead: it is negative, and its bars are below the zero line.
 */
const weightCharts = computed(() => {
  const sessions = history.value?.sessions ?? [];
  return [
    { title: 'Estimated 1RM per workout', values: sessions.map((session) => session.one_rep_max_kg) },
    ...(assisted.value ? [] : [{ title: 'Heaviest weight per workout', values: sessions.map((session) => session.best_weight_kg) }]),
  ].filter((chart) => chart.values.some((value) => value !== null));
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
    const [, loaded, weights] = await Promise.all([loadMore(), fetchExercises(), fetchTotals()]);
    totals.value = weights;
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
