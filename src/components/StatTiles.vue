<script setup lang="ts">
/**
 * StatTiles.vue — A row of figures, each with a label and an optional line below it.
 * Does not own: computing or formatting the figures.
 */

/** One figure. */
export interface Stat {
  label: string
  value: string
  note?: string
}

defineProps<{
  stats: Stat[]
}>();
</script>

<template>
  <dl class="stat-tiles">
    <div
      v-for="stat in stats"
      :key="stat.label"
    >
      <dt>{{ stat.label }}</dt>
      <dd>{{ stat.value }}</dd>
      <dd
        v-if="stat.note"
        class="stat-note"
      >
        {{ stat.note }}
      </dd>
    </div>
  </dl>
</template>

<style scoped>
.stat-tiles {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
  gap: 8px;
  margin: 12px 0 0;
}

.stat-tiles > div {
  padding: 10px 12px;
  border: 1px solid var(--c-border);
  border-radius: 8px;
  background: color-mix(in srgb, var(--c-accent) 6%, transparent);
}

dt {
  color: var(--c-muted);
  font-size: 0.8rem;
  font-weight: 600;
}

dd {
  margin: 2px 0 0;
  font-size: 1.3rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.stat-note {
  color: var(--c-muted);
  font-size: 0.8rem;
  font-weight: 400;
}
</style>
