<script setup lang="ts">
/**
 * RpeSlider.vue — The rating of perceived exertion, 1 to 10.
 * Does not own: the rating it starts with (`RPE_START`) or saving it.
 */
import { rpeWord } from '@/utils/planProgress';

const rpe = defineModel<number>({ required: true });

/**
 * Takes the slider's value when the user moves it.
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
      :value="rpe"
      :aria-valuetext="`${rpe}, ${rpeWord(rpe)}`"
      @input="onInput"
    >
    <output>RPE {{ rpe }} · {{ rpeWord(rpe) }}</output>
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

.rpe output {
  min-width: 9em;
  color: var(--c-text);
  font-size: 0.9rem;
  font-variant-numeric: tabular-nums;
}

</style>
