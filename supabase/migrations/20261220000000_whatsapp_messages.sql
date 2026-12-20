-- WhatsApp chat history per lead (inbound and outbound), shown on the lead page.
-- Written ONLY by the backend (Supabase secret key). Agency users can read their own rows.
-- Run in the Supabase SQL editor after the earlier migrations.

create table if not exists public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  body text not null check (char_length(body) <= 4096),
  wa_message_id text check (char_length(wa_message_id) <= 200),
  status text check (status in ('sent', 'delivered', 'read', 'failed')),
  created_at timestamptz not null default now()
);
-- Meta retries webhooks: the same message must not be stored twice.
create unique index if not exists whatsapp_messages_wa_id_uniq on public.whatsapp_messages (wa_message_id) where wa_message_id is not null;
create index if not exists whatsapp_messages_lead_idx on public.whatsapp_messages (lead_id, created_at);

alter table public.whatsapp_messages enable row level security;
drop policy if exists wa_messages_sel on public.whatsapp_messages;
create policy wa_messages_sel on public.whatsapp_messages for select using (public.is_agency_member(agency_id));
revoke insert, update, delete on public.whatsapp_messages from anon, authenticated;
