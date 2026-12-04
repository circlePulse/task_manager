-- Planner: one generic table of synced records with per-field last-write-wins.
-- Each row holds a record's fields in `data` and a timestamp per field in `clock`.
-- Clients push through push_records(), which merges field by field atomically,
-- and pull rows with seq greater than their cursor. Realtime streams changes.

create sequence if not exists public.records_seq;

create table if not exists public.records (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text        not null,
  id         text        not null,
  data       jsonb       not null default '{}'::jsonb,
  clock      jsonb       not null default '{}'::jsonb,
  seq        bigint      not null default nextval('public.records_seq'),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, id)
);

create index if not exists records_user_seq on public.records (user_id, seq);

alter table public.records enable row level security;

drop policy if exists "own records" on public.records;
create policy "own records" on public.records
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Merge a batch of records. A field from the client wins only if its timestamp is newer.
create or replace function public.push_records(items jsonb)
returns setof public.records
language plpgsql
security invoker
set search_path = public
as $$
declare
  it  jsonb;
  cur public.records;
  k   text;
  nd  jsonb;
  nc  jsonb;
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in';
  end if;
  for it in select * from jsonb_array_elements(items) loop
    insert into public.records (user_id, kind, id)
    values (uid, it->>'kind', it->>'id')
    on conflict (user_id, kind, id) do nothing;

    select * into cur from public.records
    where user_id = uid and kind = it->>'kind' and id = it->>'id'
    for update;

    nd := cur.data;
    nc := cur.clock;
    for k in select jsonb_object_keys(coalesce(it->'clock', '{}'::jsonb)) loop
      if (nc->>k) is null or (it->'clock'->>k) > (nc->>k) then
        nd := jsonb_set(nd, array[k], coalesce(it->'data'->k, 'null'::jsonb), true);
        nc := jsonb_set(nc, array[k], it->'clock'->k, true);
      end if;
    end loop;

    update public.records
    set data = nd, clock = nc, seq = nextval('public.records_seq'), updated_at = now()
    where user_id = uid and kind = it->>'kind' and id = it->>'id'
    returning * into cur;

    return next cur;
  end loop;
end;
$$;

grant execute on function public.push_records(jsonb) to authenticated;

-- Stream changes to signed-in clients.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'records'
  ) then
    alter publication supabase_realtime add table public.records;
  end if;
end $$;

-- File attachments for task pages live in storage, under <user id>/...
insert into storage.buckets (id, name, public)
values ('attachments', 'attachments', false)
on conflict (id) do nothing;

drop policy if exists "own attachments" on storage.objects;
create policy "own attachments" on storage.objects
  for all to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);
