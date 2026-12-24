-- B4 fix — narrow bootstrap exception for the refresh-token lookup
-- (docs/open-questions.md #10, HANDOFF §5.4/§9.8).
--
-- `user_sessions_own_or_platform` (migration 0001) only ever allows a row
-- through when `app.user_id` already matches the row's owner, or the caller
-- is platform-scoped. `/auth/refresh` cannot satisfy either before this
-- query runs: it does not yet know which user the presented refresh token
-- belongs to — that is the entire point of the lookup. Under the existing
-- policy alone the SELECT is filtered to zero rows for every caller, valid
-- token or not.
--
-- This adds one additional, narrowly-scoped permissive policy for SELECT
-- only: a row is visible if its own `refresh_token_hash` matches the single
-- session variable `app.session_lookup_hash`, set transaction-locally by
-- `auth.repository.ts`'s `findSessionByRefreshHash` immediately before the
-- query. The raw refresh token is a random, unguessable 256-bit value
-- (lib/tokens.ts) — presenting its hash is itself the credential, the same
-- bootstrap shape already relied on for `findUserByEmail` (users carries no
-- RLS at all) and `isCompanyAssigned` (user_role_assignments carries no RLS
-- at all). Because the policy compares the row's OWN hash column to the
-- variable, this can never be used to browse the table: without already
-- knowing a valid hash there is nothing for the variable to match, and it
-- unlocks exactly one row when it does. Multiple permissive policies on the
-- same command combine with OR, so this only ever widens SELECT — it does
-- not affect INSERT/UPDATE/DELETE, which remain gated by the original
-- `user_sessions_own_or_platform` policy alone.

CREATE POLICY user_sessions_refresh_lookup ON user_sessions FOR SELECT
  USING (
    refresh_token_hash = NULLIF(current_setting('app.session_lookup_hash', true), '')
  );
