# CheckingBoard: handoff for a new chat

Paste this whole file into a new chat (or say "read HANDOFF.md first").
State as of 2026-12-16; GitHub `main` = `3cc3e78` (merge of PR #30).

## The project
- **What:** fleet dispatch "checking board" for a trucking dispatch team in Tashkent
  working US loads. Dispatchers check every driver regularly; a board shows each
  driver's status, sign, last check (ages to red after 4h), notes. Plus shifts,
  phone check-in/out by GPS, attendance, events (inspections/accidents), ELD
  integration ("Dispatch Brain"), reports, light/dark mode.
- **Repo:** github.com/nurillo-madaminov/CheckingBoard (owner's email: developernurillo@gmail.com).
  The owner also has a local clone on their PC Desktop (runs `npm run dev`, http://localhost:5173);
  it only updates with `git pull`.
- **Stack:** Vue 3 (script setup) + Vite + Tailwind + custom "Industry" CSS
  (`src/assets/industry.css`, use its tokens, never hard-coded colours: light + dark mode).
  Supabase (Auth, Postgres + RLS, Realtime, Storage, Edge Functions, pg_cron, pg_net).
- **Hosting:** Vercel, production https://checkingboard.vercel.app, deploys `main` automatically;
  every PR gets a Vercel preview status check.
- **Supabase project:** "CheckingBoard", id/ref `pwxtnfokojkwryciryew` (eu-central-1).
  The team lives under team id `team-1` ("Phoenix Agency (Novza)").
- **Env vars (Vite, build time):** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (legacy anon JWT),
  `VITE_VAPID_PUBLIC_KEY`, `VITE_DISPATCH_BRAIN_URL` (default https://eld.bombaclat.uz/api/v1, "off" hides ELD),
  `VITE_DISPATCH_BRAIN_DEV_KEY` (dev only).
- **Time:** shifts run on Tashkent time (UTC+5); US Eastern shown alongside; daily NO SIGN reset at Eastern midnight.

## Source of truth
- **`checkingboard.txt`** = the full spec. RULE (section 18): every feature/setting/DB change must be
  documented there. Sections 15-16I + change log (17); newer notes (Dec 2026) are appended after section 18.
- **`supabase_schema.sql`** = the whole database, safe to re-run. Schema changes go in this file,
  then are applied to the live project (see workflow).
- `README.md` = setup (env, push keys, shift reminders setup).
- `tests/supabase_accountability.test.js` = DB tests (need a Supabase TEST project; skipped otherwise).

## How the app is built (key facts)
- **Roles** (`src/config/roles.js`, `staff_profiles.role`): `staff`; `supervisor` = all manager powers
  AND checks in/out; `manager` = all powers, no check-in/reminders. `is_team_manager()` is true for
  manager + supervisor. Deactivated people show only in the Staff -> Members list.
- **Auth:** username sign-in mapped to `<username>@checkingboard.internal`; accounts created by RPCs
  (`register_team`, `create_staff_account`); Profile lets everyone change name / username
  (`update_my_username`) / password (`change_my_password`, current password required, other devices
  signed out). Sign out is `scope: 'local'` (this device only). Startup retries a saved session offline
  ("Reconnecting…") instead of dropping to login.
- **Realtime:** `checkingboard-<team>` (companies, drivers, activities, `fleet_reset` broadcast with
  kind 'ready' | 'unchecked'), `checkingboard-attendance-<team>`, and Presence
  `checkingboard-presence-<team>` keyed by staff id -> sidebar "Online now" (everyone online,
  duty shift first).
- **Shifts:** MORNING / AFTERNOON / NIGHT with per-weekday custom hours (`shift_hours`), days off,
  week planning (Shifts/Schedule page). `cb_shift_of` places actions; `src/config/shifts.js` mirrors it.
- **Phone app (PWA):** phone-sized screens get a phone layout. Staff: Check in (with weekly summary) ·
  Team · Profile. Supervisors: Today · Check in · Team · More · Profile. Managers: Today · Team · More ·
  Profile. No office map on phone. Service worker `public/sw.js` (network-first pages); updates load on
  next full reopen. 16px form text on phones (stops iPhone auto-zoom).
- **Check-in:** GPS, office radius (`teams.office_*`), late rule `late_after_min`, rows in `attendance`.
- **Shift reminders:** Edge Function `shift-reminders` (deployed, `--no-verify-jwt`, checks
  `cb_cron_config.secret`), called every minute by pg_cron job `cb-shift-reminders`; push title
  "Shift reminder", body "Hey <name>, your shift is about to start/end. It's time to check in/out."
  Users turn them on in Profile; managers switch them per team. Shared code `supabase/functions/_shared/push.ts`.
- **Notifications feature was removed** (team uses Telegram). Old tables kept; old `send-push`
  function still deployed but unused (can be deleted in the Supabase dashboard).
- **Board:** checking only; managers/supervisors have "Mark all not checked" (clears `last_checked_at`
  for active drivers, statuses kept). Fleet page (everyone) has driver/company management and
  "Reset fleet to Ready…". Other pages: Events, ELD (Dispatch Brain), Reports, Staff (Attendance week
  grid / Schedule / Members), Settings / My account.

## Workflow that has worked
1. Branch from latest `origin/main`; make the change; update `checkingboard.txt` (+ README if setup changes).
2. Verify: `npx vite build`; UI checks with Playwright (pre-installed Chromium) against `npx vite` using
   stubbed Supabase routes (`page.route('https://stub.supabase.co/**')`, env
   `VITE_SUPABASE_URL=https://stub.supabase.co`); Realtime can be faked with `page.routeWebSocket`
   (Phoenix JSON arrays `[join_ref, ref, topic, event, payload]`). SQL: local Postgres 16
   (`/usr/lib/postgresql/16/bin`, run as user postgres) with small auth/storage stubs.
   Edge Functions: `deno check` (deno via `npm i deno` in scratchpad).
3. DB changes on the live project: Supabase MCP `apply_migration` with the exact SQL from
   `supabase_schema.sql`, then verify with `execute_sql`. Ask the owner before changing the live DB.
4. Commit (end message with the Co-Authored-By / Claude-Session lines), push, open a PR, wait for the
   Vercel preview check = success, merge (merge commit). The owner usually wants changes live;
   confirm before merging anything risky or DB-affecting.
5. GitHub MCP tools are retired: use `gh api` REST (no `gh pr`/GraphQL).
6. Cloud environment "CheckingBoard" (personal) allows `pwxtnfokojkwryciryew.supabase.co` and
   `checkingboard.vercel.app` (live checks: Node needs `NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt`).

## Owner preferences
- Short, plain answers; test before saying it works; fix and put it live.
- Phone app should stay minimal (check-in, team, profile); messaging happens in Telegram.

## Open items / known issues (not fixed yet)
- Security: check-in GPS can be spoofed (accuracy not checked); anyone can create a team
  (`register_team` open to anon); Supabase "leaked password protection" is off; `pg_net` was installed in
  `public`; `SAFETY_BOARD_dynamic.xlsx` (fleet data) is committed to the repo.
- Data: concurrent driver edits send the whole row (last write wins); typing a note can be overwritten
  by a live update; "last checked" uses the browser clock; attendance fetch limit 1000 rows/month.
- UX: pages fix "today" at open (stale after midnight); forgotten check-out blocks the next check-in.
- Clean-up: unused files (`server/`, `supabase_activities_migration.sql`, stub services), no CI.
- Check the Night shift hours in Shifts (they were once left at a test value 09:54 -> 07:00).
