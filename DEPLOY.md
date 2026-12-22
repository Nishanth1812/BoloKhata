# Deploying BoloKhata

One Next.js app on Vercel, one Postgres database on Neon. No `vercel.json` is needed.

## 1. Database (Neon free tier)

1. Create a Neon project (free tier, no card) and open its connection string.
2. Keep two forms of the string handy:
   - the **direct** (unpooled) string for migrations, and
   - the **pooled** string with `sslmode=require` appended for the running app.

## 2. Migrate and (optionally) seed

Run these locally with the direct string — never commit it anywhere:

```sh
DATABASE_URL='<direct neon url>' npm run db:migrate
DATABASE_URL='<direct neon url>' npm run db:seed    # optional, see below
```

The seed is a no-op when run twice. It exists for manual database checks: app
visitors each get their own demo workspace, seeded automatically on their first
session, so the deployed app works even if you skip this step.

## 3. Environment variables

Set these in Vercel → Settings → Environment Variables (Production). Names match
`.env.example`; values are secrets, so keep them out of Git and chat.

| Variable | What it is |
|---|---|
| `DATABASE_URL` | Neon **pooled** string, with `sslmode=require` |
| `SARVAM_API_KEY` | Sarvam API key (speech and intent parser) |
| `GROQ_API_KEY` | Groq key (speech fallback) |
| `WORKSPACE_COOKIE_SECRET` | Random string, **at least 32 characters** |

Routes fail closed with `503 not_configured` until the database URL, parser key
and workspace secret are present.

## 4. Deploy (Vercel Hobby)

1. Merge `dev` into `main` first (or point Vercel at the intended branch) before deploying.
2. Import the repository in Vercel (Hobby plan is enough).
3. Framework preset: Next.js (auto-detected). No build overrides — `npm run build` automatically copies the Silero VAD assets into `public/vad/`, so cached Vercel installs still include them.
4. Add the environment variables above, then deploy.

## 5. HTTPS, microphone, and smoke test

Android Chrome only allows microphone access on secure origins. Vercel serves
the app over automatic HTTPS, which is what makes the voice flow usable on a
phone. Plain-HTTP deployments will get a working ledger UI but no mic.

After deploying, run a quick smoke test on Android Chrome over HTTPS:

- [ ] Tap the mic button and confirm the browser microphone prompt appears and succeeds.
- [ ] Speak a short phrase and confirm hands-free VAD auto-stops when you finish speaking.
- [ ] Record a credit, make a spoken correction before confirming, confirm it, then ask for the customer's balance.
- [ ] Reload the page and confirm the customer and updated balance persist.

> Note: BoloKhata is a cookie-isolated demo prototype (each visitor gets an isolated demo workspace), not a production financial ledger.
