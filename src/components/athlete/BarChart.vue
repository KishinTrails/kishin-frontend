<script setup lang="ts">
/**
 * BarChart.vue — One series of bars in SVG, such as weekly distance. Negative values are drawn
 * below the zero line, and a null value has no bar. Each bar carries a
 * `<title>` with its label and value, so hovering shows it; the table twin lists the same
 * values without colour or pointer.
 * Does not own: computing the values (see `utils/weeklyTotals.ts`) or their units.
 */
import { computed, ref } from 'vue';
import { linearScale, niceTicks } from '@/utils/chartScale';

/** One bar: `label` names it on the axis and in the table. */
export interface Bar {
  key: string
  label: string
  value: number | null
}

const props = defineProps<{
  title: string
  bars: Bar[]
  /** Formats a value for the ticks, the tooltips and the table. */
  format: (value: number) => string
  /** Show the label of every n-th bar under the axis; defaults to 4. */
  labelEvery?: number
}>();

const view = ref<'chart' | 'table'>('chart');

const WIDTH = 640;
const HEIGHT = 180;
const MARGIN = { top: 10, right: 8, bottom: 22, left: 48 };

const values = computed(() => props.bars.flatMap((bar) => (bar.value === null ? [] : [bar.value])));
const lowest = computed(() => Math.min(0, ...values.value));
const highest = computed(() => Math.max(0, ...values.value));
const ticks = computed(() => niceTicks(lowest.value, highest.value || (lowest.value < 0 ? 0 : 1)));
const y = computed(() => linearScale([ticks.value[0]!, ticks.value[ticks.value.length - 1]!], [HEIGHT - MARGIN.bottom, MARGIN.top]));
const slot = computed(() => (WIDTH - MARGIN.left - MARGIN.right) / Math.max(1, props.bars.length));
const every = computed(() => props.labelEvery ?? 4);

/** Text of a value; `–` without one. */
const text = (value: number | null): string => (value === null ? '–' : props.format(value));

const spoken = computed(() => {
  const count = `${props.bars.length} bars`;
  if (lowest.value < 0) return `${props.title}: from ${text(lowest.value)} to ${text(Math.max(...values.value))} over ${count}`;
  return `${props.title}: ${text(values.value.reduce((sum, value) => sum + value, 0))} in total over ${count}`;
});
</script>

<template>
  <section class="bar-chart">
    <header>
      <h2>{{ title }}</h2>
      <button
        type="button"
        :aria-pressed="view === 'table'"
        @click="view = view === 'chart' ? 'table' : 'chart'"
      >
        {{ view === 'chart' ? 'Table' : 'Chart' }}
      </button>
    </header>

    <svg
      v-if="view === 'chart'"
      :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
      role="img"
      :aria-label="spoken"
    >
      <g class="ticks">
        <template
          v-for="tick in ticks"
          :key="tick"
        >
          <line
            :x1="MARGIN.left"
            :x2="WIDTH - MARGIN.right"
            :y1="y(tick)"
            :y2="y(tick)"
            :class="{ zero: tick === 0 && lowest < 0 }"
          />
          <text
            :x="MARGIN.left - 6"
            :y="y(tick)"
            text-anchor="end"
            dominant-baseline="middle"
          >{{ format(tick) }}</text>
        </template>
      </g>
      <g class="bars">
        <template
          v-for="(bar, index) in bars"
          :key="bar.key"
        >
          <rect
            v-if="bar.value !== null"
            :x="MARGIN.left + index * slot + slot * 0.1"
            :y="y(Math.max(0, bar.value))"
            :width="slot * 0.8"
            :height="Math.abs(y(0) - y(bar.value))"
          >
            <title>{{ bar.label }}: {{ text(bar.value) }}</title>
          </rect>
        </template>
      </g>
      <g class="labels">
        <template
          v-for="(bar, index) in bars"
          :key="bar.key"
        >
          <text
            v-if="index % every === 0"
            :x="MARGIN.left + index * slot"
            :y="HEIGHT - 6"
          >{{ bar.label }}</text>
        </template>
      </g>
    </svg>

    <table
      v-else
      class="table"
    >
      <tbody>
        <tr
          v-for="bar in bars"
          :key="bar.key"
        >
          <th scope="row">
            {{ bar.label }}
          </th>
          <td class="number">
            {{ text(bar.value) }}
          </td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}

h2 {
  margin: 0 0 6px;
  font-size: 1rem;
  color: var(--c-text);
}

button {
  padding: 2px 8px;
  background: none;
  color: var(--c-muted);
  border: 1px solid var(--c-border);
  border-radius: 4px;
  font: inherit;
  font-size: 0.85rem;
  cursor: pointer;
}

svg {
  width: 100%;
  height: auto;
  display: block;
}

.ticks line {
  stroke: var(--c-border);
  stroke-width: 1;
}

.ticks line.zero {
  stroke: var(--c-muted);
}

text {
  fill: var(--c-muted);
  font-size: 11px;
}

.bars rect {
  fill: var(--c-accent);
}

.bars rect:hover {
  fill: var(--c-accent-2);
}

.table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.9rem;
}

.table th,
.table td {
  padding: 3px 8px;
  border-bottom: 1px solid var(--c-border);
  color: var(--c-text);
  text-align: left;
  font-weight: normal;
}

.table .number {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
</style>
