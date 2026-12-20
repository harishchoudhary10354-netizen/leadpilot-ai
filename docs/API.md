# API

Base: `/api`. All routes except `/health` require `Authorization: Bearer <Supabase access token>`.
Errors: `{ "error": { "code", "message", "fields"? } }`. Body limit 32 KB.

| Method | Path | Body / query | Notes |
|---|---|---|---|
| GET | /health | | public |
| GET | /me | | agency, usage this month, plan limits |
| PATCH | /agency | name, services[], min_budget, ideal_budget, currency, business_context, default_tone, auto_reply_whatsapp | plan is not editable; auto_reply_whatsapp needs the 20261217 migration (409 `migration_needed` otherwise) |
| GET | /leads | ?q=&status=&category= | max 500, newest first |
| POST | /leads | name*, company, email, website, service, budget, timeline, enquiry, status | |
| GET | /leads/:id | | lead + analyses + messages + sequences + activity |
| PATCH | /leads/:id | any lead field, manual_score (0–100/null), score_note, next_follow_up_at | logs status and score changes |
| DELETE | /leads/:id | | 204 |
| POST | /ai/analyze-enquiry | enquiry* (20–8000), name, email, company | creates lead + analysis (AI) |
| POST | /leads/:id/analyze | | re-analyse (AI) |
| POST | /leads/:id/messages | kind*, tone, length | kinds: initial_professional, initial_friendly, follow_up, meeting_request, clarification, re_engagement (AI) |
| POST | /messages/:id/approve | | human approval stamp |
| POST | /leads/:id/follow-ups | tone | 3-step sequence (AI) |
| PATCH | /follow-ups/:id | status: pending/completed/cancelled | |
| GET | /dashboard | | counts, status distribution, recent leads, goingCold, activity |
| GET | /today | ?end=<ms, browser's local midnight> | overdue, dueToday, upcoming (7 days), newLeads, goingCold (no activity 3+ days) |
| GET | /leads/:id/whatsapp/messages | | WhatsApp conversation (in/out, delivery status), lastInboundAt, windowOpen (24-hour reply window) |
| POST | /leads/:id/whatsapp/messages | text* (1–4096) | sends a WhatsApp reply now; errors `wa_window_closed`, `wa_not_allowed`, `wa_token_expired` |
| GET | /alerts | | latest 20 new-lead / WhatsApp / instant-reply events with lead names, for the notification bell |

AI routes: per-user rate limit (`AI_RATE_LIMIT_PER_15MIN`), monthly plan quota (402 `quota_exceeded`), errors `ai_rate_limited` 429, `ai_invalid_output` 502, `ai_unavailable`/`ai_timeout` 503.

## Scoring
The model returns points + one-line reason per criterion. The server clamps each (budget 25, service 25, timeline 20, intent 20, completeness 10), sums them and classifies: Hot ≥70, Warm 40–69, Cold ≤39. A manual score overrides the category and is logged.

## Integrations
| Method | Path | Notes |
|---|---|---|
| GET | /integrations | list (no secrets) |
| POST | /integrations | `{provider:'google_ads'}` returns the webhook key once; `{provider:'meta_leads', page_id, access_token}` subscribes the page; `{provider:'whatsapp', phone_number_id, access_token}` |
| DELETE | /integrations/:id | |
| POST | /leads/:id/whatsapp | `{message_id}`; draft must be approved; WhatsApp leads only |
| POST | /webhooks/google/:id | public; `google_key` checked against stored SHA-256 |
| GET/POST | /webhooks/meta | public; verify token on GET, `X-Hub-Signature-256` HMAC on POST; handles `leadgen` and WhatsApp `messages` |

Incoming leads are de-duplicated by (agency, source, external_ref), scored and given an unapproved draft reply if the plan allows.
