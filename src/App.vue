<template>
  <!-- DEPLOYMENT NOT CONFIGURED: the database comes only from env variables -->
  <div v-if="!isSupabaseConfigured" class="center-screen">
    <div class="cb-dialog setup">
      <span class="cb-dialog-title">CheckingBoard is not connected to its database</span>
      <p class="cb-sub">Set these environment variables where the frontend is built and deployed, then rebuild:</p>
      <pre class="setup-code">VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-public-key</pre>
    </div>
  </div>

  <!-- RESTORING SESSION (a saved sign-in is retried while offline, not dropped) -->
  <div v-else-if="authLoading" class="center-screen loading">
    <div v-if="sessionReconnecting" class="reconnecting">
      <span>Reconnecting to CheckingBoard…</span>
      <span class="cb-sub">You're still signed in. Check your internet connection.</span>
      <button class="btn btn-secondary" @click="handleLogout">Sign out</button>
    </div>
    <template v-else>Loading CheckingBoard…</template>
  </div>

  <!-- NOT SIGNED IN: SIGN IN / CREATE A TEAM -->
  <LoginView v-else-if="!currentUser" />

  <!-- SIGNED IN ON A PHONE: only check-in, shifts and alerts; its own flow, tabs at the bottom -->
  <div v-else-if="isPhone" class="phone">
    <header class="phone-top cb-chrome">
      <span class="phone-mark">CB</span>
      <div class="phone-title">
        <span class="phone-team cb-ellipsis">{{ currentTeam?.name || 'CheckingBoard' }}</span>
        <span class="phone-user cb-ellipsis">{{ currentUser.displayName }} · {{ roleLabel(currentUser.role) }}</span>
      </div>
      <span :class="['live-dot', { 'is-live': isLive }]" :title="isLive ? 'Live' : 'Connecting…'"></span>
      <!-- Account (name, password, sign out) sits behind the avatar -->
      <button
        :class="['phone-avatar', { 'is-on': phoneTab === 'account' }]"
        :aria-label="`Account: ${currentUser.displayName}. Name, password, sign out`"
        @click="phoneTab = 'account'"
      >
        {{ initials(currentUser.displayName) }}
      </button>
    </header>

    <main class="phone-main">
      <div v-if="phoneTab === 'checkin'" class="cb-page cb-scroll"><CheckInView :refreshKey="attendanceVersion" @open-shifts="phoneTab = 'shifts'" /></div>
      <TodayView v-else-if="phoneTab === 'today' && isManager" :refreshKey="attendanceVersion" />
      <div v-else-if="phoneTab === 'shifts'" class="cb-page cb-scroll"><MyShiftsView :refreshKey="attendanceVersion" /></div>
      <div v-else-if="phoneTab === 'alerts'" class="cb-page cb-scroll"><AlertsView @unread="unreadCount = $event" @open-checkin="openView('checkin')" /></div>
      <div v-else-if="phoneTab === 'account'" class="cb-page cb-scroll phone-account">
        <button type="button" class="cb-link back" @click="resetPhoneTab">← Back</button>
        <h2 class="cb-title">Account</h2>
        <ProfileView embedded @logout="handleLogout" />
      </div>
    </main>

    <nav class="phone-tabs cb-chrome" aria-label="Sections">
      <button
        v-for="t in phoneTabs"
        :key="t.id"
        :class="['phone-tab', { 'is-on': phoneTab === t.id }]"
        :aria-current="phoneTab === t.id ? 'page' : null"
        @click="phoneTab = t.id"
      >
        <span class="phone-tab-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" v-html="t.icon"></svg>
          <span v-if="t.id === 'alerts' && unreadCount" class="phone-badge">{{ unreadCount }}</span>
        </span>
        <span class="phone-tab-label">{{ t.label }}<template v-if="t.id === 'alerts' && unreadCount"><span class="sr-only"> · {{ unreadCount }} new</span></template></span>
      </button>
    </nav>
  </div>

  <!-- SIGNED IN: SIDEBAR + CURRENT VIEW -->
  <div v-else class="shell">
    <SideNav
      :collapsed="railCollapsed"
      :activeView="navSection"
      :currentUser="currentUser"
      :teamName="currentTeam?.name || ''"
      :isLive="isLive"
      :boardCount="tabCounts.CHECKING_BOARD"
      :todayActivities="todayActivities"
      :roster="activeStaffProfiles"
      :onlineIds="onlineIds"
      :showEld="showEld"
      :eldCount="eldCount"
      @update:collapsed="toggleSidebar"
      @navigate="navigateTo"
      @logout="handleLogout"
    />

    <main class="main">
      <!-- 1. BOARD: live checking (home). 2. FLEET (everyone): drivers and companies, bulk changes.
           Both stay alive (open companies, filters, scroll) while a driver page is open. -->
      <KeepAlive :include="['CheckingBoardTable', 'FleetView']">
        <CheckingBoardTable
          v-if="activeView === 'board'"
          v-model:searchQuery="searchQuery"
          :companies="shownBoardCompanies"
          :drivers="shownBoardDrivers"
          :boardChanges="boardHasChanges ? boardDiff.summary : null"
          :applying="applyingBoard"
          :tabs="tabs"
          :activeTabId="activeTabId"
          :tabCounts="tabCounts"
          :selectedDriverId="selectedDriverId"
          :canManageFleet="isManager"
          :todayActivities="todayActivities"
          :keyboardEnabled="!anyDialogOpen"
          @select-driver="selectedDriverId = $event"
          @select-tab="activeTabId = $event"
          @reorder-tabs="handleReorderTabs"
          @move-drivers="handleMoveDrivers"
          @reorder-company="handleReorderCompany"
          @apply-board="applyBoard"
          @discard-board="discardBoard"
          @edit-driver="openEditDriverModal"
          @delete-driver="deleteDriver"
          @update-driver="updateDriver"
          @edit-company="openEditCompanyModal"
          @delete-company="deleteCompany"
          @archive-company="archiveCompany"
          @mark-all-unchecked="handleMarkAllUnchecked"
        />

        <FleetView
          v-else-if="activeView === 'fleet'"
          :companies="activeCompanies"
          :drivers="activeDrivers"
          :archivedCompanies="archivedCompanies"
          :canManageFleet="isManager"
          :initialCompanyId="fleetCompanyId"
          @open-driver="openDriver($event, 'fleet')"
          @add-driver="openAddDriver($event)"
          @add-company="openAddCompanyModal"
          @edit-company="openEditCompanyModal"
          @delete-company="deleteCompany"
          @archive-company="archiveCompany"
          @restore-company="restoreCompany"
          @edit-driver="openEditDriverModal"
          @delete-driver="deleteDriver"
          @update-driver="updateDriver"
          @bulk-update="bulkUpdateDrivers"
          @bulk-delete="bulkDeleteDrivers"
          @reset-data="handleResetData"
        />
      </KeepAlive>

      <!-- Driver page: status, notes and history of one driver -->
      <DriverDetailView
        v-if="activeView === 'driver'"
        :driver="openedDriver"
        :companies="activeCompanies"
        :drivers="activeDrivers"
        :canManageFleet="isManager"
        :from="driverFrom"
        :refreshKey="activityVersion"
        :keyboardEnabled="!anyDialogOpen"
        @back="closeDriver"
        @open-driver="openDriver($event, driverFrom)"
        @open-company="openFleetCompany"
        @open-activity="openActivity"
        @update-driver="updateDriver"
        @edit-driver="openEditDriverModal"
        @delete-driver="deleteDriver"
        @saved="showToast($event)"
        @error="showErrorToast($event.title, $event.message)"
      />

      <!-- ELD (Dispatch Brain): ELD check against Telegram, search, assistant -->
      <EldView
        v-else-if="activeView === 'eld' && showEld"
        :initialCount="eldCount"
        @count="eldCount = $event"
        @saved="showToast($event)"
        @error="showErrorToast($event.title, $event.message)"
      />

      <!-- 3. STAFF (managers): today, schedule, attendance, members -->
      <StaffView
        v-else-if="activeView === 'staff' && isManager"
        :refreshKey="attendanceVersion"
        @saved="showToast($event)"
        @error="showErrorToast($event.title, $event.message)"
      />

      <!-- 4. REPORTS: activity (staff: own and shift-mates', managers: the team) and statistics -->
      <ReportsView
        v-else-if="activeView === 'reports'"
        :activeDrivers="drivers"
        :refreshKey="activityVersion"
        :isManager="isManager"
        :preset="reportsPreset"
      />

      <!-- 5. EVENTS: inspections and accidents, pinnable -->
      <EventsView
        v-else-if="activeView === 'events'"
        :companies="activeCompanies"
        :drivers="activeDrivers"
        :isManager="isManager"
        @saved="showToast($event)"
        @error="showErrorToast($event.title, $event.message)"
      />

      <!-- 6. SETTINGS: account, attendance rules, office location, extensions -->
      <SettingsView
        v-else-if="activeView === 'settings'"
        :key="settingsKey"
        :isManager="isManager"
        :teamId="currentUser?.teamId || ''"
        :section="settingsSection"
        @logout="handleLogout"
        @saved="showToast($event)"
        @error="showErrorToast($event.title, $event.message)"
      />
    </main>

    <!-- Add / edit company -->
    <AddCompanyModal
      v-if="showCompanyModal"
      :editingCompany="editingCompany"
      @close="closeCompanyModal"
      @save="saveCompany"
    />

    <!-- Add / edit driver -->
    <AddDriverModal
      v-if="showDriverModal"
      :companies="activeCompanies"
      :defaultCompanyId="targetCompanyId"
      :editingDriver="editingDriver"
      @close="closeDriverModal"
      @save="saveDriver"
    />

    <!-- Confirmations (delete, reset) -->
    <ConfirmDialog
      v-if="confirmState"
      :title="confirmState.title"
      :body="confirmState.body"
      :okLabel="confirmState.ok"
      @confirm="runConfirm"
      @cancel="confirmState = null"
    />
  </div>

  <!-- Toasts (top right; click to dismiss) - shared by the desktop and phone layouts -->
  <div v-if="currentUser" class="toasts">
    <transition-group name="toast">
      <div
        v-for="toast in toasts"
        :key="toast.id"
        :class="['toast', { 'is-error': toast.isError }]"
        title="Click to dismiss"
        @click="removeToast(toast.id)"
      >
        <span class="toast-mark" :style="{ background: toast.markColor }"></span>
        <div class="toast-body">
          <div class="toast-top">
            <span class="toast-title cb-ellipsis">{{ toast.title }}</span>
            <span class="toast-time">{{ toast.time }}</span>
          </div>
          <div class="toast-line">
            <span class="cb-ellipsis">{{ toast.message }}</span>
            <span v-if="toast.destTab" class="tag tag-outline toast-dest">{{ toast.destTab }}</span>
          </div>
        </div>
      </div>
    </transition-group>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
import SideNav from './components/SideNav.vue';
import CheckingBoardTable from './components/CheckingBoardTable.vue';
import AddCompanyModal from './components/AddCompanyModal.vue';
import AddDriverModal from './components/AddDriverModal.vue';
import ConfirmDialog from './components/ConfirmDialog.vue';
import LoginView from './components/LoginView.vue';
import DriverDetailView from './components/DriverDetailView.vue';
import FleetView from './components/FleetView.vue';
import StaffView from './components/StaffView.vue';
import ReportsView from './components/ReportsView.vue';
import SettingsView from './components/SettingsView.vue';
import EventsView from './components/EventsView.vue';
import CheckInView from './components/CheckInView.vue';
import MyShiftsView from './components/MyShiftsView.vue';
import AlertsView from './components/AlertsView.vue';
import ProfileView from './components/ProfileView.vue';
import TodayView from './components/TodayView.vue';
import EldView from './components/EldView.vue';
import { fetchNotifications } from './services/notificationService';
import { syncPushSubscription, forgetThisDevice } from './services/pushService';

import { BOTTOM_TABS, getStatusConfig, getStatusTab } from './config/statusConfig';
import { currentWorkDay, clockTashkent } from './config/shifts';
import { canManage, checksIn, roleLabel } from './config/roles';
import { supabase, isSupabaseConfigured } from './services/supabaseClient';
import {
  currentStaffUser,
  currentTeam,
  activeStaffProfiles,
  sessionReconnecting,
  initAuth,
  logoutUser
} from './services/authService';
import { fetchActivities } from './services/activityService';
import * as db from './services/supabaseService';
import { isBrainConfigured, brainAccess, loadBrainAccess, resetBrainAccess, getEldCheck } from './services/dispatchBrainService';
import { driverLabel as driverLabelOf, initials } from './utils/format';
import {
  overlayCompanies, overlayDrivers, moveDrivers, moveCompany, diffBoard,
  draftWithDrivers, draftWithCompanies, dropMoves, mergeCompanyRows, mergeDriverRows,
  visibleCompanies, visibleDrivers, archivedCompanyIds
} from './utils/boardDraft';

// ---------------------------------------------------------------------------
// State: everything comes from the shared team database
// ---------------------------------------------------------------------------
const currentUser = computed(() => currentStaffUser.value);
// Managers and supervisors add or remove companies and remove drivers; everyone adds
// drivers (also enforced by the database)
const isManager = computed(() => canManage(currentUser.value?.role));
const authLoading = ref(isSupabaseConfigured);
const companies = ref([]);
const drivers = ref([]);
// Board arrangement of a manager / supervisor that is not applied yet (see utils/boardDraft.js).
// `companies` and `drivers` stay the server's truth and keep receiving live updates; only the
// board shows them with the draft laid over.
const boardDraft = ref(null);
const applyingBoard = ref(false);
const boardCompanies = computed(() => overlayCompanies(companies.value, boardDraft.value));
const boardDrivers = computed(() => overlayDrivers(drivers.value, companies.value, boardDraft.value));
const boardDiff = computed(() => diffBoard(companies.value, drivers.value, boardCompanies.value, boardDrivers.value));
const boardHasChanges = computed(() => !!boardDraft.value && boardDiff.value.hasChanges);
// Archived companies and their drivers are hidden everywhere (managers see them on Fleet >
// Companies). `companies` / `drivers` stay the full lists: all ordering works on those.
const activeCompanies = computed(() => visibleCompanies(companies.value));
const activeDrivers = computed(() => visibleDrivers(drivers.value, companies.value));
const shownBoardCompanies = computed(() => visibleCompanies(boardCompanies.value));
const shownBoardDrivers = computed(() => visibleDrivers(boardDrivers.value, companies.value));
const archivedCompanies = computed(() => (isManager.value
  ? companies.value.filter(c => c.archivedAt).map(c => ({ ...c, driverCount: drivers.value.filter(d => d.companyId === c.id).length }))
  : []));
const isArchivedCompany = (id) => companies.value.some(c => c.id === id && c.archivedAt);
// A draft that equals the server again (dragged back, or a teammate applied the same) is dropped
watch(() => !!boardDraft.value && !boardDiff.value.hasChanges, (empty) => {
  if (empty && !applyingBoard.value) boardDraft.value = null;
});
function setBoardDraft(next) {
  boardDraft.value = next;
}
const activityVersion = ref(0); // bumped when new actions arrive so open log views reload
const attendanceVersion = ref(0); // bumped when a check-in / check-out arrives live
const activeTabId = ref('CHECKING_BOARD');
// 'board' | 'eld' | 'driver' | 'fleet' | 'staff' | 'reports' | 'events' | 'settings'
const activeView = ref('board');
// The driver page: which driver, and the page it was opened from ('board' | 'fleet')
const openedDriverId = ref('');
const driverFrom = ref('board');
// A driver whose company was archived reads like a deleted one ("no longer on the board")
const openedDriver = computed(() => activeDrivers.value.find(d => d.id === openedDriverId.value) || null);
// The sidebar shows the section a driver page belongs to
const navSection = computed(() => (activeView.value === 'driver' ? driverFrom.value : activeView.value));
const fleetCompanyId = ref('');
const reportsPreset = ref(null);
const settingsSection = ref('account');
const settingsKey = ref(0);
const searchQuery = ref('');
const selectedDriverId = ref('');
const isLive = ref(false);
// Staff ids of everyone in the team with the app open right now (Realtime Presence)
const onlineIds = ref(new Set());
// ELD page (Dispatch Brain): only for accounts it lets in; eldCount = ELD differences right now
const showEld = computed(() => isBrainConfigured && !!brainAccess.value.me);
const eldCount = ref(null);
let eldTimer = null;

// Sidebar open / closed is a per-browser view preference
const SIDEBAR_KEY = 'checkingboard_sidebar_collapsed';
function loadSidebarCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === '1';
  } catch (e) {
    return false;
  }
}
const sidebarCollapsed = ref(loadSidebarCollapsed());
watch(sidebarCollapsed, (value) => {
  try {
    localStorage.setItem(SIDEBAR_KEY, value ? '1' : '0');
  } catch (e) {
    // Preference not saved; it still applies for this session
  }
});

// On narrow screens the sidebar is an icon rail unless opened for a moment;
// that doesn't change the saved preference for wide screens.
const narrowQuery = window.matchMedia('(max-width: 900px)');
const isNarrow = ref(narrowQuery.matches);
const narrowOpen = ref(false);
function onNarrowChange(e) {
  isNarrow.value = e.matches;
  narrowOpen.value = false;
}
narrowQuery.addEventListener('change', onNarrowChange);
const railCollapsed = computed(() => (isNarrow.value ? !narrowOpen.value : sidebarCollapsed.value));

function toggleSidebar() {
  if (isNarrow.value) narrowOpen.value = !narrowOpen.value;
  else sidebarCollapsed.value = !sidebarCollapsed.value;
}

// ---------------------------------------------------------------------------
// Phone layout (installed app or phone browser): only the phone features
// ---------------------------------------------------------------------------
// A phone-sized screen, or a phone turned sideways (short and touch)
const phoneQuery = window.matchMedia('(max-width: 640px), (pointer: coarse) and (max-height: 500px)');
const isPhone = ref(phoneQuery.matches);
function onPhoneChange(e) {
  isPhone.value = e.matches;
}
phoneQuery.addEventListener('change', onPhoneChange);

const ICONS = {
  checkin: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" /><polyline points="10 17 15 12 10 7" /><line x1="15" x2="3" y1="12" y2="12" />',
  today: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="m16 11 2 2 4-4" />',
  shifts: '<rect width="18" height="18" x="3" y="4" rx="1" /><path d="M16 2v4" /><path d="M8 2v4" /><path d="M3 10h18" />',
  alerts: '<path d="M10.268 21a2 2 0 0 0 3.464 0" /><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" />'
};

// The phone only does what staff need away from the PC:
// Staff: Check in, My shifts, Alerts. Supervisors: Check in, Today, My shifts, Alerts.
// Managers (no check-in): Today, Alerts. Account is behind the avatar.
const phoneTabs = computed(() => {
  const role = currentUser.value?.role;
  const tabs = [
    ...(checksIn(role) ? [{ id: 'checkin', label: 'Check in' }] : []),
    ...(isManager.value ? [{ id: 'today', label: 'Today' }] : []),
    ...(checksIn(role) ? [{ id: 'shifts', label: 'My shifts' }] : []),
    { id: 'alerts', label: 'Alerts' }
  ];
  return tabs.map(t => ({ ...t, icon: ICONS[t.id] }));
});
const phoneTab = ref('checkin');

function resetPhoneTab() {
  phoneTab.value = phoneTabs.value[0].id;
}
// A role change (e.g. staff -> supervisor) can remove the open tab
watch(phoneTabs, (tabs) => {
  if (phoneTab.value !== 'account' && !tabs.some(t => t.id === phoneTab.value)) resetPhoneTab();
});

// Unread messages, for the badge on the phone's Alerts tab
const unreadCount = ref(0);
async function loadUnread() {
  if (!currentUser.value) return;
  try {
    unreadCount.value = (await fetchNotifications()).filter(n => !n.read).length;
  } catch (err) {
    unreadCount.value = 0;
  }
}

// A shift reminder (tapped phone alert or ?view=checkin link) opens Check in
function openView(view) {
  if (view === 'checkin' && isPhone.value && phoneTabs.value.some(t => t.id === 'checkin')) {
    phoneTab.value = 'checkin';
  }
}
function onServiceWorkerMessage(e) {
  if (currentUser.value && e.data?.type === 'open-view') openView(e.data.view);
}
navigator.serviceWorker?.addEventListener('message', onServiceWorkerMessage);

function navigateTo(view) {
  if (view === 'account') {
    // The avatar opens Settings on My account
    settingsSection.value = 'account';
    settingsKey.value += 1;
    view = 'settings';
  }
  activeView.value = view;
  narrowOpen.value = false;
}

// ---------------- driver page ----------------
function openDriver(id, from = 'fleet') {
  openedDriverId.value = id;
  driverFrom.value = from;
  selectedDriverId.value = id;
  activeView.value = 'driver';
}

function closeDriver() {
  activeView.value = driverFrom.value;
}

// Company link on a driver page: Fleet, filtered to that company
function openFleetCompany(companyId) {
  fleetCompanyId.value = '';
  activeView.value = 'fleet';
  fleetCompanyId.value = companyId;
}

// "All of this driver's actions": Reports › Activity, searched for them
function openActivity(preset) {
  reportsPreset.value = { ...preset };
  activeView.value = 'reports';
}
// Today's action records (staff: their own and their shift-mates', manager: the team) for the sidebar and KPI cards
const todayActivities = ref([]);
let signResetTimer = null;
let todayTimer = null;
let authSubscription = null;

function sortCompanies(list) {
  return [...list].sort((a, b) => (a.order - b.order) || a.id.localeCompare(b.id));
}

function sortDrivers(list) {
  return [...list].sort((a, b) => (a.orderIndex - b.orderIndex) || a.id.localeCompare(b.id));
}

function errorText(err) {
  return err?.message || String(err || 'Unknown error');
}

// ---------------------------------------------------------------------------
// Loading & live sync
// ---------------------------------------------------------------------------
async function loadFleet() {
  try {
    const [comps, drvs] = await Promise.all([db.fetchCompanies(), db.fetchDrivers()]);
    companies.value = sortCompanies(comps);
    drivers.value = sortDrivers(drvs);
  } catch (err) {
    console.error('Failed to load fleet:', err);
    showErrorToast('Could not load the fleet', errorText(err));
  }
}

// Save a change; if the database rejects it, tell the dispatcher and resync
async function persist(promise, failTitle = 'Change not saved') {
  try {
    await promise;
    return true;
  } catch (err) {
    console.error(failTitle, err);
    showErrorToast(failTitle, errorText(err));
    await loadFleet();
    return false;
  }
}

function applyDriverRow(row) {
  const mapped = db.mapDriverRow(row);
  const idx = drivers.value.findIndex(d => d.id === mapped.id);
  const next = [...drivers.value];
  if (idx === -1) next.push(mapped);
  else next[idx] = { ...next[idx], ...mapped };
  drivers.value = sortDrivers(next);
}

function setupRealtime() {
  const teamId = currentUser.value?.teamId;
  if (!teamId) return;
  isLive.value = false;
  db.subscribeToFleetChanges({
    teamId,
    userId: currentUser.value.id,
    onPresence: (ids) => { onlineIds.value = new Set(ids); },
    onStatus: (status) => {
      isLive.value = status === 'SUBSCRIBED';
    },
    onCompanyChange: async () => {
      try {
        companies.value = sortCompanies(await db.fetchCompanies());
      } catch (e) {
        console.error('Realtime company update error:', e);
      }
    },
    onDriverChange: (payload) => {
      if (payload.eventType === 'DELETE') {
        const id = payload.old?.id;
        if (id) drivers.value = drivers.value.filter(d => d.id !== id);
      } else if (payload.new?.id) {
        applyDriverRow(payload.new);
      }
    },
    onActivityInsert: onActivityLogged,
    onAttendanceChange: () => { attendanceVersion.value += 1; },
    onFleetReset: async (event) => {
      drivers.value = sortDrivers(await db.fetchDrivers());
      showToast({
        title: 'Events up to date',
        message: event?.payload?.kind === 'unchecked'
          ? 'All drivers marked not checked by another dispatcher'
          : 'Fleet reset to READY by another dispatcher'
      });
    }
  });
}

async function runSignReset() {
  try {
    if (await db.runDailySignReset()) {
      drivers.value = sortDrivers(await db.fetchDrivers());
      showToast({
        title: 'Daily Reset (EST)',
        message: 'All drivers sign status reset to NO SIGN for the new day'
      });
    }
  } catch (err) {
    console.warn('Daily sign reset check failed:', err);
  }
}

async function loadTodayActivities() {
  try {
    const day = currentWorkDay();
    todayActivities.value = await fetchActivities({ fromDate: day, toDate: day });
  } catch (err) {
    console.warn('Could not load today\'s actions:', err);
  }
}

async function enterTeam() {
  await loadFleet();
  setupRealtime();
  loadTodayActivities();
  await runSignReset();
  if (signResetTimer) clearInterval(signResetTimer);
  // Midnight rollover without reloading: the database decides if a reset is due
  signResetTimer = setInterval(runSignReset, 60000);
  // Teammates' actions show up in the sidebar and KPI cards within a minute
  if (todayTimer) clearInterval(todayTimer);
  todayTimer = setInterval(() => {
    loadTodayActivities();
    if (isPhone.value) loadUnread();
  }, 60000);
  loadUnread();
  startEld();
}

// The ELD differences count in the sidebar, every 3 minutes (the ELD page keeps its own up to date)
async function refreshEldCount() {
  if (!showEld.value || activeView.value === 'eld' || document.hidden) return;
  try {
    eldCount.value = (await getEldCheck()).length;
  } catch {
    // The ELD page shows the error; the count just stays as it was
  }
}

async function startEld() {
  if (!isBrainConfigured) return;
  await loadBrainAccess();
  refreshEldCount();
  if (eldTimer) clearInterval(eldTimer);
  eldTimer = setInterval(refreshEldCount, 3 * 60 * 1000);
}

function leaveTeam() {
  if (eldTimer) clearInterval(eldTimer);
  eldTimer = null;
  resetBrainAccess();
  eldCount.value = null;
  if (signResetTimer) clearInterval(signResetTimer);
  if (todayTimer) clearInterval(todayTimer);
  signResetTimer = null;
  todayTimer = null;
  db.unsubscribeFromRealtime();
  isLive.value = false;
  onlineIds.value = new Set();
  companies.value = [];
  drivers.value = [];
  todayActivities.value = [];
  unreadCount.value = 0;
  confirmState.value = null;
  boardDraft.value = null;
  applyingBoard.value = false;
  activeView.value = 'board';
  openedDriverId.value = '';
}

// Whenever a (different) user signs in - restored session, sign in, or a new
// team - load that team's fleet. (Watching the user instead of a LoginView event:
// the login screen unmounts the instant the user is set.)
let restoringSession = true;
watch(() => currentUser.value?.id, async (id, oldId) => {
  if (!id || id === oldId) return;
  activeView.value = 'board';
  resetPhoneTab();
  // Opened from a shift reminder: go straight to Check in
  const params = new URLSearchParams(window.location.search);
  if (params.has('view')) {
    openView(params.get('view'));
    params.delete('view');
    const rest = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}`);
  }
  // A phone that already allows alerts now delivers them to whoever signed in
  syncPushSubscription();
  await enterTeam();
  if (!restoringSession) {
    showToast({
      title: 'Welcome Back',
      message: `Logged in as ${currentUser.value?.displayName} (${currentUser.value?.role})`
    });
  }
});

onMounted(async () => {
  if (!isSupabaseConfigured) return;
  await initAuth();
  authLoading.value = false;
  restoringSession = false;

  // Signed out elsewhere, session expired, or account deactivated -> back to login
  const { data } = supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT' && currentStaffUser.value) {
      currentStaffUser.value = null;
      leaveTeam();
    }
  });
  authSubscription = data?.subscription;
});

onUnmounted(() => {
  leaveTeam();
  authSubscription?.unsubscribe();
  window.removeEventListener('beforeunload', warnBeforeUnload);
  narrowQuery.removeEventListener('change', onNarrowChange);
  phoneQuery.removeEventListener('change', onPhoneChange);
  navigator.serviceWorker?.removeEventListener('message', onServiceWorkerMessage);
});

// ---------------------------------------------------------------------------
// Session events
// ---------------------------------------------------------------------------
async function signOut() {
  // Stop sending this person's alerts to this device (while still signed in)
  await forgetThisDevice();
  leaveTeam();
  await logoutUser();
}

function handleLogout() {
  // The confirm dialog only exists in the desktop layout
  if (boardHasChanges.value && !isPhone.value && currentUser.value) {
    askConfirm({
      title: 'Sign out without applying?',
      body: 'Your board changes are not applied yet. If you sign out, they are lost and teammates never see them.',
      ok: 'Sign out',
      onConfirm: signOut
    });
    return;
  }
  return signOut();
}

// Closing or reloading the tab with an unapplied arrangement asks first
function warnBeforeUnload(e) {
  e.preventDefault();
  e.returnValue = '';
}
watch(boardHasChanges, (has) => {
  if (has) window.addEventListener('beforeunload', warnBeforeUnload);
  else window.removeEventListener('beforeunload', warnBeforeUnload);
});

// ---------------------------------------------------------------------------
// Toast / Alert Notification System
// ---------------------------------------------------------------------------
const toasts = ref([]);
// title / message / destTab (the sheet tab a driver moved to) / status (colors the mark)
function showToast({ title = 'Up to date', message = '', status = null, destTab = '', isError = false }) {
  const id = `toast-${Date.now()}-${Math.random()}`;
  let markColor = 'var(--color-accent)';
  if (isError) {
    markColor = 'var(--color-signal)';
  } else if (status) {
    const look = getStatusConfig(status).look;
    if (look && look.background !== 'transparent') markColor = look.background;
  }
  // Keep at most four on screen
  toasts.value = [...toasts.value, { id, title, message, destTab, isError, markColor, time: clockTashkent() }].slice(-4);
  setTimeout(() => removeToast(id), isError ? 7000 : 4000);
}

function showErrorToast(title, message) {
  showToast({ title, message, isError: true });
}

function removeToast(id) {
  toasts.value = toasts.value.filter(t => t.id !== id);
}

// ---------------------------------------------------------------------------
// Modals & bottom tabs
// ---------------------------------------------------------------------------
const showCompanyModal = ref(false);
const editingCompany = ref(null);

const showDriverModal = ref(false);
const editingDriver = ref(null);
const targetCompanyId = ref('');

// Confirmation dialog: { title, body, ok, onConfirm }
const confirmState = ref(null);

function askConfirm(state) {
  confirmState.value = state;
}

async function runConfirm() {
  const state = confirmState.value;
  confirmState.value = null;
  if (state) await state.onConfirm();
}

// Board shortcuts pause while any dialog is open
const anyDialogOpen = computed(() =>
  showCompanyModal.value || showDriverModal.value || !!confirmState.value
);

// Tab order is a personal view preference of this browser (not fleet data)
const TAB_ORDER_KEY = 'checkingboard_tabs_order_v1';
function loadSavedTabs() {
  try {
    const raw = localStorage.getItem(TAB_ORDER_KEY);
    if (raw) {
      const ids = JSON.parse(raw);
      if (Array.isArray(ids) && ids.length > 0) {
        const ordered = [];
        ids.forEach(id => {
          const found = BOTTOM_TABS.find(t => t.id === id);
          if (found) ordered.push(found);
        });
        BOTTOM_TABS.forEach(t => {
          if (!ordered.find(o => o.id === t.id)) ordered.push(t);
        });
        const cbIdx = ordered.findIndex(t => t.id === 'CHECKING_BOARD');
        if (cbIdx > 0) {
          const [cb] = ordered.splice(cbIdx, 1);
          ordered.unshift(cb);
        }
        return ordered;
      }
    }
  } catch (e) {
    // Storage unavailable: default order
  }
  return [...BOTTOM_TABS];
}

const tabs = ref(loadSavedTabs());

// Real-time Counts for all tabs (Excludes INACTIVE drivers from main tab and all count)
const tabCounts = computed(() => {
  const allDrivers = activeDrivers.value;
  const activeFleet = allDrivers.filter(d => d.status !== 'INACTIVE');
  return {
    CHECKING_BOARD: activeFleet.length,
    all: activeFleet.length,
    AT_PU_DEL: allDrivers.filter(d => ['AT PU', 'AT DEL'].includes(d.status)).length,
    READY: allDrivers.filter(d => d.status === 'READY').length,
    COVERED: allDrivers.filter(d => d.status === 'COVERED').length,
    GOING_TO_DEL: allDrivers.filter(d => ['GOING DEL', 'GOING TO DEL'].includes(d.status)).length,
    HOME: allDrivers.filter(d => d.status === 'HOME').length,
    SHOP: allDrivers.filter(d => d.status === 'SHOP').length,
    INACTIVE: allDrivers.filter(d => d.status === 'INACTIVE').length
  };
});

function handleReorderTabs({ draggedId, targetId, position }) {
  const list = [...tabs.value];
  const fromIdx = list.findIndex(t => t.id === draggedId);
  const toIdx = list.findIndex(t => t.id === targetId);

  if (fromIdx <= 0 || toIdx <= 0) return;

  const [moved] = list.splice(fromIdx, 1);
  const newTargetIdx = list.findIndex(t => t.id === targetId);
  const insertIdx = position === 'before' ? newTargetIdx : newTargetIdx + 1;

  list.splice(Math.max(1, insertIdx), 0, moved);
  tabs.value = list;

  try {
    localStorage.setItem(TAB_ORDER_KEY, JSON.stringify(list.map(t => t.id)));
  } catch (e) {
    // Preference not saved; order still applies for this session
  }
}

// Actions arrive from the Leader ELD extension; refresh counts and open log views
let activityRefreshTimer = null;
function onActivityLogged() {
  clearTimeout(activityRefreshTimer);
  activityRefreshTimer = setTimeout(() => {
    activityVersion.value += 1;
    loadTodayActivities();
  }, 800);
}

// ---------------------------------------------------------------------------
// Company Management
// ---------------------------------------------------------------------------
function openAddCompanyModal() {
  if (!isManager.value) return;
  editingCompany.value = null;
  showCompanyModal.value = true;
}

function openEditCompanyModal(company) {
  if (!isManager.value) return;
  editingCompany.value = company;
  showCompanyModal.value = true;
}

function closeCompanyModal() {
  showCompanyModal.value = false;
  editingCompany.value = null;
}

// Adding, renaming and deleting companies is manager-only (also enforced by the database)
async function saveCompany(companyData) {
  closeCompanyModal();
  if (!isManager.value) return;
  if (companyData.id) {
    const idx = companies.value.findIndex(c => c.id === companyData.id);
    if (idx === -1) return;
    const updated = { ...companies.value[idx], name: companyData.name, note: companyData.note || '' };
    companies.value[idx] = updated;
    await persist(db.updateCompany(updated), 'Company not saved');
  } else {
    const maxOrder = companies.value.reduce((m, c) => Math.max(m, c.order || 0), 0);
    const newComp = {
      id: db.newId('comp'),
      name: companyData.name,
      note: companyData.note || '',
      order: maxOrder + 1
    };
    companies.value = sortCompanies([...companies.value, newComp]);
    await persist(db.insertCompany(newComp), 'Company not added');
  }
}

function hasPendingMoves(companyId) {
  if (!boardDiff.value.moves.some(m => m.from === companyId || m.to === companyId)) return false;
  showErrorToast('Apply or discard board changes first', 'Some drivers are waiting to move into or out of this company.');
  return true;
}

// Manager only. Deleting a company never touches past action records
// (their links are set to NULL; the name snapshots stay).
function deleteCompany(companyId) {
  if (!isManager.value) return;
  // Deleting a company deletes its drivers: a pending move into or out of it would be lost or misplaced
  if (hasPendingMoves(companyId)) return;
  const comp = companies.value.find(c => c.id === companyId);
  const name = comp ? comp.name : 'this company';
  const driverCount = drivers.value.filter(d => d.companyId === companyId).length;

  askConfirm({
    title: `Delete ${name}?`,
    body: `${driverCount > 0 ? `This also removes ${driverCount} driver${driverCount === 1 ? '' : 's'} from the board. ` : ''}Past log entries keep the company and driver names.`,
    ok: 'Delete company',
    onConfirm: async () => {
      companies.value = companies.value.filter(c => c.id !== companyId);
      drivers.value = drivers.value.filter(d => d.companyId !== companyId);
      if (await persist(db.deleteCompany(companyId), 'Company not deleted')) {
        showToast({ title: 'Company deleted', message: name });
      }
    }
  });
}

// Archive (managers and supervisors): the company and its drivers leave the app for
// everyone; nothing is deleted and Fleet > Companies can restore it.
function archiveCompany(companyId) {
  if (!isManager.value) return;
  if (hasPendingMoves(companyId)) return;
  const comp = companies.value.find(c => c.id === companyId);
  if (!comp) return;
  const n = drivers.value.filter(d => d.companyId === companyId).length;
  askConfirm({
    title: `Archive ${comp.name}?`,
    body: `${n === 0 ? 'It leaves' : `Its ${n} driver${n === 1 ? ' leaves' : 's leave'}`} the board and Fleet for everyone. Nothing is deleted, and you can restore it from Fleet > Companies.`,
    ok: 'Archive company',
    onConfirm: () => setArchived(comp, true)
  });
}

function restoreCompany(companyId) {
  if (!isManager.value) return;
  const comp = companies.value.find(c => c.id === companyId);
  if (comp) return setArchived(comp, false);
}

async function setArchived(comp, archived) {
  const archivedAt = archived ? new Date().toISOString() : null;
  companies.value = companies.value.map(c => (c.id === comp.id ? { ...c, archivedAt } : c));
  if (await persist(db.setCompanyArchived(comp.id, archived), archived ? 'Company not archived' : 'Company not restored')) {
    showToast({ title: archived ? 'Company archived' : 'Company restored', message: comp.name });
  }
}

// Company Reordering. Staff: saved at once (only the companies whose position changed).
// Managers and supervisors: goes into the board draft until Apply.
async function handleReorderCompany({ draggedId, targetId, position }) {
  if (applyingBoard.value) return;
  if (isManager.value) {
    const next = moveCompany(boardCompanies.value, draggedId, { targetId, position });
    if (next === boardCompanies.value) return;
    setBoardDraft(draftWithCompanies(boardDraft.value, next));
    return;
  }
  const next = moveCompany(companies.value, draggedId, { targetId, position });
  if (next === companies.value) return;
  const { companyRows } = diffBoard(companies.value, drivers.value, next, drivers.value);
  companies.value = next;
  await persist(db.saveCompanyOrder(companyRows), 'Company order not saved');
}

// ---------------------------------------------------------------------------
// Driver Management
// ---------------------------------------------------------------------------
// Board / Fleet primary action: the company can be picked in the dialog
function openAddDriver(companyId = '') {
  if (!activeCompanies.value.length) {
    showErrorToast('Add a company first', isManager.value ? 'Drivers are grouped by company: add one from the board\'s More menu or Fleet.' : 'Ask a manager to add a company.');
    return;
  }
  editingDriver.value = null;
  targetCompanyId.value = companyId || '';
  showDriverModal.value = true;
}

function openEditDriverModal(driver) {
  editingDriver.value = driver;
  targetCompanyId.value = driver.companyId;
  showDriverModal.value = true;
}

function closeDriverModal() {
  showDriverModal.value = false;
  editingDriver.value = null;
}

function statusToast(driver) {
  showToast({
    title: driverLabelOf(driver),
    message: 'Moved to',
    destTab: getStatusTab(driver.status).label,
    status: driver.status
  });
}

async function saveDriver(driverData) {
  // The company the dialog was opened with (on the board it is the draft company)
  const shownCompanyId = editingDriver.value?.companyId;
  closeDriverModal();

  // Archived while the dialog was open: nothing can be moved or added into it
  if (driverData.companyId !== shownCompanyId && isArchivedCompany(driverData.companyId)) {
    showErrorToast('Driver not saved', 'That company was archived.');
    return;
  }

  if (driverData.id) {
    const idx = drivers.value.findIndex(d => d.id === driverData.id);
    if (idx === -1) return;
    const oldDriver = drivers.value[idx];
    // Company left as shown: keep the server's company, a pending move stays pending.
    // Another company picked: it is saved now and the pending move of this driver is dropped.
    const companyUntouched = driverData.companyId === shownCompanyId;
    const companyId = companyUntouched ? oldDriver.companyId : driverData.companyId;
    if (!companyUntouched) setBoardDraft(dropMoves(boardDraft.value, [driverData.id]));
    const statusChanged = oldDriver.status !== driverData.status;
    const signChanged = oldDriver.sign !== driverData.sign;
    const updated = {
      ...oldDriver,
      companyId,
      unit: driverData.unit || '',
      name: driverData.name,
      sign: driverData.sign,
      status: driverData.status,
      notes: driverData.notes || '',
      highlightColor: driverData.highlightColor || '',
      // Modifying sign or status marks the line as checked (notes do not)
      lastCheckedAt: (statusChanged || signChanged) ? new Date().toISOString() : oldDriver.lastCheckedAt
    };
    drivers.value[idx] = updated;
    if (!(await persist(db.updateDriver(updated, oldDriver), 'Driver not saved'))) return;
    if (statusChanged) statusToast(updated);
    return;
  }

  const maxOrder = drivers.value.reduce((m, d) => Math.max(m, d.orderIndex || 0), 0);
  const newDriver = {
    id: db.newId('drv'),
    companyId: driverData.companyId,
    unit: driverData.unit || '',
    name: driverData.name,
    sign: driverData.sign || 'SIGNED',
    status: driverData.status || 'READY',
    notes: driverData.notes || '',
    highlightColor: driverData.highlightColor || '',
    orderIndex: maxOrder + 1,
    lastCheckedAt: new Date().toISOString()
  };
  drivers.value = sortDrivers([...drivers.value, newDriver]);
  if (!(await persist(db.insertDriver(newDriver), 'Driver not added'))) return;

  showToast({
    title: 'Driver added',
    message: `${driverLabelOf(newDriver)} →`,
    destTab: getStatusTab(newDriver.status).label,
    status: newDriver.status
  });
}

// Inline row edits from the board (sign, status, notes, highlight, ✓ quick check)
async function updateDriver(updatedDriver) {
  const idx = drivers.value.findIndex(d => d.id === updatedDriver.id);
  if (idx === -1) return;

  const oldDriver = drivers.value[idx];
  const statusChanged = oldDriver.status !== updatedDriver.status;

  // Board rows carry the draft company and position: an inline edit never changes either,
  // so it must not leak a pending move to everyone
  const next = { ...updatedDriver, companyId: oldDriver.companyId, orderIndex: oldDriver.orderIndex };
  drivers.value[idx] = next;
  selectedDriverId.value = updatedDriver.id;
  if (!(await persist(db.updateDriver(next, oldDriver), 'Driver not saved'))) return;

  // Status changes are not logged; only the ⚡ action buttons write the log
  if (statusChanged) statusToast(updatedDriver);
}

// Moving drivers (a drag of one or several, a drop on a company, the bulk "Move to company").
// target: { targetId, position } or { companyId } (see moveDrivers in utils/boardDraft.js).
// Staff: saved at once (only the drivers whose position or company changed).
// Managers and supervisors: goes into the board draft until Apply.
async function handleMoveDrivers({ ids, target }) {
  if (applyingBoard.value || !ids.length) return;
  const toCompanyId = target.companyId ?? drivers.value.find(d => d.id === target.targetId)?.companyId;
  if (isArchivedCompany(toCompanyId)) return;
  if (isManager.value) {
    const next = moveDrivers(boardDrivers.value, ids, target);
    if (next === boardDrivers.value) return;
    setBoardDraft(draftWithDrivers(boardDraft.value, drivers.value, next));
    selectedDriverId.value = ids[0];
    return;
  }
  const next = moveDrivers(drivers.value, ids, target);
  if (next === drivers.value) return;
  const { driverRows } = diffBoard(companies.value, drivers.value, companies.value, next);
  drivers.value = next;
  selectedDriverId.value = ids[0];
  await persist(db.saveDriverOrder(driverRows), 'Driver order not saved');
}

// Apply: save the company order, then the driver order (only the changed rows). A failure keeps
// the draft so it can be retried (persist reloads the real state and tells the user).
async function applyBoard() {
  if (!boardHasChanges.value || applyingBoard.value) return;
  const diff = boardDiff.value;
  applyingBoard.value = true;
  try {
    if (diff.companyRows.length && !(await persist(db.saveCompanyOrder(diff.companyRows), 'Board not updated'))) return;
    if (diff.driverRows.length && !(await persist(db.saveDriverOrder(diff.driverRows), 'Board not updated'))) return;
    // Onto the CURRENT lists: teammates' live changes since the arrangement was made stay
    companies.value = sortCompanies(mergeCompanyRows(companies.value, diff.companyRows));
    drivers.value = sortDrivers(mergeDriverRows(drivers.value, diff.driverRows, companies.value));
    boardDraft.value = null;
    showToast({ title: 'Board updated', message: 'Teammates see the new arrangement' });
  } finally {
    applyingBoard.value = false;
  }
}

function discardBoard() {
  if (applyingBoard.value) return;
  boardDraft.value = null;
}

// Manager only. Deleting a driver never touches past action records
// (the link is set to NULL; the name snapshot stays).
function deleteDriver(driverId) {
  if (!isManager.value) return;
  const driver = drivers.value.find(d => d.id === driverId);
  const label = driver ? driverLabelOf(driver) : 'this driver';

  askConfirm({
    title: `Delete ${label}?`,
    body: 'The driver is removed from the board. Past log entries keep the driver\'s name.',
    ok: 'Delete driver',
    onConfirm: async () => {
      drivers.value = drivers.value.filter(d => d.id !== driverId);
      if (selectedDriverId.value === driverId) selectedDriverId.value = '';
      // Deleted from its own page: back to where it was opened from
      if (activeView.value === 'driver' && openedDriverId.value === driverId) closeDriver();
      if (await persist(db.deleteDriver(driverId), 'Driver not deleted')) {
        showToast({ title: 'Driver deleted', message: `${label} · logs kept` });
      }
    }
  });
}

// Fleet bulk actions: status, company or inactive for several drivers at once
async function bulkUpdateDrivers(patches) {
  // Never into an archived company
  const serverCompany = new Map(drivers.value.map(d => [d.id, d.companyId]));
  const list = patches.filter(p => p.companyId === serverCompany.get(p.id) || !isArchivedCompany(p.companyId));
  if (!list.length) return;
  const byId = new Map(list.map(d => [d.id, d]));
  const oldById = new Map(drivers.value.map(d => [d.id, d]));
  const merged = list.map(patch => ({ ...oldById.get(patch.id), ...patch }));
  // A company change made here is saved now: the pending board move of those drivers is replaced
  const recompanied = list.filter(p => oldById.get(p.id) && oldById.get(p.id).companyId !== p.companyId).map(p => p.id);
  if (recompanied.length) setBoardDraft(dropMoves(boardDraft.value, recompanied));
  drivers.value = sortDrivers(drivers.value.map(d => (byId.has(d.id) ? { ...d, ...byId.get(d.id) } : d)));
  if (await persist(Promise.all(merged.map(d => db.updateDriver(d, oldById.get(d.id)))), 'Drivers not saved')) {
    showToast({ title: `${list.length} ${list.length === 1 ? 'driver' : 'drivers'} updated`, message: 'Teammates see the change live' });
  }
}

function bulkDeleteDrivers(ids) {
  if (!isManager.value || !ids.length) return;
  askConfirm({
    title: `Delete ${ids.length} ${ids.length === 1 ? 'driver' : 'drivers'}?`,
    body: 'They are removed from the board. Past log entries keep their names.',
    ok: 'Delete drivers',
    onConfirm: async () => {
      const gone = new Set(ids);
      drivers.value = drivers.value.filter(d => !gone.has(d.id));
      if (gone.has(selectedDriverId.value)) selectedDriverId.value = '';
      if (await persist(Promise.all(ids.map(id => db.deleteDriver(id))), 'Drivers not deleted')) {
        showToast({ title: `${ids.length} ${ids.length === 1 ? 'driver' : 'drivers'} deleted`, message: 'Logs kept' });
      }
    }
  });
}

// Board (managers and supervisors): a new check round. Every active driver becomes
// not checked (red); statuses stay. Inactive drivers are left alone.
function handleMarkAllUnchecked() {
  if (!isManager.value) return;
  const count = activeDrivers.value.filter(d => d.status !== 'INACTIVE').length;
  askConfirm({
    title: 'Mark all drivers as not checked?',
    body: `All ${count} active driver${count === 1 ? '' : 's'} become not checked (red), so the next check round starts clean. Their statuses stay as they are; inactive drivers are left alone. Teammates see it live.`,
    ok: 'Mark not checked',
    onConfirm: async () => {
      const hidden = archivedCompanyIds(companies.value);
      drivers.value = drivers.value.map(d => (d.status === 'INACTIVE' || hidden.has(d.companyId) ? d : { ...d, lastCheckedAt: null }));
      if (await persist(db.markActiveDriversUnchecked([...hidden]), 'Drivers not marked')) {
        db.broadcastFleetReset('unchecked');
        showToast({ title: 'All drivers marked not checked', message: 'Statuses unchanged · inactive drivers left alone' });
      }
    }
  });
}

function handleResetData() {
  askConfirm({
    title: 'Reset fleet to READY?',
    body: 'Every active driver goes to READY and is marked overdue, so the next check round starts clean. Inactive drivers stay inactive. Teammates see the reset live.',
    ok: 'Reset fleet',
    onConfirm: async () => {
      const hidden = archivedCompanyIds(companies.value);
      drivers.value = drivers.value.map(d =>
        d.status === 'INACTIVE' || hidden.has(d.companyId) ? d : { ...d, status: 'READY', lastCheckedAt: null }
      );
      if (await persist(db.resetActiveDrivers([...hidden]), 'Fleet reset failed')) {
        db.broadcastFleetReset();
        showToast({ title: 'Fleet reset to READY', message: 'Inactive drivers unchanged' });
      }
    }
  });
}
</script>

<style scoped>
/* dvh: phone browser bars don't push the bottom of the app off screen */
.shell { height: 100vh; height: 100dvh; display: flex; overflow: hidden; background: var(--color-surface); user-select: none; }
.main { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; position: relative; }

.center-screen { height: 100vh; height: 100dvh; display: grid; place-items: center; padding: 24px; background: var(--color-surface); }
.loading { font-family: var(--font-heading); font-size: 18px; color: var(--color-neutral-700); }
.setup { width: min(520px, 100%); }
.reconnecting { display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center; }
.setup-code { margin: 0; padding: 12px; font-size: 12px; background: var(--color-bg); border: 1px solid var(--color-divider); white-space: pre-wrap; }

.toasts { position: fixed; top: 16px; right: 16px; z-index: 70; display: flex; flex-direction: column; gap: 8px; pointer-events: none; }
.toast {
  pointer-events: auto; width: min(320px, calc(100vw - 32px)); height: 64px; padding: 10px 14px; cursor: pointer;
  display: flex; align-items: center; gap: 12px;
  background: var(--color-neutral-100); border: 1px solid var(--color-divider); box-shadow: var(--shadow-md);
}
.toast.is-error { border-color: color-mix(in srgb, var(--color-signal) 45%, transparent); }
.toast-mark { width: 4px; align-self: stretch; flex-shrink: 0; }
.toast-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.toast-top { display: flex; justify-content: space-between; gap: 8px; }
.toast-title { font-size: 13px; font-weight: 600; }
.toast-time { font-family: var(--font-heading); font-size: 12px; color: var(--color-neutral-600); flex-shrink: 0; }
.toast-line { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--color-neutral-700); min-width: 0; }
.toast-dest { font-family: var(--font-heading); font-size: 11px; }
.toast-enter-active, .toast-leave-active { transition: opacity 150ms, transform 150ms; }
.toast-enter-from, .toast-leave-to { opacity: 0; transform: translateY(-6px); }

/* Phone layout: steel top bar, one scrolling page, tab bar at the bottom.
   Safe-area insets keep it clear of the notch and the home indicator. */
.phone {
  height: 100vh; height: 100dvh; display: flex; flex-direction: column; overflow: hidden;
  background: var(--color-surface); -webkit-tap-highlight-color: transparent;
}
.phone-top {
  display: flex; align-items: center; gap: 10px; flex-shrink: 0;
  padding: calc(env(safe-area-inset-top) + 10px) calc(env(safe-area-inset-right) + 12px) 10px calc(env(safe-area-inset-left) + 12px);
  background: var(--color-accent-900); color: var(--color-bg);
}
.phone-mark {
  width: 30px; height: 30px; flex-shrink: 0; display: grid; place-items: center;
  background: var(--color-accent); font-family: var(--font-heading); font-weight: 600; font-size: 13px;
}
.phone-title { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.15; }
.phone-team { font-family: var(--font-heading); font-weight: 600; font-size: 17px; }
.phone-user { font-size: 12px; color: var(--color-accent-300); }
.live-dot { width: 7px; height: 7px; flex-shrink: 0; background: var(--color-neutral-600); }
.live-dot.is-live { background: var(--color-accent-400); }
.phone-avatar {
  width: 44px; height: 44px; flex-shrink: 0; display: grid; place-items: center; cursor: pointer;
  border: 0; background: var(--color-accent-200); color: var(--color-accent-800);
  font-family: var(--font-heading); font-weight: 600; font-size: 15px;
}
.phone-avatar.is-on { box-shadow: inset 0 0 0 2px var(--color-accent-400); }
.phone-account { gap: 10px; }
.phone-account .back { align-self: flex-start; min-height: 44px; }
.phone-badge {
  position: absolute; top: -6px; right: -10px; min-width: 18px; height: 18px; padding: 0 4px; display: grid; place-items: center;
  font-size: 11px; font-weight: 600; background: var(--color-signal); color: var(--color-bg);
}
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

.phone-main { flex: 1; min-height: 0; display: flex; flex-direction: column; padding-left: env(safe-area-inset-left); padding-right: env(safe-area-inset-right); }
.phone-main > .cb-page { padding-bottom: 20px; }

.phone-tabs {
  display: flex; flex-shrink: 0; border-top: 1px solid var(--color-accent-800);
  padding: 0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
  background: var(--color-accent-900);
}
.phone-tab {
  flex: 1; min-width: 0; min-height: 58px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
  border: 0; background: transparent; color: var(--color-accent-300); cursor: pointer; font: inherit; position: relative;
  touch-action: manipulation;
}
.phone-tab.is-on { color: var(--color-bg); box-shadow: inset 0 2px 0 var(--color-accent-400); background: var(--color-accent-800); }
.phone-tab:focus-visible { outline: 2px solid var(--color-accent-400); outline-offset: -2px; }
.phone-tab-icon { position: relative; display: grid; place-items: center; }
.phone-tab-label { font-size: 11px; font-weight: 500; letter-spacing: 0.02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
/* Toasts sit below the phone's top bar */
@media (max-width: 640px) {
  .toasts { top: calc(env(safe-area-inset-top) + 62px); right: 12px; left: 12px; align-items: stretch; }
  .toast { width: auto; }
}
</style>
