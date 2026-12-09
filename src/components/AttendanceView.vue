<template>
  <!-- A tab of the Staff page: who came in, late or missed, for a whole week at a glance -->
  <div class="attendance">
    <div class="att-head">
      <span class="cb-sub">{{ weekLabel }} · times in Tashkent · late = more than {{ lateAfter }} min after the start (Settings) · updates live</span>
      <div class="cb-spacer"></div>
      <div class="stepper">
        <button type="button" class="btn btn-ghost btn-icon step" title="Previous week" @click="shiftWeek(-1)">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6" /></svg>
        </button>
        <button type="button" class="week-btn" :disabled="weekStart === thisWeek" title="Back to this week" @click="weekStart = thisWeek">
          {{ weekStart === thisWeek ? 'This week' : 'Go to this week' }}
        </button>
        <button type="button" class="btn btn-ghost btn-icon step" title="Next week" :disabled="weekStart >= thisWeek" @click="shiftWeek(1)">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6" /></svg>
        </button>
      </div>
    </div>

    <div v-if="errorMessage" class="cb-error">{{ errorMessage }}</div>

    <div class="cb-panel week">
      <div class="legend" aria-label="Legend">
        <span v-for="l in LEGEND" :key="l.state" class="legend-item"><span :class="['swatch', `is-${l.state}`]"></span>{{ l.label }}</span>
      </div>

      <div class="week-scroll cb-scroll">
        <table class="week-table">
          <thead>
            <tr>
              <th class="col-name">Person</th>
              <th v-for="d in days" :key="d.date" :class="['col-day', { 'is-today': d.date === today, 'is-weekend': d.iso >= 6 }]">
                <span class="th-day">{{ d.short }}</span>
                <span class="th-date">{{ d.dateLabel }}</span>
              </th>
              <th class="col-num" title="Shifts checked in on time">On time</th>
              <th class="col-num" title="Shifts checked in late">Late</th>
              <th class="col-num" title="Scheduled shifts with no check-in">Missed</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in grid" :key="row.id">
              <td class="col-name">
                <span class="person">
                  <span class="cb-avatar avatar">{{ initials(row.name) }}</span>
                  <span class="cb-ellipsis">{{ row.name }}</span>
                </span>
              </td>
              <td v-for="c in row.cells" :key="c.date" :class="['col-day', { 'is-today': c.date === today }]">
                <button
                  v-if="c.state !== 'off'"
                  type="button"
                  :class="['cell', `is-${c.state}`, { 'is-picked': picked && picked.staffId === row.id && picked.date === c.date }]"
                  :title="c.title"
                  @click="pick(row, c)"
                >
                  <span class="cell-top">{{ c.shiftLabel }}<span v-if="c.extra" class="cell-extra">+{{ c.extra }}</span></span>
                  <span class="cell-main">{{ c.main }}</span>
                </button>
                <span v-else class="cell is-off" :title="`${row.name}: day off`"><span class="cell-main">Off</span></span>
              </td>
              <td class="col-num">{{ row.onTime || '—' }}</td>
              <td :class="['col-num', { 'is-signal': row.late }]">{{ row.late || '—' }}</td>
              <td :class="['col-num', { 'is-signal': row.missed }]">{{ row.missed || '—' }}</td>
            </tr>
            <tr v-if="!grid.length && !isLoading"><td :colspan="11" class="empty">Nobody who checks in is on the schedule yet. Plan the week in Schedule.</td></tr>
          </tbody>
          <!-- Per day: who is in out of who is expected, late and missed -->
          <tfoot v-if="grid.length">
            <tr>
              <td class="col-name foot-label">Checked in</td>
              <td v-for="t in dayTotals" :key="t.date" :class="['col-day', { 'is-today': t.date === today }]">
                <span v-if="t.date > today && t.expected" class="foot-note">{{ t.expected }} planned</span>
                <template v-else-if="t.expected || t.in">
                  <span class="foot-total">{{ t.in }}<span class="of">/{{ t.expected }}</span></span>
                  <span v-if="t.late" class="foot-note is-signal">{{ t.late }} late</span>
                  <span v-if="t.missed" class="foot-note is-signal">{{ t.missed }} missed</span>
                </template>
                <span v-else class="foot-note">—</span>
              </td>
              <td class="col-num">{{ totals.onTime }}</td>
              <td :class="['col-num', { 'is-signal': totals.late }]">{{ totals.late }}</td>
              <td :class="['col-num', { 'is-signal': totals.missed }]">{{ totals.missed }}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <!-- The picked cell in full -->
      <div v-if="pickedInfo" class="detail" role="status">
        <div class="detail-head">
          <span class="detail-title">{{ pickedInfo.name }} · {{ pickedInfo.dayLabel }}</span>
          <button type="button" class="btn btn-ghost btn-icon" aria-label="Close details" @click="picked = null">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>
        <div v-for="(d, i) in pickedInfo.lines" :key="i" class="detail-grid">
          <div><span class="k">Shift</span><span>{{ d.shift }}</span></div>
          <div><span class="k">In</span><span>{{ d.in }}</span></div>
          <div><span class="k">Out</span><span>{{ d.out }}</span></div>
          <div><span class="k">Status</span><span :class="{ 'is-signal': d.bad }">{{ d.status }}</span></div>
          <div v-if="d.dist"><span class="k">From office</span><span>{{ d.dist }}</span></div>
        </div>
      </div>
      <span v-else class="cb-sub small">Pick a day to see its check-in and check-out times (also in US Eastern) and the distance from the office. "Off" follows the current schedule.</span>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { fetchAttendance, fetchAttendanceRules, formatMinutesSpan } from '../services/attendanceService';
import { activeStaffProfiles, loadTeamRoster, loadShiftHours } from '../services/authService';
import {
  WEEKDAYS, getShiftConfig, shiftOn, shiftRunOn, currentWorkDay, addDays, isoWeekday,
  formatWorkDay, formatTashkentClock, formatEasternClock
} from '../config/shifts';
import { checksIn } from '../config/roles';
import { initials } from '../utils/format';

const props = defineProps({
  // Bumped by the app when a check-in / check-out arrives live
  refreshKey: { type: Number, default: 0 }
});

const LEGEND = [
  { state: 'ontime', label: 'On time' },
  { state: 'late', label: 'Late' },
  { state: 'missed', label: 'Missed' },
  { state: 'in', label: 'In now' },
  { state: 'due', label: 'Upcoming / due' },
  { state: 'off', label: 'Day off' }
];

const now = ref(new Date());
const records = ref([]);
const lateAfter = ref(15);
const isLoading = ref(false);
const errorMessage = ref('');
const picked = ref(null); // { staffId, date }
let loadSeq = 0;
let timer = null;

const mondayOf = day => addDays(day, 1 - isoWeekday(day));
const today = computed(() => currentWorkDay(now.value));
const thisWeek = computed(() => mondayOf(today.value));
const weekStart = ref(mondayOf(currentWorkDay()));

function shiftWeek(n) {
  const next = addDays(weekStart.value, 7 * n);
  if (next <= thisWeek.value) weekStart.value = next;
}

const shortDate = day => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
};
const days = computed(() => WEEKDAYS.map((w, i) => {
  const date = addDays(weekStart.value, i);
  return { ...w, date, dateLabel: shortDate(date) };
}));
const weekLabel = computed(() => `${shortDate(weekStart.value)} – ${shortDate(addDays(weekStart.value, 6))}`);

// People who check in, in the schedule's order; anyone with a check-in this week is listed too
const roster = computed(() => {
  const withRecords = new Set(records.value.map(r => r.staff_id));
  return activeStaffProfiles.value
    .filter(p => checksIn(p.role) && (WEEKDAYS.some(d => shiftSchedule(p.id, d.iso)) || withRecords.has(p.id)))
    .sort((a, b) => ((a.scheduleOrder ?? Infinity) - (b.scheduleOrder ?? Infinity)) || a.displayName.localeCompare(b.displayName));
});
// Scheduled shift on a weekday (the schedule is weekly)
function shiftSchedule(staffId, iso) {
  return shiftOn(staffId, addDays(weekStart.value, iso - 1));
}

const lateText = r => `Late ${formatMinutesSpan(r.late_min)}`;
const isOpen = r => !r.check_out_at && Date.parse(r.shift_end) + 8 * 3600e3 > now.value.getTime();

// One cell: what happened (or will) for a person on a day
function cellOf(person, date) {
  const recs = records.value
    .filter(r => r.staff_id === person.id && r.shift_date === date)
    .sort((a, b) => Date.parse(a.check_in_at) - Date.parse(b.check_in_at));
  const base = { date, extra: Math.max(0, recs.length - 1), recs };
  if (recs.length) {
    const r = recs[0];
    const shiftLabel = getShiftConfig(r.shift_code).label;
    const inAt = formatTashkentClock(r.check_in_at);
    if (!r.check_out_at && isOpen(r)) {
      return { ...base, state: r.is_late ? 'late' : 'in', shiftLabel, main: r.is_late ? `${lateText(r)} · in` : `In ${inAt}`, title: `${person.displayName}: in since ${inAt}${r.is_late ? ` (${lateText(r).toLowerCase()})` : ''}` };
    }
    const out = r.check_out_at ? formatTashkentClock(r.check_out_at) : 'no out';
    return {
      ...base,
      state: r.is_late ? 'late' : 'ontime',
      shiftLabel,
      main: r.is_late ? lateText(r) : `${inAt}–${out}`,
      title: `${person.displayName}: ${inAt} – ${out}${r.is_late ? ` · ${lateText(r).toLowerCase()}` : ' · on time'}`
    };
  }
  const code = shiftOn(person.id, date);
  const run = code && shiftRunOn(code, date);
  if (!run) return { ...base, state: 'off' };
  const shiftLabel = getShiftConfig(code).label;
  const deadline = new Date(run.start.getTime() + lateAfter.value * 60000);
  if (now.value < run.start) {
    return { ...base, state: 'due', shiftLabel, main: `Starts ${formatTashkentClock(run.start)}`, title: `${person.displayName}: ${shiftLabel} starts ${formatTashkentClock(run.start)}`, run };
  }
  if (now.value <= deadline) {
    return { ...base, state: 'due', shiftLabel, main: `Due ${formatTashkentClock(deadline)}`, title: `${person.displayName}: due by ${formatTashkentClock(deadline)}`, run };
  }
  return { ...base, state: 'missed', shiftLabel, main: now.value < run.end ? 'Not in' : 'No check-in', title: `${person.displayName}: no check-in for ${shiftLabel}`, run };
}

const grid = computed(() => roster.value.map(p => {
  const cells = days.value.map(d => cellOf(p, d.date));
  return {
    id: p.id,
    name: p.displayName,
    cells,
    onTime: cells.filter(c => c.state === 'ontime' || c.state === 'in').length,
    late: cells.filter(c => c.state === 'late').length,
    missed: cells.filter(c => c.state === 'missed').length
  };
}));

const dayTotals = computed(() => days.value.map((d, i) => {
  const cells = grid.value.map(r => r.cells[i]);
  const done = cells.filter(c => ['ontime', 'late', 'in'].includes(c.state)).length;
  return {
    date: d.date,
    in: done,
    expected: done + cells.filter(c => c.state === 'missed' || c.state === 'due').length,
    late: cells.filter(c => c.state === 'late').length,
    missed: cells.filter(c => c.state === 'missed').length
  };
}));

const totals = computed(() => ({
  onTime: grid.value.reduce((n, r) => n + r.onTime, 0),
  late: grid.value.reduce((n, r) => n + r.late, 0),
  missed: grid.value.reduce((n, r) => n + r.missed, 0)
}));

function pick(row, cell) {
  picked.value = picked.value?.staffId === row.id && picked.value.date === cell.date ? null : { staffId: row.id, date: cell.date };
}

const pickedInfo = computed(() => {
  if (!picked.value) return null;
  const row = grid.value.find(r => r.id === picked.value.staffId);
  const cell = row?.cells.find(c => c.date === picked.value.date);
  if (!cell || cell.state === 'off') return null;
  const both = iso => `${formatTashkentClock(iso)} (${formatEasternClock(iso)} ET)`;
  const lines = cell.recs.length
    ? cell.recs.map(r => ({
      shift: `${getShiftConfig(r.shift_code).label} ${formatTashkentClock(r.shift_start)}–${formatTashkentClock(r.shift_end)}`,
      in: both(r.check_in_at),
      out: r.check_out_at ? both(r.check_out_at) : isOpen(r) ? 'Still in' : 'No check-out',
      status: r.is_late ? lateText(r) : 'On time',
      bad: r.is_late,
      dist: `${Math.round(r.check_in_distance_m)} m${r.check_out_distance_m !== null && r.check_out_distance_m !== undefined ? ` / ${Math.round(r.check_out_distance_m)} m` : ''}`
    }))
    : [{
      shift: `${cell.shiftLabel} ${formatTashkentClock(cell.run.start)}–${formatTashkentClock(cell.run.end)}`,
      in: '—',
      out: '—',
      status: cell.state === 'missed' ? 'No check-in' : cell.main,
      bad: cell.state === 'missed',
      dist: ''
    }];
  return { name: row.name, dayLabel: formatWorkDay(cell.date), lines };
});

async function load() {
  const seq = ++loadSeq;
  isLoading.value = true;
  errorMessage.value = '';
  try {
    const [list, rules] = await Promise.all([
      fetchAttendance({ fromDate: weekStart.value, toDate: addDays(weekStart.value, 6) }),
      fetchAttendanceRules()
    ]);
    if (seq !== loadSeq) return;
    records.value = list;
    lateAfter.value = rules.lateAfterMin;
  } catch (err) {
    if (seq === loadSeq) errorMessage.value = err.message || 'Could not load attendance';
  } finally {
    if (seq === loadSeq) isLoading.value = false;
  }
}

watch(() => [weekStart.value, props.refreshKey], () => { picked.value = null; load(); });
watch(thisWeek, (next, prev) => { if (weekStart.value === prev) weekStart.value = next; });

onMounted(() => {
  load();
  Promise.all([loadTeamRoster(), loadShiftHours()]).catch(() => {});
  timer = setInterval(() => { now.value = new Date(); }, 30000);
});
onUnmounted(() => clearInterval(timer));
</script>

<style scoped>
.attendance { user-select: text; display: flex; flex-direction: column; gap: 14px; }
.att-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.stepper { display: flex; align-items: center; border: 1px solid var(--color-divider); background: var(--color-neutral-100); }
.step { width: 34px; height: 34px; color: var(--color-text); }
.week-btn {
  border: 0; background: transparent; font-family: var(--font-heading); font-size: 16px; padding: 0 10px; min-width: 120px;
  height: 34px; cursor: pointer; color: var(--color-text);
}
.week-btn:disabled { cursor: default; }
.week-btn:not(:disabled):hover { color: var(--color-accent-700); }

.week { padding: 16px; display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.legend { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 12px; color: var(--color-neutral-700); }
.legend-item { display: inline-flex; align-items: center; gap: 6px; }
.swatch { display: inline-block; width: 14px; height: 14px; border: 1px solid; flex-shrink: 0; }

.week-scroll { overflow-x: auto; }
.week-table { width: 100%; min-width: 980px; border-collapse: collapse; font-size: 13px; }
.week-table th, .week-table td { padding: 4px; border-bottom: 1px solid var(--color-hairline); text-align: left; vertical-align: middle; }
.week-table th { font-size: 11px; font-weight: 500; letter-spacing: 0.08em; text-transform: uppercase; color: var(--color-neutral-700); border-bottom-color: var(--color-divider); }
.week-table tbody tr:last-child td { border-bottom: 0; }
.week-table .is-today { background: var(--color-accent-100); }
.th-day { display: block; }
.th-date { display: block; font-size: 10px; letter-spacing: 0.04em; color: var(--color-neutral-600); text-transform: none; }
th.is-weekend .th-day { color: var(--color-accent-700); }
th.is-today .th-date::after { content: ' · today'; color: var(--color-accent-700); }
.col-name { width: 200px; max-width: 200px; position: sticky; left: 0; z-index: 1; background: var(--color-neutral-100); }
.person { display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 14px; }
.avatar { width: 26px; height: 26px; font-size: 10px; flex-shrink: 0; }
.col-day { min-width: 104px; }
.col-num { width: 62px; text-align: right !important; font-family: var(--font-heading); font-size: 16px; padding-right: 8px !important; }
th.col-num { font-family: inherit; font-size: 11px; }
.is-signal { color: var(--color-signal); }

/* A cell: shift on top, what happened below. Colour carries the state. */
.cell {
  width: 100%; min-height: 42px; display: flex; flex-direction: column; justify-content: center; gap: 1px;
  padding: 4px 8px; border: 1px solid; font: inherit; text-align: left; cursor: pointer;
}
button.cell:hover { border-color: var(--color-text); }
.cell.is-picked { outline: 2px solid var(--color-text); outline-offset: 1px; }
.cell-top { font-size: 10px; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.85; }
.cell-extra { margin-left: 4px; font-weight: 600; }
.cell-main { font-size: 13px; font-weight: 600; white-space: nowrap; }

.is-ontime { background: var(--color-accent-300); color: var(--color-accent-900); border-color: var(--color-accent-500); }
.is-in { background: var(--color-accent-700); color: #fff; border-color: var(--color-accent-800); }
.is-late { background: var(--color-signal); color: #fff; border-color: color-mix(in srgb, var(--color-signal) 80%, #000); }
.is-missed {
  color: var(--color-signal); border-color: var(--color-signal); border-style: dashed;
  background: color-mix(in srgb, var(--color-signal) 10%, var(--color-bg));
}
.is-due { background: var(--color-bg); color: var(--color-neutral-800); border-color: var(--color-neutral-400); }
.cell.is-due .cell-main { font-weight: 500; }
.is-off {
  color: var(--color-neutral-600); border-style: dashed; border-color: var(--color-neutral-400);
  background: var(--color-neutral-100) repeating-linear-gradient(135deg, transparent 0 6px, var(--color-hairline) 6px 7px);
}
.cell.is-off { cursor: default; }
.cell.is-off .cell-main { font-weight: 400; font-style: italic; }
.swatch.is-off { background-image: repeating-linear-gradient(135deg, transparent 0 3px, var(--color-divider) 3px 4px); }

.week-table tfoot td { border-top: 1px solid var(--color-divider); border-bottom: 0; padding-top: 8px; vertical-align: top; }
.foot-label { font-size: 11px; font-weight: 500; letter-spacing: 0.08em; text-transform: uppercase; color: var(--color-neutral-700); }
.foot-total { display: block; font-family: var(--font-heading); font-size: 16px; }
.foot-total .of { font-family: var(--font-body); font-size: 11px; color: var(--color-neutral-500); margin-left: 1px; }
.foot-note { display: block; font-size: 11px; color: var(--color-neutral-600); }
.foot-note.is-signal { color: var(--color-signal); }
.empty { padding: 28px; text-align: center; font-size: 14px; color: var(--color-neutral-700); }

.detail { border: 1px solid var(--color-divider); background: var(--color-bg); padding: 10px 14px; display: flex; flex-direction: column; gap: 8px; }
.detail-head { display: flex; align-items: center; gap: 8px; }
.detail-title { flex: 1; font-family: var(--font-heading); font-weight: 600; font-size: 16px; text-transform: uppercase; }
.detail-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 6px 16px; font-size: 13px; }
.detail-grid > div { display: flex; flex-direction: column; gap: 1px; }
.k { font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--color-neutral-600); }
.small { font-size: 11px; }

@media (max-width: 640px) {
  .stepper { flex: 1 1 100%; justify-content: space-between; }
  .col-name { width: 140px; max-width: 140px; }
  .person .avatar { display: none; }
}
</style>
