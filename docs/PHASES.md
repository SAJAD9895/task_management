# Phase Tracker

Status of each blueprint phase (`docs/BLUEPRINT.md` §12). A phase is **Done** only when its
acceptance checks pass. Anything left out is listed under "Not done / deferred".

| Phase | Scope                                    | Status      |
| ----- | ---------------------------------------- | ----------- |
| 0     | Master instructions (`CLAUDE.md`)        | Done        |
| 1     | Project foundation, app shell, shared UI | Done        |
| 2     | Authentication and multi-tenancy         | Not started |
| 3     | Main dashboard                           | Not started |
| 4     | Task management                          | Not started |
| 5     | Daily finance                            | Not started |
| 6     | Inventory management                     | Not started |
| 7     | Approval engine                          | Not started |
| 8     | Auditing and fraud detection             | Not started |
| 9     | Super Admin and SaaS                     | Not started |
| 10    | Testing and deployment                   | Not started |

## Phase 0 — Master instructions

Acceptance: `CLAUDE.md` covers architecture, stack, coding standards, security, UI standards,
testing and workflow. ✅

## Phase 1 — Project foundation

Completed 2026-11-28.

**Delivered**

- Next.js 16 (App Router, Cache Components, Turbopack), TypeScript strict, Tailwind v4,
  shadcn/ui (radix-nova), Lucide.
- Libraries configured: Supabase (`@supabase/ssr` browser/server clients, server-only
  service-role client), React Hook Form + Zod v4, TanStack Query (provider), TanStack Table v9,
  Recharts, date-fns, next-themes (light default), Sonner toasts.
- Design tokens (`src/app/globals.css`): neutral page, white surfaces, single ink-blue accent,
  semantic success/warning/info, quiet chart palette, tabular numerals, reduced-motion support.
- Application shell shared by two separate apps:
  - Tenant app (`src/app/(app)`): full blueprint navigation, business switcher, notifications,
    user menu, breadcrumbs.
  - Super Admin app (`src/app/admin`): own navigation and header; no tenant navigation.
  - Collapsible sidebar (icon rail with flyout menus on desktop, sheet on mobile), state
    persisted in a cookie; sticky topbar.
- Rendering model: static frame is prerendered; session-dependent islands (switcher, account
  area) stream behind `<Suspense>` — ready for Phase 2 to plug in real session data.
- Shared components: `PageContainer`, `PageHeader`, `EmptyState`, `ErrorState`, `LoadingState`,
  `DataTable` (sorting, loading/empty states, accessible caption + `aria-sort`), `Money`
  (exact NUMERIC formatting via BigInt), `TextField`/`TextAreaField` + `useZodForm`.
- Shared validation (`src/lib/validation.ts`): money as decimal string, required/optional text,
  email, uuid. Formatting (`src/lib/format.ts`).
- Every navigation entry records its delivery phase; unbuilt screens show an honest
  "Not built yet — Phase N" page (no sample data). Unknown URLs render the not-found page.
- Route-level loading and error boundaries for the tenant app.

**Acceptance checks** (all passing)

- `npm run typecheck` ✅ · `npm run lint` (zero warnings) ✅ · `npm run format:check` ✅
- `npm test` — 58 unit/component tests ✅
- `npm run test:e2e` — 11 Playwright tests on desktop + mobile (Pixel 7) ✅
- `npm run build` ✅

**Not done / deferred (by design)**

- No authentication, so the shell always shows the signed-out state ("Sign in", "No business
  yet"). `getShellContext()` returns empty data until Phase 2.
- Business switching UI exists but has no server action yet (Phase 2). Sign-out likewise.
- No Supabase project, migrations, RLS or `proxy.ts` session refresh yet (Phase 2).
- No permission-based hiding of navigation items yet (Phase 2 adds a `permission` key).
- Dark mode tokens exist (shadcn defaults plus status colours) but are not designed or offered
  in the UI; the product is light-theme only for now.
- The product name is a working placeholder (`src/config/app.ts`).

**Known behaviour**

- With Cache Components, unknown URLs under the catch-all routes return HTTP 200 with the
  not-found UI and a `robots: noindex` tag (the static shell streams before `notFound()`
  runs). This is documented Next.js behaviour and harmless for an authenticated app.
- The sidebar's collapsed preference is restored on the client during hydration, so the
  prerendered HTML is always the expanded layout.
