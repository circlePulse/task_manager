-- The notify function (service role) reads and writes the notification tables and reads records.
-- Some projects don't grant these to service_role by default. Safe to run more than once.
grant select, insert, update, delete on public.push_subscriptions, public.push_devices, public.notify_sent to service_role;
grant select on public.records to service_role;
