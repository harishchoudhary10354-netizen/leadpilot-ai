# Connecting lead sources

New leads from Google Ads lead forms, Facebook/Instagram lead ads and WhatsApp are added to LeadPilot automatically, scored, and given a draft reply. Nothing is ever sent to a customer without a person approving it and clicking send.

## Part A: switch integrations on (once)
1. **Supabase → SQL Editor:** run `supabase/migrations/20261212000000_integrations.sql`.
2. **Supabase → Project Settings → API Keys → Secret keys:** create or reveal a secret key (`sb_secret_…`). Treat it like a password.
3. **Make an encryption key.** In PowerShell run:
   `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
4. **Render → leadpilot-api → Environment:** add `SUPABASE_SECRET_KEY` (step 2) and `TOKEN_ENCRYPTION_KEY` (step 3). Save and redeploy.
5. LeadPilot → Settings now shows **Lead sources**.

## Part B: Google Ads lead forms
1. LeadPilot → Settings → **Connect Google Ads**. Copy the webhook URL and key; the key is shown only once.
2. Google Ads → your lead form asset → **Lead delivery → Webhook integration**. Paste the URL and key, then click **Send test data**.
3. A "[TEST]" lead appears in LeadPilot within a few seconds (up to about a minute if the free server was asleep).
Note: you need a Google Ads account with a lead form asset. Creating ads may require billing; don't launch a campaign unless you mean to spend money.

## Part C: Meta app (needed for Facebook/Instagram and WhatsApp)
1. developers.facebook.com → **My Apps → Create app** → type **Business**.
2. **App settings → Basic:** copy the **App secret**. Make up a long random **verify token** (for example run the node command above again).
3. Render → Environment: add `META_APP_SECRET` and `META_VERIFY_TOKEN`. Save and redeploy.
4. In the Meta app, add the **Webhooks** product. Callback URL: `https://leadpilot-api-x6q6.onrender.com/api/webhooks/meta`; verify token: the one from step 2.
   - Choose **Page** → subscribe to **leadgen**.
   - (For WhatsApp, the WhatsApp product configures its own webhook with the same URL and token; subscribe to **messages**.)

### Facebook / Instagram lead ads
1. **Graph API Explorer** (developers.facebook.com/tools/explorer): pick your app, choose **Get Page Access Token**, and grant `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata`, `leads_retrieval`, `pages_manage_ads`. Select your Page; copy its **Page ID** and the token. Short tokens expire within hours; exchange for a long-lived one before relying on it.
2. LeadPilot → Settings → **Connect Facebook/Instagram**, paste Page ID and token. LeadPilot subscribes the Page to your app.
3. Test with the **Lead Ads Testing Tool** (developers.facebook.com/tools/lead-ads-testing): create a test lead for your Page and form.
Limits: in development mode this works only for Pages you admin. Serving other agencies needs Meta App Review (`leads_retrieval`, `pages_manage_ads`) and business verification.

### WhatsApp (Cloud API)
1. In the Meta app, add **WhatsApp**. Meta gives a free test number. Copy the **Phone number ID** and the **access token** (the temporary one lasts 24 hours; create a System User token in Business Settings for a permanent one).
2. Add your own phone as an allowed recipient in the test settings.
3. LeadPilot → Settings → **Connect WhatsApp**, paste both.
4. Message the test number from your phone. A lead appears; later messages from the same number are added to that lead.
5. To reply: approve the draft on the lead page, then **Send on WhatsApp**. Free-form replies only work within 24 hours of the customer's last message (Meta's rule); outside that window Meta requires approved templates, which LeadPilot doesn't support yet.

## Costs
Meta webhooks and the test number are free. WhatsApp business-initiated messages and templates are charged by Meta per message; replies inside the 24-hour window are currently free (check Meta's pricing page). Google Ads webhooks are free; ads cost money.
