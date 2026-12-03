<template>
  <!-- One click copies the value (trailer, shipping docs) to the clipboard -->
  <button
    v-if="hasValue"
    type="button"
    :class="['copy', { 'is-copied': copied }]"
    :title="copied ? 'Copied' : `Click to copy ${value}`"
    :aria-label="`Copy ${what ? `${what} ` : ''}${value}`"
    @click.stop="copy"
  >
    <span class="copy-text"><slot>{{ value }}</slot></span>
    <svg v-if="!copied" class="copy-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="13" height="13" x="9" y="9" rx="1" /><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></svg>
    <span v-else class="copied-tag">Copied</span>
  </button>
  <span v-else class="copy-none"><slot>none</slot></span>
  <span class="sr-only" aria-live="polite">{{ copied ? `${value} copied` : '' }}</span>
</template>

<script setup>
import { ref, computed, onUnmounted } from 'vue';

const props = defineProps({
  // The exact text that goes to the clipboard (what the ELD stores, e.g. Bobtail or na)
  value: { type: [String, Number], default: null },
  // For screen readers: "trailer", "shipping docs"
  what: { type: String, default: '' }
});

const hasValue = computed(() => props.value !== null && props.value !== undefined && String(props.value) !== '');
const copied = ref(false);
let timer = null;

// Clipboard API where allowed, else the older copy command
async function writeText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch (e) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
}

async function copy() {
  await writeText(String(props.value));
  copied.value = true;
  clearTimeout(timer);
  timer = setTimeout(() => { copied.value = false; }, 1500);
}

onUnmounted(() => clearTimeout(timer));
</script>

<style scoped>
.copy {
  display: inline-flex; align-items: center; gap: 6px; max-width: 100%; padding: 2px 6px; margin: -2px -6px;
  font: inherit; color: inherit; text-align: left; cursor: copy;
  border: 1px solid transparent; background: transparent;
}
.copy:hover { border-color: var(--color-accent-400); background: var(--color-accent-100); }
.copy:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 1px; }
.copy.is-copied { border-color: var(--color-accent); background: var(--color-accent-100); }
.copy-text { min-width: 0; overflow-wrap: anywhere; }
.copy-icon { flex-shrink: 0; opacity: 0.45; }
.copy:hover .copy-icon { opacity: 1; }
.copied-tag { flex-shrink: 0; font-family: var(--font-body); font-size: 11px; font-weight: 600; letter-spacing: 0.04em; color: var(--color-accent-700); }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
</style>
