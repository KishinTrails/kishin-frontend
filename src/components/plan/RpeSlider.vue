<script setup lang="ts">
/**
 * RpeSlider.vue — The rating of perceived exertion, 1 to 10. The value is null until the slider is moved.
 * Does not own: saving the rating.
 */
import { rpeWord } from '@/utils/planProgress';

/** Where the slider sits before it is moved; the value only counts once it is moved. */
const RPE_START = 5;

const rpe = defineModel<number | null>({ required: true });

/**
 * Takes the slider's value once the user moves it.
 *
 * @param event - The `input` event of the range input
 */
function onInput(event: Event): void {
  rpe.value = Number((event.target as HTMLInputElement).value);
}
</script>

<template>
  <label class="rpe">
    <span class="rpe-label">How hard was it? (RPE)</span>
    <input
      type="range"
      min="1"
      max="10"
      step="1"
      :value="rpe ?? RPE_START"
      :class="{ unset: rpe === null }"
      :aria-valuetext="rpe === null ? 'Not set' : `${rpe}, ${rpeWord(rpe)}`"
      @input="onInput"
    >
    <output>{{ rpe === null ? 'Move the slider' : `RPE ${rpe} · ${rpeWord(rpe)}` }}</output>
  </label>
</template>

<style scoped>
.rpe {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  column-gap: 12px;
}

.rpe-label {
  grid-column: 1 / -1;
  margin-bottom: 4px;
  color: var(--c-muted);
  font-size: 0.85rem;
  font-weight: 600;
}

.rpe input {
  width: 100%;
  height: 8px;
  margin: 0;
  border-radius: 4px;
  background: linear-gradient(to right, var(--c-accent), var(--c-accent-2));
  appearance: none;
  cursor: pointer;
}

.rpe input::-webkit-slider-thumb {
  width: 22px;
  height: 22px;
  border: 3px solid var(--c-text);
  border-radius: 50%;
  background: var(--c-card-bg);
  appearance: none;
}

.rpe input::-moz-range-thumb {
  width: 16px;
  height: 16px;
  border: 3px solid var(--c-text);
  border-radius: 50%;
  background: var(--c-card-bg);
}

.rpe input.unset {
  opacity: 0.45;
}

.rpe output {
  min-width: 9em;
  color: var(--c-text);
  font-size: 0.9rem;
  font-variant-numeric: tabular-nums;
}

</style>
