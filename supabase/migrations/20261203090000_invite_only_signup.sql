-- QuéComo · Invite-only sign-up for the private beta (§112, ADR 0015).
--
-- Anyone can open the app URL, but only invited people can create an account. Supabase Auth calls
-- public.hook_before_user_created before inserting into auth.users (Auth › Hooks › "Before User
-- Created", Postgres function). A sign-up is allowed when:
--   1. the email matches public.signup_allowlist (exact address, or "@domain" for a whole domain), or
--   2. the sign-up carries a pending household invitation token in its user metadata
--      (user_metadata.invitation_token, sent by the app when the person arrives from /invite/<token>).
-- Otherwise the hook rejects the sign-up with QC_SIGNUP_INVITATION_REQUIRED (HTTP 403).
--
-- The hook only takes effect once it is enabled in the dashboard of each project. Until then sign-up
-- stays open, so this migration is safe to apply before configuring the hook.
-- In the TEST project, add '@example.com' to the allowlist before enabling the hook: CI creates
-- throwaway users with that domain.

create table public.signup_allowlist (
  pattern text primary key check (
    char_length(pattern) between 4 and 254
    and pattern = lower(btrim(pattern))
    and pattern ~ '^[^@[:space:]]*@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  note text check (note is null or char_length(note) <= 200),
  created_at timestamptz not null default now()
);

comment on table public.signup_allowlist is
  'Emails ("ana@example.org") or domains ("@example.org") allowed to sign up without an invitation. Managed by the project owner from the dashboard; not exposed to the app.';

-- Not readable or writable through the Data API: only the dashboard (postgres) and the hook use it.
alter table public.signup_allowlist enable row level security;
revoke all on public.signup_allowlist from anon, authenticated;

create or replace function public.hook_before_user_created(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(event #>> '{user,email}', '')));
  v_token text := event #>> '{user,user_metadata,invitation_token}';
begin
  if v_email <> '' and exists (
    select 1 from public.signup_allowlist a
    where a.pattern = v_email
       or (left(a.pattern, 1) = '@' and right(v_email, char_length(a.pattern)) = a.pattern)
  ) then
    return '{}'::jsonb;
  end if;

  if v_token is not null
     and char_length(v_token) between 20 and 100
     and exists (
       select 1 from public.household_invitations i
       where i.token_hash = encode(extensions.digest(v_token, 'sha256'), 'hex')
         and i.accepted_at is null
         and i.revoked_at is null
         and i.expires_at > now()
     ) then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object(
    'error', jsonb_build_object('http_code', 403, 'message', 'QC_SIGNUP_INVITATION_REQUIRED')
  );
end;
$$;

revoke all on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
