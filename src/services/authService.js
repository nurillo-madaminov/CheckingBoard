import { ref, computed } from 'vue';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { supabase } from './supabaseClient';
import { setCustomShiftHours, setShiftSchedule } from '../config/shifts';
import { canManage } from '../config/roles';

/**
 * AUTH & TEAM SERVICE (Supabase Auth + public.staff_profiles)
 *
 * - Logins are Supabase Auth users created by database functions
 *   (register_team / create_staff_account in supabase_schema.sql).
 * - A username "nick" signs in as nick@checkingboard.internal (never emailed).
 * - Roles, team membership and active state live in public.staff_profiles and
 *   are enforced by Row Level Security in the database, not by this file.
 */
export const LOGIN_EMAIL_DOMAIN = 'checkingboard.internal';

export const currentStaffUser = ref(null);   // signed-in profile
export const staffProfiles = ref([]);        // team roster, deactivated members included
// Deactivated members appear only in Team -> Members; every other list uses this
export const activeStaffProfiles = computed(() => staffProfiles.value.filter(p => p.isActive));
export const currentTeam = ref(null);        // { id, name }
// True while a saved sign-in can't be confirmed (no connection): the app keeps
// retrying instead of showing the login screen
export const sessionReconnecting = ref(false);

export function usernameToEmail(username) {
  const clean = (username || '').trim().toLowerCase();
  return clean.includes('@') ? clean : `${clean}@${LOGIN_EMAIL_DOMAIN}`;
}

function mapProfile(row) {
  return {
    id: row.id,
    teamId: row.team_id,
    username: row.username,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    isActive: row.is_active,
    // Position on the Staff › Schedule page (null until a manager has ordered the list)
    scheduleOrder: row.schedule_order ?? null,
    createdAt: row.created_at
  };
}

// Turn database / auth errors into messages a dispatcher understands
function friendlyError(error, fallback = 'Something went wrong') {
  const msg = error?.message || '';
  if (/invalid login credentials/i.test(msg)) return new Error('Invalid username or password');
  if (/banned/i.test(msg)) return new Error('Your account has been deactivated. Please contact your manager.');
  if (/fetch|network/i.test(msg)) return new Error('Cannot reach the team database. Check your internet connection.');
  return new Error(msg || fallback);
}

export function getCurrentStaffUser() {
  return currentStaffUser.value;
}

export function isAuthenticated() {
  return !!currentStaffUser.value;
}

// Managers and supervisors
export function isCurrentUserManager() {
  return canManage(currentStaffUser.value?.role);
}

export function getStaffProfiles() {
  return staffProfiles.value;
}

export function getTeams() {
  return currentTeam.value ? [currentTeam.value] : [];
}

// The sign-in is still saved but couldn't be confirmed right now (network, server)
function transientError(error, fallback) {
  const err = friendlyError(error, fallback);
  err.transient = true;
  return err;
}

/**
 * Load the signed-in user's profile, team and roster. Signs out (and throws)
 * if the login has no active profile. Throws an error marked `transient` when
 * the saved sign-in can't be checked right now; that is not a sign-out.
 */
export async function loadCurrentProfile() {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const uid = sessionData?.session?.user?.id;
  if (!uid) {
    // An expired token whose refresh failed for lack of connection is still saved
    if (sessionError && isAuthRetryableFetchError(sessionError)) {
      throw transientError(sessionError, 'Cannot reach the team database');
    }
    currentStaffUser.value = null;
    return null;
  }

  const { data, error } = await supabase
    .from('staff_profiles')
    .select('*')
    .eq('id', uid)
    .maybeSingle();

  if (error) throw transientError(error, 'Could not load your profile');
  if (!data || !data.is_active) {
    await supabase.auth.signOut({ scope: 'local' });
    currentStaffUser.value = null;
    throw new Error('Your account has been deactivated. Please contact your manager.');
  }

  currentStaffUser.value = mapProfile(data);
  await Promise.all([loadTeam(), loadTeamRoster(), loadShiftHours()]);
  return currentStaffUser.value;
}

/**
 * The team's custom shift hours. If they can't be read (for example the
 * database script hasn't been re-run yet), the default hours apply.
 */
export async function loadShiftHours() {
  const { data, error } = await supabase
    .from('shift_hours')
    // Every column: is_off is missing until the database script has been re-run
    .select('*');
  if (error) {
    console.warn('Could not load shift hours, using the defaults:', error.message);
    setCustomShiftHours([]);
    return [];
  }
  setCustomShiftHours(data);
  return data;
}

export async function loadTeam() {
  const { data } = await supabase.from('teams').select('id, name').maybeSingle();
  currentTeam.value = data || null;
  return currentTeam.value;
}

export async function loadTeamRoster() {
  const { data, error } = await supabase
    .from('staff_profiles')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw friendlyError(error, 'Could not load team members');
  await loadShiftSchedule();
  staffProfiles.value = (data || []).map(mapProfile);
  return staffProfiles.value;
}

/**
 * The team's weekly shift schedule (who works which shift on which day). If it
 * can't be read (for example the database script hasn't been re-run yet), nobody
 * shows as scheduled.
 */
async function loadShiftSchedule() {
  const { data, error } = await supabase
    .from('shift_assignments')
    .select('staff_id, weekday, shift_code');
  if (error) {
    console.warn('Could not load the shift schedule:', error.message);
    setShiftSchedule([]);
    return;
  }
  setShiftSchedule(data);
}

// Restoring a saved sign-in: retried until it is confirmed, rejected or the user signs out
let restoreCancelled = false;
let wakeRestore = null;

function waitBeforeRetry(attempt) {
  return new Promise(resolve => {
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener('online', done);
      wakeRestore = null;
      resolve();
    };
    const timer = setTimeout(done, Math.min(15000, 1000 * 2 ** attempt));
    window.addEventListener('online', done);
    wakeRestore = done;
  });
}

/**
 * Restore an existing session on page load. Returns the profile or null.
 * A saved sign-in that can't be checked right now (no connection) is retried,
 * never treated as signed out; only Supabase rejecting it, a deactivated
 * account or the Sign out button leads to the login screen.
 */
export async function initAuth() {
  if (!supabase) return null;
  restoreCancelled = false;
  try {
    for (let attempt = 0; !restoreCancelled; attempt += 1) {
      try {
        return await loadCurrentProfile();
      } catch (err) {
        if (!err.transient) {
          console.warn('Session restore failed:', err.message);
          return null;
        }
        console.warn('Session not confirmed yet, retrying:', err.message);
        sessionReconnecting.value = true;
        await waitBeforeRetry(attempt);
      }
    }
    return null;
  } finally {
    sessionReconnecting.value = false;
  }
}

/**
 * Sign in with username (or full login email) and password
 */
export async function loginUser(username, password) {
  if (!username?.trim() || !password) {
    throw new Error('Username and password are required');
  }
  const { error } = await supabase.auth.signInWithPassword({
    email: usernameToEmail(username),
    password
  });
  if (error) throw friendlyError(error, 'Sign in failed');

  const user = await loadCurrentProfile();
  return { user };
}

/**
 * Create a new team. The creator becomes its manager and is signed in.
 */
export async function createTeam({ teamName, managerName, username, password }) {
  const { data, error } = await supabase.rpc('register_team', {
    p_team_name: (teamName || '').trim(),
    p_manager_name: (managerName || '').trim(),
    p_username: (username || '').trim().toLowerCase(),
    p_password: password || ''
  });
  if (error) throw friendlyError(error, 'Failed to register team');
  // The database reports sign-up problems (e.g. 'Username is already taken') as data, so the attempt is still counted
  if (data?.error) throw new Error(data.error);
  return loginUser(username, password);
}

/**
 * Manager creates a staff (or manager) login for their own team
 */
export async function createStaffAccount({ displayName, username, password, role = 'staff' }) {
  const { data, error } = await supabase.rpc('create_staff_account', {
    p_display_name: (displayName || '').trim(),
    p_username: (username || '').trim().toLowerCase(),
    p_password: password || '',
    p_role: ['manager', 'supervisor'].includes(role) ? role : 'staff'
  });
  if (error) throw friendlyError(error, 'Failed to create staff account');
  await loadTeamRoster();
  return { id: data.id, username: data.username, displayName: data.display_name, role: data.role };
}

export async function setStaffRole(staffId, newRole) {
  const { error } = await supabase.rpc('set_staff_role', { p_staff_id: staffId, p_role: newRole });
  if (error) throw friendlyError(error, 'Failed to change role');
  await loadTeamRoster();
}

export async function resetStaffPassword(staffId, newPassword) {
  const { error } = await supabase.rpc('reset_staff_password', {
    p_staff_id: staffId,
    p_new_password: newPassword || ''
  });
  if (error) throw friendlyError(error, 'Failed to reset password');
}

/**
 * Manager or supervisor deletes a member for good (login and profile). Past log
 * entries, check-ins and events keep their name.
 */
export async function deleteStaffAccount(staffId) {
  const { error } = await supabase.rpc('delete_staff_account', { p_staff_id: staffId });
  if (error) {
    if (/delete_staff_account|schema cache/i.test(error.message || '')) {
      throw new Error('Deleting members needs the updated database script. Run supabase_schema.sql in the Supabase SQL Editor, then try again.');
    }
    throw friendlyError(error, 'Failed to delete the member');
  }
  await loadTeamRoster();
}

export async function setStaffActive(staffId, isActive) {
  const { error } = await supabase.rpc('set_staff_active', { p_staff_id: staffId, p_active: !!isActive });
  if (error) throw friendlyError(error, 'Failed to update account status');
  await loadTeamRoster();
}

/**
 * Manager replaces the weekly schedule: [{ staff_id, weekday (1 = Monday), shift_code }].
 * A day left out for someone is their day off.
 */
export async function saveShiftSchedule(rows) {
  const { error } = await supabase.rpc('save_week_schedule', { p_schedule: rows });
  if (error) {
    if (/save_week_schedule|schema cache/i.test(error.message || '')) {
      throw new Error('The day-by-day schedule needs the updated database script. Run supabase_schema.sql in the Supabase SQL Editor, then try again.');
    }
    throw friendlyError(error, 'Failed to save the shift schedule');
  }
  await loadTeamRoster();
}

/**
 * Manager sets the order of people on Staff › Schedule: [staff ids], top to bottom
 */
export async function saveScheduleOrder(ids) {
  const { error } = await supabase.rpc('save_schedule_order', { p_ids: ids });
  if (error) {
    if (/save_schedule_order|schema cache/i.test(error.message || '')) {
      throw new Error('Reordering people needs the updated database script. Run supabase_schema.sql in the Supabase SQL Editor, then try again.');
    }
    throw friendlyError(error, 'Failed to save the order');
  }
  await loadTeamRoster();
}

/**
 * Manager replaces the shift hours: [{ shift_code, weekday (1 = Monday), start_min, end_min, is_off }]
 * (is_off: the shift does not run on that weekday)
 */
export async function saveShiftHours(rows) {
  const { error } = await supabase.rpc('save_shift_hours', { p_hours: rows });
  if (error) {
    if (/save_shift_hours|is_off/.test(error.message || '')) {
      throw new Error('Custom shift hours need the updated database script. Run supabase_schema.sql in the Supabase SQL Editor, then try again.');
    }
    throw friendlyError(error, 'Failed to save the shift hours');
  }
  await loadShiftHours();
}

export async function updateMyDisplayName(displayName) {
  const { error } = await supabase.rpc('update_my_display_name', { p_display_name: (displayName || '').trim() });
  if (error) throw friendlyError(error, 'Failed to update name');
  await loadCurrentProfile();
  return currentStaffUser.value;
}

// Before supabase_schema.sql is re-run the profile functions are missing
function profileError(error, fallback) {
  if (/update_my_username|change_my_password|schema cache/i.test(error?.message || '')) {
    return new Error('This needs the updated database script. Ask your manager to re-run supabase_schema.sql.');
  }
  return friendlyError(error, fallback);
}

/**
 * Change your own username (also your sign-in name). You stay signed in.
 */
export async function updateMyUsername(username) {
  const { error } = await supabase.rpc('update_my_username', { p_username: (username || '').trim().toLowerCase() });
  if (error) throw profileError(error, 'Failed to change the username');
  await loadCurrentProfile();
  return currentStaffUser.value;
}

/**
 * Change your own password after confirming the current one. This device stays
 * signed in; your other devices are signed out.
 */
export async function changeMyPassword(currentPassword, newPassword) {
  const { error } = await supabase.rpc('change_my_password', {
    p_current_password: currentPassword || '',
    p_new_password: newPassword || ''
  });
  if (error) throw profileError(error, 'Failed to change the password');
}

export async function logoutUser() {
  restoreCancelled = true;
  wakeRestore?.();
  currentStaffUser.value = null;
  staffProfiles.value = [];
  currentTeam.value = null;
  setCustomShiftHours([]);
  setShiftSchedule([]);
  if (supabase) {
    try {
      // This device only: the default ('global') would also sign the person out on
      // their other devices, which then looks like a logout out of nowhere
      await supabase.auth.signOut({ scope: 'local' });
    } catch (e) {
      console.warn('Sign out error:', e);
    }
  }
}
