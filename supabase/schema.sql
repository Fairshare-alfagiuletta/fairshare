-- =====================================================================
-- Fairshare database
-- Plak dit hele bestand in Supabase → SQL Editor → New query → Run.
-- =====================================================================

-- Leden. Wordt aangemaakt via join() hieronder: de allereerste gebruiker
-- wordt beheerder, daarna kan alleen wie is uitgenodigd lid worden.
-- Verwijderde leden blijven bestaan (active = false), zodat hun ritten en
-- tankbeurten blijven meetellen in de kostenverdeling.
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 30),
  email       text,
  is_admin    boolean not null default false,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Uitnodigingen (e-mailadressen die lid mogen worden)
create table public.invites (
  email       text primary key check (email = lower(email)),
  invited_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- Ritten: kilometerstand + waar de auto daarna geparkeerd is
create table public.trips (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  start_km    integer not null check (start_km >= 0),
  end_km      integer not null,
  lat         double precision,
  lng         double precision,
  shared      boolean not null default false, -- kosten delen met iedereen
  shared_with uuid[],                         -- met wie (ingevuld door trigger set_shared_with)
  created_at  timestamptz not null default now(),
  check (end_km > start_km)
);

-- Tankbeurten
create table public.fuelings (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  liters      numeric(7, 2) not null check (liters > 0),
  price       numeric(8, 2) not null check (price >= 0),
  created_at  timestamptz not null default now()
);

-- Reserveringen (de database weigert overlappende reserveringen)
create table public.reservations (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  start_at    timestamptz not null,
  end_at      timestamptz not null,
  note        text check (char_length(note) <= 140),
  created_at  timestamptz not null default now(),
  check (end_at > start_at),
  constraint no_overlap exclude using gist (tstzrange(start_at, end_at) with &&)
);

-- Onderlinge betalingen (terugbetalen van tankkosten)
create table public.payments (
  id          bigint generated always as identity primary key,
  from_user   uuid not null references public.profiles (id) on delete cascade,
  to_user     uuid not null references public.profiles (id) on delete cascade,
  amount      numeric(8, 2) not null check (amount > 0),
  created_by  uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  check (from_user <> to_user)
);

-- Ingestelde tankstanden. De app rekent vanaf de laatste stand zelf verder met tankbeurten en ritten.
create table public.tank_readings (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  liters      numeric(4, 1) not null check (liters between 0 and 100),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Hulpfuncties voor de beveiligingsregels
-- ---------------------------------------------------------------------
create function public.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active);
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active and is_admin);
$$;

-- Gedeelde ritten: vastleggen wie er lid is op het moment van invoeren, zodat latere
-- wijzigingen in de groep de oude verdeling niet veranderen. Daarna ligt dat vast.
create function public.set_shared_with() returns trigger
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
create trigger trips_shared_with before insert or update on public.trips
  for each row execute function public.set_shared_with();

-- ---------------------------------------------------------------------
-- Lid worden (de app roept dit aan na het inloggen)
-- ---------------------------------------------------------------------
create function public.join() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  uid  uuid := auth.uid();
  mail text;
  prof public.profiles;
begin
  if uid is null then
    return false;
  end if;
  select lower(email) into mail from auth.users where id = uid;
  select * into prof from public.profiles where id = uid;

  if found then
    if prof.active then
      return true;
    end if;
    -- oud-lid dat opnieuw is uitgenodigd
    if exists (select 1 from public.invites where email = mail) then
      update public.profiles set active = true where id = uid;
      delete from public.invites where email = mail;
      return true;
    end if;
    return false;
  end if;

  -- allereerste gebruiker wordt beheerder
  if not exists (select 1 from public.profiles) then
    insert into public.profiles (id, name, email, is_admin) values (uid, 'Nieuw', mail, true);
    return true;
  end if;

  if exists (select 1 from public.invites where email = mail) then
    insert into public.profiles (id, name, email) values (uid, 'Nieuw', mail);
    delete from public.invites where email = mail;
    return true;
  end if;

  return false;
end;
$$;

-- Lid verwijderen of terugzetten (alleen beheerders)
create function public.set_member_active(p_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Alleen beheerders kunnen leden beheren.';
  end if;
  if p_active then
    update public.profiles set active = true where id = p_id;
  else
    if p_id = auth.uid() then
      raise exception 'Je kunt jezelf niet verwijderen.';
    end if;
    update public.profiles set active = false, is_admin = false where id = p_id;
    delete from public.reservations where user_id = p_id and start_at > now();
  end if;
end;
$$;

-- Beheerder maken of niet meer (alleen beheerders)
create function public.set_member_admin(p_id uuid, p_admin boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Alleen beheerders kunnen leden beheren.';
  end if;
  if not p_admin and not exists (
    select 1 from public.profiles where is_admin and active and id <> p_id
  ) then
    raise exception 'Er moet minstens één beheerder blijven.';
  end if;
  update public.profiles set is_admin = p_admin where id = p_id and active;
end;
$$;

revoke execute on function public.join(), public.set_member_active(uuid, boolean), public.set_member_admin(uuid, boolean) from public, anon;
grant  execute on function public.join(), public.set_member_active(uuid, boolean), public.set_member_admin(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- Beveiliging (Row Level Security)
-- Alleen actieve leden zien gegevens. Je kunt alleen je eigen invoer
-- toevoegen, wijzigen en verwijderen. Niet-ingelogd ziet niets.
-- ---------------------------------------------------------------------
alter table public.profiles     enable row level security;
alter table public.invites      enable row level security;
alter table public.trips        enable row level security;
alter table public.fuelings     enable row level security;
alter table public.reservations enable row level security;
alter table public.payments     enable row level security;
alter table public.tank_readings enable row level security;

-- Toegangsrechten per tabel. Nieuwe Supabase-projecten geven deze niet meer
-- automatisch. Wat iemand daarna echt mag zien of wijzigen, bepalen de regels hieronder.
-- Niet-ingelogd (anon) krijgt bewust niets.
grant usage on schema public to authenticated;
grant select on public.profiles, public.invites, public.trips, public.fuelings, public.reservations, public.payments to authenticated;
grant insert, delete         on public.invites to authenticated;
grant insert, update, delete on public.trips, public.fuelings, public.reservations to authenticated;
grant insert, delete         on public.payments to authenticated;
grant select, insert         on public.tank_readings to authenticated;

-- Profielen: alleen je eigen naam mag je zelf wijzigen (rol/actief gaat via de functies hierboven)
create policy "lezen"  on public.profiles for select to authenticated using (public.is_member());
create policy "eigen"  on public.profiles for update to authenticated
  using (id = (select auth.uid()) and public.is_member()) with check (id = (select auth.uid()));
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (name) on public.profiles to authenticated;

create policy "lezen"      on public.invites for select to authenticated using (public.is_member());
create policy "uitnodigen" on public.invites for insert to authenticated with check (public.is_admin());
create policy "intrekken"  on public.invites for delete to authenticated using (public.is_admin());

-- Wijzigen en wissen vereisen ook actief lidmaatschap: een verwijderd lid kan zijn oude invoer niet meer aanpassen.
create policy "lezen"     on public.trips for select to authenticated using (public.is_member());
create policy "toevoegen" on public.trips for insert to authenticated with check (user_id = (select auth.uid()) and public.is_member());
create policy "wijzigen"  on public.trips for update to authenticated using (user_id = (select auth.uid()) and public.is_member()) with check (user_id = (select auth.uid()));
create policy "wissen"    on public.trips for delete to authenticated using (user_id = (select auth.uid()) and public.is_member());

create policy "lezen"     on public.fuelings for select to authenticated using (public.is_member());
create policy "toevoegen" on public.fuelings for insert to authenticated with check (user_id = (select auth.uid()) and public.is_member());
create policy "wijzigen"  on public.fuelings for update to authenticated using (user_id = (select auth.uid()) and public.is_member()) with check (user_id = (select auth.uid()));
create policy "wissen"    on public.fuelings for delete to authenticated using (user_id = (select auth.uid()) and public.is_member());

create policy "lezen"     on public.reservations for select to authenticated using (public.is_member());
create policy "toevoegen" on public.reservations for insert to authenticated with check (user_id = (select auth.uid()) and public.is_member());
create policy "wijzigen"  on public.reservations for update to authenticated using (user_id = (select auth.uid()) and public.is_member()) with check (user_id = (select auth.uid()));
create policy "wissen"    on public.reservations for delete to authenticated using (user_id = (select auth.uid()) and public.is_member());

create policy "lezen"     on public.payments for select to authenticated using (public.is_member());
create policy "toevoegen" on public.payments for insert to authenticated with check (created_by = (select auth.uid()) and public.is_member());
create policy "wissen"    on public.payments for delete to authenticated using (created_by = (select auth.uid()) and public.is_member());

create policy "lezen"     on public.tank_readings for select to authenticated using (public.is_member());
create policy "toevoegen" on public.tank_readings for insert to authenticated with check (user_id = (select auth.uid()) and public.is_member());

-- ---------------------------------------------------------------------
-- Live updates (iedereen ziet direct wijzigingen van de anderen)
-- ---------------------------------------------------------------------
alter publication supabase_realtime
  add table public.profiles, public.invites, public.trips, public.fuelings, public.reservations, public.payments, public.tank_readings;
