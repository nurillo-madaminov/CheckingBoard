import { ref, watch } from 'vue';

/**
 * LIGHT / DARK MODE: 'system' follows the device, 'light' and 'dark' are fixed.
 * The choice is remembered in this browser and shown as data-theme on <html>
 * (no attribute = follow the device); the colours are in assets/industry.css.
 * index.html applies the saved choice before the app loads, so there is no flash.
 */
const KEY = 'checkingboard_theme';
export const THEMES = [
  { id: 'system', label: 'Device' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' }
];

function saved() {
  try {
    const t = localStorage.getItem(KEY);
    return THEMES.some(x => x.id === t) ? t : 'system';
  } catch (e) {
    return 'system';
  }
}

export const theme = ref(saved());

function apply(t) {
  const root = document.documentElement;
  if (t === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', t);
}

watch(theme, (t) => {
  apply(t);
  try {
    if (t === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, t);
  } catch (e) {
    // Not remembered; it still applies now
  }
}, { immediate: true });

export function setTheme(t) {
  if (THEMES.some(x => x.id === t)) theme.value = t;
}

// Is the page dark right now (the choice, or the device when following it)?
const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const deviceDark = ref(!!media?.matches);
media?.addEventListener?.('change', (e) => { deviceDark.value = e.matches; });
export function isDark() {
  return theme.value === 'dark' || (theme.value === 'system' && deviceDark.value);
}

// The sidebar button: flips between light and dark from whatever shows now
export function toggleTheme() {
  theme.value = isDark() ? 'light' : 'dark';
}
