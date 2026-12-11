-- LeadPilot AI initial schema. Run in Supabase SQL editor or `supabase db push`.
-- Isolation model: every row belongs to an agency; a user can only touch rows of
-- agencies they own (is_agency_member). Plan/billing columns are NOT user-writable.

create extension if not exists pgcrypto;

-- ---------- tables ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text check (char_length(full_name) <= 120),
  created_at timestamptz not null default now()
);

create table public.agencies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null default 'My Agency' check (char_length(name) between 1 and 120),
  services text[] not null default '{}' check (cardinality(services) <= 30),
  min_budget numeric(12,2) check (min_budget is null or min_budget >= 0),
  ideal_budget numeric(12,2) check (ideal_budget is null or ideal_budget >= 0),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  business_context text not null default '' check (char_length(business_context) <= 2000),
  default_tone text not null default 'professional' check (default_tone in ('professional','friendly','persuasive')),
  plan text not null default 'free' check (plan in ('free','starter','pro')),
  created_at timestamptz not null default now(),
  unique (owner_id)
);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  company text check (char_length(company) <= 160),
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  website text check (char_length(website) <= 300),
  service text check (char_length(service) <= 160),
  budget text check (char_length(budget) <= 100),
  timeline text check (char_length(timeline) <= 100),
  enquiry text not null default '' check (char_length(enquiry) <= 8000),
  status text not null default 'new' check (status in ('new','contacted','qualified','proposal','won','lost')),
  ai_score int check (ai_score between 0 and 100),
  manual_score int check (manual_score between 0 and 100),
  score_category text check (score_category in ('hot','warm','cold')),
  next_follow_up_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index leads_agency_created_idx on public.leads (agency_id, created_at desc);

create table public.lead_analyses (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  agency_id uuid not null references public.agencies(id) on delete cascade,
  score int not null check (score between 0 and 100),
  category text not null check (category in ('hot','warm','cold')),
  breakdown jsonb not null,
  known_facts jsonb not null default '[]',
  assumptions jsonb not null default '[]',
  missing_info jsonb not null default '[]',
  summary text not null default '',
  model text not null,
  created_at timestamptz not null default now()
);
create index lead_analyses_lead_idx on public.lead_analyses (lead_id, created_at desc);

create table public.generated_messages (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  agency_id uuid not null references public.agencies(id) on delete cascade,
  kind text not null check (kind in ('initial_professional','initial_friendly','follow_up','meeting_request','clarification','re_engagement')),
  tone text not null check (tone in ('professional','friendly','persuasive')),
  length text not null check (length in ('short','detailed')),
  subject text not null check (char_length(subject) <= 300),
  body text not null check (char_length(body) <= 6000),
  approved_at timestamptz,
  created_at timestamptz not null default now()
);
create index generated_messages_lead_idx on public.generated_messages (lead_id, created_at desc);

create table public.follow_up_sequences (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  agency_id uuid not null references public.agencies(id) on delete cascade,
  steps jsonb not null,
  status text not null default 'pending' check (status in ('pending','completed','cancelled')),
  created_at timestamptz not null default now()
);

create table public.activity_logs (
  id bigint generated always as identity primary key,
  agency_id uuid not null references public.agencies(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null check (char_length(action) <= 60),
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index activity_logs_agency_idx on public.activity_logs (agency_id, created_at desc);

-- Usage metering is separate from analyses so deleting leads cannot reset quotas.
create table public.ai_usage (
  id bigint generated always as identity primary key,
  agency_id uuid not null references public.agencies(id) on delete cascade,
  kind text not null check (kind in ('analysis','reply','follow_up')),
  created_at timestamptz not null default now()
);
create index ai_usage_agency_idx on public.ai_usage (agency_id, created_at);

-- ---------- helpers ----------
create or replace function public.is_agency_member(a uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from agencies where id = a and owner_id = auth.uid());
$$;

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;
create trigger leads_touch before update on public.leads
  for each row execute function public.touch_updated_at();

-- New auth user -> profile + agency
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name) values (new.id, left(coalesce(new.raw_user_meta_data->>'full_name', ''), 120));
  insert into agencies (owner_id, name)
    values (new.id, left(coalesce(nullif(new.raw_user_meta_data->>'agency_name', ''), 'My Agency'), 120));
  return new;
end; $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Records one AI call for the caller's agency; returns count this calendar month.
create or replace function public.record_ai_usage(p_kind text)
returns int language plpgsql security definer set search_path = public as $$
declare a uuid; n int;
begin
  select id into a from agencies where owner_id = auth.uid();
  if a is null then raise exception 'no agency'; end if;
  insert into ai_usage (agency_id, kind) values (a, p_kind);
  select count(*) into n from ai_usage where agency_id = a and kind = p_kind
    and created_at >= date_trunc('month', now());
  return n;
end; $$;

-- ---------- RLS ----------
alter table public.profiles enable row level security;
alter table public.agencies enable row level security;
alter table public.leads enable row level security;
alter table public.lead_analyses enable row level security;
alter table public.generated_messages enable row level security;
alter table public.follow_up_sequences enable row level security;
alter table public.activity_logs enable row level security;
alter table public.ai_usage enable row level security;

create policy profiles_self on public.profiles for select using (id = auth.uid());
create policy profiles_self_upd on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

create policy agencies_owner_sel on public.agencies for select using (owner_id = auth.uid());
create policy agencies_owner_upd on public.agencies for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- Users may only update descriptive agency columns, never plan/owner.
revoke update on public.agencies from authenticated, anon;
grant update (name, services, min_budget, ideal_budget, currency, business_context, default_tone)
  on public.agencies to authenticated;

create policy leads_all on public.leads for all
  using (public.is_agency_member(agency_id)) with check (public.is_agency_member(agency_id));

create policy analyses_sel on public.lead_analyses for select using (public.is_agency_member(agency_id));
create policy analyses_ins on public.lead_analyses for insert with check (
  public.is_agency_member(agency_id)
  and exists (select 1 from public.leads l where l.id = lead_id and l.agency_id = lead_analyses.agency_id));

create policy messages_sel on public.generated_messages for select using (public.is_agency_member(agency_id));
create policy messages_ins on public.generated_messages for insert with check (
  public.is_agency_member(agency_id)
  and exists (select 1 from public.leads l where l.id = lead_id and l.agency_id = generated_messages.agency_id));
create policy messages_upd on public.generated_messages for update
  using (public.is_agency_member(agency_id)) with check (public.is_agency_member(agency_id));

create policy seq_sel on public.follow_up_sequences for select using (public.is_agency_member(agency_id));
create policy seq_ins on public.follow_up_sequences for insert with check (
  public.is_agency_member(agency_id)
  and exists (select 1 from public.leads l where l.id = lead_id and l.agency_id = follow_up_sequences.agency_id));
create policy seq_upd on public.follow_up_sequences for update
  using (public.is_agency_member(agency_id)) with check (public.is_agency_member(agency_id));

create policy activity_sel on public.activity_logs for select using (public.is_agency_member(agency_id));
create policy activity_ins on public.activity_logs for insert with check (
  public.is_agency_member(agency_id) and actor_id = auth.uid());

create policy usage_sel on public.ai_usage for select using (public.is_agency_member(agency_id));
-- no insert/update/delete policies on ai_usage: only record_ai_usage() writes it.

revoke all on function public.record_ai_usage(text) from public, anon;
grant execute on function public.record_ai_usage(text) to authenticated;
