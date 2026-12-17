-- Database tests for the December 2026 safeguards (checkingboard.txt 16S):
--   A. "Last checked" is set by the database clock
--   B. Check-in / check-out refuse GPS readings vaguer than 50 m (or the office radius)
--   C. Usernames are unique ("Username is already taken")
--   D. Create a Team is rate-limited: 10 per IP per hour, 100 per hour in total
--
-- Run by tests/db/run.sh on a throwaway database (stubs + supabase_schema.sql).
-- Each check prints "ok - ..." or stops the run with "FAIL - ...".
\set ON_ERROR_STOP 1
\set VERBOSITY terse
SET client_min_messages = notice;

-- Small assertion helpers (schema tt, dropped at the end)
DROP SCHEMA IF EXISTS tt CASCADE;
CREATE SCHEMA tt;
CREATE FUNCTION tt.ok(p_cond BOOLEAN, p_name TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF p_cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL - %', p_name; END IF;
    RAISE NOTICE 'ok - %', p_name;
END $$;

-- Runs p_sql and returns the error text, or NULL when it succeeded
CREATE FUNCTION tt.error_of(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLERRM;
END $$;

CREATE FUNCTION tt.raises(p_sql TEXT, p_pattern TEXT, p_name TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE v_err TEXT := tt.error_of(p_sql);
BEGIN
    IF v_err IS NULL THEN RAISE EXCEPTION 'FAIL - % (no error raised)', p_name; END IF;
    IF v_err !~ p_pattern THEN RAISE EXCEPTION 'FAIL - % (error was: %)', p_name, v_err; END IF;
    RAISE NOTICE 'ok - %', p_name;
END $$;

GRANT USAGE ON SCHEMA tt TO PUBLIC;

-- Act as a signed-in user (like PostgREST does for each request)
CREATE FUNCTION tt.sign_in_as(p_username TEXT) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claim.sub', (SELECT id FROM public.staff_profiles WHERE username = p_username), false);
$$;

-- Start from a clean sign-up log
DELETE FROM public.cb_signup_attempts;

-- ==============================================================================
-- C. UNIQUE USERNAMES
-- ==============================================================================
SET ROLE anon;
SELECT set_config('request.headers', '{"x-forwarded-for": "198.51.100.1"}', false);
DO $$
DECLARE r JSON;
BEGIN
    r := public.register_team('Alpha Dispatch', 'Mona Manager', 'mona', 'pass-123456');
    PERFORM tt.ok(r->>'error' IS NULL AND r->>'team_id' IS NOT NULL, 'C1 register_team creates a team for a new username');

    r := public.register_team('Copycat Dispatch', 'Someone Else', 'mona', 'pass-123456');
    PERFORM tt.ok(r->>'error' = 'Username is already taken', 'C2 the same username again answers "Username is already taken" as data');

    r := public.register_team('Copycat Dispatch', 'Someone Else', '  MONA ', 'pass-123456');
    PERFORM tt.ok(r->>'error' = 'Username is already taken', 'C3 case and spaces do not make a username new');

    r := public.register_team('Bravo Dispatch', 'Bob Manager', 'bob', 'pass-123456');
    PERFORM tt.ok(r->>'error' IS NULL, 'C4 a second team with another username is created');
END $$;
RESET ROLE;

SELECT tt.ok((SELECT count(*) FROM public.teams WHERE name = 'Copycat Dispatch') = 0,
                  'C5 a refused sign-up leaves no team behind');
SELECT tt.ok((SELECT count(*) FROM auth.users WHERE email = 'mona@checkingboard.internal') = 1,
                  'C6 a refused sign-up leaves no second login behind');

SELECT tt.sign_in_as('mona');
SET ROLE authenticated;
SELECT tt.raises($$SELECT public.create_staff_account('Bob Two', 'bob', 'pass-123456', 'staff')$$,
                      'Username is already taken',
                      'C7 a manager cannot create staff with a username another team uses');
SELECT tt.ok((public.create_staff_account('Staff John', 'john', 'pass-123456', 'staff'))->>'username' = 'john',
                  'C8 a manager can create staff with a new username');
SELECT tt.raises($$SELECT public.update_my_username('john')$$,
                      'Username is already taken',
                      'C9 renaming yourself to a taken username is refused');
RESET ROLE;

-- ==============================================================================
-- A. "LAST CHECKED" USES THE DATABASE CLOCK
-- ==============================================================================
SELECT tt.sign_in_as('mona');
SET ROLE authenticated;
BEGIN;
INSERT INTO public.companies (id, name, order_index) VALUES ('comp-a', 'ACME LLC', 1);
INSERT INTO public.drivers (id, company_id, unit, name, order_index, last_checked_at)
VALUES ('drv-past', 'comp-a', '101', 'Past Clock', 1, '2001-01-01T00:00:00Z'),
       ('drv-future', 'comp-a', '102', 'Future Clock', 2, '2099-01-01T00:00:00Z'),
       ('drv-null', 'comp-a', '103', 'Never Checked', 3, NULL);
SELECT tt.ok((SELECT last_checked_at FROM public.drivers WHERE id = 'drv-past') = now(),
                  'A1 insert: a last-checked time in the past becomes the server time');
SELECT tt.ok((SELECT last_checked_at FROM public.drivers WHERE id = 'drv-future') = now(),
                  'A2 insert: a last-checked time in the future becomes the server time');
SELECT tt.ok((SELECT last_checked_at FROM public.drivers WHERE id = 'drv-null') IS NULL,
                  'A3 insert: no last-checked time stays empty');
COMMIT;

-- Pretend the rows were checked an hour ago, so a change is visible
RESET ROLE;
ALTER TABLE public.drivers DISABLE TRIGGER drivers_server_time;
UPDATE public.drivers SET last_checked_at = now() - interval '1 hour', updated_at = now() - interval '1 hour'
WHERE id IN ('drv-past', 'drv-future');
ALTER TABLE public.drivers ENABLE TRIGGER drivers_server_time;
SET ROLE authenticated;

BEGIN;
UPDATE public.drivers SET last_checked_at = '2001-01-01T00:00:00Z' WHERE id = 'drv-past';
SELECT tt.ok((SELECT last_checked_at FROM public.drivers WHERE id = 'drv-past') = now(),
                  'A4 update: a browser time in the past becomes the server time');
UPDATE public.drivers SET last_checked_at = '2099-01-01T00:00:00Z' WHERE id = 'drv-null';
SELECT tt.ok((SELECT last_checked_at FROM public.drivers WHERE id = 'drv-null') = now(),
                  'A5 update: a browser time in the future becomes the server time');
UPDATE public.drivers SET notes = 'called, no answer' WHERE id = 'drv-future';
SELECT tt.ok((SELECT last_checked_at < now() - interval '59 minutes' AND updated_at = now()
                   FROM public.drivers WHERE id = 'drv-future'),
                  'A6 update of another field keeps last-checked and stamps updated_at with the server time');
UPDATE public.drivers SET last_checked_at = NULL WHERE id = 'drv-past';
SELECT tt.ok((SELECT last_checked_at FROM public.drivers WHERE id = 'drv-past') IS NULL,
                  'A7 clearing last-checked (Mark all not checked) stays empty');
COMMIT;
RESET ROLE;

-- ==============================================================================
-- B. GPS ACCURACY ON CHECK-IN / CHECK-OUT
-- ==============================================================================
-- Office at a fixed point with a 50 m radius; Mona is scheduled on a shift that
-- covers the whole day, every day, so check-in is open whenever the test runs.
UPDATE public.teams SET office_lat = 41.311081, office_lng = 69.240562, office_radius_m = 50
WHERE id = (SELECT team_id FROM public.staff_profiles WHERE username = 'mona');
INSERT INTO public.shift_hours (team_id, shift_code, weekday, start_min, end_min)
SELECT p.team_id, 'MORNING', d, 0, 1439 FROM public.staff_profiles p, generate_series(1, 7) d WHERE p.username = 'mona'
ON CONFLICT (team_id, shift_code, weekday) DO UPDATE SET start_min = 0, end_min = 1439, is_off = false;
INSERT INTO public.shift_assignments (team_id, staff_id, weekday, shift_code)
SELECT p.team_id, p.id, d, 'MORNING' FROM public.staff_profiles p, generate_series(1, 7) d WHERE p.username = 'mona'
ON CONFLICT (staff_id, weekday) DO UPDATE SET shift_code = 'MORNING';

SELECT tt.sign_in_as('mona');
SET ROLE authenticated;
SELECT tt.raises($$SELECT public.check_in(41.311081, 69.240562, NULL)$$,
                      '^Your location is only accurate to about unknown m\. It needs to be 50 m or better\.',
                      'B1 check-in without an accuracy is refused');
SELECT tt.raises($$SELECT public.check_in(41.311081, 69.240562, 51)$$,
                      '^Your location is only accurate to about 51 m\. It needs to be 50 m or better\. Wait a few seconds',
                      'B2 check-in accurate to 51 m is refused with the plain message');
SELECT tt.raises($$SELECT public.check_in(41.311081, 69.240562, 1500)$$,
                      'accurate to about 1500 m',
                      'B3 check-in accurate to 1500 m (cell tower) is refused');
SELECT tt.raises($$SELECT public.check_in(41.311081, 69.240562, 'NaN')$$,
                      'accurate to about unknown m',
                      'B4 check-in with a NaN accuracy is refused');
SELECT tt.raises($$SELECT public.check_in(41.311081, 69.240562, -5)$$,
                      'accurate to about unknown m',
                      'B5 check-in with a negative accuracy is refused');
SELECT tt.ok((SELECT count(*) FROM public.attendance) = 0,
                  'B6 refused check-ins write no attendance row');
SELECT tt.ok((public.check_in(41.311081, 69.240562, 50))->>'check_in_accuracy_m' = '50',
                  'B7 check-in accurate to exactly 50 m at the office is accepted and stored');
SELECT tt.raises($$SELECT public.check_out(41.311081, 69.240562, 80)$$,
                      'accurate to about 80 m\. It needs to be 50 m or better',
                      'B8 check-out accurate to 80 m is refused');
SELECT tt.raises($$SELECT public.check_out(41.311081, 69.240562, NULL)$$,
                      'accurate to about unknown m',
                      'B9 check-out without an accuracy is refused');
SELECT tt.ok((SELECT check_out_at IS NULL FROM public.attendance),
                  'B10 refused check-outs leave the shift open');
SELECT tt.ok((public.check_out(41.311081, 69.240562, 12))->>'check_out_at' IS NOT NULL,
                  'B11 check-out accurate to 12 m is accepted');
SELECT tt.raises($$SELECT public._cb_office_distance('x', 0, 0, 10)$$,
                      'permission denied',
                      'B12 the accuracy check itself cannot be called from the app');
RESET ROLE;

-- A bigger office radius raises the limit to the radius (never below 50 m)
UPDATE public.teams SET office_radius_m = 200
WHERE id = (SELECT team_id FROM public.staff_profiles WHERE username = 'mona');
SELECT tt.ok(public._cb_office_distance((SELECT team_id FROM public.staff_profiles WHERE username = 'mona'),
                                             41.311081, 69.240562, 150) < 1,
                  'B13 with a 200 m office radius, a reading accurate to 150 m is accepted');
SELECT tt.raises($$SELECT public._cb_office_distance((SELECT team_id FROM public.staff_profiles WHERE username = 'mona'), 41.311081, 69.240562, 201)$$,
                      'It needs to be 200 m or better',
                      'B14 with a 200 m office radius, a reading accurate to 201 m is refused');
UPDATE public.teams SET office_radius_m = 30
WHERE id = (SELECT team_id FROM public.staff_profiles WHERE username = 'mona');
SELECT tt.ok(public._cb_office_distance((SELECT team_id FROM public.staff_profiles WHERE username = 'mona'),
                                             41.311081, 69.240562, 45) < 1,
                  'B15 with a 30 m office radius, the limit is still 50 m (45 m accepted)');

-- ==============================================================================
-- D. SIGN-UP RATE LIMITS
-- ==============================================================================
DELETE FROM public.cb_signup_attempts;
SET ROLE anon;
SELECT set_config('request.headers', '{"x-forwarded-for": "203.0.113.7, 10.0.0.1"}', false);
DO $$
DECLARE r JSON;
BEGIN
    -- Ten failed attempts (no team name) from one IP are each answered normally
    FOR i IN 1..10 LOOP
        r := public.register_team('', 'Spam Bot', 'spam' || i, 'pass-123456');
        IF r->>'error' <> 'Team name is required' THEN
            RAISE EXCEPTION 'FAIL - D1 attempt % answered: %', i, r;
        END IF;
    END LOOP;
    PERFORM tt.ok(true, 'D1 ten attempts from one IP in an hour are answered (failed ones count too)');

    r := public.register_team('Real Team', 'Real Person', 'realperson', 'pass-123456');
    PERFORM tt.ok(r->>'error' = 'Too many sign-up attempts. Try again in an hour.',
                       'D2 the 11th attempt from that IP is refused, even a valid one');
END $$;
RESET ROLE;
SELECT tt.ok((SELECT count(*) FROM public.staff_profiles WHERE username = 'realperson') = 0,
                  'D3 the refused attempt created no account');
SELECT tt.ok((SELECT count(*) FROM public.cb_signup_attempts WHERE ip = '203.0.113.7') = 10,
                  'D4 attempts are counted by the first x-forwarded-for address; refused ones are not logged');

SET ROLE anon;
SELECT set_config('request.headers', '{"x-forwarded-for": "203.0.113.8"}', false);
SELECT tt.ok((public.register_team('Other Team', 'Other Person', 'otherperson', 'pass-123456'))->>'error' IS NULL,
                  'D5 another IP can still sign up');
SELECT set_config('request.headers', '{"cf-connecting-ip": "192.0.2.44", "x-forwarded-for": "203.0.113.7"}', false);
SELECT tt.ok((public.register_team('Cf Team', 'Cf Person', 'cfperson', 'pass-123456'))->>'error' IS NULL,
                  'D6 cf-connecting-ip wins over x-forwarded-for');
SELECT set_config('request.headers', '', false);
SELECT tt.ok((public.register_team('', 'No Headers', 'noheaders', 'pass-123456'))->>'error' = 'Team name is required',
                  'D7 a request without IP headers is still answered');
RESET ROLE;
SELECT tt.ok((SELECT count(*) FROM public.cb_signup_attempts WHERE ip = '192.0.2.44') = 1
                  AND (SELECT count(*) FROM public.cb_signup_attempts WHERE ip = 'unknown') = 1,
                  'D8 those attempts are logged as 192.0.2.44 and "unknown"');

-- Attempts older than an hour stop counting; older than a day are deleted
UPDATE public.cb_signup_attempts SET at = now() - interval '61 minutes' WHERE ip = '203.0.113.7';
INSERT INTO public.cb_signup_attempts (ip, at) VALUES ('203.0.113.99', now() - interval '25 hours');
SET ROLE anon;
SELECT set_config('request.headers', '{"x-forwarded-for": "203.0.113.7"}', false);
SELECT tt.ok((public.register_team('Back Again', 'Real Person', 'realperson', 'pass-123456'))->>'error' IS NULL,
                  'D9 an hour later the same IP can sign up again');
RESET ROLE;
SELECT tt.ok((SELECT count(*) FROM public.cb_signup_attempts WHERE ip = '203.0.113.99') = 0,
                  'D10 attempts older than a day are deleted');

-- 100 attempts in the last hour from anywhere close sign-up for everyone
DELETE FROM public.cb_signup_attempts;
INSERT INTO public.cb_signup_attempts (ip) SELECT '198.18.0.' || i FROM generate_series(1, 99) i;
SET ROLE anon;
SELECT set_config('request.headers', '{"x-forwarded-for": "198.19.0.1"}', false);
SELECT tt.ok((public.register_team('', 'Number 100', 'number100', 'pass-123456'))->>'error' = 'Team name is required',
                  'D11 the 100th attempt in an hour (all IPs together) is answered');
SELECT set_config('request.headers', '{"x-forwarded-for": "198.19.0.2"}', false);
SELECT tt.ok((public.register_team('Fresh Team', 'Fresh Person', 'freshperson', 'pass-123456'))->>'error'
                  = 'Too many sign-up attempts. Try again in an hour.',
                  'D12 the 101st attempt in an hour is refused, from a new IP too');

-- The attempt log is not readable or writable from the app
SELECT tt.raises($$SELECT count(*) FROM public.cb_signup_attempts$$, 'permission denied',
                      'D13 anon cannot read the sign-up log');
SELECT tt.raises($$DELETE FROM public.cb_signup_attempts$$, 'permission denied',
                      'D14 anon cannot clear the sign-up log');
RESET ROLE;
SELECT tt.sign_in_as('mona');
SET ROLE authenticated;
SELECT tt.raises($$SELECT count(*) FROM public.cb_signup_attempts$$, 'permission denied',
                      'D15 signed-in users cannot read the sign-up log');
RESET ROLE;

DROP SCHEMA tt CASCADE;
\echo 'All safeguard tests passed.'
