<script setup lang="ts">
/**
 * WorkoutTabs.vue — The sub-tabs of the workout pages: Session (`/workout`) and History
 * (`/workout/history`).
 * Does not own: the pages' data.
 */
import SubTabs from '@/components/SubTabs.vue';

defineProps<{
  active: 'session' | 'history'
}>();

const TABS = [
  { tab: 'session', label: 'Session', to: '/workout' },
  { tab: 'history', label: 'History', to: '/workout/history' },
];
</script>

<template>
  <SubTabs
    label="Workout"
    :tabs="TABS"
    :active="active"
  />
</template>
