<script setup lang="ts">
/**
 * ReplaceExercise.vue — The exercises that can take the place of one of an open workout, each with
 * the sets it would have and the day it was last done. The list is read when it is shown.
 * Does not own: the replacement itself, which the page asks for, or when it is allowed (`ExerciseCard.vue`).
 */
import { computed, onMounted, ref } from 'vue';
import {
  fetchReplacements,
  workoutErrorText,
  type Alternative,
  type Replacements,
  type WorkoutExercise,
} from '@/services/workoutService';
import { exerciseDetails, formatDayMonth, formatSet } from '@/utils/workoutFormat';

const props = defineProps<{
  item: WorkoutExercise
  /** True while a request of the page runs. */
  busy: boolean
}>();

const emit = defineEmits<{
  (event: 'choose', exerciseId: number): void
  (event: 'cancel'): void
}>();

const found = ref<Replacements | null>(null);
const error = ref('');

/** For example `Replace Example Press in this workout (chest, triceps):`. */
const intro = computed(() => {
  const muscles = found.value?.muscles.length ? ` (${found.value.muscles.join(', ')})` : '';
  return `Replace ${props.item.exercise.name} in this workout${muscles}:`;
});

const setsText = ({ exercise, sets }: Alternative): string =>
  sets.map((set) => formatSet(exercise, set.target_amount, set.target_weight_kg)).join(', ');

onMounted(async () => {
  try {
    found.value = await fetchReplacements(props.item.id);
  } catch (caught) {
    error.value = workoutErrorText(caught);
  }
});
</script>

<template>
  <div class="replace">
    <p class="intro">
      {{ intro }}
    </p>
    <p
      v-if="error"
      class="error"
      role="alert"
    >
      {{ error }}
    </p>
    <p
      v-else-if="!found"
      class="muted"
    >
      Loading…
    </p>
    <ul v-else>
      <li
        v-for="alternative in found.alternatives"
        :key="alternative.exercise.id"
      >
        <button
          type="button"
          class="alternative"
          :disabled="busy"
          @click="emit('choose', alternative.exercise.id)"
        >
          <strong>{{ alternative.exercise.name }}</strong>
          <span v-if="exerciseDetails(alternative.exercise)">{{ exerciseDetails(alternative.exercise) }}</span>
          <span>{{ setsText(alternative) }}</span>
          <span>
            <template v-if="alternative.original">From the routine · </template>
            {{ alternative.last_date ? `last done ${formatDayMonth(alternative.last_date)}` : 'never done' }}
          </span>
        </button>
      </li>
    </ul>
    <div class="form-buttons">
      <button
        type="button"
        class="link-button cancel-replace"
        @click="emit('cancel')"
      >
        Keep {{ item.exercise.name }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.replace {
  margin: 4px 0 8px;
  padding-top: 8px;
  border-top: 1px solid var(--c-border);
}

.intro {
  margin: 0 0 8px;
  font-size: 0.9rem;
}

.muted {
  color: var(--c-muted);
}

ul {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.alternative {
  display: grid;
  gap: 2px;
  width: 100%;
  min-height: 44px;
  padding: 8px 10px;
  border: 1px solid var(--c-border);
  border-radius: 6px;
  background: transparent;
  color: var(--c-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.alternative span {
  color: var(--c-muted);
  font-size: 0.85rem;
  font-variant-numeric: tabular-nums;
}

.cancel-replace {
  min-height: 40px;
}
</style>
