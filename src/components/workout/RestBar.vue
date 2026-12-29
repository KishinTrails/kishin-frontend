<script setup lang="ts">
/**
 * RestBar.vue — The rest countdown, at the bottom of the screen while a rest runs, with what comes
 * next and a button that ends the rest.
 * Does not own: counting (see `composables/useRestTimer.ts`).
 */
import { formatCountdown } from '@/utils/workoutFormat';

defineProps<{
  secondsLeft: number
  next: string
}>();

defineEmits<{
  (event: 'skip'): void
}>();
</script>

<template>
  <div
    class="rest-bar"
    role="timer"
    aria-label="Rest"
  >
    <span class="time">{{ formatCountdown(secondsLeft) }}</span>
    <span class="next">Rest<template v-if="next"> · next: {{ next }}</template></span>
    <button
      type="button"
      @click="$emit('skip')"
    >
      Skip
    </button>
  </div>
</template>

<style scoped>
.rest-bar {
  position: sticky;
  bottom: 12px;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 14px;
  max-width: 1100px;
  margin: 0 auto;
  padding: 10px 14px;
  border: 1px solid var(--c-bar-active);
  border-radius: 10px;
  background: var(--c-bar-bg);
  color: var(--c-bar-text);
  box-shadow: 0 4px 14px rgb(0 0 0 / 35%);
}

.time {
  font-size: 1.8rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.next {
  flex: 1;
  color: var(--c-bar-muted);
  font-size: 0.9rem;
}

button {
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid var(--c-bar-muted);
  border-radius: 6px;
  background: none;
  color: var(--c-bar-text);
  font: inherit;
  cursor: pointer;
}
</style>
