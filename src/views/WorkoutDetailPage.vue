<template>
  <AppShell
    title="Workout"
    section="workout"
    :crumbs="[{ label: 'History', to: '/workout/history' }, { label: workout?.routine_name ?? 'Workout' }]"
  >
    <p
      v-if="error"
      class="card error"
      role="alert"
    >
      {{ error }}
    </p>
    <section
      v-else-if="!workout"
      class="card"
    >
      <SkeletonBlock :lines="4" />
    </section>

    <template v-else>
      <section class="card">
        <h1>{{ workout.routine_name }}</h1>
        <p class="muted">
          {{ formatUtc(workout.started_at) }}
        </p>
        <StatTiles :stats="stats" />
      </section>

      <section
        v-for="item in workout.exercises"
        :key="item.id"
        class="card"
      >
        <h2>{{ item.exercise.name }}</h2>
        <p
          v-if="item.replaces"
          class="muted replaces"
        >
          instead of {{ item.replaces }}
        </p>
        <p
          v-if="exerciseDetails(item.exercise)"
          class="muted"
        >
          {{ exerciseDetails(item.exercise) }}
        </p>
        <table>
          <thead>
            <tr>
              <th scope="col">
                Set
              </th>
              <th scope="col">
                Target
              </th>
              <th scope="col">
                Done
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="set in item.sets"
              :key="set.id"
            >
              <td>{{ set.set_number }} {{ SIDE_LABELS[set.side] }}</td>
              <td>{{ formatSet(item.exercise, set.target_amount, set.target_weight_kg) }}</td>
              <td class="result">
                {{ set.skipped ? 'Skipped' : formatSet(item.exercise, set.amount, set.weight_kg) }}
              </td>
            </tr>
          </tbody>
        </table>
        <p
          v-if="item.note"
          class="note"
        >
          “{{ item.note }}”
        </p>
      </section>

      <section class="card">
        <p v-if="deleting">
          Delete this workout? The targets it changed and the training it completed stay as they are.
        </p>
        <div class="form-buttons">
          <button
            type="button"
            class="link-button"
            @click="deleting = !deleting"
          >
            {{ deleting ? 'Keep it' : 'Delete the workout' }}
          </button>
          <button
            v-if="deleting"
            type="button"
            class="primary-button"
            @click="onDelete"
          >
            Delete
          </button>
        </div>
      </section>
    </template>
  </AppShell>
</template>

<script setup lang="ts">
/**
 * WorkoutDetailPage.vue — One workout (`/workout/history/:id`): its duration and the weight lifted,
 * the target and the result of each set, the notes, and a button that deletes it.
 * Does not own: entering numbers (`WorkoutPage.vue`) or the list (`WorkoutHistoryPage.vue`).
 */
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppShell from '@/components/AppShell.vue';
import SkeletonBlock from '@/components/SkeletonBlock.vue';
import StatTiles from '@/components/StatTiles.vue';
import { notify } from '@/services/feedbackService';
import { deleteWorkout, fetchWorkout, workoutErrorText, type Workout } from '@/services/workoutService';
import { formatDuration } from '@/utils/athleteFormat';
import { durationSec, exerciseDetails, formatSet, formatTotal, formatUtc, SIDE_LABELS } from '@/utils/workoutFormat';

const route = useRoute();
const router = useRouter();

const workout = ref<Workout | null>(null);
const error = ref('');
const deleting = ref(false);

const stats = computed(() => {
  const value = workout.value;
  if (!value) return [];
  return [
    { label: 'Duration', value: value.finished_at ? formatDuration(durationSec(value)) : 'Not finished' },
    { label: 'Weight lifted', value: formatTotal(value.total_weight_kg) },
    { label: 'Sets', value: `${value.sets_done}/${value.set_count}`, note: value.sets_skipped ? `${value.sets_skipped} skipped` : undefined },
  ];
});

/**
 * Loads a workout.
 *
 * @param id - The workout
 */
async function load(id: number): Promise<void> {
  workout.value = null;
  error.value = '';
  deleting.value = false;
  try {
    workout.value = await fetchWorkout(id);
  } catch (caught) {
    error.value = workoutErrorText(caught);
  }
}

/** Deletes the workout and goes back to the list. */
async function onDelete(): Promise<void> {
  try {
    await deleteWorkout(workout.value!.id);
    void notify('Workout deleted.');
    await router.push('/workout/history');
  } catch (caught) {
    void notify(workoutErrorText(caught), 'error');
  }
}

// The route changes under the page when Ionic keeps it: only a workout's own address loads one.
watch(() => (route.name === 'WorkoutDetail' ? Number(route.params.id) : null), (id) => {
  if (id !== null) void load(id);
}, { immediate: true });
</script>

<style scoped>
h1 {
  margin: 0;
  font-size: 1.4rem;
}

h2 {
  margin: 0;
  font-size: 1.1rem;
}

.muted {
  margin: 4px 0 0;
  color: var(--c-muted);
  font-size: 0.9rem;
}

table {
  width: 100%;
  margin-top: 8px;
  border-collapse: collapse;
  font-variant-numeric: tabular-nums;
}

th {
  color: var(--c-muted);
  font-size: 0.8rem;
  font-weight: 600;
}

th,
td {
  padding: 6px 8px 6px 0;
  border-bottom: 1px solid var(--c-border);
  text-align: left;
}

.result {
  font-weight: 600;
}

.note {
  margin: 8px 0 0;
  font-style: italic;
}
</style>
