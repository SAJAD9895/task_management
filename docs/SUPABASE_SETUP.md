# Supabase setup

How this app connects to Supabase, what is already configured, and the few settings that
can only be changed in the Supabase dashboard.

## Current project

`.env.local` points at project **`fjdzwnvuzeoovruxpyyb`**. Its schema was created on
2026-11-29 from `supabase/migrations/` and verified with the live smoke test.

> The URL first mentioned for this project was `rpbkzqkpinyihikjqbsc`. `.env.local` uses
> `fjdzwnvuzeoovruxpyyb`. If `rpbkzqkpinyihikjqbsc` is the one you want, put its values in
> `.env.local` and run `npm run db:push` to create the schema there.

## Environment variables (`.env.local`, git-ignored)

| Variable                               | Where to find it                                                   | Used by                         |
| -------------------------------------- | ------------------------------------------------------------------ | ------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | Project Settings → API → Project URL                               | browser and server              |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Project Settings → API Keys → Publishable key (`sb_publishable_…`) | browser and server              |
| `NEXT_PUBLIC_APP_URL`                  | Your app's address (`http://localhost:3000` locally)               | links in emails and invitations |
| `SUPABASE_SERVICE_ROLE_KEY`            | Project Settings → API Keys → Secret key (`sb_secret_…`)           | server only; bypasses RLS       |
| `SUPABASE_DB_URL`                      | Project Settings → Database → Connection string (URI)              | `npm run db:*` scripts only     |
| `SUPABASE_ACCESS_TOKEN`                | Account → Access Tokens (optional)                                 | `npm run db:types` only         |

Never prefix the secret key or the database URL with `NEXT_PUBLIC_`.

## Database

| Command                        | What it does                                                                 |
| ------------------------------ | ---------------------------------------------------------------------------- |
| `npm run db:push`              | Applies new files in `supabase/migrations/` (Supabase CLI; no Docker needed) |
| `npm run db:push -- --dry-run` | Lists what would be applied                                                  |
| `npm run db:smoke`             | Live isolation test as real users, inside a transaction that is rolled back  |
| `npm run db:types`             | Regenerates `src/lib/supabase/database.types.ts` from the live schema        |

Applied migrations:

1. `20261129090000_identity_and_tenancy`: profiles, businesses, roles and permissions,
   departments, memberships, invitations, settings, platform admins, RLS and RPCs.
2. `20261129090100_audit_log`: append-only audit log with automatic triggers.
3. `20261129090200_service_role_grants`: explicit `service_role` privileges. New Supabase
   projects no longer grant API roles table access by default.

## Dashboard settings to check (only you can change these)

### 1. Auth → URL Configuration

- **Site URL**: `http://localhost:3000` for now; your production domain later.
- **Redirect URLs**: add
  - `http://localhost:3000/auth/callback`
  - `https://<your-production-domain>/auth/callback` (when you deploy)

The links in confirmation and password-reset emails land on `/auth/callback`. A URL
missing from this list makes those links fail.

### 2. Auth → Providers → Email

- **Confirm email: on (recommended).** New accounts must click the link before they can
  sign in. If you turn it off, registration signs people in immediately.
- Set a minimum password length of 8, to match the app's rule.

### 3. Auth → SMTP (needed before real users)

Supabase's built-in email service is heavily rate-limited (a few emails per hour) and is
meant for testing only. Before inviting real employees, connect an SMTP provider such as
Resend, Postmark or Amazon SES under **Project Settings → Auth → SMTP**. Without it,
sign-up confirmations and password resets will stall after a few emails.

Employee invitations don't depend on email: the app shows a one-time link for the owner
to send however they like. Emailing it automatically is planned for Phase 10.

## Make yourself a platform (Super Admin) user

No tenant role, including Owner, grants access to `/admin`. Platform admins are added
directly in the database. In the **SQL Editor**, run:

```sql
insert into public.platform_admins (user_id, role)
select id, 'super_admin' from auth.users where email = 'you@example.com';
```

The Super Admin screens themselves arrive in Phase 9. Until then, `/admin` shows
placeholders to platform admins and a 404 to everyone else.

## Tests and data

- `npm test` runs every database test in an in-process Postgres (PGlite) with the real
  migrations. Your project isn't touched.
- `npm run db:smoke` runs against the live project and leaves nothing behind.
- `npm run test:e2e:live` runs the full browser journey on the live project. It creates
  two throwaway users (deleted afterwards) and a business named "E2E Traders …" that is
  closed afterwards. Audit rows are permanent by design, so test businesses can't be
  deleted; they stay closed and are only visible to platform admins.
