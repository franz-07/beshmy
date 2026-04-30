create extension if not exists pgcrypto;

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  code text not null unique,
  schedule_date date not null,
  schedule jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  device_id text not null,
  name text not null check (char_length(name) between 1 and 30),
  joined_at timestamptz not null default now(),
  unique (group_id, device_id)
);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  member_id uuid references public.members(id) on delete set null,
  slot_id text not null,
  author text not null,
  front_photo_url text not null,
  back_photo_url text not null,
  created_at timestamptz not null default now(),
  unique (group_id, member_id, slot_id)
);

alter table public.groups enable row level security;
alter table public.members enable row level security;
alter table public.posts enable row level security;

drop policy if exists "BESHMY public read groups" on public.groups;
drop policy if exists "BESHMY public insert groups" on public.groups;
drop policy if exists "BESHMY public update schedules" on public.groups;
drop policy if exists "BESHMY public read members" on public.members;
drop policy if exists "BESHMY public insert members" on public.members;
drop policy if exists "BESHMY public read posts" on public.posts;
drop policy if exists "BESHMY public insert posts" on public.posts;

create policy "BESHMY public read groups" on public.groups for select using (true);
create policy "BESHMY public insert groups" on public.groups for insert with check (true);
create policy "BESHMY public update schedules" on public.groups for update using (true) with check (true);
create policy "BESHMY public read members" on public.members for select using (true);
create policy "BESHMY public insert members" on public.members for insert with check (true);
create policy "BESHMY public read posts" on public.posts for select using (true);
create policy "BESHMY public insert posts" on public.posts for insert with check (true);

insert into storage.buckets (id, name, public)
values ('beshmy-photos', 'beshmy-photos', true)
on conflict (id) do update set public = true;

drop policy if exists "BESHMY public read photos" on storage.objects;
drop policy if exists "BESHMY public upload photos" on storage.objects;

create policy "BESHMY public read photos" on storage.objects
for select using (bucket_id = 'beshmy-photos');

create policy "BESHMY public upload photos" on storage.objects
for insert with check (bucket_id = 'beshmy-photos');
