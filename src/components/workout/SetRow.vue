<script setup lang="ts">
/**
 * SetRow.vue — One set of an open workout: its number and side, its target, and a field for the
 * repetitions or seconds and one for the weight. An empty field shows the target in grey. The
 * round button enters the target in the fields still empty. A number is given to the page when
 * the field is left, or a second after the last key. Assistance is typed without its minus sign.
 * A skipped set has a button that makes it an ordinary set again, in place of the fields.
 * Does not own: storing the numbers, or the rest countdown.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { Exercise, WorkoutSet } from '@/services/workoutService';
import { formatSet, formatWeight, isSetDone, MAX_AMOUNT, MAX_WEIGHT_KG, parseNumber, SIDE_LABELS } from '@/utils/workoutFormat';

type Field = 'amount' | 'weight_kg';

const props = defineProps<{
  exercise: Exercise
  set: WorkoutSet
  /** For the total of an assisted exercise; null when it is not known. */
  bodyWeightKg: number | null
}>();

const emit = defineEmits<{
  (event: 'save', field: Field | 'skipped', value: number | boolean | null): void
}>();

const TYPING_MS = 1000;

const assisted = computed(() => props.exercise.load === 'ASSISTED');
const hasWeight = computed(() => props.exercise.load !== 'BODYWEIGHT');
const done = computed(() => isSetDone(props.exercise, props.set));
const title = computed(() => [`Set ${props.set.set_number}`, SIDE_LABELS[props.set.side]].filter(Boolean).join(' · '));

const toText = (value: number | null): string => (value === null ? '' : String(Math.abs(value)));

/**
 * What the text of a field means.
 *
 * @param field - The field
 * @param text - What was typed
 * @returns The number to store, null when empty, undefined when it is not a number the API accepts
 */
function read(field: Field, text: string): number | null | undefined {
  if (field === 'amount') return parseNumber(text, MAX_AMOUNT, false);
  const value = parseNumber(text, MAX_WEIGHT_KG, true);
  return assisted.value && value ? -value : value;
}

const texts = ref<Record<Field, string>>({ amount: toText(props.set.amount), weight_kg: toText(props.set.weight_kg) });
const invalid = ref<Record<Field, boolean>>({ amount: false, weight_kg: false });
const timers: Partial<Record<Field, ReturnType<typeof setTimeout>>> = {};

// A number stored elsewhere (the target button, a reload) replaces the text; the one just typed does not.
for (const field of ['amount', 'weight_kg'] as const) {
  watch(() => props.set[field], (value) => {
    if (read(field, texts.value[field]) !== value) texts.value[field] = toText(value);
  });
}

/**
 * Gives the number of a field to the page, when it changed and is accepted.
 *
 * @param field - The field
 */
function commit(field: Field): void {
  clearTimeout(timers[field]);
  delete timers[field];
  const value = read(field, texts.value[field]);
  invalid.value[field] = value === undefined;
  if (value !== undefined && value !== props.set[field]) emit('save', field, value);
}

/**
 * Takes what is typed, and commits it once the typing stops.
 *
 * @param field - The field
 * @param event - The `input` event
 */
function onInput(field: Field, event: Event): void {
  texts.value[field] = (event.target as HTMLInputElement).value;
  clearTimeout(timers[field]);
  timers[field] = setTimeout(() => commit(field), TYPING_MS);
}

/** Enters the target in the fields still empty. */
function useTarget(): void {
  if (texts.value.weight_kg === '' && hasWeight.value) {
    texts.value.weight_kg = toText(props.set.target_weight_kg);
    commit('weight_kg');
  }
  if (texts.value.amount === '') {
    texts.value.amount = toText(props.set.target_amount);
    commit('amount');
  }
}

/**
 * Body weight minus assistance.
 *
 * @param weightKg - The assistance, negative; null when it is not entered
 * @returns For example `total 50 kg`; empty for another kind of exercise or an unknown body weight
 */
const total = (weightKg: number | null): string =>
  assisted.value && props.bodyWeightKg !== null && weightKg !== null
    ? `total ${formatWeight(props.bodyWeightKg + weightKg)}`
    : '';

// Leaving the page while typing keeps the number.
onBeforeUnmount(() => {
  for (const field of Object.keys(timers) as Field[]) commit(field);
});
</script>

<template>
  <div
    class="set-row"
    :class="{ done, skipped: set.skipped }"
  >
    <span class="set-title">
      {{ title }}
      <small v-if="total(set.weight_kg)">{{ total(set.weight_kg) }}</small>
    </span>
    <span class="set-target">
      {{ formatSet(exercise, set.target_amount, set.target_weight_kg) }}
      <small v-if="total(set.target_weight_kg)">{{ total(set.target_weight_kg) }}</small>
    </span>
    <template v-if="set.skipped">
      <span class="skipped-text">Skipped</span>
      <button
        type="button"
        class="link-button undo-skip"
        :aria-label="`${title}: undo the skip`"
        @click="emit('save', 'skipped', false)"
      >
        Undo
      </button>
    </template>
    <label
      v-if="!set.skipped"
      class="field"
    >
      <input
        type="text"
        inputmode="numeric"
        autocomplete="off"
        :value="texts.amount"
        :placeholder="toText(set.target_amount)"
        :aria-label="`${title}, ${exercise.measure === 'SECONDS' ? 'seconds' : 'repetitions'}`"
        :aria-invalid="invalid.amount"
        @input="onInput('amount', $event)"
        @change="commit('amount')"
      >
      <span class="unit">{{ exercise.measure === 'SECONDS' ? 's' : 'reps' }}</span>
    </label>
    <label
      v-if="hasWeight && !set.skipped"
      class="field"
    >
      <span
        v-if="assisted"
        class="unit"
        aria-hidden="true"
      >−</span>
      <input
        type="text"
        inputmode="decimal"
        autocomplete="off"
        :value="texts.weight_kg"
        :placeholder="toText(set.target_weight_kg)"
        :aria-label="`${title}, ${assisted ? 'assistance' : 'weight'} in kg`"
        :aria-invalid="invalid.weight_kg"
        @input="onInput('weight_kg', $event)"
        @change="commit('weight_kg')"
      >
      <span class="unit">kg</span>
    </label>
    <button
      v-if="!set.skipped"
      type="button"
      class="as-target"
      :disabled="done"
      :aria-label="done ? `${title} done` : `${title}: enter the target`"
      :title="done ? 'Done' : 'Enter the target'"
      @click="useTarget"
    >
      ✓
    </button>
  </div>
</template>

<style scoped>
.set-row {
  display: grid;
  grid-template-columns: 6.5em 1fr auto auto 44px;
  grid-template-areas: "title target amount weight button";
  align-items: center;
  gap: 4px 10px;
  padding: 8px 0;
  border-top: 1px solid var(--c-border);
}

.set-title {
  grid-area: title;
  font-size: 0.9rem;
  font-weight: 600;
}

.set-target {
  grid-area: target;
  color: var(--c-muted);
  font-size: 0.9rem;
  font-variant-numeric: tabular-nums;
}

small {
  margin-left: 6px;
  color: var(--c-muted);
  font-weight: 400;
}

.field {
  display: flex;
  align-items: center;
  gap: 4px;
}

.field:first-of-type {
  grid-area: amount;
}

.field input {
  width: 4.2em;
  height: 44px;
  padding: 0 6px;
  border: 1px solid var(--c-border);
  border-radius: 6px;
  background: color-mix(in srgb, #ffffff 55%, var(--c-card-bg));
  color: var(--c-text);
  font: inherit;
  font-size: 1.15rem;
  font-weight: 600;
  text-align: center;
}

.field input::placeholder {
  color: var(--c-muted);
  font-weight: 400;
  opacity: 0.6;
}

.field input:focus {
  border-color: var(--c-accent);
  outline: 2px solid var(--c-accent);
  outline-offset: -1px;
}

.field input[aria-invalid="true"] {
  border-color: var(--c-accent-2);
  outline-color: var(--c-accent-2);
}

.unit {
  color: var(--c-muted);
  font-size: 0.85rem;
}

.as-target {
  grid-area: button;
  width: 44px;
  height: 44px;
  border: 2px solid var(--c-border);
  border-radius: 50%;
  background: none;
  color: var(--c-muted);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}

.skipped-text {
  grid-area: amount;
  color: var(--c-muted);
}

.undo-skip {
  grid-area: button;
  min-height: 40px;
}

.set-row.skipped .set-target {
  text-decoration: line-through;
}

.set-row.done .as-target {
  border-color: var(--c-accent);
  background: var(--c-accent);
  color: var(--c-card-bg);
  cursor: default;
}

@media (max-width: 640px) {
  .set-row {
    grid-template-columns: auto 1fr 44px;
    grid-template-areas:
      "title  target target"
      "amount weight button";
  }

  .set-target {
    text-align: right;
  }
}
</style>
