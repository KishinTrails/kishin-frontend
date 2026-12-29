<script setup lang="ts">
/**
 * RunPicker.vue — The choice of the Garmin run that completes a training: one radio button per
 * running activity of the week. With `manual`, a last choice says that the watch did not record
 * the run (value `MANUAL_RUN`). With `durationOnly`, the distance is left out, for a treadmill.
 * Does not own: loading the activities or saving the choice.
 */
import { useId } from 'vue';
import type { ActivitySummary } from '@/services/athleteService';
import { formatDateTime, formatDuration } from '@/utils/athleteFormat';
import { MANUAL_RUN } from '@/utils/planProgress';

const props = defineProps<{
  candidates: ActivitySummary[]
  /** Whether the activities have been loaded. */
  loaded: boolean
  manual?: boolean
  durationOnly?: boolean
}>();

/** The id of the chosen activity, `MANUAL_RUN`, or empty. */
const selected = defineModel<string>({ required: true });

const name = useId();

/**
 * First line of a candidate: when, and its name.
 *
 * @param activity - The activity
 * @returns Date and time, then the name or the sport
 */
const candidateTitle = (activity: ActivitySummary): string =>
  [formatDateTime(activity.start_time), activity.name ?? activity.sport ?? ''].filter(Boolean).join(' · ');

/**
 * Second line of a candidate: distance and moving time.
 *
 * @param activity - The activity
 * @returns For example `12.40 km · 1:08:20`
 */
const candidateFigures = (activity: ActivitySummary): string =>
  [
    activity.distance_km === null || props.durationOnly ? '' : `${activity.distance_km.toFixed(2)} km`,
    formatDuration(activity.moving_sec),
  ].filter(Boolean).join(' · ');
</script>

<template>
  <fieldset class="candidates">
    <legend>Which run?</legend>
    <p
      v-if="!loaded"
      class="hint"
    >
      Loading this week's runs…
    </p>
    <p
      v-else-if="!candidates.length"
      class="hint"
    >
      No running activity this week.
    </p>
    <label
      v-for="activity in candidates"
      :key="activity.activity_id"
      class="candidate"
      :class="{ selected: selected === activity.activity_id }"
    >
      <input
        v-model="selected"
        type="radio"
        :name="name"
        :value="activity.activity_id"
      >
      <span class="candidate-title">{{ candidateTitle(activity) }}</span>
      <span class="candidate-figures">{{ candidateFigures(activity) }}</span>
    </label>
    <label
      v-if="manual"
      class="candidate"
      :class="{ selected: selected === MANUAL_RUN }"
    >
      <input
        v-model="selected"
        type="radio"
        :name="name"
        :value="MANUAL_RUN"
      >
      <span class="candidate-title">Not recorded by the watch</span>
    </label>
  </fieldset>
</template>

<style scoped>
.candidates {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: none;
}

legend {
  margin-bottom: 4px;
  padding: 0;
  color: var(--c-muted);
  font-size: 0.85rem;
  font-weight: 600;
}

.hint {
  margin: 0;
  color: var(--c-muted);
  font-size: 0.9rem;
}

.candidate {
  display: grid;
  grid-template-columns: auto 1fr;
  column-gap: 10px;
  padding: 8px 10px;
  border: 1px solid var(--c-border);
  border-radius: 6px;
  color: var(--c-text);
  cursor: pointer;
  transition: border-color 0.15s, background-color 0.15s;
}

.candidate:hover {
  border-color: var(--c-accent);
}

.candidate.selected {
  border: 2px solid var(--c-accent);
  padding: 7px 9px;
  background: color-mix(in srgb, var(--c-accent) 10%, transparent);
}

.candidate input {
  grid-row: 1 / 3;
  align-self: center;
  margin: 0;
  accent-color: var(--c-accent);
}

.candidate-title {
  overflow-wrap: anywhere;
  font-weight: 600;
}

.candidate-figures {
  color: var(--c-muted);
  font-size: 0.85rem;
  font-variant-numeric: tabular-nums;
}
</style>
