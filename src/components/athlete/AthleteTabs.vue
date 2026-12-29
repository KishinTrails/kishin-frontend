<script setup lang="ts">
/**
 * AthleteTabs.vue — The row of sub-tabs under the top bar on the athlete pages: Overview
 * (`/athlete`), Body (`/athlete/body`) and Activities (`/athlete/activities`). The active one is
 * underlined. Placed in AppShell's `subnav` slot.
 * Does not own: the pages' data.
 */

import SubTabs from '@/components/SubTabs.vue';

/** The athlete sub-pages. */
export type AthleteTab = 'overview' | 'body' | 'activities';

defineProps<{
  active: AthleteTab
}>();

const TABS: { tab: AthleteTab, label: string, to: string }[] = [
  { tab: 'overview', label: 'Overview', to: '/athlete' },
  { tab: 'body', label: 'Body', to: '/athlete/body' },
  { tab: 'activities', label: 'Activities', to: '/athlete/activities' },
];
</script>

<template>
  <SubTabs
    class="athlete-tabs"
    label="Athlete"
    :tabs="TABS"
    :active="active"
  />
</template>
