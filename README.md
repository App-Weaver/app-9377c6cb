# Purrductive

Gamified chores with a virtual cat. Next.js App Router, Neon Postgres, Neon Auth, and server-side AI text help.

## Environment (server-only)

- `DATABASE_URL` – Neon Postgres connection string
- `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` – Neon Auth
- `APP_GENERATOR_AI_URL`, `APP_GENERATOR_AI_TOKEN` – AI text endpoint (optional; the UI shows a disabled state without it)

## Scripts

- `npm run dev` – development server
- `npm run migrate` – apply app-owned migrations (`migrations/`); never touches the `neon_auth` schema
- `npm run build` – runs migrations (skipped when `DATABASE_URL` is unset) and builds
