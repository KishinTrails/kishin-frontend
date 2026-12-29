<script setup lang="ts">
/**
 * SubTabs.vue — A row of links under the top bar, for the pages of one section. The active one is
 * underlined. Placed in AppShell's `subnav` slot.
 * Does not own: which pages a section has (see `athlete/AthleteTabs.vue`, `workout/WorkoutTabs.vue`).
 */
defineProps<{
  /** The section's name, read by screen readers. */
  label: string
  tabs: { tab: string, label: string, to: string }[]
  /** The `tab` of the current page. */
  active: string
}>();
</script>

<template>
  <nav
    class="sub-tabs"
    :aria-label="label"
  >
    <router-link
      v-for="item in tabs"
      :key="item.tab"
      :to="item.to"
      class="sub-tab"
      :class="{ active: item.tab === active }"
      :aria-current="item.tab === active ? 'page' : undefined"
    >
      {{ item.label }}
    </router-link>
  </nav>
</template>

<style scoped>
.sub-tabs {
  display: flex;
  justify-content: center;
  gap: 4px;
  padding: 0 16px;
  overflow-x: auto;
  background: var(--c-bar-bg);
  border-bottom: 1px solid var(--c-bar-border);
}

.sub-tab {
  padding: 10px 14px 8px;
  border-bottom: 3px solid transparent;
  color: var(--c-bar-muted);
  font-size: 0.9rem;
  font-weight: 500;
  text-decoration: none;
  white-space: nowrap;
}

.sub-tab:hover {
  color: var(--c-bar-text);
}

.sub-tab.active {
  border-bottom-color: var(--c-bar-active);
  color: var(--c-bar-text);
}
</style>
