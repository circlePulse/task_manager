-- Explicit table access for signed-in users. Newer Supabase projects don't grant it by default,
-- and push_records runs with the caller's rights, so it needs these too. Row-level security
-- still limits every user to their own rows. Safe to run more than once.
grant usage on schema public to authenticated;
grant select, insert, update on public.records to authenticated;
grant usage, select on sequence public.records_seq to authenticated;
grant execute on function public.push_records(jsonb) to authenticated;
revoke all on public.records from anon;
