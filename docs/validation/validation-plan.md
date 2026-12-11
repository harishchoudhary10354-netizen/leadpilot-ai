# Validation plan

Targets: 30 qualified agencies → 5 conversations → 3 prototype testers → 1–3 paid pilots.

## Qualified agency
US/UK/CA/AU digital marketing agency, 2–15 staff (LinkedIn headcount or team page), has a public contact form or "get a quote" page (i.e. receives inbound enquiries), founder/owner reachable.
Where to find: Clutch.co and GoodFirms listings filtered by size and country, Google Maps "digital marketing agency {city}", LinkedIn search. Log every prospect in `prospect-tracker.csv`.

## Weekly cadence (4 weeks)
- Week 1: find 30, send 10 research emails (after approval).
- Week 2: send 20 more + follow-ups, run calls.
- Week 3: onboard 3 testers (create accounts, set their services/budget with them).
- Week 4: pilot ask.

## Demo script (5 min)
1. Settings: their services and minimum budget (1 min).
2. Paste a real anonymised enquiry they bring, or the sample below → show score breakdown, known vs assumed, missing info (2 min).
3. Generate a friendly reply, edit, approve, copy (1 min).
4. Follow-up plan + dashboard (1 min).
Sample enquiry: "Hi, we run 3 physio clinics in Leeds. Looking for someone to handle Google Ads and maybe local SEO. Budget around £1,500 a month. Want to start before March. Can we chat?"

## Pricing experiment
Alternate the price quoted in the pilot ask ($9 vs $19 with the same features) and record reactions in `price_point_reacted`. A "yes" only counts when they pay or sign an invoice.

## Feedback workflow
After day 3 and day 10 of each trial: 10-minute call or 3-question form — (1) what did you use it for, (2) what was wrong/annoying, (3) would you be upset if it disappeared (very/somewhat/not)? Log in tracker `feedback_summary`. Check usage in Supabase (`lead_analyses` count per agency).

## Decision rules (after 4 weeks)
- ≥5 calls and ≥2 testers using it weekly and ≥1 paid → continue, build billing.
- Calls happen but pain is low (avg pain < 3) → reposition: e.g. freelancers, web design studios, or a different workflow (enquiry form widget that pre-qualifies).
- Can't get 5 calls from 30 → messaging/channel problem: rewrite outreach, try communities (agency founder groups) before changing the product.
- Testers sign up but don't use it → workflow problem: likely needs inbox/form integration instead of copy-paste.
