# CheckingBoard - Dispatch Driver Tracker

Dynamic, Excel-inspired fleet dispatch board built with **Vue 3**, **Tailwind CSS** and **Supabase**.
All teams and dispatchers share one Supabase database: accounts, fleet, and the activity audit log.

---

## 🚀 Setup (once)

1. **Database:** in your Supabase project, open **SQL Editor**, paste the whole of
   `supabase_schema.sql` and click **Run**. It is safe on an existing project: it keeps your
   companies, drivers and activity history.
2. **Turn off public sign-up:** Supabase → **Authentication → Sign In / Providers** →
   disable **Allow new users to sign up**. (Accounts are created by managers inside the app.)
3. **Environment variables** on the host where the frontend is deployed (then rebuild / redeploy):
   ```
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-public-key
   ```
   Both values are in Supabase → **Project Settings → API**. For local development, put the
   same two lines in a `.env` file.
4. **Create your team:** open the app → **Create a Team**. You become the manager.
5. **Bring in the existing fleet** (only if the database already had drivers from before
   team accounts): in the SQL Editor run
   ```sql
   SELECT public.claim_legacy_fleet('your-username');
   ```

Then add staff in **Team → Members** (sidebar) and give each
person their username and password.

---

## 💻 Local development

```bash
npm install
npm run dev        # http://localhost:5173  (needs the .env above)
npm run build      # production build in dist/
```

Double-clicking `start.bat` also runs the dev server.

## 🧭 Where things are

The sidebar has six sections, most used first:

| Section | What is in it | Who |
| --- | --- | --- |
| **Board** | Live checking only: status filters (Home and Shop apart) above the table and a **Check** button on every row. The icon in the table's top-left corner opens or closes every company; hover a row to flag, edit or delete it. | Everyone |
| **Fleet** | Every driver (inactive too) with filters and bulk actions; companies. Adding drivers and companies, Reset fleet to Ready and the driver pages (status, notes, recent actions) are here. | Everyone (adding, editing and deleting companies and deleting drivers: managers, supervisors) |
| **Staff** | Attendance (a simple week grid: ✓ on time, late, missed or in now per person per day, ◀ ▶ for earlier weeks), Schedule, Members (managers and supervisors can deactivate or delete). *Message staff* sends an alert to everyone, a shift or one person. | Managers, supervisors |
| **Reports** | Activity (every action record) and Statistics; a day in Statistics opens its records. | Everyone (Statistics: managers) |
| **Events** | Inspections and accidents: driver, violation / no violation, level 1-3, notes. Pin a row to keep it at the top. Managers delete. | Everyone |
| **Settings** | My account (with light / dark mode), Attendance rules (late after, reminders), Office location, Extensions. | Everyone (rules and office: managers) |

Every page has the same layout: title and its one primary action at the top right, then tabs or
filters, then the content. Board shortcuts: ↑ ↓ move, C check, E edit, / search, Esc clear.
On a driver page: C check, E edit, J / K next / previous, Esc back.

The **phone app** is its own small flow: **Check in**, **My shifts** (the week, shift-mates and the
reminder switch) and **Alerts** (messages from managers). Managers see **Today** instead of Check in.
Name, password and sign out are behind the avatar.

## 🗓️ Shifts

Managers plan the week on **Staff › Schedule**, day by day (Monday to Sunday): who works the
Morning, Afternoon and Night shift on each day, and each shift's hours on that day. One shift per
person per day; a day without a shift is that person's **day off** (no check-in, no reminders).
A shift can also be switched **off** on a day, e.g. only Morning and Night at the weekend, each
stretched to 12 hours.
"Copy day to…" repeats one day's people and hours on other days. After updating the app, re-run
`supabase_schema.sql` once: it moves everyone's existing shift onto all seven days.

## 📱 Phone app & shift reminders

CheckingBoard installs on phones as an app (Android: **Install app**; iPhone: Safari → Share →
**Add to Home Screen**). Staff and supervisors check in and out there and read alerts from managers;
managers and supervisors see who is in today.

Check-in works as soon as `supabase_schema.sql` has been re-run and a manager has set the office in
Settings › Office location. **Shift reminders** (phone push alerts) need a one-time setup:

1. **Keys.** The public key goes in `.env` (and on your host, e.g. Vercel → Settings → Environment
   Variables, then redeploy):
   ```
   VITE_VAPID_PUBLIC_KEY=...
   ```
   The private key goes in `supabase/.env.push` (git-ignored):
   ```
   VAPID_PUBLIC_KEY=...
   VAPID_PRIVATE_KEY=...
   VAPID_SUBJECT=mailto:you@example.com
   ```
   To make a new pair: `npx web-push generate-vapid-keys`.
2. **Upload the secrets and deploy the function** (Supabase CLI; sign in once with your Supabase
   account, `your-project-ref` is in the project URL). The function is called by the database,
   not a user, hence `--no-verify-jwt`:
   ```bash
   npx supabase login
   npx supabase link --project-ref your-project-ref
   npx supabase secrets set --env-file supabase/.env.push
   npx supabase functions deploy shift-reminders --no-verify-jwt
   ```
3. **Schedule it** in the Supabase **SQL Editor** (use your project URL):
   ```sql
   SELECT public.setup_shift_reminders('https://your-project-ref.supabase.co');
   ```
   This turns on `pg_cron` and `pg_net`, creates a private secret and calls the function every
   minute. If it says an extension is not available, enable **pg_cron** and **pg_net** under
   Database → Extensions and run it again. To stop it: `SELECT cron.unschedule('cb-shift-reminders');`

Reminders go 2 minutes before each shift starts and ends to staff and supervisors who turned them
on in **Profile** on their phone. Managers switch them on or off in **Team → Attendance**.
Without these steps everything else works; only the reminders are missing.

## ✅ Tests

The test suite runs against a real Supabase **test** project with `supabase_schema.sql` applied
(each run creates new test logins, so don't point it at production):

```bash
TEST_SUPABASE_URL=https://test-project.supabase.co TEST_SUPABASE_ANON_KEY=... npm test
```

## 🎨 Status & Color Configuration

Status names, codes and colors live in `src/config/statusConfig.js`.

## 🧹 Unused files (safe to delete)

These are no longer used and were replaced by short "UNUSED" stubs:
`server/` (old Express backend; `data.json` there is old test data), `supabase_activities_migration.sql`,
`src/services/storageService.js`, `src/services/excelService.js`,
`src/components/SupabaseConnectModal.vue`, `tests/activity_accountability.test.js`.

See `checkingboard.txt` for the full specification.
