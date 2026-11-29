# Phase Tracker

Status of each blueprint phase (`docs/BLUEPRINT.md` §12). A phase is **Done** only when its
acceptance checks pass. Anything left out is listed under "Not done / deferred".

| Phase | Scope                                    | Status      |
| ----- | ---------------------------------------- | ----------- |
| 0     | Master instructions (`CLAUDE.md`)        | Done        |
| 1     | Project foundation, app shell, shared UI | Done        |
| 2     | Authentication and multi-tenancy         | Done        |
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

## Phase 2 — Authentication and multi-tenancy

Completed 2026-11-29. Live on Supabase project `fjdzwnvuzeoovruxpyyb` (see `docs/SUPABASE_SETUP.md`).

**Delivered**

- **Database** (`supabase/migrations/`, 3 migrations, applied and recorded in the project's migration history):
  profiles (auto-created on sign-up), businesses, per-business roles with configurable
  permissions (19-permission catalog; Owner, Manager, Employee and Auditor seeded for every
  business), departments, memberships, business settings, invitations (only a SHA-256 hash of
  the token is stored; single use; 7-day expiry; tied to the invited email), platform admins,
  and an append-only audit log written automatically by triggers, with actor, before/after
  data and request id.
- **RLS on every table.** Helpers live in a private schema (`is_business_member`,
  `has_permission`, …). Column-level grants limit what clients can write. Businesses,
  memberships and invitations can only be created through checked RPCs.
- **Escalation guards in the database:** nobody can change their own role or status;
  non-owners cannot grant Owner or any permission they don't hold; every business keeps at
  least one active owner (serialized with a row lock); the Owner role and system role names
  are immutable; audit logs reject UPDATE, DELETE and TRUNCATE for every role.
- **Auth:** registration with email confirmation, sign-in, sign-out, sign out other
  sessions, forgot/reset password, change password, email-link callback (PKCE code and
  token_hash). Open-redirect-safe `?next=`.
- **Multi-tenancy in the app:** `proxy.ts` refreshes sessions and does optimistic redirects;
  the Data Access Layer (`src/lib/auth/dal.ts`) resolves the user and the active business on
  every request and re-checks the business-switch cookie against memberships. Business
  creation (onboarding plus "Create business"), business switching, invitation accept flow.
- **Screens:** Employees (list, invite with a one-time copyable link, change role or
  department, suspend/restore, pending invitations with revoke), Departments, Roles and
  Permissions (permission matrix by module), Business Profile, Business Settings
  (preferences), Security, My Profile.
- **Permission-aware navigation:** menu entries are hidden by permission, and the same
  checks run in pages, Server Actions and RLS.
- The Super Admin console (`/admin`) is gated by `platform_admins` (404 for everyone else).

**Acceptance checks** (all passing)

- `npm run typecheck` ✅ · `npm run lint` ✅ · `npm run format:check` ✅ · `npm run build` ✅
- `npm test`: 185 tests ✅, including 76 database tests on the real migrations (PGlite).
  These cover cross-tenant isolation on every tenant table, anonymous lockout, role
  visibility, escalation guards, invitation security, audit immutability, explicit grants,
  and catalog sync with TypeScript.
- `npm run db:smoke` against the live project ✅ (rolled back, leaves nothing behind)
- `npm run test:e2e`: 14 signed-out browser tests on desktop and mobile ✅
- `npm run test:e2e:live`: the full journey on the live project ✅. Owner signs up and
  creates a business → creates a department → invites an employee → employee accepts →
  employee gets a restricted menu and is refused on admin URLs → invite can't be reused →
  audit trail recorded.

**Bugs found and fixed during verification**

- New Supabase projects don't grant table privileges to API roles by default. Added explicit
  `service_role` grants, and the test harness now mirrors the real defaults.
- Supabase reads the clock during renders, which Next.js's runtime prefetch forbids. Fixed with
  `connection()` in the server client.
- Form schemas that transform values (blank → null) rejected their own output when the
  Server Action re-validated. All schemas are now idempotent, with a test guarding it.

**Not done / deferred**

- **Email delivery for invitations:** the owner copies the one-time link and sends it.
  Automatic invite emails: Phase 10 (needs SMTP; see setup doc).
- **SMTP:** the project still uses Supabase's rate-limited test mailer. Configure it before
  real users.
- **Notifications** (bell) stay empty until the notification centre (Phase 7).
- **Login activity / `user_sessions`** (blueprint §5) is deferred to Phase 8 (employee activity).
- **Avatars and logo upload** (Storage) are deferred; the fields exist.
- **Business suspension/closure** by the platform: data model ready, UI in Phase 9.
  Members of non-active businesses lose access.
- **Changing currency** isn't locked yet; it will be once financial records exist (Phase 5).
- Database types are hand-written in the generator's format; regenerate with
  `npm run db:types` once a Supabase access token is available.
- **Supabase dashboard settings** (redirect URLs, email confirmation, SMTP) must be checked
  by the project owner; see `docs/SUPABASE_SETUP.md`.
