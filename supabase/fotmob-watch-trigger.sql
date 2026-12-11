-- Starts the "FotMob watch" GitHub workflow (.github/workflows/fotmob-watch.yml) every 15 minutes
-- from the Supabase project, because GitHub starts its own scheduled runs late or not at all when it
-- is busy, and pg_cron does not. The workflow decides whether the site needs a rebuild.
--
-- Applied to the project as the migration "fotmob_watch_trigger" on 2026-12-12; kept here as the record.
-- Safe to run again in the SQL editor except for the last line (cron.schedule replaces a job with
-- the same name, so that is safe too).
--
-- The token: a fine-grained GitHub personal access token for acquincy/third-man only, with the
-- repository permission "Actions: Read and write". Store it in Vault (Project Settings > Vault, or
-- Integrations > Vault) as a secret named github_actions_token. Until it exists the job does nothing.
-- When the token expires, replace the secret's value; nothing else changes.
--
-- Checks:
--   select public.fotmob_watch_status();     -- token set? last start, GitHub's answer (204 = started)
--   select * from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'fotmob-watch')
--     order by start_time desc limit 5;
-- Stop:  select cron.unschedule('fotmob-watch');

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- One row per dispatch request, so its HTTP result (net._http_response, kept ~6 hours) can be found.
create table if not exists private.fotmob_watch_requests (
  request_id bigint primary key,
  requested_at timestamptz not null default now()
);

create or replace function private.start_fotmob_watch()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  token text;
  req bigint;
begin
  select decrypted_secret into token from vault.decrypted_secrets where name = 'github_actions_token';
  if token is null then
    raise notice 'Vault secret github_actions_token is missing; FotMob watch not started.';
    return null;
  end if;
  req := net.http_post(
    url := 'https://api.github.com/repos/acquincy/third-man/actions/workflows/fotmob-watch.yml/dispatches',
    body := jsonb_build_object('ref', 'main'),
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || token,
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'third-man-fotmob-watch',
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 10000
  );
  insert into private.fotmob_watch_requests (request_id) values (req);
  delete from private.fotmob_watch_requests where requested_at < now() - interval '2 days';
  return req;
end;
$$;
revoke execute on function private.start_fotmob_watch() from public, anon, authenticated;

-- Read by the workflow on every run: shows whether this trigger is firing, and the request itself
-- counts as project activity, so a free-plan project is not paused for being idle.
-- Returns only times, a status code and whether the token is set; never the token.
create or replace function public.fotmob_watch_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'token_configured', exists (select 1 from vault.secrets where name = 'github_actions_token'),
    'last_requested_at', (select max(requested_at) from private.fotmob_watch_requests),
    'last_status', (
      select coalesce(r.status_code::text, r.error_msg, 'pending')
      from private.fotmob_watch_requests q
      left join net._http_response r on r.id = q.request_id
      order by q.requested_at desc
      limit 1
    ),
    'requests_last_hour', (select count(*) from private.fotmob_watch_requests where requested_at > now() - interval '1 hour')
  );
$$;
revoke execute on function public.fotmob_watch_status() from public;
grant execute on function public.fotmob_watch_status() to anon, authenticated;

select cron.schedule('fotmob-watch', '*/15 * * * *', 'select private.start_fotmob_watch()');
