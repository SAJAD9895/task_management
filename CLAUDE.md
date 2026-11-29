@AGENTS.md

# Business Operations SaaS — Project Instructions

Multi-tenant SaaS where many businesses run daily operations (tasks, daily finance, inventory,
approvals, auditing, fraud detection) from one app, plus a separate Super Admin app for the
platform. The full product blueprint lives in `docs/BLUEPRINT.md`; the phase tracker is
`docs/PHASES.md`. Read both before starting a phase.

## Architecture

Modular monolith on Next.js App Router + Supabase.

```
src/
  app/
    (app)/            Tenant application (Owner, Manager, Employee, Auditor)
    admin/            Super Admin application — separate layout, nav and auth gate
    (auth)/           Login, registration, password reset (Phase 2)
  modules/<module>/   One folder per business module: tasks, finance, inventory,
                      approvals, auditing, employees, reports, settings, platform
      components/     UI owned by the module
      server/         Server actions, queries, authorization checks
      schemas.ts      Zod schemas shared by forms and server actions
  components/
    ui/               shadcn/ui primitives (generated; edit sparingly)
    shell/            App shell: sidebar, topbar, business switcher, user menu, notifications
    shared/           Reusable building blocks: PageHeader, DataTable, states, money display
  config/             Static config (navigation, roles)
  lib/                Cross-cutting services: supabase clients, env, formatting, errors
  hooks/              Shared client hooks
supabase/
  migrations/         SQL migrations — the only way the schema changes
  tests/              Database tests (RLS / tenant isolation, financial functions)
tests/e2e/            Playwright end-to-end tests
```

Rules for modules:

- A module never imports another module's `server/` code. Cross-module behaviour goes through
  shared services in `src/lib` or through the database (e.g. the approval engine is called via
  its public functions, not by reaching into its tables from another module's UI).
- Shared services (audit logging, approvals, notifications, permissions) are written once and reused.
- Keep extension points for future modules (CRM, HR, Payroll, Procurement, Accounting).

## Technology

Next.js 16 (App Router, `proxy.ts` not `middleware.ts`, async `cookies()`/`params`), React 19,
TypeScript strict, Tailwind CSS v4, shadcn/ui (radix-nova style, `cn` from the `cn` package
re-exported by `@/lib/utils`), Lucide icons, Supabase (Postgres, Auth, Storage, Realtime) via
`@supabase/ssr`, React Hook Form + Zod v4, TanStack Query + Table, Recharts, date-fns,
Vitest + Testing Library, Playwright. Deploy: Vercel + Supabase Cloud.

## Coding standards

- TypeScript strict; no `any` without a comment explaining why. Prefer inferred Zod types.
- Server Components by default; add `"use client"` only where interactivity requires it.
- Mutations go through Server Actions or Route Handlers that validate input with Zod and check
  permissions on the server before touching the database.
- Every form: Zod schema shared between client and server, field-level errors, disabled submit
  while pending.
- Every data view handles loading, error and empty states (use `src/components/shared/states`).
- No mock data in application code. Fixtures belong in tests only. A screen whose data is not
  built yet shows an honest "not built yet" state, not fake numbers.
- Small, named components; colocate module UI inside its module.
- Format with Prettier (`npm run format`). Lint must pass with zero warnings.

## Security requirements (non-negotiable)

- Every tenant-owned table has `business_id` and Row Level Security enabled with policies that
  check active membership (`is_business_member(business_id)`) and role/permission.
- Never trust a `business_id` sent by the browser. The active business is resolved on the server
  from the session plus a membership check; server code re-verifies membership on every request.
- Permissions are enforced in three places: UI (hide), server (reject), database (RLS). The UI
  layer is never the only check.
- The Supabase service-role key is server-only (`src/lib/supabase/admin.ts`, `import "server-only"`).
  Never prefix it with `NEXT_PUBLIC_`, never import it from client code.
- Money is `NUMERIC(18,2)` in Postgres and a decimal string in TypeScript. Never use JS floating
  point for arithmetic on money; do sums in SQL or with integer minor units.
- Financial and stock postings run inside a single database transaction (Postgres function),
  with row locks to prevent concurrent balance corruption, and idempotency keys against
  duplicate posting.
- Posted financial transactions are never deleted — corrections are reversal transactions.
- Stock balances change only through stock movement records.
- Approved records cannot be edited silently; material changes require a new approval.
  A requester cannot approve their own request when separation of duties applies.
- Audit logs are append-only: no UPDATE/DELETE grants or policies for ordinary roles.
- Activity monitoring covers business-relevant application events only — no keystroke logging
  or surveillance of private communication. Fraud rules raise alerts for review; they never
  label a person as fraudulent.
- Platform (Super Admin) administration is separate from tenant administration: separate routes,
  separate `platform_admins` check, no tenant role grants platform access.

## UI design standards

- Professional B2B look: light theme default, neutral page background, white content surfaces,
  dark readable type, one restrained accent (the `--primary` ink-blue). Status colours only
  carry meaning (success, warning, danger), never decoration.
- Use the design tokens in `src/app/globals.css`; do not hard-code colours.
- Density: tables and forms favour scannability — 14px body text, tabular numerals for money,
  right-aligned numeric columns, consistent 4/8px spacing scale.
- Layout: collapsible sidebar (icon rail on desktop, sheet on mobile), sticky topbar, page
  header with title + description + primary action, content in cards.
- Motion: short (150–200ms), functional only. Respect `prefers-reduced-motion`.
- Avoid generic "AI dashboard" tropes: no gradient hero cards, no decorative glows, no emoji,
  no vanity KPIs with fake trends.
- Accessible: keyboard reachable, visible focus rings, labelled icon buttons, WCAG AA contrast.

## Lessons learned (do not repeat)

- New Supabase projects grant API roles **no** table/function privileges by default. Every
  migration must `grant` exactly what `authenticated`, `anon` and `service_role` need.
- Anything that reads the clock or network during render (the Supabase client does) must run
  after `await connection()`; `createClient()` in `src/lib/supabase/server.ts` already does it.
- Form schemas run twice (client, then Server Action on the transformed output), so they must
  be idempotent: accept their own output (use `nullableText`, `.nullish()` ids).
  `src/modules/__tests__/schema-idempotency.test.ts` must include every new form schema.
- Menus unmount their content on close: render confirm dialogs outside dropdowns (`ConfirmDialog`).
- Server-side authorization lives in `src/lib/auth/dal.ts` (`requireBusiness`, `hasPermission`).
  Never take `business_id` from a request body; use `ctx.active.business.id`.

## Testing requirements

- `npm run typecheck`, `npm run lint`, `npm test` must pass before a phase is called done.
- Unit tests (Vitest) for pure logic: formatting, permission maps, financial/stock calculations.
- Component tests for shared and shell components.
- Database tests for every RLS policy and posting function, including cross-tenant access
  attempts (a user of Business A must get zero rows / an error for Business B). They run in
  PGlite against the real migration files (`supabase/tests/helpers/db.ts`); use `as(db, user, …)`.
- After applying migrations to Supabase, run `npm run db:smoke` (rolled back, safe on production).
- Playwright for critical flows (auth, business switching, posting, approvals) from Phase 2 on.
- Never claim production readiness until all critical tests pass. Report failures honestly.

## Development workflow

1. Inspect the existing code before changing it; do not overwrite working functionality.
2. Work one phase at a time (see `docs/PHASES.md`); do not start the next phase until the
   current phase's acceptance checks pass.
3. Schema changes only through new files in `supabase/migrations/` (never edit an applied one).
4. After a phase: run typecheck, lint, tests; update README and `docs/PHASES.md`; commit.
5. Report incomplete functionality explicitly in `docs/PHASES.md` and in the hand-off message.

## Commands

```
npm run dev          # start Next.js
npm run typecheck    # tsc --noEmit
npm run lint         # eslint (zero warnings)
npm test             # vitest run
npm run test:e2e     # playwright (builds + serves on :3100)
npm run test:e2e:live # full journey on the live Supabase project (creates closed E2E data)
npm run db:push      # apply new migrations to Supabase
npm run db:smoke     # live isolation smoke test (rolled back)
npm run format       # prettier --write
```
