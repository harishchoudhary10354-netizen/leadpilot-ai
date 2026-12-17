-- Opt-in: instantly send the AI-drafted first reply to new WhatsApp leads.
-- Off by default, so nothing is sent automatically unless the agency turns it on.
-- Run in the Supabase SQL editor after the earlier migrations.

alter table public.agencies
  add column if not exists auto_reply_whatsapp boolean not null default false;

-- Agencies may change this setting themselves (plan/owner stay locked).
grant update (auto_reply_whatsapp) on public.agencies to authenticated;
