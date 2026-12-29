<script setup lang="ts">
/**
 * RoutineCard.vue — One routine: its exercises with their current targets, a button that starts a
 * workout, and "Edit targets", which turns each target into fields. A changed target is saved when
 * its field is left.
 * Does not own: starting the workout (it emits `start`) or reloading the routines (it emits `changed`).
 */
import { ref } from 'vue';
import { notify } from '@/services/feedbackService';
import { saveTarget, workoutErrorText, type Exercise, type Routine, type RoutineSet } from '@/services/workoutService';
import { trainingLabel } from '@/utils/planProgress';
import { exerciseDetails, formatSet, MAX_AMOUNT, MAX_WEIGHT_KG, parseNumber } from '@/utils/workoutFormat';

defineProps<{
  routine: Routine
  /** Whether a workout is being started. */
  busy: boolean
}>();

const emit = defineEmits<{
  (event: 'start'): void
  (event: 'changed'): void
}>();

const editing = ref(false);

/**
 * Saves the target of a set after one of its fields changed.
 *
 * @param exercise - The exercise
 * @param set - The set
 * @param field - The field that changed
 * @param event - Its `change` event
 */
async function onChange(exercise: Exercise, set: RoutineSet, field: 'amount' | 'weight', event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const typed = field === 'amount' ? parseNumber(input.value, MAX_AMOUNT, false) : parseNumber(input.value, MAX_WEIGHT_KG, true);
  if (typed === null || typed === undefined || (field === 'amount' && typed === 0)) {
    input.value = String(Math.abs((field === 'amount' ? set.target_amount : set.target_weight_kg) ?? 0));
    void notify('Enter a number.', 'error');
    return;
  }
  const weight = exercise.load === 'ASSISTED' && typed ? -typed : typed;
  try {
    await saveTarget(
      set.id,
      field === 'amount' ? typed : set.target_amount,
      field === 'weight' ? weight : set.target_weight_kg,
    );
    void notify('Target saved.');
  } catch (error) {
    void notify(workoutErrorText(error), 'error');
  }
  emit('changed');
}
</script>

<template>
  <section class="card routine-card">
    <header>
      <h2>{{ routine.name }}</h2>
      <span
        v-if="routine.training_type"
        class="details"
      >{{ trainingLabel(routine.training_type) }}</span>
    </header>
    <ul>
      <li
        v-for="item in routine.exercises"
        :key="item.position"
      >
        <span class="exercise">{{ item.exercise.name }}</span>
        <span
          v-if="exerciseDetails(item.exercise)"
          class="details"
        >{{ exerciseDetails(item.exercise) }}</span>
        <span
          v-if="!editing"
          class="targets"
        >{{ item.sets.map((set) => formatSet(item.exercise, set.target_amount, set.target_weight_kg)).join(', ') }}</span>
        <template v-else>
          <span
            v-for="set in item.sets"
            :key="set.id"
            class="target-fields"
          >
            <span class="set-title">Set {{ set.set_number }}</span>
            <input
              type="text"
              inputmode="numeric"
              :value="set.target_amount"
              :aria-label="`${item.exercise.name}, set ${set.set_number}, target ${item.exercise.measure === 'SECONDS' ? 'seconds' : 'repetitions'}`"
              @change="onChange(item.exercise, set, 'amount', $event)"
            >
            {{ item.exercise.measure === 'SECONDS' ? 's' : 'reps' }}
            <template v-if="set.target_weight_kg !== null">
              <span aria-hidden="true">{{ item.exercise.load === 'ASSISTED' ? '−' : '×' }}</span>
              <input
                type="text"
                inputmode="decimal"
                :value="Math.abs(set.target_weight_kg)"
                :aria-label="`${item.exercise.name}, set ${set.set_number}, target ${item.exercise.load === 'ASSISTED' ? 'assistance' : 'weight'} in kg`"
                @change="onChange(item.exercise, set, 'weight', $event)"
              >
              kg
            </template>
          </span>
        </template>
      </li>
    </ul>
    <div class="form-buttons">
      <button
        type="button"
        class="link-button"
        :aria-pressed="editing"
        @click="editing = !editing"
      >
        {{ editing ? 'Close' : 'Edit targets' }}
      </button>
      <button
        type="button"
        class="primary-button start"
        :disabled="busy"
        @click="emit('start')"
      >
        Start
      </button>
    </div>
  </section>
</template>

<style scoped>
header {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 10px;
}

h2 {
  margin: 0;
  font-size: 1.1rem;
}

.details {
  color: var(--c-muted);
  font-size: 0.85rem;
}

ul {
  margin: 8px 0 12px;
  padding: 0;
  list-style: none;
}

li {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 10px;
  padding: 6px 0;
  border-top: 1px solid var(--c-border);
}

.exercise {
  font-weight: 600;
}

.targets {
  flex-basis: 100%;
  font-size: 0.9rem;
  font-variant-numeric: tabular-nums;
}

.target-fields {
  display: flex;
  flex-basis: 100%;
  align-items: center;
  gap: 6px;
  font-size: 0.9rem;
}

.set-title {
  width: 3.5em;
  color: var(--c-muted);
}

.target-fields input {
  width: 4em;
  height: 40px;
  border: 1px solid var(--c-border);
  border-radius: 6px;
  background: color-mix(in srgb, #ffffff 55%, var(--c-card-bg));
  color: var(--c-text);
  font: inherit;
  text-align: center;
}
</style>
