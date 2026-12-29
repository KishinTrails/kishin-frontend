<script setup lang="ts">
/**
 * ExerciseCard.vue — One exercise of an open workout: its name, how it is done, the results and
 * note of the last time, one row per set (`SetRow.vue`) and the note of this time. The note is
 * given to the page when its field is left.
 * Does not own: storing anything, or the rest countdown.
 */
import { computed } from 'vue';
import type { WorkoutExercise } from '@/services/workoutService';
import type { EntryField } from '@/services/workoutQueue';
import { exerciseDetails, formatCountdown, formatResults, formatUtc, isSetDone } from '@/utils/workoutFormat';
import SetRow from './SetRow.vue';

/** Longest note the API accepts. */
const MAX_NOTE = 200;

const props = defineProps<{
  item: WorkoutExercise
  bodyWeightKg: number | null
}>();

const emit = defineEmits<{
  (event: 'save', field: EntryField, id: number, value: number | string | null): void
}>();

const done = computed(() => props.item.sets.every((set) => isSetDone(props.item.exercise, set)));
const details = computed(() =>
  [exerciseDetails(props.item.exercise), `rest ${formatCountdown(props.item.rest_sec)}`].filter(Boolean).join(' · '),
);
/** The day of the last time, for example `3 Mar`. */
const lastDay = computed(() => (props.item.last_date ? formatUtc(props.item.last_date).split(' ').slice(1, 3).join(' ') : ''));
</script>

<template>
  <section
    class="card exercise-card"
    :class="{ done }"
  >
    <header>
      <h2>{{ item.exercise.name }}</h2>
      <span class="details">{{ details }}</span>
    </header>
    <p
      v-if="item.last_sets.length"
      class="last"
    >
      Last time ({{ lastDay }}): {{ formatResults(item.exercise, item.last_sets) }}
      <em v-if="item.last_note">“{{ item.last_note }}”</em>
    </p>
    <SetRow
      v-for="set in item.sets"
      :key="set.id"
      :exercise="item.exercise"
      :set="set"
      :body-weight-kg="bodyWeightKg"
      @save="(field, value) => emit('save', field, set.id, value)"
    />
    <input
      class="note"
      type="text"
      placeholder="Note (optional)"
      :aria-label="`Note on ${item.exercise.name}`"
      :maxlength="MAX_NOTE"
      :value="item.note ?? ''"
      @change="emit('save', 'note', item.id, ($event.target as HTMLInputElement).value.trim())"
    >
  </section>
</template>

<style scoped>
.exercise-card.done {
  border-color: var(--c-accent);
}

header {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 10px;
  margin-bottom: 6px;
}

h2 {
  margin: 0;
  font-size: 1.1rem;
}

.details,
.last {
  color: var(--c-muted);
  font-size: 0.85rem;
}

.last {
  margin: 4px 0 8px;
  font-variant-numeric: tabular-nums;
}

.note {
  width: 100%;
  height: 40px;
  padding: 0 8px;
  border: 1px solid var(--c-border);
  border-radius: 6px;
  background: transparent;
  color: var(--c-text);
  font: inherit;
  font-size: 0.9rem;
}

.note::placeholder {
  color: var(--c-muted);
}
</style>
