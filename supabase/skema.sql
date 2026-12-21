-- Aisy Daisy — databaseskema
--
-- Kør hele filen i Supabase under SQL Editor → New query.
--
-- Grundreglen: ingen browser skriver i databasen. Alt, der ændrer et spil,
-- går gennem API-ruterne, som bruger servicenøglen. Derfor kan et kast ikke
-- rulles om ved at genindlæse siden — slaget er skrevet, før nogen ser det.

create extension if not exists pgcrypto;

-- ------------------------------------------------------------------ spil

create table if not exists spil (
  id        uuid primary key default gen_random_uuid(),
  kode      text unique not null,            -- den korte kode i linket
  seq       integer not null default 0,      -- tæller op ved hver ændring
  tilstand  jsonb not null,                  -- hele spiltilstanden fra motoren
  vinder    text,                            -- 'A' | 'B' | null
  navn_a    text,
  navn_b    text,
  oprettet  timestamptz not null default now(),
  rørt      timestamptz not null default now()
);

create index if not exists spil_kode_idx on spil (kode);

-- ------------------------------------------------------------------ pladser
--
-- Pladskoderne ligger i deres egen tabel, som ingen browser kan læse.
-- Havde de ligget i spil-tabellen, ville enhver med linket kunne se
-- modstanderens kode i realtidsopdateringen.

create table if not exists spil_pladser (
  spil_id uuid not null references spil(id) on delete cascade,
  plads   text not null check (plads in ('A', 'B')),
  kode    text not null,
  taget   boolean not null default false,   -- er pladsen optaget af nogen?
  primary key (spil_id, plads)
);

create index if not exists spil_pladser_kode_idx on spil_pladser (kode);

-- ------------------------------------------------------------------ hændelser
--
-- Hvert kast og hvert træk gemmes, så en kamp kan genafspilles, og så
-- modstanderens brik kan glide i stedet for at hoppe: vi ved hvorfra og hvortil.

create table if not exists haendelser (
  id        bigserial primary key,
  spil_id   uuid not null references spil(id) on delete cascade,
  seq       integer not null,
  slags     text not null check (slags in ('kast', 'traek', 'nyt')),
  spiller   text,
  data      jsonb not null default '{}'::jsonb,
  tid       timestamptz not null default now(),
  unique (spil_id, seq)
);

-- ------------------------------------------------------------------ adgang

-- Servicenøglen skal kunne nå tabellerne. Nye Supabase-projekter kan
-- oprettes UDEN at give API-adgang til nye tabeller automatisk, og så ville
-- serveren få "permission denied" på en database, der ser helt rigtig ud.
-- Derfor står adgangen her i stedet for at afhænge af et flueben.
grant usage on schema public to service_role;
grant all privileges on table spil, spil_pladser, haendelser to service_role;
grant all privileges on all sequences in schema public to service_role;

alter table spil          enable row level security;
alter table spil_pladser  enable row level security;
alter table haendelser    enable row level security;

-- Alle med linket må læse spillet og dets hændelser. Ingen må skrive:
-- der findes med vilje ingen insert-, update- eller delete-politik.
drop policy if exists spil_laeses_af_alle on spil;
create policy spil_laeses_af_alle
  on spil for select
  to anon, authenticated
  using (true);

drop policy if exists haendelser_laeses_af_alle on haendelser;
create policy haendelser_laeses_af_alle
  on haendelser for select
  to anon, authenticated
  using (true);

-- spil_pladser får ingen politik overhovedet. Så er den usynlig for alle
-- andre end servicenøglen, og pladskoderne kan ikke læses ud af databasen.

-- ------------------------------------------------------------------ realtid
--
-- Så modstanderens træk kommer af sig selv, uden at siden skal spørge.

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'spil'
  ) then
    alter publication supabase_realtime add table spil;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'haendelser'
  ) then
    alter publication supabase_realtime add table haendelser;
  end if;
end $$;

-- ------------------------------------------------------------------ oprydning
--
-- Spil, der ikke er rørt i 90 dage, kan ryddes væk. Kør den i hånden, eller
-- læg den som en planlagt opgave i Supabase, hvis det bliver aktuelt.
--
--   delete from spil where rørt < now() - interval '90 days';
