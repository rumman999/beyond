# Beyond — handover checklist

During development Beyond runs on the developer's own Supabase project and AI keys.
Follow this list to move it onto the owner's accounts. Nothing in the code changes; only settings do.
Expect about an hour.

## 1. Supabase (owner's account)
1. Sign in to supabase.com **with the owner's login** and create an organization and a project
   (name `Beyond`, region Singapore). Save the database password in the password manager.
2. Organization → Members → invite the developer as **Owner**.
3. Project Settings → API Keys: note the **Project URL** and the **publishable key** (`sb_publishable_…`).
4. Authentication → URL Configuration:
   - Site URL: the live app address (today `https://rumman.is-a.dev/beyond/`).
   - Redirect URLs: `<live app address>**` (and `http://localhost:8081/**` for development).

## 2. Google Cloud
- If the project stays on the developer's account: it already has the owner added as **Owner** in IAM.
- Google Auth Platform → **Clients** → the Web client → Authorized redirect URIs:
  add `https://<new-project-ref>.supabase.co/auth/v1/callback` (copy it from Supabase → Authentication →
  Sign In / Providers → Google).
- Supabase → Authentication → Sign In / Providers → **Google**: turn on and paste the Client ID and secret.
- Gmail, Google Calendar and Google Drive APIs must be **enabled in the same project** as the OAuth client.
- Google Auth Platform → Audience: the app must be **In production** (not Testing), otherwise sign-in
  expires every 7 days. Branding needs the home page, privacy policy link and authorized domain.

## 3. AI keys (owner's accounts)
Create one key each under the owner's logins: Google AI Studio (Gemini), Groq, OpenRouter.
Paid plans are strongly recommended before real email is used: Google's Gmail data policy (Limited Use)
does not allow sending Gmail data to AI services that may train on it, and free plans may.

## 4. Deploy the backend
1. Copy `.env.backend.example` to `.env.backend` and fill in the owner's values
   (`ALLOWED_EMAIL` = the owner's Gmail). Never commit this file.
2. Run once on this machine: `npx supabase login` (log in as a member of the owner's organization).
3. Run `npm run deploy:backend`. It links the project, applies all migrations, sets the allowed email,
   uploads the secrets and deploys every Edge Function.

## 5. Point the app at the new backend
- GitHub repo → Settings → Secrets and variables → Actions → **Variables**:
  update `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- `src/lib/config.ts`: set `CONTACT_EMAIL` to the owner's contact address (shown on the privacy page).
- Push to `main` (or re-run the "Deploy to GitHub Pages" workflow).

## 6. First sign-in
The owner opens the app, taps **Continue with Google**, accepts the permissions, then checks
More → Settings: Gmail, Calendar and Drive should all say **Connected**.
Google connections, drafts and logs from development are **not** carried over.

## Gotchas found during development
- Windows: keep `.env.backend` values simple; the deploy script strips Windows line endings itself.
- If Settings says "API not enabled in Google Cloud", the API is enabled in a different project than the OAuth client.

## Automatic inbox check
- The deploy script sets this up on its own. It makes a new random scheduler secret on every run and stores it in the function secrets and in Vault. It needs `openssl`, which Git Bash includes.
- The check runs every 30 minutes from 06:30 to 00:00 (midnight) in the timezone set in `settings` (Asia/Dhaka by default). The quiet hours are set in `svc_cron_inbox_scan()` in `supabase/migrations/20261218000007_inbox_cron_hours.sql`.
- To pause it, open the Supabase dashboard, go to Integrations → Cron, and turn off `beyond-inbox-scan`.
- The same check also does follow-ups and meeting prep (PDF §3):
  - **Follow-ups:** sent emails from the last 15 days with no answer after 4 days. One cheap AI call skips mails that never needed an answer (thank-yous, FYIs). Nudges share the reply budget and the reserve, and each thread gets one nudge at most. Skipped nudges are not offered again.
  - **Meeting prep:** timed meetings in the next 12 hours with someone from outside his email domain. With a personal address (gmail.com etc.), every other guest counts. At most 8 notes a day. "Who" and "last contact" come from Calendar and Gmail without AI.
  - Settings for both are at the top of `supabase/functions/_shared/followups.ts` and `supabase/functions/_shared/prep.ts`.

## Notifications and briefings
- **Push keys:** `VAPID_KEYS_B64` in `.env.backend` (the command to make one is in `.env.backend.example`). Use the same key at handover if you can: a new key means he has to turn notifications on again in Settings.
- **iPhone:** notifications only work after Beyond is added to the Home Screen from Safari (iOS 16.4+) and turned on in Settings inside that installed app.
- **Hourly timer `beyond-hourly`:** sends the 7:00 AM brief and the Sunday 7:00 PM weekly report in the `settings` timezone. See `svc_cron_hourly()` in `supabase/migrations/20261219000011_briefings_push.sql`.
- **"Meeting soon" notification:** the 30-minute check sends it 30–75 minutes before meetings that have a prep note.
- **News:** Google News RSS (free, no key) for up to 3 topics from Settings, 4 headlines each. Beyond shows headlines only; it doesn't read the articles.
- **Weekly flight report:** goes out **Sunday 7:00 PM**, as the PDF asks. Weeks run Monday to Sunday, for the report and for the Logbook goals.

## Logbook
- Goals live in the `goals` table: his own names, units and weekly targets, edited on the Track tab → Goals.
- The `log` function turns one sentence into entries with rules (English, Bangla, Bangla digits). It asks the light AI tier only when the rules understand nothing.

## Dev on a phone over wifi (optional)
- The CORS rules allow `http://<private-ip>:8081` (the Expo dev server) so a phone on the same wifi can test. Sign-in from it needs `http://<ip>:8081/**` in Supabase → Authentication → URL Configuration → Redirect URLs. Remove both at handover if not needed (`supabase/functions/_shared/cors.ts`).

## Money
- **The `money` function** runs at 9:00 AM from the hourly timer. On the first run it looks back 90 days, and it runs every hour until that look-back is done.
- **What it does:** files receipts to Drive under `Beyond/Receipts/YYYY-MM`. A PDF attachment is uploaded as is; otherwise the email is saved as a Google Doc (exporting it to PDF broke the layout, so Docs it is).
- **How it reads them:**
  - Amounts and currencies are read by rules (`_shared/money.ts`).
  - Unclear emails go to one light AI call per batch.
  - Failed, declined or refunded payments are never counted.
- **Renewals:** found by rules (two similar payments about a month or a year apart, or "renews on…" in the email). The alert goes out 3 days before. He can dismiss a renewal or add one by hand on the Money screen.
- **Drive permission:** `drive.file` only, so Beyond sees just the folders and files it created.
- **To read everything again:** set `settings.receipts_backfill_done = false`. Already-filed emails are skipped by `receipts.message_id`.

## Socials
- **`socials` function:** Sunday 8:00 AM gives 3 post ideas from his week (no notification: they wait on the Socials screen). A "New ideas" button is allowed 3 rounds a day. Comment replies come as 3 drafts to copy.
- **Never posts:** Beyond has no access to any social account. He copies the text and posts it himself.
- **Privacy:** the prompts forbid naming people, companies, deals or amounts from private meetings and emails.
- **About you** (Socials → About you, `/social-profile`): who he is, up to 5 topics, voice, things to avoid, platforms and up to 5 past posts. Stored in `settings.social_profile`, `social_voice` and `social_platforms`. Ask him to fill this in on day 1: with an empty profile the ideas are generic.
- **How ideas are made:** 6 are drafted from the profile, his liked and passed ideas (with the reason he tapped), his week (meetings, sent-email subjects, logbook, wins, headlines), notable dates and platform formats. Any idea naming a meeting guest, their company or a private name is dropped in code. Then a light AI call keeps the best 3. Expect 3–4 Sundays of feedback before they clearly fit him.

## Tap limits
- **What they are:** every AI-using button has a daily allowance, a short gap between taps, and stops when only `app_config.tap_reserve` (15) strong-model calls are left, so the timers (brief, prep, weekly report) always have AI. Timer jobs never count.
- **Numbers:** `app_config.tap_limits` (JSON: `day`, `gap` in seconds, `strong`). Change them with SQL; no deploy needed. Counters are in `tap_usage` (per local day, cleared after 30 days).
- **Defaults per day:** ideas 3 · comment replies 30 · email drafts/rewrites 40 · commands 60 · voice 30 · Logbook AI reads 50 · brief remakes 3 · weekly report remakes 3 · inbox checks 10 (2 min apart) · receipt checks 6 (2 min apart) · test notifications 10.
- A run that fails gives its tap back. The app shows "N left today" only when 3 or fewer are left.

## Reading an email before replying
- Each Approve card shows **"They wrote:"**, a one-sentence gist (`email_triage.gist`) written in the same AI call that sorts the inbox, so there's no extra AI cost. Older rows fall back to Gmail's snippet.
- **Read email** expands the card: the last message word for word (quoted history trimmed), earlier messages, attachment names, **Original look** and **Open in Gmail**. The draft review screen shows the same block above the reply.
- Data comes from the read-only `email-view` function (Gmail only, no AI, last 3 messages). It only opens threads Beyond already tracks.
- **Original look** renders the email's HTML in a sandboxed iframe (no scripts, strict CSP), after `safeEmailHtml` strips active content. Pictures stay off until he taps **Show images**; pasted (cid:) pictures show as a note.

## People and invite links
- **Allowlist:** `allowed_users` (owner + members). `is_allowed()` and every function check it. The first owner was copied from `app_config.allowed_email`; changing that column later does **not** change the owner.
- **Invite:** Settings → People → **Invite someone** makes a one-time link (48 h; only a SHA-256 hash is stored). The person opens it, taps Continue with Google, and `google-connect` redeems it. Up to 5 open links. **Remove** takes away access; their data stays private to them.
- **Each person** has their own Google connection, data, tap counters and notifications. Timers (`svc_people()`) run brief, inbox, money, ideas and the weekly report once per allowed, connected person, in their own timezone.
- **Shared:** the AI keys and their free daily budget are shared by everyone. Two people means roughly half the AI each.
- **Google:** the OAuth app must be **In production** (not Testing) for a new person to sign in. They see the "unverified app" screen once.
