-- =====================================================================
-- Fairshare: bestaande database bijwerken (tankmeter + gedeelde ritten)
-- Plak dit hele bestand in Supabase → SQL Editor → New query → Run.
-- Er wordt niets verwijderd en de huidige saldo's blijven gelijk.
-- Opnieuw uitvoeren kan geen kwaad. Voor een nieuwe database is schema.sql genoeg.
-- =====================================================================
begin;

alter table public.trips add column if not exists shared boolean not null default false;
alter table public.trips add column if not exists shared_with uuid[];

-- Bestaande gedeelde ritten vastzetten op de huidige leden: precies zoals de app nu al rekent.
update public.trips
  set shared_with = (select array_agg(id order by created_at) from public.profiles where active)
  where shared and shared_with is null;

-- Gedeelde ritten: vastleggen wie er lid is op het moment van invoeren, zodat latere
-- wijzigingen in de groep de oude verdeling niet veranderen. Daarna ligt dat vast.
create or replace function public.set_shared_with() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.shared_with := null;
  if new.shared then
    if tg_op = 'UPDATE' then
      new.shared_with := old.shared_with;
    end if;
    if new.shared_with is null then
      select array_agg(id order by created_at) into new.shared_with from public.profiles where active;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trips_shared_with on public.trips;
create trigger trips_shared_with before insert or update on public.trips
  for each row execute function public.set_shared_with();

-- Ingestelde tankstanden. De app rekent vanaf de laatste stand zelf verder met tankbeurten en ritten.
create table if not exists public.tank_readings (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  liters      numeric(4, 1) not null check (liters between 0 and 100),
  created_at  timestamptz not null default now()
);

alter table public.tank_readings enable row level security;
revoke all on public.tank_readings from anon;
grant select, insert on public.tank_readings to authenticated;
drop policy if exists "lezen" on public.tank_readings;
drop policy if exists "toevoegen" on public.tank_readings;
create policy "lezen"     on public.tank_readings for select to authenticated using (public.is_member());
create policy "toevoegen" on public.tank_readings for insert to authenticated with check (user_id = (select auth.uid()) and public.is_member());

-- Live updates
do $$
begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tank_readings') then
    alter publication supabase_realtime add table public.tank_readings;
  end if;
end;
$$;

commit;

-- De API direct de nieuwe tabel laten zien
notify pgrst, 'reload schema';
