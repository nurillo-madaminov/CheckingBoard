# CheckingBoard: context for a new chat

## Project
- Vue 3 + Vite + Tailwind (base only) + Supabase app for a trucking dispatch team ("Phoenix Agency"). Repo `nurillo-madaminov/CheckingBoard`, deployed on Vercel at checkingboard.vercel.app (auto-deploys `main`).
- Docs: `README.md` and `checkingboard.txt` (the long spec; new sections go at the end).
- Look: "Industry" design system in `src/assets/industry.css`. Take colours only from the CSS tokens, never hard-coded values.
- Workflow the owner uses: work on a branch, push, open a PR, merge into `main`. Only open or merge a PR when asked; they usually say "create a PR and merge it".

## Done recently (all merged)
- **#26 Schedule week overview:** cells are coloured by shift (Morning light steel, Afternoon mid, Night dark); a day off is hatched. Legend, per-day "Working" counts, and "n/7" days. File: `src/components/ShiftControlView.vue`.
- **#27 and #28 Staff → Attendance:** the Today and Attendance tabs are merged into one Attendance tab (tabs: Attendance, Schedule, Members). It is a simple week grid, people × Mon–Sun. Each cell shows one value: ✓ on time, Late, Missed, In, Due, the start time for shifts ahead, blank hatched for a day off. Late / Missed totals, a "checked in / expected" row, ◀ ▶ for weeks, and click a cell for details. Files: `src/components/AttendanceView.vue` (rewritten), `StaffView.vue`; `shiftRunOn()` added to `src/config/shifts.js`. `TodayView.vue` is still the managers' phone Today tab.
- **#29 Light / dark mode:**
  - `src/services/themeService.js` saves Device / Light / Dark in localStorage (`checkingboard_theme`), and `index.html` applies it before the first paint.
  - Dark tokens are in `industry.css`, with the neutral and accent scales mirrored.
  - Navy areas carry the class `cb-chrome` and stay navy.
  - The switch is in Profile → Appearance; there is also a sun / moon button in the sidebar.
- **#30 Sidebar:** the name and role truncate so they stay clear of the theme and sign-out buttons.

## Leader ELD extension (separate project)
- A Chrome / Edge extension that logs dispatch actions (SHIFT, CYCLE, FIX_LOG, BREAK, DRIVER_CONNECTED) into Supabase `activities`. People sign in with their CheckingBoard username.
- Its source is NOT in this repo or on GitHub. Builds are published as a .zip in Settings → Extensions (Supabase Storage bucket `extensions`).

## Next task (not started)
Add a **"Copy shift/cycle info"** button to the Leader ELD extension.

1. In Leader ELD, find the request that returns a driver's log events (a JSON object) and learn its format.
2. On click, walk the events and find the latest continuous rest of OFF or SB: 34 h or more is a cycle restart, 10 h or more is a shift restart. Merge adjacent OFF and SB entries into one rest.
3. Copy text in this template:

```
[CYCLE/SHIFT] RESTARTED LOCATION
WMJ9+9RM Iah / Airport Area, Texas   (the location where the rest started, by name)

Sun, Dec 13 04:12:15 AM - REST STARTED
Mon, Dec 14 03:58:11 PM - REST ENDED
```

Needed before starting: the extension's source code, and a sample log response plus its request URL. Either:
- run the session on the owner's computer (Claude Desktop app, or `claude remote-control` in the extension's folder) so it can open Chrome while the owner logs in to Leader ELD; or
- the owner pastes a sample (F12 → Network → the logs request → Copy response, plus its URL) and uploads the extension .zip.
