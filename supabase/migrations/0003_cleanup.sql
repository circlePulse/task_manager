-- Remove records that were deleted more than 90 days ago. Deletes are soft (a deletedAt field) so
-- they can sync; after 90 days every device has long since seen them.
-- Run once in the SQL editor. It schedules itself weekly with pg_cron (enable "pg_cron" under
-- Database → Extensions first if this errors on "create extension").

create or replace function public.purge_deleted(older_than_days int default 90)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  delete from public.records
  where data ? 'deletedAt'
    and jsonb_typeof(data->'deletedAt') = 'string'
    and (data->>'deletedAt')::timestamptz < now() - make_interval(days => older_than_days);
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Only the scheduled job may run it, not signed-in users.
revoke all on function public.purge_deleted(int) from public, anon, authenticated;

create extension if not exists pg_cron;

select cron.unschedule(jobid) from cron.job where jobname = 'planner-purge-deleted';
select cron.schedule('planner-purge-deleted', '17 4 * * 0', $$select public.purge_deleted(90)$$);
