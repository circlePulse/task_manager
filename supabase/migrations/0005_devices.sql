-- Notifications on each device: a browser's push subscription carries its own choices, and
-- iPhones register for push so the notify function can nudge them (a silent push) to sync and
-- schedule their reminders again when another device changes something.
-- Run once in the SQL editor after 0004. Safe to run more than once.

-- A browser's own reminder choices (DevicePrefs in src/lib/reminders.ts). Missing: the defaults.
alter table public.push_subscriptions add column if not exists prefs jsonb;

create table if not exists public.push_devices (
  token      text        primary key,           -- the APNs device token (hex)
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  platform   text        not null default 'ios',
  env        text        not null default 'production', -- 'development' for builds from Xcode
  bundle_id  text        not null default 'io.circlepulse.planner',
  tz         text        not null default 'UTC',
  prefs      jsonb,
  nudged_seq bigint      not null default 0,     -- the newest record change it was nudged about
  nudged_at  timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists push_devices_user on public.push_devices (user_id);

alter table public.push_devices enable row level security;
drop policy if exists "own devices" on public.push_devices;
create policy "own devices" on public.push_devices
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
grant select, insert, update, delete on public.push_devices to authenticated;
revoke all on public.push_devices from anon;
