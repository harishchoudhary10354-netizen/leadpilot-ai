# LeadPilot AI

**Live:** https://leadpilot-ai-one-roan.vercel.app

AI lead qualification for small digital marketing agencies. Paste an enquiry (or let it arrive from Google Ads, Facebook/Instagram lead ads or WhatsApp) and get an explained 0–100 score (Hot/Warm/Cold), reply drafts and a follow-up plan. Nothing is ever sent to a customer automatically.

![LeadPilot AI landing page](docs/screenshots/landing.jpg)

## What it does
- **Explained scoring:** the model rates budget fit, service fit, timeline, buying intent and completeness against the agency's own criteria. The server, not the model, totals the points and assigns Hot/Warm/Cold, so every score is auditable and can be overridden (the override is logged).
- **No invented facts:** each analysis separates stated facts from assumptions and lists what is still missing.
- **Reply drafts in six formats** plus a three-step follow-up plan, all reviewed and approved by a person before use.
- **Lead sources:** signed webhooks for Google Ads lead forms, Meta lead ads and WhatsApp Business. New leads are scored automatically.
- **Pipeline board:** drag leads between stages (New → Contacted → Qualified → Proposal → Won/Lost). Leads nobody has touched for 3+ days get a red "going cold" marker.
- **Today list and reminders:** set a follow-up reminder on any lead (tomorrow, in 3 days, next week or a custom time). The Today page lists overdue and due follow-ups, new leads still waiting for a reply, and leads going cold.
- **Instant alerts:** a notification bell (and optional desktop notifications) for new leads and WhatsApp messages, checked every 30 seconds.
- **WhatsApp chat on the lead page:** the whole conversation with each WhatsApp lead, updated every 5 seconds, with a reply box and delivered/read ticks. Replies go out through the agency's WhatsApp Business number.
- **Instant WhatsApp reply (opt-in):** when switched on in Settings, new WhatsApp leads get the AI's first reply within about a minute. Off by default.
- **Dashboard and history:** lead list with search, activity log, analyses and messages per lead, follow-ups due.

## Architecture
```mermaid
flowchart LR
  B[React SPA on Vercel] -- Supabase Auth JWT --> A[Express API on Render]
  A -- user JWT, RLS enforced --> D[(Supabase Postgres)]
  A -- JSON mode --> G[Groq LLM]
  W[Google Ads / Meta / WhatsApp] -- signed webhooks --> A
```

## Stack
- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS v4, Supabase Auth
- **Backend:** Node, Express 5, TypeScript, Zod validation, Helmet, rate limiting
- **Data:** Supabase Postgres with Row Level Security on every table
- **AI:** Groq (OpenAI-compatible API) in JSON mode, schema-validated output
- **Tests:** Vitest + Supertest, 52 backend tests (scoring, API, integrations, WhatsApp chat, reminders, alerts)
- **Hosting:** Vercel (client), Render (API)

## Engineering highlights
- **Per-agency data isolation:** the API never holds the service-role key for user requests. It forwards each user's JWT so Postgres RLS enforces isolation on every query. Verified on the live deployment.
- **Webhook security:** Meta HMAC-SHA256 signatures checked in constant time, Google per-form keys stored hashed, retries de-duplicated, third-party tokens encrypted at rest with AES-256-GCM.
- **Prompt-injection defence:** enquiry text is fenced in the prompt, the model is told to ignore embedded instructions, and its output must pass a Zod schema before anything is saved.
- **Security headers on the live site:** CSP, X-Frame-Options, HSTS, Referrer-Policy. Full checklist in [docs/SECURITY.md](docs/SECURITY.md).

## Status
Deployed and working end to end on Vercel, Render, Supabase and Groq. Online billing is not implemented yet; paid plans are offered as a pilot ([docs/PRICING.md](docs/PRICING.md)).

## Run locally
```bash
npm install
cp server/.env.example server/.env   # fill in values
cp client/.env.example client/.env   # fill in values
npm run dev:server   # terminal 1 -> http://localhost:4000
npm run dev:client   # terminal 2 -> http://localhost:5173
npm test             # backend tests
```
On Windows PowerShell use `Copy-Item` in place of `cp`.

## Docs
[Setup and deployment](docs/SETUP.md) · [API](docs/API.md) · [Lead-source integrations](docs/INTEGRATIONS.md) · [Security](docs/SECURITY.md) · [Pricing](docs/PRICING.md) · [Market validation kit](docs/validation/)

## Acceptance checklist
| # | Criterion | Status |
|---|---|---|
| 1 | Register / log in | Built; needs live Supabase test |
| 2 | Manage leads | Built; API tests pass |
| 3 | Analyse enquiry with AI | Built; tested with mocked AI, needs live Groq test |
| 4 | Score explains reasoning | Built; server-side scoring tested |
| 5 | Reply generation | Built; mocked test |
| 6 | Follow-up sequences | Built; mocked test |
| 7 | Lead history saved | Built (activity log, analyses, messages) |
| 8 | Dashboard reflects real data | Built; API test |
| 9 | Data isolation | RLS enforced; API test passes; anonymous access checked on live DB |
| 10 | Desktop + mobile | Responsive layouts; visually checked landing/login only |
| 11 | Critical tests pass | 39/39 backend tests |
| 12 | Deployment instructions | docs/SETUP.md |
| 13 | Pricing/billing limitations | docs/PRICING.md (billing NOT implemented) |
