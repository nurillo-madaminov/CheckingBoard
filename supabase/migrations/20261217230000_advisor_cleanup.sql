-- Supabase advisor clean-up (December 2026; checkingboard.txt 16T).
-- The same statements are in supabase_schema.sql (section 7H, and the eight policies
-- in place), so re-running that file instead gives the same result. Safe to run again.
-- Run as one transaction: the policies are dropped and created again together.

BEGIN;

-- Trigger functions are never called by the app: nobody may call them through the
-- API (triggers still fire; Postgres checks EXECUTE only when a trigger is created).
REVOKE ALL ON FUNCTION public.activities_stamp_actor() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.companies_guard_details() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.stamp_sender() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cb_drivers_server_time() FROM PUBLIC, anon, authenticated;

-- Session helpers: every RLS policy calls them, so signed-in users keep EXECUTE;
-- visitors who are not signed in have no use for them.
REVOKE ALL ON FUNCTION public.current_team_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_team_manager() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_team_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_team_manager() TO authenticated;

-- An index for each foreign key (deleting a staff member, driver or company no
-- longer scans these tables)
CREATE INDEX IF NOT EXISTS activities_company_id_idx ON public.activities (company_id);
CREATE INDEX IF NOT EXISTS activities_driver_id_idx ON public.activities (driver_id);
CREATE INDEX IF NOT EXISTS activities_staff_user_id_idx ON public.activities (staff_user_id);
CREATE INDEX IF NOT EXISTS drivers_company_id_idx ON public.drivers (company_id);
CREATE INDEX IF NOT EXISTS events_created_by_idx ON public.events (created_by);
CREATE INDEX IF NOT EXISTS events_driver_id_idx ON public.events (driver_id);
CREATE INDEX IF NOT EXISTS extensions_published_by_idx ON public.extensions (published_by);
CREATE INDEX IF NOT EXISTS notification_reads_staff_id_idx ON public.notification_reads (staff_id);
CREATE INDEX IF NOT EXISTS notifications_audience_staff_id_idx ON public.notifications (audience_staff_id);
CREATE INDEX IF NOT EXISTS notifications_sender_id_idx ON public.notifications (sender_id);
CREATE INDEX IF NOT EXISTS push_subscriptions_staff_id_idx ON public.push_subscriptions (staff_id);
CREATE INDEX IF NOT EXISTS teams_office_updated_by_idx ON public.teams (office_updated_by);

-- RLS policies: auth.uid() is read once per query, not once per row
DROP POLICY IF EXISTS "Staff read own and shift activities, managers read team" ON public.activities;
CREATE POLICY "Staff read own and shift activities, managers read team"
    ON public.activities FOR SELECT TO authenticated
    USING (
        team_id = public.current_team_id()
        AND (
            staff_user_id = (SELECT auth.uid())::text
            OR public.is_team_manager()
            OR (
                public.cb_on_shift((SELECT auth.uid())::text, activities.shift_code, activities.shift_date)
                AND public.cb_on_shift(activities.staff_user_id, activities.shift_code, activities.shift_date)
            )
        )
    );

DROP POLICY IF EXISTS "Members record activities as themselves" ON public.activities;
CREATE POLICY "Members record activities as themselves"
    ON public.activities FOR INSERT TO authenticated
    WITH CHECK (
        team_id = public.current_team_id()
        AND staff_user_id = (SELECT auth.uid())::text
        AND action_type IN ('SHIFT', 'CYCLE', 'FIX_LOG', 'BREAK', 'DRIVER_CONNECTED')
    );

DROP POLICY IF EXISTS "Members read notifications meant for them" ON public.notifications;
CREATE POLICY "Members read notifications meant for them"
    ON public.notifications FOR SELECT TO authenticated
    USING (
        team_id = public.current_team_id()
        AND (
            public.is_team_manager()
            OR audience = 'ALL'
            OR (audience = 'STAFF' AND audience_staff_id = (SELECT auth.uid())::text)
            OR (audience = 'SHIFT' AND public.cb_on_shift((SELECT auth.uid())::text, audience_shift))
        )
    );

DROP POLICY IF EXISTS "Members read their own read marks" ON public.notification_reads;
CREATE POLICY "Members read their own read marks"
    ON public.notification_reads FOR SELECT TO authenticated
    USING (staff_id = (SELECT auth.uid())::text);

DROP POLICY IF EXISTS "Members mark notifications read" ON public.notification_reads;
CREATE POLICY "Members mark notifications read"
    ON public.notification_reads FOR INSERT TO authenticated
    WITH CHECK (
        staff_id = (SELECT auth.uid())::text
        AND EXISTS (SELECT 1 FROM public.notifications n WHERE n.id = notification_id)
    );

DROP POLICY IF EXISTS "Staff read own attendance, managers read team" ON public.attendance;
CREATE POLICY "Staff read own attendance, managers read team"
    ON public.attendance FOR SELECT TO authenticated
    USING (
        team_id = public.current_team_id()
        AND (staff_id = (SELECT auth.uid())::text OR public.is_team_manager())
    );

DROP POLICY IF EXISTS "Members read their own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Members read their own push subscriptions"
    ON public.push_subscriptions FOR SELECT TO authenticated
    USING (staff_id = (SELECT auth.uid())::text);

DROP POLICY IF EXISTS "Members log events" ON public.events;
CREATE POLICY "Members log events"
    ON public.events FOR INSERT TO authenticated
    WITH CHECK (team_id = public.current_team_id() AND created_by = (SELECT auth.uid())::text);

COMMIT;

NOTIFY pgrst, 'reload schema';
