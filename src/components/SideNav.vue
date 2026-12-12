<template>
  <aside :class="['side', 'cb-chrome', 'cb-scroll', { 'is-collapsed': collapsed }]">
    <!-- Brand + open / close -->
    <div class="brand">
      <span class="brand-mark">CB</span>
      <div class="brand-text fade">
        <span class="brand-name">CheckingBoard</span>
        <span class="brand-team">{{ teamName || 'Team' }}</span>
      </div>
      <button
        class="collapse-btn"
        :title="collapsed ? 'Open sidebar' : 'Close sidebar'"
        :aria-label="collapsed ? 'Open sidebar' : 'Close sidebar'"
        @click="$emit('update:collapsed', !collapsed)"
      >
        <svg v-if="collapsed" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m6 17 5-5-5-5" /><path d="m13 17 5-5-5-5" /></svg>
        <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m11 17-5-5 5-5" /><path d="m18 17-5-5 5-5" /></svg>
      </button>
    </div>

    <!-- Sections, most used first -->
    <nav class="nav" aria-label="Main">
      <button
        v-for="item in items"
        :key="item.id"
        :class="['nav-item', { 'is-on': activeView === item.id }]"
        :title="item.title"
        :aria-current="activeView === item.id ? 'page' : null"
        @click="$emit('navigate', item.id)"
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" v-html="item.icon"></svg>
        <span class="nav-label fade">{{ item.label }}</span>
        <span v-if="item.count !== undefined" class="nav-count fade">{{ item.count }}</span>
      </button>
    </nav>

    <!-- Shift on duty -->
    <div class="block fade">
      <div class="row-between">
        <span class="kicker">On duty</span>
        <span class="dim">{{ duty.left }}</span>
      </div>
      <div class="duty">
        <div class="row-between">
          <span class="duty-label">{{ dutyShift.label }}</span>
          <span class="duty-range">{{ dutyHours }}</span>
        </div>
        <span class="duty-bar"><span :style="{ width: `${duty.pct}%` }"></span></span>
      </div>
      <!-- Everyone online now: the shift on duty first, then the rest -->
      <div class="tall-only duty-staff">
        <div class="row-between">
          <span class="kicker">Online now</span>
          <span class="dim">{{ onlineStaff.length }}</span>
        </div>
        <div v-for="p in onlineStaff" :key="p.id" class="duty-person">
          <span :class="['cb-avatar', 'duty-avatar', { 'is-off-duty': !p.onDuty }]">{{ p.initials }}</span>
          <div class="duty-person-text">
            <span class="cb-ellipsis duty-name">{{ p.name }}</span>
            <span class="dim small cb-ellipsis">{{ p.detail }}</span>
          </div>
        </div>
        <span v-if="!onlineStaff.length" class="dim small">Nobody online</span>
      </div>
    </div>

    <!-- Clocks -->
    <div class="block clocks tall-only fade">
      <div class="clock"><span class="kicker">Tashkent</span><span class="clock-time">{{ clocks.tas }}</span></div>
      <div class="clock"><span class="kicker">Eastern</span><span class="clock-time">{{ clocks.et }}</span></div>
    </div>

    <div class="cb-spacer"></div>

    <div class="live tall-only" :title="isLive ? 'Live · synced with your team' : 'Connecting to live updates…'">
      <span :class="['live-dot', { 'is-live': isLive }]"></span>
      <span class="fade">{{ isLive ? 'Live · synced with your team' : 'Connecting to live updates…' }}</span>
    </div>

    <!-- Me -->
    <div class="me">
      <button :class="['me-btn', { 'is-on': activeView === 'settings' }]" title="My account" @click="$emit('navigate', 'account')">
        <span class="cb-avatar me-avatar">{{ myInitials }}</span>
        <span class="me-text fade">
          <span class="cb-ellipsis me-name">{{ currentUser?.displayName }}</span>
          <span class="cb-ellipsis dim small me-role">{{ roleLabel(currentUser?.role) }}</span>
        </span>
      </button>
      <!-- Light / dark mode (Device / Light / Dark is in My account) -->
      <button class="signout theme-btn" :title="dark ? 'Switch to light mode' : 'Switch to dark mode'" :aria-label="dark ? 'Switch to light mode' : 'Switch to dark mode'" @click="toggleTheme">
        <svg v-if="dark" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></svg>
        <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" /></svg>
      </button>
      <button class="signout" title="Sign out" @click="$emit('logout')">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" x2="9" y1="12" y2="12" /></svg>
      </button>
    </div>
  </aside>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { getShiftConfig, shiftProgress, shiftHours, shiftOn, hasSchedule, clockTashkent, clockEastern } from '../config/shifts';
import { initials } from '../utils/format';
import { canManage, roleLabel } from '../config/roles';
import { isDark, toggleTheme } from '../services/themeService';

const props = defineProps({
  activeView: { type: String, default: 'fleet' },
  currentUser: { type: Object, default: null },
  teamName: { type: String, default: '' },
  isLive: { type: Boolean, default: false },
  boardCount: { type: Number, default: 0 },
  // Today's action records (staff: their own and their shift-mates', manager: the team)
  todayActivities: { type: Array, default: () => [] },
  roster: { type: Array, default: () => [] },
  // Staff ids with the app open right now
  onlineIds: { type: Set, default: () => new Set() },
  // Closed = a slim icon rail
  collapsed: { type: Boolean, default: false },
  // ELD page (Dispatch Brain): shown when this account has access; count = ELD differences
  showEld: { type: Boolean, default: false },
  eldCount: { type: Number, default: null }
});

defineEmits(['navigate', 'logout', 'update:collapsed']);

const now = ref(new Date());
let timer = null;
onMounted(() => { timer = setInterval(() => { now.value = new Date(); }, 15000); });
onUnmounted(() => clearInterval(timer));

const isManager = computed(() => canManage(props.currentUser?.role));

const ICONS = {
  board: '<rect width="18" height="18" x="3" y="3" rx="1" /><path d="M3 9h18" /><path d="M3 15h18" /><path d="M9 3v18" />',
  fleet: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" /><path d="M15 18H9" /><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14" /><circle cx="17" cy="18" r="2" /><circle cx="7" cy="18" r="2" />',
  staff: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />',
  reports: '<path d="M3 3v16a2 2 0 0 0 2 2h16" /><path d="M18 17V9" /><path d="M13 17V5" /><path d="M8 17v-3" />',
  events: '<path d="M9 2h6a1 1 0 0 1 1 1v2H8V3a1 1 0 0 1 1-1z" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><path d="M12 11v4" /><path d="M12 18h.01" />',
  eld: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" />',
  settings: '<path d="M20 7h-9" /><path d="M14 17H5" /><circle cx="17" cy="17" r="3" /><circle cx="7" cy="7" r="3" />'
};

// Board, ELD, Fleet, Staff, Reports, Events, Settings (Staff is for managers and supervisors)
const items = computed(() => [
  { id: 'board', label: 'Board', title: 'Board: live checking', count: props.boardCount },
  ...(props.showEld ? [
    { id: 'eld', label: 'ELD', title: 'ELD: check against Telegram, search, assistant', count: props.eldCount ?? undefined }
  ] : []),
  { id: 'fleet', label: 'Fleet', title: 'Fleet: drivers and companies' },
  ...(isManager.value ? [{ id: 'staff', label: 'Staff', title: 'Staff: today, schedule, attendance, members' }] : []),
  { id: 'reports', label: 'Reports', title: 'Reports: activity and statistics', count: logsToday.value },
  { id: 'events', label: 'Events', title: 'Events: inspections and accidents' },
  { id: 'settings', label: 'Settings', title: 'Settings: account, rules, office, extensions' }
].map(item => ({ ...item, icon: ICONS[item.id] })));
const myInitials = computed(() => initials(props.currentUser?.displayName));
const duty = computed(() => shiftProgress(now.value));
const dutyShift = computed(() => getShiftConfig(duty.value.code));
const dutyHours = computed(() => shiftHours(duty.value.code, duty.value.day).tashkent);
const clocks = computed(() => ({ tas: clockTashkent(now.value), et: clockEastern(now.value) }));
const logsToday = computed(() => props.todayActivities.length);
const dark = computed(() => isDark());

// Everyone with the app open right now (not everyone scheduled), whatever their shift:
// the shift on duty first with its action counts, then the rest by name with their shift or role
const onlineStaff = computed(() => {
  const day = duty.value.day;
  return props.roster
    .filter(p => p.isActive && props.onlineIds.has(p.id))
    .map(p => {
      // Their shift on the work day of the shift on duty ('' on a day off)
      const shiftToday = shiftOn(p.id, day);
      const onDuty = shiftToday === duty.value.code;
      const count = props.todayActivities.filter(a =>
        a.staff_user_id === p.id && a.shift_code === duty.value.code && a.shift_date === day
      ).length;
      return {
        id: p.id,
        name: p.displayName,
        initials: initials(p.displayName),
        onDuty,
        detail: onDuty
          ? `${count} ${count === 1 ? 'action' : 'actions'} this shift`
          : (shiftToday ? `${getShiftConfig(shiftToday).label} shift` : hasSchedule(p.id) ? 'Day off' : roleLabel(p.role))
      };
    })
    .sort((a, b) => (b.onDuty - a.onDuty) || a.name.localeCompare(b.name));
});
</script>

<style scoped>
.side {
  width: 236px; flex-shrink: 0; display: flex; flex-direction: column; min-height: 0;
  overflow-y: auto; overflow-x: hidden;
  background: var(--color-accent-900); color: var(--color-bg);
}
.brand { display: flex; align-items: center; gap: 10px; padding: 18px 16px 16px; }
.brand-mark {
  width: 32px; height: 32px; display: grid; place-items: center; flex-shrink: 0;
  background: var(--color-accent); font-family: var(--font-heading); font-weight: 600; font-size: 14px;
}
.brand-text { display: flex; flex-direction: column; line-height: 1.15; min-width: 0; }
.brand-name { font-family: var(--font-heading); font-weight: 600; font-size: 17px; }
.brand-team { font-size: 12px; color: var(--color-accent-300); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.nav { display: flex; flex-direction: column; gap: 2px; padding: 6px 8px; }
.nav-item {
  display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 10px;
  border: 0; cursor: pointer; font: inherit; font-size: 14px; font-weight: 500; text-align: left;
  background: transparent; color: var(--color-accent-200);
}
.nav-item:hover { background: color-mix(in srgb, var(--color-accent-800) 60%, transparent); color: var(--color-bg); }
.nav-item.is-on { background: var(--color-accent-800); color: var(--color-bg); box-shadow: inset 2px 0 0 var(--color-accent-400); }
.nav-label { flex: 1; }
.nav-count { font-size: 12px; color: var(--color-accent-300); }

.block {
  margin: 18px 16px 0; padding-top: 16px; border-top: 1px solid var(--color-accent-800);
  display: flex; flex-direction: column; gap: 12px;
}
/* Wraps in the narrower sidebar (≤1240px) instead of pushing the hours past the edge */
.row-between { display: flex; justify-content: space-between; align-items: baseline; gap: 0 8px; flex-wrap: wrap; }
.kicker { font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--color-accent-300); }
.dim { font-size: 12px; color: var(--color-accent-300); }
.small { font-size: 11px; }
.duty { display: flex; flex-direction: column; gap: 6px; }
.duty-label { font-family: var(--font-heading); font-weight: 600; font-size: 20px; text-transform: uppercase; }
.duty-range { font-family: var(--font-heading); font-size: 14px; color: var(--color-accent-200); }
.duty-bar { display: block; height: 3px; background: var(--color-accent-800); }
.duty-bar > span { display: block; height: 100%; background: var(--color-accent-400); }
.duty-staff { display: flex; flex-direction: column; gap: 12px; }
.duty-person { display: flex; align-items: center; gap: 10px; }
.duty-avatar { width: 28px; height: 28px; font-size: 12px; background: var(--color-accent-700); color: var(--color-bg); }
.duty-avatar.is-off-duty { background: var(--color-accent-800); color: var(--color-accent-200); }
.duty-person-text { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.2; }
.duty-name { font-size: 13px; font-weight: 500; }

.clocks { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.clock { display: flex; flex-direction: column; gap: 2px; }
.clock-time { font-family: var(--font-heading); font-size: 24px; line-height: 1; }

.live { display: flex; align-items: center; gap: 6px; padding: 0 16px 10px; font-size: 12px; color: var(--color-accent-300); }
.live-dot { width: 6px; height: 6px; background: var(--color-neutral-600); }
.live-dot.is-live { background: var(--color-accent-400); }

.me { display: flex; align-items: center; gap: 4px; padding: 10px 8px 10px 12px; border-top: 1px solid var(--color-accent-800); }
.me-btn {
  flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; padding: 6px 4px;
  border: 0; background: transparent; color: inherit; cursor: pointer; text-align: left; font: inherit;
}
.me-btn:hover, .signout:hover { background: var(--color-accent-800); }
.me-btn.is-on { background: var(--color-accent-800); box-shadow: inset 2px 0 0 var(--color-accent-400); }
.me-avatar { width: 32px; height: 32px; font-size: 13px; }
.me-text { display: flex; flex-direction: column; min-width: 0; overflow: hidden; line-height: 1.2; }
.me-name { font-size: 13px; font-weight: 500; }
.me-role { text-transform: capitalize; }
.signout {
  width: 32px; height: 32px; display: grid; place-items: center; flex-shrink: 0;
  border: 0; background: transparent; color: var(--color-accent-300); cursor: pointer;
}
.signout:hover { color: var(--color-bg); }

.collapse-btn {
  margin-left: auto; width: 28px; height: 28px; flex-shrink: 0; display: grid; place-items: center;
  border: 0; background: transparent; color: var(--color-accent-300); cursor: pointer;
}
.collapse-btn:hover { background: var(--color-accent-800); color: var(--color-bg); }

/* Closed: a slim rail of icons; labels show as tooltips.
   Only the width animates. Every child keeps the open sidebar's width and is clipped,
   icons sit on the rail's center line, and text just fades, so nothing reflows mid-animation. */
.side {
  --side-w: 236px; --ease: 200ms cubic-bezier(0.2, 0, 0, 1);
  width: var(--side-w); position: relative; transition: width var(--ease);
}
@media (max-width: 1240px) { .side { --side-w: 200px; } }
.side.is-collapsed { width: 60px; }
.side > * { width: var(--side-w); flex-shrink: 0; box-sizing: border-box; }
.side > .cb-spacer { flex: 1 1 auto; }
.side > .block { width: calc(var(--side-w) - 32px); }
.fade { white-space: nowrap; transition: opacity 140ms ease 60ms, visibility 0s; }
.side.is-collapsed .fade { opacity: 0; visibility: hidden; pointer-events: none; transition: opacity 80ms ease, visibility 0s 200ms; }

/* Scrolls (short windows) without a scrollbar: one would eat into the 60px rail and clip the open sidebar */
.side { scrollbar-width: none; }
.side::-webkit-scrollbar { width: 0; height: 0; }

/* Brand: the mark stays put (top-aligned, so the taller closed header doesn't move it);
   the open / close button slides under it */
.brand { position: relative; height: 66px; padding: 18px 14px 16px; align-items: flex-start; transition: height var(--ease); }
.side.is-collapsed .brand { height: 100px; }
.brand-text { padding-right: 36px; }
.collapse-btn { position: absolute; top: 20px; left: calc(var(--side-w) - 44px); margin: 0; transition: left var(--ease), top var(--ease); }
.side.is-collapsed .collapse-btn { left: 16px; top: 58px; }

/* Nav: the same left padding open and closed puts each icon on the rail's center line */
.nav-item { padding-left: 13px; position: relative; }
/* The hidden labels still take room, so without this the icon is squeezed to nothing when closed */
.nav-item > svg { flex-shrink: 0; }
.side.is-collapsed .nav-item { width: 44px; }
.side.is-collapsed .live { padding-left: 27px; }

/* Me: the theme and sign-out buttons sit right of the name, and stack above the avatar when closed */
.me { position: relative; padding: 10px 8px 10px 14px; transition: padding-top var(--ease); }
.me-btn { padding: 0; margin-right: 72px; }
.side.is-collapsed .me { padding-top: 86px; }
.side.is-collapsed .me-btn { flex: none; width: 32px; overflow: hidden; margin-right: 0; }
.signout { position: absolute; top: 10px; left: calc(var(--side-w) - 40px); transition: left var(--ease), top var(--ease); }
.theme-btn { left: calc(var(--side-w) - 74px); }
.side.is-collapsed .signout { left: 14px; top: 46px; }
.side.is-collapsed .theme-btn { top: 10px; }
@media (max-height: 720px) { .tall-only { display: none; } }
</style>
