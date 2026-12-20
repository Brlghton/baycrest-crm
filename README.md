# Baycrest desk

Private desk for Brighton Christensen at Baycrest Systems. Pages:

- **Inbound** — leads posted in from the Meta lead form and bookings.
- **LinkedIn** — 20 connection requests each weekday, then the free action plan message.
- **Contracts** — DocuSeal and Stripe sending for booked firms. Stripe marks a row Paid after checkout.

The whole app sits behind one password. There is no account system and no seeded data.

## Run locally

You need Node 22+ and Postgres.

```bash
cp .env.example .env.local
# Fill in DATABASE_URL, APP_PASSWORD, SESSION_SECRET, and INQUIRY_WEBHOOK_SECRET.

npm install
npm run db:migrate
npm run dev
```

Open the URL Next prints and sign in with `APP_PASSWORD`.

`npm test` checks the cadence dates, the inquiry parser, CSV mapping, and the session cookie. `npm run build` applies migrations, then builds.

## Environment variables

| Name | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Postgres connection string. On Vercel with Neon, use the **pooled** URL. |
| `APP_PASSWORD` | Yes | The single password for the desk. |
| `SESSION_SECRET` | Yes | Signs the `baycrest_session` cookie. Use a long random string. |
| `INQUIRY_WEBHOOK_SECRET` | Yes | Shared secret for `POST /api/inquiries`. |
| `DATABASE_URL_UNPOOLED` | No | Direct Neon URL. Migrations prefer this when it is set. |
| `APP_TIMEZONE` | No | IANA timezone for “due today”. Defaults to `America/Toronto`. |
| `STRIPE_WEBHOOK_SECRET` | No | Signing secret for `POST /api/contracts/stripe`. The app runs without it; the endpoint then rejects every request. |

Set the four required variables in the Vercel project for Production (and Preview, if you use it). Do not commit `.env.local`.

The session cookie is HTTP-only, `SameSite=Lax`, and `Secure` in production. It lasts 30 days.

## Deploy on Vercel

1. Push this repo and import it as a Vercel project (Next.js).
2. Add [Neon Postgres](https://vercel.com/marketplace/neon) from the Vercel Marketplace and connect it to the project.
3. Copy the pooled connection string into `DATABASE_URL`. If Neon also provides a direct string, put that in `DATABASE_URL_UNPOOLED`.
4. Set `APP_PASSWORD`, `SESSION_SECRET`, and `INQUIRY_WEBHOOK_SECRET`.
5. Deploy. The build command is `drizzle-kit migrate && next build`, so the tables are created before the app goes live.

The app is dynamic. Lead data is not prerendered. `robots.txt` disallows the whole site.

If a migration fails on the pooled Neon URL, set `DATABASE_URL_UNPOOLED` to the direct connection string and redeploy.

## Zapier webhook

Meta Lead Ads → Webhooks by Zapier → **Custom Request**.

- Method: `POST`
- URL: `https://YOUR_DOMAIN/api/inquiries`
- Headers:
  - `Content-Type`: `application/json`
  - `x-inquiry-secret`: the same value as `INQUIRY_WEBHOOK_SECRET`

`Authorization: Bearer YOUR_INQUIRY_WEBHOOK_SECRET` is also accepted.

Example body. Map the tokens to the fields on the Meta form:

```json
{
  "name": "Ada Lovelace",
  "email": "ada@firm.example",
  "phone": "514-555-0100",
  "firm": "Lovelace Injury",
  "case_details": "Rear-end collision in Montreal",
  "source": "meta",
  "created_at": "2026-04-02T15:04:00.000Z",
  "form_answers": {
    "case_type": "Auto",
    "injury": "Whiplash",
    "already_has_lawyer": "No",
    "city": "Montreal"
  }
}
```

The body can be flat. Unknown keys are stored with the form answers. These names also work: `full_name`, `first_name` + `last_name`, `email_address`, `phone_number`, `company`, `law_firm`, `case`, `case_type`, `message`, `answers`, `createdAt`, `created_time`.

A raw Meta `field_data` array is accepted too:

```json
{
  "created_time": "2026-04-03T12:00:00+0000",
  "field_data": [
    { "name": "full_name", "values": ["Ada Lovelace"] },
    { "name": "email", "values": ["ada@firm.example"] },
    { "name": "phone_number", "values": ["514-555-0100"] },
    { "name": "case_type", "values": ["Auto"] }
  ]
}
```

Success is `201`:

```json
{ "ok": true, "id": "uuid" }
```

A wrong or missing secret is `401`:

```json
{ "ok": false, "error": "Unauthorized" }
```

An empty body, or anything that is not a JSON object, is `400`.

New inquiries start as **New**. On the Inquiries page, set **Contacted**, **Booked**, or **Not a fit**, and keep notes on the lead.

## LinkedIn

Each weekday the LinkedIn page lists 20 people. Copy the note, open the profile, and mark Connect. After they accept, copy the free action plan message and mark Sent. Two days later, one follow up is due. Status, replies, and booked calls stay on the same page.

Interview email outreach stopped on 2026-12-19. `/outreach/email` redirects to LinkedIn. Historical email columns stay on `prospects`. Leftover Vercel Queue deliveries to `/api/queues/email-send` are skipped and not sent.

Import a CSV or a Google Sheet shared as anyone with the link. Duplicate email, LinkedIn URL, or the same name and firm are skipped.

## Cold Calls

**People** is a spreadsheet stored in `cold_call_leads`: import a CSV or a Google Sheet with the same Import a sheet dialog as Outreach (duplicates by phone number, or the same name and firm, are skipped), add rows, edit cells, and delete selected rows. Between calls the only thing to pick is **Outcome** (No answer, Gatekeeper, Wrong number, Not interested, Call back, Booked). Each pick logs one dial in `cold_call_dials` (picking again within two minutes corrects that dial instead of adding one) and moves **Status** (Not called, Calling, Booked, Closed, Not interested, Bad number) to match. Closed is the one Status set by hand.

**Metrics** is counted from those picks: dials (today, this week, all time), calls booked, booking rate (booked ÷ leads dialed), dials per booking, closed (and the share of booked calls that closed), leads left to call, and dials and bookings per week for the last 8 weeks.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Local Next.js server |
| `npm run db:generate` | Write a new SQL migration from `src/db/schema.ts` |
| `npm run db:migrate` | Apply migrations |
| `npm test` | Unit tests for dates, parsing, and the session cookie |
| `npm run build` | Migrate, then build |
| `npm run lint` | ESLint |

## Intake auto texting (Twilio)

Goal: get every inquiring firm booked on the strategy call.

- A Vercel schedule (`vercel.json`, every 15 minutes) calls `GET /api/intake/cron` with `Authorization: Bearer CRON_SECRET`.
- An inquiry gets the first text once it is 30 minutes old, still **New**, has a U.S. number, has not texted in, and has not opted out. Inquiries older than 72 hours are never started.
- Texts go out around the clock (no quiet hours).
- One follow up 24 hours after the first text if there is no reply and the status is still New. Then it stops.
- Inbound texts: Twilio Messaging webhook `POST https://baycrest-crm.vercel.app/api/intake/twilio` (signature checked with `TWILIO_AUTH_TOKEN`). Replies are logged on the inquiry, Brighton gets a text, and the inquiry is flagged **Needs you**. One auto reply per inquiry at most (general, pricing, or booked). STOP and similar words record an opt out and stop all texts.
- Every text the system sends to a prospect also texts Brighton at `BRIGHTON_ALERT_PHONE`.
- Auto text is OFF by default. Its switch is hidden from the Inquiries page until Twilio is set up (put `<IntakeSwitch />` back in `src/app/(desk)/inquiries/page.tsx`). While it is off the cron only reports what it would do, and inbound texts are logged without any reply or alert. `INTAKE_SMS_FORCE_OFF=1` forces it off.
- Copy lives in `src/lib/intake/templates.ts`; `npm test` checks it for dashes, "leads", and forbidden promises.
