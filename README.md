# Business Operations SaaS

Multi-tenant platform for running a business day to day: tasks, daily finance, inventory,
approvals, auditing and fraud detection, plus a separate Super Admin console for the platform.

- Product specification: [`docs/BLUEPRINT.md`](docs/BLUEPRINT.md)
- Build progress and known gaps: [`docs/PHASES.md`](docs/PHASES.md)
- Engineering rules (architecture, security, UI, testing): [`CLAUDE.md`](CLAUDE.md)

**Status:** Phase 1 (foundation and app shell) is complete. Authentication, the database and all
business modules are not built yet — see the phase tracker.

## Stack

Next.js 16 (App Router, Cache Components) · React 19 · TypeScript · Tailwind CSS v4 · shadcn/ui ·
Lucide · Supabase (Postgres, Auth, Storage, Realtime) · React Hook Form + Zod · TanStack Query &
Table · Recharts · date-fns · Vitest · Playwright. Deploys to Vercel + Supabase Cloud.

## Getting started

Requirements: Node.js 20.9+ (developed on Node 24) and npm.

```bash
npm install
cp .env.example .env.local   # Supabase values are needed from Phase 2 onward
npm run dev                  # http://localhost:3000
```

The app runs without Supabase configured during Phase 1; it shows the signed-out shell.

## Scripts

| Command             | What it does                                        |
| ------------------- | --------------------------------------------------- |
| `npm run dev`       | Start the dev server                                |
| `npm run build`     | Production build                                    |
| `npm run typecheck` | Generate route types and run `tsc --noEmit`         |
| `npm run lint`      | ESLint, zero warnings allowed                       |
| `npm test`          | Vitest unit and component tests                     |
| `npm run test:e2e`  | Playwright (builds and serves the app on port 3100) |
| `npm run format`    | Prettier (with Tailwind class sorting)              |

First Playwright run: `npx playwright install chromium`.

## Project layout

```
src/app/(app)/        Tenant application (Owner, Manager, Employee, Auditor)
src/app/admin/        Super Admin application
src/components/shell/ Sidebar, topbar, business switcher, user menu, notifications
src/components/shared Page layout, states, DataTable, Money, form fields
src/components/ui/    shadcn/ui primitives
src/config/           Navigation (single source for both apps) and app identity
src/lib/              Supabase clients, env, formatting, validation
tests/e2e/            Playwright tests
docs/                 Blueprint and phase tracker
```

Business modules will live in `src/modules/<module>/` from Phase 4 onward.

## Security notes

- `SUPABASE_SERVICE_ROLE_KEY` is server-only and read in exactly one file
  (`src/lib/supabase/admin.ts`, guarded by `server-only`). Never prefix it with `NEXT_PUBLIC_`.
- Money is handled as decimal strings end to end (`NUMERIC(18,2)` in Postgres); never as JS floats.
