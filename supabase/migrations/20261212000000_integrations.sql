-- Lead source integrations: Google Ads lead forms, Meta lead ads, WhatsApp Cloud API.
-- Run in the Supabase SQL editor after the init migration.

alter table public.leads
  add column source text not null default 'manual'
    check (source in ('manual','ai_enquiry','google_ads','meta_leads','whatsapp')),
  add column external_ref text check (char_length(external_ref) <= 200),
  add column phone text check (char_length(phone) <= 40);

-- Webhook retries must not create duplicate leads.
create unique index leads_source_ref_uniq on public.leads (agency_id, source, external_ref)
  where external_ref is not null;

-- Accessed ONLY by the backend with the Supabase secret key.
-- RLS is on with no policies, so the public Data API cannot read or write it,
-- even for the agency's own users. Tokens are AES-256-GCM encrypted by the backend.
create table public.integrations (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  provider text not null check (provider in ('google_ads','meta_leads','whatsapp')),
  external_id text check (char_length(external_id) <= 100),   -- Facebook page id / WhatsApp phone number id
  label text not null default '' check (char_length(label) <= 120),
  secret_hash text,      -- sha256 of the Google Ads webhook key
  token_enc text,        -- encrypted Meta page / WhatsApp access token
  enabled boolean not null default true,
  last_event_at timestamptz,
  created_at timestamptz not null default now(),
  unique (provider, external_id)
);
create index integrations_agency_idx on public.integrations (agency_id);
alter table public.integrations enable row level security;
revoke all on public.integrations from anon, authenticated;
