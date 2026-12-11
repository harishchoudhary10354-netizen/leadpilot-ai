# Pricing, usage & billing notes

## Plans (hypotheses, enforced server-side)
| Plan | Price | Analyses/mo | Replies/mo | Follow-up plans/mo |
|---|---|---|---|---|
| Free | $0 | 10 | 0 | 0 |
| Starter | $9 | 100 | 300 | 100 |
| Pro | $19 | 300 | 1000 | 300 |
Limits live in `server/src/config.ts` (`PLAN_LIMITS`). Reply/follow-up limits for paid plans are my assumption (the brief did not specify).

## Billing status: NOT implemented
No payment provider is integrated. Plans are set manually (docs/SETUP.md §6) for pilot customers who pay by invoice. Do not show checkout until a provider is approved.

Provider research (2026-12-11, verify before deciding):
- **Stripe India**: invite-only for Indian businesses since May 2024; international card payments need opt-in and an Import/Export Code (IEC). Sources: https://support.stripe.com/questions/moving-to-invite-only-in-india , https://docs.stripe.com/india-accept-international-payments
- **Paddle** (merchant of record, handles sales tax/VAT): India is not on its blocked list per a third-party review, but payouts are not in INR and sources disagree on how Indian sellers are covered. Ask Paddle sales directly. Source: https://developer.paddle.com/concepts/sell/supported-countries-locales
- Others worth checking: Lemon Squeezy, Dodo Payments, Razorpay International.

## Estimated recurring costs (MVP)
| Item | Cost | Note |
|---|---|---|
| Supabase | $0 | free tier; projects pause after inactivity, check limits |
| Render backend | $0 | free tier sleeps; ~$7/mo for always-on (verify) |
| Cloudflare Pages | $0 | |
| Groq API | pay per token | check https://groq.com/pricing; ~1–2k tokens per analysis with current prompts |
| Domain | ~₹800–1,200/yr | optional, needs your approval |
Nothing has been purchased.
