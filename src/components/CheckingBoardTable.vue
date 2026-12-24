<template>
  <div :class="['board-page', { 'has-select': canManageFleet }]">
    <!-- Title, search, actions -->
    <div class="top">
      <div class="title-block">
        <h2 class="cb-title">Board</h2>
        <span class="cb-sub">{{ currentTab.subtitle }}</span>
      </div>
      <div class="cb-spacer"></div>
      <div class="search">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class="search-icon"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
        <input
          ref="searchRef"
          :value="searchQuery"
          class="input search-input"
          placeholder="Search driver, unit, company"
          @input="$emit('update:searchQuery', $event.target.value)"
          @keydown.esc.stop="onSearchEscape"
        />
        <!-- ✕ clears the search at once (Esc does the same); "/" hint while empty -->
        <button v-if="searchQuery" class="search-clear" title="Clear search (Esc)" @click="clearSearch">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
        </button>
        <span v-else class="cb-key search-key">/</span>
      </div>
      <!-- Managers and supervisors: start a new check round (statuses stay) -->
      <button
        v-if="canManageFleet"
        type="button"
        class="btn btn-secondary uncheck-all"
        title="Mark every active driver as not checked, so a new check round starts"
        @click="$emit('mark-all-unchecked')"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /></svg>
        Mark all not checked
      </button>
    </div>

    <!-- One scroller: the cards scroll away, the block below them (status filters, bars,
         column head) stays at the top and the company rows stick under it -->
    <div class="board">
      <div
        ref="scrollRef"
        class="cb-scroll board-scroll"
        :style="{ '--stick-h': `${stickHeight}px`, '--view-w': `${viewWidth}px` }"
        @scroll="rememberScroll"
        @dragover.prevent
        @drop.prevent="onContainerDrop"
      >
        <div class="board-inner">
          <!-- KPI strip -->
          <div class="kpis pinned-x">
            <div class="cb-panel kpi">
              <div class="kpi-head"><span class="cb-label">Active drivers</span><span class="kpi-side">{{ kpi.carriers }}</span></div>
              <span class="cb-num kpi-num">{{ kpi.active }}</span>
              <div class="mix">
                <span v-for="m in kpi.mix" :key="m.id" :title="m.title" :style="{ width: `${m.pct}%`, background: m.color }"></span>
              </div>
            </div>
            <div class="cb-panel kpi">
              <div class="kpi-head"><span class="cb-label">Checked in last hour</span><span class="kpi-side">{{ kpi.withinPct }}%</span></div>
              <span class="cb-num kpi-num">{{ kpi.within }}<span class="kpi-of"> / {{ kpi.active }}</span></span>
              <span class="cb-bar kpi-bar"><span :style="{ width: `${kpi.withinPct}%`, background: 'var(--color-accent)' }"></span></span>
            </div>
            <button :class="['cb-panel', 'kpi', 'kpi-btn', { 'is-alert': kpi.overdue.length }]" @click="jumpToOldest">
              <div class="kpi-head"><span class="cb-label">Overdue · 4h+</span><span class="kpi-side">Jump to oldest →</span></div>
              <span :class="['cb-num', 'kpi-num', { 'is-signal': kpi.overdue.length }]">{{ kpi.overdue.length }}</span>
              <span class="kpi-foot cb-ellipsis">{{ kpi.oldestLabel }}</span>
            </button>
            <div class="cb-panel kpi kpi-acts">
              <span class="cb-label span-all">Actions · {{ kpi.shiftLabel }} so far</span>
              <span class="cb-num kpi-num">{{ kpi.shiftActs }}</span>
              <div class="hours">
                <span v-for="h in kpi.hours" :key="h.key" :title="h.title" :style="{ height: `${h.pct}%`, background: h.future ? 'var(--color-neutral-300)' : 'var(--color-accent-500)' }"></span>
              </div>
            </div>
          </div>

          <div ref="stickRef" class="stick">
            <!-- Filters, right above the table they filter -->
            <div class="filters pinned-x">
              <div ref="stripRef" :class="['status-strip', { 'more-left': moreLeft, 'more-right': moreRight }]" @scroll="updateFades">
                <div class="seg status-seg" role="group" aria-label="Status">
                  <button
                    v-for="(tab, index) in tabs"
                    :key="tab.id"
                    type="button"
                    :class="['seg-btn', 'status-btn', { 'is-on': activeTabId === tab.id, 'is-drag': draggedTabId === tab.id }]"
                    :style="tabDropStyle(tab.id)"
                    :aria-pressed="activeTabId === tab.id ? 'true' : 'false'"
                    :draggable="index > 0"
                    :title="index > 0 ? `${tab.subtitle} · drag to reorder` : tab.subtitle"
                    @click="$emit('select-tab', tab.id)"
                    @dragstart="onTabDragStart(tab, index, $event)"
                    @dragend="onTabDragEnd"
                    @dragover.prevent="onTabDragOver(tab, index, $event)"
                    @drop.prevent="onTabDrop(index)"
                  >
                    <span>{{ index === 0 ? 'All active' : tab.label }}</span>
                    <span class="status-count">{{ tabCounts[tab.id] || 0 }}</span>
                  </button>
                </div>
              </div>
            </div>

            <div class="table-top">
              <!-- Managers and supervisors: an arrangement waits here until Apply; teammates see nothing before -->
              <div v-if="boardChanges" class="applybar pinned-x">
                <span class="apply-text" role="status">{{ boardSummary }}</span>
                <span class="cb-spacer"></span>
                <button type="button" class="btn btn-secondary" :disabled="applying" @click="$emit('discard-board')">Discard</button>
                <button type="button" class="btn btn-primary" :disabled="applying" @click="$emit('apply-board')">{{ applying ? 'Applying…' : 'Apply' }}</button>
              </div>

              <!-- Drivers are ticked: move them to a company together -->
              <div v-if="canManageFleet && ticked.size" class="bulk cb-chrome pinned-x" role="region" aria-label="Bulk actions">
                <span class="bulk-count">{{ ticked.size }} selected</span>
                <span class="cb-spacer"></span>
                <select class="input compact bulk-select" value="" aria-label="Move the selected drivers to a company" :disabled="applying" @change="bulkMove($event.target.value); $event.target.value = ''">
                  <option value="">Move to company…</option>
                  <option v-for="c in companies" :key="c.id" :value="c.id">{{ c.name }}</option>
                </select>
                <button type="button" class="cb-link bulk-clear" @click="clearTicks">Clear</button>
              </div>

              <div class="col-head">
                <div v-if="canManageFleet" class="sel-head" aria-hidden="true"></div>
                <div class="center">
                  <!-- Opens or closes every company -->
                  <button
                    type="button"
                    class="toggle-all"
                    :title="allCollapsed ? 'Expand every company' : 'Collapse every company'"
                    :aria-label="allCollapsed ? 'Expand every company' : 'Collapse every company'"
                    @click="toggleAllCompanies"
                  >
                    <svg v-if="allCollapsed" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 15 5 5 5-5" /><path d="m7 9 5-5 5 5" /></svg>
                    <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 20 5-5 5 5" /><path d="m7 4 5 5 5-5" /></svg>
                  </button>
                </div>
                <div class="driver-head">Driver</div>
                <div>Sign</div>
                <div>Status</div>
                <div>Last check</div>
                <div class="notes-head">Notes</div>
                <div class="check-head">Check</div>
              </div>
            </div>
          </div>

          <div class="table-body">
            <div v-if="companies.length === 0" class="empty">
              {{ canManageFleet ? 'No companies yet. Add them on the Fleet page.' : 'No companies yet. A manager adds companies.' }}
            </div>

            <div v-for="(group, gIdx) in groups" :key="group.company.id">
              <CompanyHeaderRow
                :company="group.company"
                :companyIndex="gIdx + 1"
                :drivers="group.drivers"
                :isCollapsed="!group.expanded"
                :showActions="currentTab.id === 'CHECKING_BOARD'"
                :canManageFleet="canManageFleet"
                :isDragging="draggedCompanyId === group.company.id"
                :dropPosition="dropTargetCompany?.companyId === group.company.id ? dropTargetCompany.position : ''"
                :selectable="canManageFleet"
                :selectState="selectStateOf(group)"
                @toggle-select="toggleGroupTicks(group)"
                @toggle-collapse="toggleCompanyCollapse(group.company.id)"
                @edit-company="$emit('edit-company', group.company)"
                @delete-company="$emit('delete-company', group.company.id)"
                @archive-company="$emit('archive-company', group.company.id)"
                @company-drag-start="handleCompanyDragStart"
                @company-drag-end="handleCompanyDragEnd"
                @company-drag-over="handleCompanyDragOver"
                @company-drop="handleCompanyDrop"
              />
              <template v-if="group.expanded">
                <DriverRow
                  v-for="row in group.rows"
                  :key="row.driver.id"
                  :driver="row.driver"
                  :orderIndex="row.n"
                  :isActive="selectedDriverId === row.driver.id"
                  :isDragging="draggedDriverIds.includes(row.driver.id)"
                  :selectable="canManageFleet"
                  :ticked="ticked.has(row.driver.id)"
                  @tick="onTick"
                  :dropPosition="dropTarget?.driverId === row.driver.id ? dropTarget.position : ''"
                  :canDelete="canManageFleet && currentTab.id === 'CHECKING_BOARD'"
                  @select-row="$emit('select-driver', $event)"
                  @update="$emit('update-driver', $event)"
                  @delete="$emit('delete-driver', $event)"
                  @edit="$emit('edit-driver', $event)"
                  @drag-start="handleDragStart"
                  @drag-end="handleDragEnd"
                  @row-dragover="handleRowDragOver"
                  @row-drop="handleRowDrop"
                />
                <div v-if="group.rows.length === 0" class="group-empty">
                  No drivers yet in {{ group.company.name }}.
                </div>
              </template>
            </div>

            <div v-if="noResults" class="empty">No drivers match “{{ searchQuery }}”.</div>
          </div>
        </div>
      </div>

      <div class="board-foot">
        <span>Hover a row for flag, edit and delete</span>
        <span><span class="cb-key">↑</span> <span class="cb-key">↓</span> move</span>
        <span><span class="cb-key">C</span> check</span>
        <span><span class="cb-key">E</span> edit</span>
        <span><span class="cb-key">/</span> search</span>
        <span><span class="cb-key">Esc</span> clear</span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted, onActivated, onDeactivated } from 'vue';
import CompanyHeaderRow from './CompanyHeaderRow.vue';
import DriverRow from './DriverRow.vue';
import { BOTTOM_TABS } from '../config/statusConfig';
import { getFreshnessInfo } from '../utils/freshness';
import { getShiftConfig, shiftProgress, currentWorkDay, clockTashkent } from '../config/shifts';
import { driverLabel } from '../utils/format';

const props = defineProps({
  companies: { type: Array, required: true },
  drivers: { type: Array, required: true },
  tabs: { type: Array, required: true },
  activeTabId: { type: String, required: true },
  tabCounts: { type: Object, required: true },
  searchQuery: { type: String, default: '' },
  selectedDriverId: { type: String, default: '' },
  // Managers add / delete companies and delete drivers; everyone adds drivers and works the board
  canManageFleet: { type: Boolean, default: false },
  // Today's action records, for the "Actions this shift" card
  todayActivities: { type: Array, default: () => [] },
  // Off while a dialog is open
  keyboardEnabled: { type: Boolean, default: true },
  // The arrangement waiting for Apply: null, or { movedCount, driverOrderChanged, companyOrderChanged }
  boardChanges: { type: Object, default: null },
  applying: { type: Boolean, default: false }
});

const emit = defineEmits([
  'edit-driver', 'delete-driver', 'update-driver', 'edit-company', 'delete-company', 'archive-company',
  'select-driver', 'move-drivers', 'reorder-company', 'apply-board', 'discard-board',
  'select-tab', 'reorder-tabs', 'update:searchQuery', 'mark-all-unchecked'
]);

const searchRef = ref(null);
const scrollRef = ref(null);
const stickRef = ref(null);
const stripRef = ref(null);

const currentTab = computed(() => props.tabs.find(t => t.id === props.activeTabId) || props.tabs[0]);

// ---------------- groups (collapsed by default) ----------------
const collapsedCompanies = ref({});
const searchText = computed(() => props.searchQuery.trim().toLowerCase());

function isCompanyCollapsed(companyId) {
  if (searchText.value) return false; // a search opens every matching company
  return collapsedCompanies.value[companyId] !== false;
}

function toggleCompanyCollapse(companyId) {
  collapsedCompanies.value[companyId] = !isCompanyCollapsed(companyId);
}

const allCollapsed = computed(() => props.companies.every(c => isCompanyCollapsed(c.id)));

function toggleAllCompanies() {
  const next = !allCollapsed.value;
  props.companies.forEach(c => { collapsedCompanies.value[c.id] = next; });
}

function matchesSearch(d, company) {
  const q = searchText.value;
  return !q || `${d.name} ${d.unit} ${d.notes} ${company?.name || ''}`.toLowerCase().includes(q);
}

function companyDrivers(company) {
  return props.drivers.filter(d =>
    d.companyId === company.id &&
    currentTab.value.filterFn(d) &&
    matchesSearch(d, company)
  );
}

const groups = computed(() => {
  let n = 0;
  return props.companies
    .map(company => {
      const drivers = companyDrivers(company);
      return {
        company,
        drivers,
        expanded: !isCompanyCollapsed(company.id),
        rows: drivers.map(driver => ({ driver, n: ++n }))
      };
    })
    .filter(g => g.drivers.length || (currentTab.value.id === 'CHECKING_BOARD' && !searchText.value));
});

const noResults = computed(() => !!searchText.value && groups.value.length === 0);

// Drivers in board order that are on screen (for ↑ ↓)
const visibleIds = computed(() => groups.value.flatMap(g => (g.expanded ? g.rows.map(r => r.driver.id) : [])));

// ---------------- ticking drivers (managers and supervisors) ----------------
const ticked = ref(new Set());
const lastTickedId = ref('');

// Drivers on screen in the current tab and search (collapsed companies included), in board order
const shownIds = computed(() => groups.value.flatMap(g => g.drivers.map(d => d.id)));

// Ticks follow what is shown: drivers deleted, filtered out or moved to another tab are dropped
watch(shownIds, (list) => {
  if (!ticked.value.size) return;
  const shown = new Set(list);
  if ([...ticked.value].some(id => !shown.has(id))) {
    ticked.value = new Set([...ticked.value].filter(id => shown.has(id)));
  }
});

function tickedInBoardOrder() {
  return shownIds.value.filter(id => ticked.value.has(id));
}

function clearTicks() {
  ticked.value = new Set();
  lastTickedId.value = '';
}

// Click ticks one; Shift+click ticks (or unticks) every visible row between it and the last click
function onTick({ id, shift }) {
  if (!props.canManageFleet) return;
  const want = !ticked.value.has(id);
  const next = new Set(ticked.value);
  const ids = visibleIds.value;
  const a = ids.indexOf(lastTickedId.value);
  const b = ids.indexOf(id);
  if (shift && a !== -1 && b !== -1) {
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
      if (want) next.add(ids[i]);
      else next.delete(ids[i]);
    }
  } else if (want) next.add(id);
  else next.delete(id);
  ticked.value = next;
  lastTickedId.value = id;
}

function selectStateOf(group) {
  const n = group.drivers.filter(d => ticked.value.has(d.id)).length;
  if (!n) return 'none';
  return n === group.drivers.length ? 'all' : 'some';
}

function toggleGroupTicks(group) {
  if (!props.canManageFleet) return;
  const next = new Set(ticked.value);
  if (selectStateOf(group) === 'all') group.drivers.forEach(d => next.delete(d.id));
  else group.drivers.forEach(d => next.add(d.id));
  ticked.value = next;
}

function bulkMove(companyId) {
  if (!companyId || applyingOrEmpty()) return;
  const ids = tickedInBoardOrder();
  collapsedCompanies.value[companyId] = false;
  clearTicks();
  emit('move-drivers', { ids, target: { companyId } });
}

function applyingOrEmpty() {
  return props.applying || !ticked.value.size;
}

const boardSummary = computed(() => {
  const c = props.boardChanges;
  if (!c) return '';
  const parts = ['Not applied yet'];
  if (c.movedCount) parts.push(`${c.movedCount} ${c.movedCount === 1 ? 'driver changes' : 'drivers change'} company`);
  if (c.driverOrderChanged || c.companyOrderChanged) parts.push('order changed');
  return `${parts.join(' · ')}. Only you see this.`;
});

// ---------------- KPI cards ----------------
const now = ref(Date.now());
let clockTimer = null;

const kpi = computed(() => {
  void now.value;
  const active = props.drivers.filter(d => d.status !== 'INACTIVE');
  const levels = active.map(d => getFreshnessInfo(d.lastCheckedAt));
  const within = levels.filter(f => f.level === 'fresh').length;
  const overdue = active
    .filter(d => getFreshnessInfo(d.lastCheckedAt).level === 'overdue')
    .sort((a, b) => (a.lastCheckedAt ? Date.parse(a.lastCheckedAt) : 0) - (b.lastCheckedAt ? Date.parse(b.lastCheckedAt) : 0));
  const oldest = overdue[0];

  const mixColors = {
    AT_PU_DEL: 'var(--color-accent-700)',
    COVERED: 'var(--color-accent-500)',
    GOING_TO_DEL: 'var(--color-accent-300)',
    READY: 'var(--color-accent-200)',
    HOME: 'var(--color-neutral-300)',
    SHOP: 'var(--color-neutral-400)'
  };
  const mix = Object.keys(mixColors).map(id => {
    const tab = BOTTOM_TABS.find(t => t.id === id);
    const count = active.filter(tab.filterFn).length;
    return { id, title: `${tab.label}: ${count}`, color: mixColors[id], pct: active.length ? (count / active.length) * 100 : 0 };
  });

  // Actions logged in the shift on the clock, hour by hour
  const shift = shiftProgress(new Date(now.value));
  const day = currentWorkDay(new Date(now.value));
  const shiftActs = props.todayActivities.filter(a => a.shift_code === shift.code && a.shift_date === day);
  const hours = [];
  for (let t = shift.start.getTime(); t < shift.end.getTime(); t += 3600e3) {
    const count = props.todayActivities.filter(a => {
      const at = Date.parse(a.action_at);
      return at >= t && at < t + 3600e3;
    }).length;
    hours.push({ key: t, count, future: t > now.value, title: `${clockTashkent(new Date(t))} · ${count}` });
  }
  const hourMax = Math.max(1, ...hours.map(h => h.count));
  hours.forEach(h => { h.pct = Math.max(8, (h.count / hourMax) * 100); });

  return {
    active: active.length,
    carriers: `${props.companies.length} carriers · ${active.filter(d => d.sign !== 'SIGNED').length} unsigned`,
    mix,
    within,
    withinPct: active.length ? Math.round((within / active.length) * 100) : 0,
    overdue,
    oldest,
    oldestLabel: oldest ? `Oldest: ${driverLabel(oldest)} · ${getFreshnessInfo(oldest.lastCheckedAt).short}` : 'Nobody past 4 hours',
    shiftLabel: getShiftConfig(shift.code).label,
    shiftActs: shiftActs.length,
    hours
  };
});

async function scrollToDriver(id) {
  await nextTick();
  const el = scrollRef.value?.querySelector(`[data-driver-id="${CSS.escape(id)}"]`);
  el?.scrollIntoView({ block: 'nearest' });
}

// Overdue card: select the driver checked longest ago
function jumpToOldest() {
  const oldest = kpi.value.oldest;
  if (!oldest) return;
  emit('select-tab', 'CHECKING_BOARD');
  emit('update:searchQuery', '');
  collapsedCompanies.value[oldest.companyId] = false;
  emit('select-driver', oldest.id);
  scrollToDriver(oldest.id);
}

// ---------------- scrolling & status strip ----------------
// The stuck block changes height when the Apply or bulk bar appears: measured, so the company
// rows stick right under it and scrollIntoView keeps rows clear of it (scroll-padding)
const stickHeight = ref(0);
const viewWidth = ref(0);
const moreLeft = ref(false);
const moreRight = ref(false);
let resizeObserver = null;
let savedScroll = { top: 0, left: 0 };
let selectedWhenLeft = '';

function measure() {
  // Sizes read 0 while the board is kept alive off screen: keep the last ones
  if (!scrollRef.value?.clientWidth) return;
  stickHeight.value = stickRef.value.offsetHeight;
  viewWidth.value = scrollRef.value.clientWidth;
  updateFades();
}

// KeepAlive takes the board out of the page, which resets scroll positions
function rememberScroll() {
  const el = scrollRef.value;
  if (el?.clientHeight) savedScroll = { top: el.scrollTop, left: el.scrollLeft };
}

// The strip never wraps; a faded edge says there are more filters that way
function updateFades() {
  const el = stripRef.value;
  if (!el?.clientWidth) return;
  moreLeft.value = el.scrollLeft > 1;
  moreRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
}

// Sideways only: the page and the board must not jump
function revealActiveTab() {
  const el = stripRef.value;
  const tab = el?.querySelector('.status-btn.is-on');
  if (!tab) return;
  const box = el.getBoundingClientRect();
  const at = tab.getBoundingClientRect();
  if (at.left < box.left) el.scrollLeft -= box.left - at.left + 24;
  else if (at.right > box.right) el.scrollLeft += at.right - box.right + 24;
  updateFades();
}
watch(() => [props.activeTabId, viewWidth.value], revealActiveTab, { flush: 'post' });
// Counts and order change the strip's width
watch(() => [props.tabCounts, props.tabs], updateFades, { flush: 'post' });

// ---------------- search ----------------
function clearSearch() {
  emit('update:searchQuery', '');
  searchRef.value?.focus();
}

// Esc in the box: first clears the text, then leaves the box
function onSearchEscape(e) {
  if (props.searchQuery) emit('update:searchQuery', '');
  else e.target.blur();
}

// ---------------- keyboard ----------------
// Actions (Shift, Cycle, ...) are logged by the Leader ELD extension, so the board
// only has navigation shortcuts.
function handleKey(e) {
  if (!props.keyboardEnabled || e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = (e.target.tagName || '').toLowerCase();
  // A ticked checkbox keeps the focus: the board's keys still work there
  const isTick = tag === 'input' && e.target.type === 'checkbox';
  if (!isTick && (tag === 'input' || tag === 'textarea' || tag === 'select')) return;

  if (e.key === 'Escape' && props.searchQuery) {
    emit('update:searchQuery', '');
    return;
  }
  if (e.key === 'Escape' && ticked.value.size) {
    clearTicks();
    return;
  }
  if (e.key === '/') {
    e.preventDefault();
    searchRef.value?.focus();
    return;
  }
  const ids = visibleIds.value;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!ids.length) return;
    e.preventDefault();
    const i = ids.indexOf(props.selectedDriverId);
    const next = e.key === 'ArrowDown' ? Math.min(ids.length - 1, i + 1) : Math.max(0, i === -1 ? 0 : i - 1);
    emit('select-driver', ids[next]);
    scrollToDriver(ids[next]);
    return;
  }
  const driver = props.drivers.find(d => d.id === props.selectedDriverId);
  if (!driver) return;
  const key = e.key.toLowerCase();
  if (key === 'c') {
    emit('update-driver', { ...driver, lastCheckedAt: new Date().toISOString() });
  } else if (key === 'e') {
    emit('edit-driver', driver);
  }
}

onMounted(() => {
  clockTimer = setInterval(() => { now.value = Date.now(); }, 30000);
  resizeObserver = new ResizeObserver(measure);
  resizeObserver.observe(scrollRef.value);
  resizeObserver.observe(stickRef.value);
  measure();
});
// The board stays alive (open companies, scroll) while a driver page is open;
// its shortcuts only listen while it is on screen
onActivated(async () => {
  window.addEventListener('keydown', handleKey);
  await nextTick();
  measure();
  scrollRef.value?.scrollTo(savedScroll.left, savedScroll.top);
  // Another driver was selected meanwhile (e.g. previous / next on a driver page): show it
  if (props.selectedDriverId && props.selectedDriverId !== selectedWhenLeft) scrollToDriver(props.selectedDriverId);
});
onDeactivated(() => {
  selectedWhenLeft = props.selectedDriverId;
  window.removeEventListener('keydown', handleKey);
});
onUnmounted(() => {
  window.removeEventListener('keydown', handleKey);
  clearInterval(clockTimer);
  resizeObserver?.disconnect();
});

// ---------------- driver drag & drop ----------------
// Dragging a ticked row moves every ticked driver; dragging an unticked row moves only that one.
const draggedDriverIds = ref([]);
const dropTarget = ref(null); // { driverId, position }

function handleDragStart(driverId) {
  draggedDriverIds.value = ticked.value.has(driverId) ? tickedInBoardOrder() : [driverId];
  dropTarget.value = null;
}

function handleDragEnd() {
  draggedDriverIds.value = [];
  dropTarget.value = null;
}

function dropPositionOf(event) {
  const rect = event.currentTarget.getBoundingClientRect();
  return event.clientY - rect.top < rect.height / 2 ? 'before' : 'after';
}

function handleRowDragOver({ event, driver }) {
  if (!draggedDriverIds.value.length || draggedDriverIds.value.includes(driver.id)) {
    dropTarget.value = null;
    return;
  }
  event.dataTransfer.dropEffect = 'move';
  dropTarget.value = { driverId: driver.id, position: dropPositionOf(event) };
}

function emitDriverMove(target) {
  const ids = draggedDriverIds.value;
  emit('move-drivers', { ids, target });
  if (ids.length > 1) clearTicks();
}

function handleRowDrop() {
  if (draggedDriverIds.value.length && dropTarget.value) {
    emitDriverMove({ targetId: dropTarget.value.driverId, position: dropTarget.value.position });
  }
  handleDragEnd();
}

// ---------------- company drag & drop ----------------
const draggedCompanyId = ref(null);
const dropTargetCompany = ref(null); // { companyId, position }

function handleCompanyDragStart(companyId) {
  draggedCompanyId.value = companyId;
  dropTargetCompany.value = null;
}

function handleCompanyDragEnd() {
  draggedCompanyId.value = null;
  dropTargetCompany.value = null;
}

function handleCompanyDragOver({ event, company }) {
  // Driver(s) dropped on a company header go to the end of that company
  if (draggedDriverIds.value.length) {
    event.dataTransfer.dropEffect = 'move';
    dropTargetCompany.value = { companyId: company.id, position: 'into' };
    return;
  }
  if (!draggedCompanyId.value || draggedCompanyId.value === company.id) {
    dropTargetCompany.value = null;
    return;
  }
  event.dataTransfer.dropEffect = 'move';
  dropTargetCompany.value = { companyId: company.id, position: dropPositionOf(event) };
}

function handleCompanyDrop({ company }) {
  if (draggedDriverIds.value.length) {
    collapsedCompanies.value[company.id] = false;
    emitDriverMove({ companyId: company.id });
    handleDragEnd();
    handleCompanyDragEnd();
    return;
  }
  if (draggedCompanyId.value && dropTargetCompany.value && draggedCompanyId.value !== dropTargetCompany.value.companyId) {
    emit('reorder-company', {
      draggedId: draggedCompanyId.value,
      targetId: dropTargetCompany.value.companyId,
      position: dropTargetCompany.value.position
    });
  }
  handleCompanyDragEnd();
}

function onContainerDrop() {
  handleDragEnd();
  handleCompanyDragEnd();
}

// ---------------- sheet tab drag & drop (first tab stays put) ----------------
const draggedTabId = ref(null);
const dropTargetTab = ref(null); // { tabId, position }

function onTabDragStart(tab, index, event) {
  if (index === 0) {
    event.preventDefault();
    return;
  }
  draggedTabId.value = tab.id;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', `tab:${tab.id}`);
}

function onTabDragEnd() {
  draggedTabId.value = null;
  dropTargetTab.value = null;
}

function onTabDragOver(tab, index, event) {
  if (!draggedTabId.value || draggedTabId.value === tab.id || index === 0) {
    dropTargetTab.value = null;
    return;
  }
  const rect = event.currentTarget.getBoundingClientRect();
  dropTargetTab.value = { tabId: tab.id, position: event.clientX - rect.left < rect.width / 2 ? 'before' : 'after' };
}

function onTabDrop(index) {
  if (draggedTabId.value && dropTargetTab.value && index > 0) {
    emit('reorder-tabs', {
      draggedId: draggedTabId.value,
      targetId: dropTargetTab.value.tabId,
      position: dropTargetTab.value.position
    });
  }
  onTabDragEnd();
}

function tabDropStyle(tabId) {
  if (dropTargetTab.value?.tabId !== tabId) return null;
  return { boxShadow: `inset ${dropTargetTab.value.position === 'before' ? '2px' : '-2px'} 0 0 var(--color-accent)` };
}
</script>

<style scoped>
.board-page {
  --board-rest: 52px minmax(240px, 1.3fr) 128px 168px 108px minmax(160px, 1.6fr) 100px;
  --board-cols: var(--board-rest);
  --board-gap: 14px;
  /* Narrowest the columns get before the board scrolls sideways */
  --board-min: 956px;
  height: 100%; display: flex; flex-direction: column; gap: var(--board-gap); padding: 18px 20px 20px; min-height: 0;
}
/* Managers get a tick column in front of the others; the head, company rows and driver rows share it */
.board-page.has-select { --board-cols: 32px var(--board-rest); }
.board-page.has-select .board-inner { min-width: calc(var(--board-min) + 34px); }
.top { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.title-block { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.search { position: relative; width: 300px; min-width: 160px; flex-shrink: 1; }
.uncheck-all { min-height: 34px; flex-shrink: 0; }
.search-icon { position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: var(--color-neutral-600); }
.search-input { padding-left: 32px; padding-right: 36px; min-height: 34px; font-size: 13px; background: var(--color-neutral-100); }
.search-clear {
  position: absolute; right: 5px; top: 50%; transform: translateY(-50%); width: 24px; height: 24px;
  display: grid; place-items: center; border: 0; background: transparent; cursor: pointer; color: var(--color-neutral-700);
}
.search-clear:hover { background: var(--color-neutral-200); color: var(--color-text); }
.search-key { position: absolute; right: 8px; top: 50%; transform: translateY(-50%); font-family: var(--font-body); font-size: 11px; }

.kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin-bottom: var(--board-gap); }
.kpi { padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.kpi-head { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; min-width: 0; width: 100%; }
.kpi-head .cb-label { white-space: nowrap; flex-shrink: 0; }
.kpi-side { font-size: 12px; color: var(--color-neutral-700); min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kpi-num { font-size: 38px; }
.kpi-num.is-signal { color: var(--color-signal); }
.kpi-of { font-size: 20px; color: var(--color-neutral-600); font-weight: 400; }
.kpi-bar { height: 6px; }
.mix { display: flex; height: 6px; gap: 2px; }
.mix > span { display: block; height: 100%; }
.kpi-btn { text-align: left; font: inherit; color: inherit; cursor: pointer; }
.kpi-btn:hover { background: var(--color-bg); }
.kpi-btn.is-alert { box-shadow: inset 0 3px 0 var(--color-signal), var(--shadow-sm); }
.kpi-foot { font-size: 12px; color: var(--color-neutral-800); width: 100%; }
.kpi-acts { display: grid; grid-template-columns: auto minmax(0, 1fr); column-gap: 16px; row-gap: 10px; align-items: end; }
.span-all { grid-column: 1 / -1; }
.hours { display: flex; align-items: flex-end; gap: 3px; height: 34px; }
.hours > span { flex: 1; display: block; }

.board { flex: 1; min-height: 0; display: flex; flex-direction: column; }
/* scroll-padding: ↑ ↓, "Jump to oldest" and coming back never leave a row behind the stuck
   block or its company row (46px) */
.board-scroll { flex: 1; min-height: 0; overflow: auto; position: relative; scroll-padding-top: calc(var(--stick-h) + 46px); }
.board-inner { display: flex; flex-direction: column; min-height: 100%; min-width: calc(var(--board-min) + 2px); }
/* Cards, filters and bars do not move sideways with the table */
.pinned-x { position: sticky; left: 0; width: var(--view-w); flex-shrink: 0; }
/* Opaque, so rows never show through */
.stick { position: sticky; top: 0; z-index: 5; flex-shrink: 0; background: var(--color-surface); }
.table-top {
  background: var(--color-neutral-100); border: solid var(--color-divider); border-width: 1px 1px 0;
}
.table-top > .pinned-x { left: 1px; width: calc(var(--view-w) - 2px); }
.table-body {
  flex: 1 0 auto; background: var(--color-neutral-100); border: solid var(--color-divider); border-width: 0 1px 1px;
}
.col-head {
  display: grid; grid-template-columns: var(--board-cols);
  background: var(--color-neutral-100); border-bottom: 1px solid var(--color-divider);
  font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--color-neutral-700);
}
.col-head > div { padding: 10px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.col-head .center { text-align: center; padding-inline: 0; }
.driver-head { padding-inline: 12px !important; }
.notes-head { padding-inline: 12px !important; }
.col-head > .center { display: grid; place-items: center; padding: 6px 0; }
.toggle-all {
  width: 28px; height: 28px; display: grid; place-items: center; padding: 0; cursor: pointer;
  color: var(--color-accent-700); background: var(--color-bg); border: 1px solid var(--color-accent-400);
}
.toggle-all:hover { background: var(--color-accent-100); border-color: var(--color-accent); color: var(--color-accent-800); }
.toggle-all:active { background: var(--color-accent-200); }
.applybar {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex-shrink: 0; padding: 8px 12px;
  background: var(--color-accent-100); border-bottom: 1px solid var(--color-divider); box-shadow: inset 4px 0 0 var(--color-accent);
}
.apply-text { font-size: 13px; font-weight: 500; color: var(--color-accent-900); }
.bulk {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex-shrink: 0; padding: 8px 12px;
  background: var(--color-accent-900); color: var(--color-bg);
}
.bulk-count { font-weight: 600; font-size: 14px; }
.compact { width: auto; min-height: 34px; font-size: 13px; background-color: var(--color-neutral-100); }
.bulk-select { background-color: var(--color-accent-800); color: var(--color-bg); border-color: var(--color-accent-600); }
.bulk-clear { color: var(--color-accent-200); }
.empty { padding: 48px; text-align: center; color: var(--color-neutral-700); font-size: 14px; }
.group-empty {
  display: flex; align-items: center; gap: 8px; padding: 10px 16px 10px 64px;
  font-size: 13px; color: var(--color-neutral-700); border-bottom: 1px solid var(--color-hairline);
}

/* Status filters stay on one line: tighter when short of room, then they scroll sideways */
.filters { container-type: inline-size; min-width: 0; padding-bottom: var(--board-gap); }
.status-strip { --fade-l: 0px; --fade-r: 0px; overflow-x: auto; scrollbar-width: none; }
.status-strip::-webkit-scrollbar { display: none; }
.status-strip.more-left { --fade-l: 32px; }
.status-strip.more-right { --fade-r: 32px; }
.status-strip.more-left, .status-strip.more-right {
  -webkit-mask-image: linear-gradient(to right, transparent, #000 var(--fade-l), #000 calc(100% - var(--fade-r)), transparent);
  mask-image: linear-gradient(to right, transparent, #000 var(--fade-l), #000 calc(100% - var(--fade-r)), transparent);
}
.status-btn { display: inline-flex; align-items: center; gap: 6px; flex: 0 0 auto; }
.status-btn:focus-visible { outline-offset: -2px; }
@container (max-width: 880px) {
  .status-btn { padding-inline: 8px; gap: 4px; }
  .status-count { min-width: 16px; padding-inline: 3px; }
}
@container (max-width: 700px) {
  .status-btn { padding-inline: 6px; font-size: 12px; }
}
.status-btn.is-drag { opacity: 0.4; }
.status-count {
  font-size: 11px; font-weight: 500; min-width: 20px; padding: 1px 5px; text-align: center;
  background: var(--color-neutral-200); color: var(--color-neutral-800);
}
.status-btn.is-on .status-count { background: var(--color-accent-800); color: var(--color-bg); }
.check-head { text-align: left; }

.board-foot {
  border: 1px solid var(--color-divider); margin-top: -1px; position: relative; z-index: 6;
  display: flex; align-items: center; gap: 6px 16px; flex-wrap: wrap; flex-shrink: 0; padding: 8px 14px;
  background: var(--color-neutral-200);
  font-size: 12px; color: var(--color-neutral-700);
}
.board-foot .cb-key { font-family: var(--font-body); font-size: 11px; }

@media (max-width: 1240px) {
  .board-page {
    --board-rest: 44px minmax(170px, 1.4fr) 108px 140px 80px minmax(90px, 1fr) 92px;
    --board-min: 724px;
  }
  .board-foot { display: none; }
}
@media (max-width: 1100px) {
  .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
}
/* Narrow: the toolbar wraps under the title, columns get tighter (the board scrolls sideways) */
@media (max-width: 900px) {
  .board-page {
    --board-rest: 36px minmax(150px, 1.4fr) 96px 124px 72px minmax(110px, 1fr) 88px;
    --board-min: 676px;
    --board-gap: 10px;
    padding: 12px;
  }
  .title-block { flex: 1 1 100%; }
  .search { flex: 1 1 200px; width: auto; }
}
@media (max-width: 600px) {
  .kpi { padding: 10px 12px; gap: 6px; }
  .kpi-num { font-size: 28px; }
  .kpi-of { font-size: 16px; }
  .kpi-side { display: none; }
  .kpi-head .cb-label { white-space: normal; flex-shrink: 1; }
}
@media (max-height: 720px) { .kpis { display: none; } }
</style>
