# LeadPilot AI

AI lead qualification for small digital marketing agencies: paste an enquiry, get an explained 0–100 score (Hot/Warm/Cold), reply drafts and a follow-up plan. Nothing is ever sent automatically.

**Status:** MVP code complete and unit/API-tested. Not yet run against a live Supabase project or Groq key. Not production-ready until the checks in [docs/SECURITY.md](docs/SECURITY.md) and the acceptance list below pass on real infrastructure.

## Stack
- `client/` React 19 + Vite + TypeScript + Tailwind v4, Supabase Auth in the browser
- `server/` Node + Express 5 + TypeScript, Zod validation, Groq (OpenAI-compatible API, JSON mode)
- `supabase/migrations/` Postgres schema + Row Level Security

The backend never holds the Supabase service-role key. It forwards each user's JWT to Supabase so RLS enforces per-agency isolation on every query.

## Quick start (Windows PowerShell)
```powershell
npm install
Copy-Item server/.env.example server/.env   # fill in values
Copy-Item client/.env.example client/.env   # fill in values
npm run dev:server   # terminal 1 -> http://localhost:4000
npm run dev:client   # terminal 2 -> http://localhost:5173
npm test             # backend tests
```
Full setup and deployment: [docs/SETUP.md](docs/SETUP.md). API: [docs/API.md](docs/API.md). Pricing, costs and billing status: [docs/PRICING.md](docs/PRICING.md). Market validation kit: [docs/validation/](docs/validation/).

## Acceptance checklist (launch gate)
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
| 9 | Data isolation | RLS written; API-level test passes; RLS test on live DB pending |
| 10 | Desktop + mobile | Responsive layouts; visually checked landing/login only |
| 11 | Critical tests pass | 31/31 backend tests |
| 12 | Deployment instructions | docs/SETUP.md |
| 13 | Pricing/billing limitations | docs/PRICING.md (billing NOT implemented) |
