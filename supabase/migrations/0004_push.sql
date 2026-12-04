-- Push notifications: where to send them, and which reminders were already sent.
-- Run once in the SQL editor after 0001–0003. Needs the pg_cron and pg_net extensions
-- (Database → Extensions) and two Vault secrets (see docs/NOTIFICATIONS.md):
--   notify_url     https://<project-ref>.supabase.co/functions/v1/notify
--   notify_secret  the same random string as the function's CRON_SECRET
-- Safe to run more than once.

create table if not exists public.push_subscriptions (
  endpoint   text        primary key,
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  p256dh     text        not null,
  auth       text        not null,
  tz         text        not null default 'UTC',
  user_agent text,
  updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
drop policy if exists "own subscriptions" on public.push_subscriptions;
create policy "own subscriptions" on public.push_subscriptions
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
grant select, insert, update, delete on public.push_subscriptions to authenticated;
revoke all on public.push_subscriptions from anon;

-- Written only by the notify function (service role), so a reminder goes out once.
create table if not exists public.notify_sent (
  user_id uuid        not null references auth.users (id) on delete cascade,
  key     text        not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.notify_sent enable row level security;
revoke all on public.notify_sent from anon, authenticated;

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Every minute: ask the notify function to send whatever is due.
select cron.unschedule(jobid) from cron.job where jobname = 'planner-notify';
select cron.schedule('planner-notify', '* * * * *', $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'notify_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'notify_secret')
    ),
    body    := '{}'::jsonb
  )
$$);

-- Keep the sent list short.
select cron.unschedule(jobid) from cron.job where jobname = 'planner-notify-trim';
select cron.schedule('planner-notify-trim', '23 5 * * *', $$delete from public.notify_sent where sent_at < now() - interval '3 days'$$);
