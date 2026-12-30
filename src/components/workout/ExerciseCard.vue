<script setup lang="ts">
/**
 * ExerciseCard.vue — One exercise of an open workout: its name, how it is done, the results and
 * note of the last time, one row per set (`SetRow.vue`) and the note of this time. The note is
 * given to the page when its field is left. Below the sets, one button skips the first set still to
 * do, on the sides not entered, and one adds a set. While no number is entered, one opens the list of
 * the exercises that can replace this one (`ReplaceExercise.vue`).
 * Does not own: storing anything, or the rest countdown.
 */
import { computed, ref, watch } from 'vue';
import type { WorkoutExercise } from '@/services/workoutService';
import type { EntryField, EntryValue } from '@/services/workoutQueue';
import { exerciseDetails, formatCountdown, formatDayMonth, formatResults, hasNumbers, isSetOpen } from '@/utils/workoutFormat';
import ReplaceExercise from './ReplaceExercise.vue';
import SetRow from './SetRow.vue';

/** Longest note the API accepts. */
const MAX_NOTE = 200;

const props = defineProps<{
  item: WorkoutExercise
  bodyWeightKg: number | null
  /** True while a request of the page runs. */
  busy: boolean
}>();

const emit = defineEmits<{
  (event: 'save', field: EntryField, id: number, value: EntryValue): void
  (event: 'add-set'): void
  (event: 'replace', exerciseId: number): void
}>();

/** The sets still to do. */
const open = computed(() => props.item.sets.filter((set) => isSetOpen(props.item.exercise, set)));
const done = computed(() => open.value.length === 0);
const nextNumber = computed(() => open.value[0]?.set_number);
const details = computed(() =>
  [exerciseDetails(props.item.exercise), `rest ${formatCountdown(props.item.rest_sec)}`].filter(Boolean).join(' · '),
);

/** Skips the first set still to do; a side already entered keeps its numbers. */
function skipNext(): void {
  const skipped = open.value.filter((set) => set.set_number === nextNumber.value);
  for (const set of skipped) emit('save', 'skipped', set.id, true);
}

const replaceable = computed(() => props.item.can_replace && !hasNumbers(props.item));
/** Whether the list of replacements is open. */
const replacing = ref(false);
watch(() => [props.item.exercise.id, replaceable.value], () => {
  replacing.value = false;
});

/** The day of the last time, for example `3 Mar`. */
const lastDay = computed(() => (props.item.last_date ? formatDayMonth(props.item.last_date) : ''));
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
      v-if="item.replaces"
      class="replaces"
    >
      instead of {{ item.replaces }}
    </p>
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
    <ReplaceExercise
      v-if="replacing"
      :item="item"
      :busy="busy"
      @choose="(exerciseId) => emit('replace', exerciseId)"
      @cancel="replacing = false"
    />
    <div class="set-buttons">
      <button
        v-if="replaceable && !replacing"
        type="button"
        class="link-button replace-exercise"
        @click="replacing = true"
      >
        Replace
      </button>
      <button
        v-if="nextNumber"
        type="button"
        class="link-button skip-set"
        @click="skipNext"
      >
        Skip set {{ nextNumber }}
      </button>
      <button
        type="button"
        class="link-button add-set"
        :disabled="busy"
        @click="emit('add-set')"
      >
        Add a set
      </button>
    </div>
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
.replaces,
.last {
  color: var(--c-muted);
  font-size: 0.85rem;
}

.replaces {
  margin: 0 0 8px;
}

.last {
  margin: 4px 0 8px;
  font-variant-numeric: tabular-nums;
}

.set-buttons {
  display: flex;
  justify-content: flex-end;
  gap: 20px;
  padding: 2px 0 8px;
}

.set-buttons button {
  min-height: 40px;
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
