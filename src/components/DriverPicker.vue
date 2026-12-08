<template>
  <!-- Type a unit or a name; matching drivers appear underneath -->
  <div ref="rootRef" class="picker">
    <input
      :id="inputId"
      ref="inputRef"
      v-model="text"
      class="input"
      type="text"
      role="combobox"
      autocomplete="off"
      spellcheck="false"
      :placeholder="placeholder"
      :aria-expanded="open ? 'true' : 'false'"
      :aria-controls="`${inputId}-list`"
      :aria-activedescendant="open && matches[active] ? `${inputId}-opt-${active}` : undefined"
      aria-autocomplete="list"
      @focus="openList"
      @input="onType"
      @keydown.down.prevent="move(1)"
      @keydown.up.prevent="move(-1)"
      @keydown.enter="onEnter"
      @keydown.esc="onEscape"
      @blur="onBlur"
    />
    <ul v-if="open" :id="`${inputId}-list`" class="list" role="listbox">
      <li
        v-for="(m, i) in matches"
        :id="`${inputId}-opt-${i}`"
        :key="m.driver.id"
        role="option"
        :aria-selected="m.driver.id === modelValue ? 'true' : 'false'"
        :class="['opt', { 'is-active': i === active, 'is-picked': m.driver.id === modelValue }]"
        @mousedown.prevent="pick(m.driver)"
        @mousemove="active = i"
      >
        <span class="unit">{{ m.driver.unit || '—' }}</span>
        <span class="name cb-ellipsis">{{ m.driver.name }}</span>
        <span class="company cb-ellipsis">{{ m.company }}<template v-if="m.driver.status === 'INACTIVE'"> · inactive</template></span>
      </li>
      <li v-if="!matches.length" class="none">No driver matches “{{ text }}”.</li>
    </ul>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { driverLabel } from '../utils/format';

const props = defineProps({
  // The picked driver's id ('' = none)
  modelValue: { type: String, default: '' },
  drivers: { type: Array, required: true },
  companies: { type: Array, default: () => [] },
  inputId: { type: String, default: 'driver-picker' },
  placeholder: { type: String, default: 'Type a unit or driver name' },
  // Shown when the picked driver is no longer on the list (e.g. deleted)
  fallbackText: { type: String, default: '' }
});
const emit = defineEmits(['update:modelValue']);

const MAX_SHOWN = 50;
const rootRef = ref(null);
const inputRef = ref(null);
const open = ref(false);
const active = ref(0);

const companyName = computed(() => new Map(props.companies.map(c => [c.id, c.name])));
const picked = computed(() => props.drivers.find(d => d.id === props.modelValue) || null);
const labelOf = (d) => driverLabel(d);
const text = ref(picked.value ? labelOf(picked.value) : props.fallbackText);

watch(picked, (d) => { if (d) text.value = labelOf(d); });

// Unit numbers starting with what was typed come first, then any other match
const matches = computed(() => {
  const q = text.value.trim().toLowerCase();
  const all = props.drivers.map(d => ({ driver: d, company: companyName.value.get(d.companyId) || '' }));
  if (!q || (picked.value && text.value === labelOf(picked.value))) return all.slice(0, MAX_SHOWN);
  const score = ({ driver: d, company }) => {
    const unit = String(d.unit || '').toLowerCase();
    if (unit === q) return 0;
    if (unit.startsWith(q)) return 1;
    if (d.name.toLowerCase().startsWith(q)) return 2;
    if (`${unit} ${d.name} ${company}`.toLowerCase().includes(q)) return 3;
    return 9;
  };
  return all
    .map(m => ({ ...m, s: score(m) }))
    .filter(m => m.s < 9)
    .sort((a, b) => a.s - b.s)
    .slice(0, MAX_SHOWN);
});

function openList() {
  open.value = true;
  active.value = Math.max(0, matches.value.findIndex(m => m.driver.id === props.modelValue));
}

function onType() {
  // Typing over a picked driver un-picks it until a new one is chosen
  if (props.modelValue) emit('update:modelValue', '');
  open.value = true;
  active.value = 0;
}

function move(step) {
  if (!open.value) { openList(); return; }
  const n = matches.value.length;
  if (n) active.value = (active.value + step + n) % n;
}

function pick(d) {
  emit('update:modelValue', d.id);
  text.value = labelOf(d);
  open.value = false;
}

function onEnter(e) {
  if (!open.value) return;
  e.preventDefault();
  const m = matches.value[active.value];
  if (m) pick(m.driver);
}

function onEscape(e) {
  if (!open.value) return;
  e.stopPropagation();
  open.value = false;
}

// Leaving the box: an exact unit or name match is picked, otherwise the picked one comes back
function onBlur() {
  open.value = false;
  if (props.modelValue) {
    if (picked.value) text.value = labelOf(picked.value);
    return;
  }
  const q = text.value.trim().toLowerCase();
  const exact = q && props.drivers.filter(d => String(d.unit || '').toLowerCase() === q || d.name.toLowerCase() === q || labelOf(d).toLowerCase() === q);
  if (exact && exact.length === 1) pick(exact[0]);
}

defineExpose({ focus: () => inputRef.value?.focus() });
</script>

<style scoped>
.picker { position: relative; min-width: 0; }
.list {
  position: absolute; left: 0; right: 0; top: calc(100% + 2px); z-index: 70; max-height: 260px; overflow-y: auto;
  margin: 0; padding: 4px 0; list-style: none;
  background: var(--color-neutral-100); border: 1px solid var(--color-divider); box-shadow: var(--shadow-md);
}
.opt { display: grid; grid-template-columns: 64px minmax(0, 1fr) minmax(0, 0.9fr); align-items: center; gap: 8px; padding: 7px 10px; cursor: pointer; font-size: 14px; }
.opt.is-active { background: var(--color-accent-100); }
.opt.is-picked .name { font-weight: 600; }
.unit {
  justify-self: start; font-family: var(--font-heading); font-weight: 600; font-size: 13px; padding: 0 6px;
  color: var(--color-accent-800); background: var(--color-accent-100); border: 1px solid var(--color-accent-200);
}
.company { font-size: 12px; color: var(--color-neutral-700); }
.none { padding: 10px; font-size: 13px; color: var(--color-neutral-700); }
</style>
