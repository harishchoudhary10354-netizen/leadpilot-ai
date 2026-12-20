# Setup & deployment

## 1. Prerequisites
- Node.js 20+ (tested on 24) and npm
- Git: `winget install --id Git.Git -e` (not installed on the dev machine as of 2026-12-11)

## 2. Supabase (free tier)
1. Create a project at https://supabase.com (you create the account).
2. SQL Editor → paste and run each file in `supabase/migrations/` in date order (`20261211…_init.sql`, `20261212…_integrations.sql`, `20261217…_auto_reply.sql`, `20261220…_whatsapp_messages.sql`).
3. Authentication → URL Configuration: Site URL `http://localhost:5173` (later your production URL). Add redirect URLs `http://localhost:5173/app` and `http://localhost:5173/reset-password` (and production equivalents).
4. Project Settings → API: copy **Project URL** and **anon public key**. Do not copy the service-role key anywhere.

## 3. Groq
1. Create an API key at https://console.groq.com/keys.
2. Check a current production model at https://console.groq.com/docs/models and set `GROQ_MODEL`. The default in `.env.example` must be verified before use.

## 4. Local env
`server/.env`: PORT, CORS_ORIGINS, SUPABASE_URL, SUPABASE_ANON_KEY, GROQ_API_KEY, GROQ_MODEL (see `.env.example`).
`client/.env`: VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_API_URL.

## 5. Verify isolation on the live DB (required before launch)
Register two users (A, B). As A, create a lead. As B, call `GET /api/leads/<A's lead id>` → must be 404, and in the Supabase client as B `select * from leads` must return none of A's rows.

## 6. Pilot plan upgrades (until billing exists)
Plans are changed only by the owner in the Supabase SQL editor (users cannot write the `plan` column):
```sql
update agencies set plan = 'starter' where owner_id = (select id from auth.users where email = 'customer@example.com');
```

## 7. Deploy
**Backend: Render free web service** (verify Render's current terms allow commercial use; free instances sleep after ~15 min idle and take ~1 min to wake).
- Root directory `server`, build `npm install && npm run build`, start `npm start`.
- Env vars as in `server/.env`; set `CORS_ORIGINS` to the production frontend URL.

**Frontend: Cloudflare Pages** (verify current free-plan terms).
- Root directory `client`, build `npm install && npm run build`, output `dist`.
- Env vars: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_URL` (Render URL).
- `client/public/_redirects` handles SPA routing.

Then update Supabase Auth Site URL / redirect URLs to the Pages domain.
