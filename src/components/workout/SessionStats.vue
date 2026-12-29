<script setup lang="ts">
/**
 * SessionStats.vue — The time since the open workout started, counted every second, and the weight
 * lifted so far. The time is computed from the start, so it is right after the page was hidden or
 * reloaded.
 * Does not own: the workout, or the rest countdown (`RestBar.vue`).
 */
import { computed, onScopeDispose, ref } from 'vue';
import StatTiles from '@/components/StatTiles.vue';
import type { Workout } from '@/services/workoutService';
import { formatDuration } from '@/utils/athleteFormat';
import { durationSec, formatTotal, totalWeight } from '@/utils/workoutFormat';

const props = defineProps<{
  workout: Workout
}>();

const now = ref(new Date());
const interval = setInterval(() => {
  now.value = new Date();
}, 1000);
onScopeDispose(() => clearInterval(interval));

const stats = computed(() => [
  { label: 'Elapsed time', value: formatDuration(durationSec(props.workout, now.value)) },
  { label: 'Weight lifted', value: formatTotal(totalWeight(props.workout)) },
]);
</script>

<template>
  <StatTiles
    class="session-stats"
    :stats="stats"
  />
</template>
