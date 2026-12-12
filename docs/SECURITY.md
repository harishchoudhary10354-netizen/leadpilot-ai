# Security checklist

Done in code
- [x] RLS on every table; access via `is_agency_member()`; child rows must reference a lead in the same agency
- [x] Users cannot change `agencies.plan` (column-level grants)
- [x] AI usage metered in `ai_usage` (no user insert/delete), so deleting leads cannot reset quotas
- [x] User-facing API uses publishable key + user JWT, so RLS applies
- [x] Supabase secret key (optional, server-only) is used only for webhook ingestion and the `integrations` table; that repo filters every query by agency_id
- [x] Webhooks: Meta HMAC-SHA256 signature (timing-safe), Google per-form key (stored as SHA-256), retries de-duplicated; Meta/WhatsApp tokens AES-256-GCM encrypted at rest and never returned to the browser
- [x] Nothing is sent to customers automatically; WhatsApp sending requires an approved draft and a click
- [x] Groq key server-side only; client env contains only public values
- [x] Zod validation on all inputs; UUID-checked path params; 32 KB body limit; DB check constraints
- [x] No raw SQL from user input (PostgREST query builder); search text stripped of filter metacharacters
- [x] Helmet security headers, CORS allow-list, global + per-user AI rate limits
- [x] Enquiry text fenced in prompts; model told to ignore embedded instructions; AI output schema-validated; score computed server-side
- [x] Error logs contain no request bodies or customer data
- [x] AI drafts require explicit approval before copy; nothing is sent automatically
- [x] `.env` ignored by git

Verified on live deployment (2026-12-12)
- [x] Anonymous REST access to every table returns no rows; anonymous insert rejected by RLS; `record_ai_usage` denied to anon
- [x] No Groq or Supabase secret key in the shipped JS bundle
- [x] API rejects unauthenticated requests (401); CORS allows only the Vercel origin
- [x] Frontend headers: CSP, X-Frame-Options DENY, nosniff, Referrer-Policy, HSTS
- [x] Supabase email confirmation is on; email/password is the only sign-in method
- [x] `npm audit --omit=dev`: 0 vulnerabilities

Before launch (needs live infrastructure)
- [ ] Run the two-user isolation test in docs/SETUP.md §5
- [ ] Enable Supabase email confirmation and leaked-password protection; set minimum password length 8+
- [ ] Set production `CORS_ORIGINS` to the exact frontend origin
- [ ] Confirm Groq data-retention terms and disclose in a privacy policy (enquiries are sent to Groq)
- [ ] Write Privacy Policy and Terms (required for GDPR/UK GDPR customers)
- [ ] `npm audit` on both workspaces
- [ ] Rate limits are in-memory per instance; move to a shared store if running >1 instance
