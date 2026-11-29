-- =====================================================================
-- Test-only shim: recreates the parts of a Supabase database that our
-- migrations depend on, so they can be verified on a plain local
-- PostgreSQL. NEVER run this against a real Supabase project (Supabase
-- already provides all of it).
--
-- Mirrors Supabase:
--   * roles anon, authenticated (no RLS bypass) and service_role (bypass)
--   * auth.users with email + raw_user_meta_data
--   * auth.uid() reading the JWT "sub" claim from request.jwt.claims
--   * the `extensions` schema
--   * default privileges: anon/authenticated get ALL on public tables and
--     EXECUTE on public functions (that is why RLS is essential)
-- =====================================================================

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
end
$$;

create schema if not exists extensions;
create schema if not exists auth;

create table if not exists auth.users (
  id                 uuid primary key default gen_random_uuid(),
  email              text unique,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at         timestamptz not null default now()
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;

grant usage on schema public, extensions, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

-- Mirrors the hosted GIKI Padel project (read from pg_default_acl):
-- tables created by postgres give anon/authenticated only DELETE, TRUNCATE,
-- REFERENCES, TRIGGER; functions get no EXECUTE for them.
alter default privileges in schema public grant delete, truncate, references, trigger on tables to anon, authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public revoke execute on functions from public;
