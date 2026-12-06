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
| `SARVAM_API_KEY` | Sarvam API key (speech) |
| `OPENROUTER_API_KEY` | OpenRouter key (intent parser) |
| `GROQ_API_KEY` | Groq key (speech fallback) |
| `WORKSPACE_COOKIE_SECRET` | Random string, **at least 32 characters** |

Routes fail closed with `503 not_configured` until the database URL, parser key
and workspace secret are present.

## 4. Deploy (Vercel Hobby)

1. Import the repository in Vercel (Hobby plan is enough).
2. Framework preset: Next.js (auto-detected). No build overrides.
3. Add the environment variables above, then deploy.

## 5. HTTPS and the microphone

Android Chrome only allows microphone access on secure origins. Vercel serves
the app over automatic HTTPS, which is what makes the voice flow usable on a
phone. Plain-HTTP deployments will get a working ledger UI but no mic.
