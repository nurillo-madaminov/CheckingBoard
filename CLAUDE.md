# CheckingBoard (a.k.a. Eldify)

**Read `checkingboard.txt` first.** It is the project's living spec and change log: every page, role, table
and database function is described there. **Every change you make must be documented in it** (section 18):
- add or update a numbered section before 17 (16A, 16B, …; the last is 16R "Next planned work", keep it
  up to date), and keep section 0 (current state) true;
- add a line at the top of section 17 (CHANGE LOG);
- note "re-run supabase_schema.sql" when the database changed.

Vue 3 + Vite 6 + Supabase, deployed by Vercel from `main`. Repo `nurillo-madaminov/CheckingBoard`;
live Supabase project "CheckingBoard", id `pwxtnfokojkwryciryew` (Supabase MCP tools).

## How the user works (keep doing this)
- **Requests:** short, often with a screenshot. They want the change in the code **and live**.
- **Before going live, ask once** (one question, with buttons):
  - **Merging to `main`** deploys to production through Vercel.
  - **Live database changes:** apply only the changed statements with `apply_migration`, after approval
    and before merging, so the new UI never runs against an old schema.
  - One approval covers one change.
- **Destructive data operations** (deletes, clearing values): show the exact counts and ask first.
- **Design:** keep the existing "Industry" look (tokens in `src/assets/industry.css`, light and dark). The
  user asked for UX changes, not restyling.
  - The warm red `--color-signal` is only for overdue, violation, late and destructive actions.
  - Status is never shown by color alone.
  - Copy is plain and short; times show as Tashkent / ET.
- **Pull requests:**
  - Open: `gh api repos/nurillo-madaminov/CheckingBoard/pulls -f title=… -f head=<branch> -f base=main -F body=@file`
    (REST only; `gh pr` and GraphQL are refused).
  - Merge: `gh api -X PUT …/pulls/<n>/merge -f sha=<head sha>`.
  - Fetch `origin/main` first: other sessions merge in parallel.
  - After merging, reset the working branch to `origin/main` and push it.

## Checking changes
- **Schema** (`supabase_schema.sql`) must stay idempotent: the user may re-run the whole file. Test on a
  local Postgres 16 (`/usr/lib/postgresql/16/bin`):
  - stub `auth` / `storage` schemas and the roles `anon`, `authenticated`, `service_role`;
  - make `auth.uid()` read `request.jwt.claim.sub`;
  - apply `git show origin/main:supabase_schema.sql`, seed, apply the new file twice;
  - test as `SET ROLE authenticated`.
- **UI:** the pre-installed Playwright with `VITE_SUPABASE_URL=https://fake.supabase.test`:
  - `page.route` fakes the REST, `/auth/v1/token`, `/rpc/*` and Dispatch Brain responses;
  - sign in through the login form, then take screenshots;
  - keep scripts in the ignored `scratch/` folder.
- **`npm test`** needs a Supabase test project (`TEST_SUPABASE_URL` / `TEST_SUPABASE_ANON_KEY`); it has
  never been run here.
- **Live sync (Realtime)** can be faked in Playwright with `page.routeWebSocket(/realtime/, ws => …)`:
  messages are JSON arrays `[join_ref, ref, topic, event, payload]`; reply `phx_reply` with
  `{status: 'ok'}`, and send `presence_state` / `presence_diff` for presence.
- **Edge Functions** (`supabase/functions`, shared code in `_shared/`): type-check with `deno check`
  (install deno with `npm i deno` in a scratch folder, not in the repo). Deploy with the Supabase MCP
  `deploy_edge_function`, sending `index.ts` and `../_shared/push.ts`; `shift-reminders` has
  `verify_jwt: false` (it checks its own secret).
- **Live checks from the session:** the cloud environment "CheckingBoard" allows
  `pwxtnfokojkwryciryew.supabase.co` and `checkingboard.vercel.app`. Node needs
  `NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt`. To see what is live, fetch the
  site's `assets/index-*.js` and search it for the new text.
