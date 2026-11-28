# BUSINESS OPERATIONS SaaS — COMPLETE CLAUDE CODE DEVELOPMENT BLUEPRINT

> Source product specification, saved verbatim at project start (2026-11-28). Treat as the
> requirements reference. Progress against it is tracked in `docs/PHASES.md`.

## 1. PRODUCT OVERVIEW

Build a premium, multi-tenant Business Operations SaaS platform.

The platform helps multiple businesses manage their daily operations, employees, finances, inventory, approvals, auditing, and internal controls from one centralized application.

### Core Modules

1. Task Management
2. Daily Finance Management
3. Inventory Management
4. Auditing and Controlling
5. Approval and Verification
6. Fraud and Unusual Activity Detection
7. SaaS Super Admin and Subscription Management

### Product Architecture

Create two separate application experiences:

**A. Main Business Application**
- Business Owner
- Manager
- Employee
- Auditor

**B. Super Admin Application**
- Manage registered businesses.
- Manage subscriptions.
- Manage plans.
- Manage platform users.
- Monitor platform activities.
- Configure platform settings.

Each business must have completely isolated data.

A user can belong to multiple businesses and switch between them using one login.

---

# 2. TECHNOLOGY STACK

Frontend:
- Next.js App Router
- TypeScript
- Tailwind CSS
- shadcn/ui
- Lucide Icons

Backend:
- Supabase
- PostgreSQL
- Supabase Auth
- Supabase Storage
- Supabase Realtime

Libraries:
- React Hook Form
- Zod
- TanStack Query
- TanStack Table
- Recharts
- date-fns

Testing:
- Vitest
- Playwright

Deployment:
- Vercel
- Supabase Cloud

Development:
- Claude Code
- Git

Use a modular monolith architecture.

Keep all business modules independent and maintain reusable shared services.

---

# 3. APPLICATION DESIGN

Create a premium enterprise SaaS interface.

### Design direction

- Professional B2B software appearance.
- Clean light theme by default.
- White content surfaces.
- Neutral background.
- Dark readable typography.
- Restrained accent colors.
- Consistent spacing.
- Professional tables and charts.
- Responsive desktop, tablet and mobile layouts.
- Collapsible sidebar.
- Smooth but minimal animations.
- Avoid generic AI-generated dashboard designs.

### Main Navigation

Dashboard

Task Management:
- All Tasks
- My Tasks
- Team Tasks
- Projects
- Calendar
- Task Reports

Daily Finance:
- Finance Overview
- Income
- Expenses
- Accounts
- Transfers
- Daily Closing
- Transactions
- Financial Reports

Inventory:
- Products
- Categories
- Warehouses
- Stock Management
- Stock Movements
- Stock Adjustments
- Inventory Audits

Approvals:
- Pending Approvals
- Approved Requests
- Rejected Requests
- Approval Rules

Auditing:
- Audit Dashboard
- Financial Auditing
- Employee Activity
- Inventory Auditing
- Audit Logs
- Fraud Alerts
- Audit Findings

Reports:
- Task Reports
- Financial Reports
- Inventory Reports
- Employee Reports
- Audit Reports

Employees:
- Employee List
- Departments
- Roles and Permissions

Settings:
- Business Profile
- Business Settings
- Financial Settings
- Categories
- Notifications
- Security

### Super Admin Navigation

- Platform Dashboard
- Businesses
- Business Details
- Platform Users
- Subscription Plans
- Subscriptions
- Billing
- Payments
- Platform Settings
- System Monitoring
- Support Management

---

# 4. MULTI-TENANT ARCHITECTURE

This is a multi-tenant SaaS.

Multiple businesses will use the same application and database infrastructure.

Example: Company A, Company B, Company C — each with Employees, Tasks, Financial Records, Inventory, Audit History.

All business records must have a business_id.

Implement:
- Supabase Row Level Security.
- Business membership verification.
- Role-based permissions.
- Server-side authorization.
- Business switching.
- Secure business invitations.

Never trust business_id supplied directly by the browser.

A user must only access businesses where they have active membership and the appropriate permissions.

Create automated tenant-isolation tests.

---

# 5. DATABASE SCHEMA

Use PostgreSQL with UUID primary keys, timestamps, appropriate foreign keys, constraints and indexes.

## User and Business Management

### users
- id, full_name, email, avatar_url, created_at, updated_at

### businesses
- id, name, slug, logo, currency, timezone, address, status, created_at

### memberships
- id, business_id, user_id, role, department_id, status, joined_at

### departments
- id, business_id, name, description

### business_roles
- id, business_id, name, permissions

### business_settings
- id, business_id, setting_key, setting_value

### invitations
- id, business_id, email, role, invited_by, status, expires_at

## Task Management

### tasks
- id, business_id, title, description, priority, status, start_date, due_date, created_by, created_at, updated_at

### task_assignments
- id, task_id, user_id, assigned_by

### task_comments
- id, task_id, user_id, comment

### task_attachments
- id, task_id, storage_path

### task_checklists
- id, task_id, title, is_completed

### task_activity
- id, task_id, user_id, action, details, created_at

## Daily Finance

### financial_accounts
- id, business_id, name, account_type, currency, opening_balance, status

### financial_categories
- id, business_id, name, type

### financial_transactions
- id, business_id, account_id, category_id, type, amount, currency, description, vendor_id, reference, status, created_by, approved_by, posted_at, created_at

### account_transfers
- id, business_id, from_account_id, to_account_id, amount, reference, status, created_by

### transaction_reversals
- id, business_id, original_transaction_id, reversal_transaction_id, reason, reversed_by, created_at

### daily_closings
- id, business_id, account_id, closing_date, opening_balance, total_income, total_expenses, expected_balance, actual_balance, difference, closed_by, approved_by, status

### financial_attachments
- id, business_id, transaction_id, storage_path

### vendors
- id, business_id, name, contact, email

## Inventory

### products
- id, business_id, sku, name, category_id, unit, minimum_stock, status

### product_categories
- id, business_id, name

### warehouses
- id, business_id, name, location

### stock_balances
- id, business_id, product_id, warehouse_id, quantity

### stock_movements
- id, business_id, product_id, warehouse_id, movement_type, quantity, reference, created_by, created_at

### stock_audits
- id, business_id, warehouse_id, audit_date, status, conducted_by

### stock_audit_items
- id, audit_id, product_id, system_quantity, actual_quantity, difference, reason, verification_status

## Approval Engine

### approval_rules
- id, business_id, module, transaction_type, threshold_amount, approval_configuration, is_active

### approval_requests
- id, business_id, entity_type, entity_id, requested_by, status, created_at

### approval_steps
- id, approval_id, step_number, approver_role, approver_user_id, status

### approval_actions
- id, approval_id, action_by, action, comments, created_at

## Auditing and Fraud Detection

### audit_logs
- id, business_id, actor_id, action, entity_type, entity_id, before_data, after_data, request_id, created_at

### audit_checklists
- id, business_id, name, checklist_type, created_by

### audit_findings
- id, business_id, audit_id, description, severity, status, assigned_to

### fraud_alerts
- id, business_id, alert_type, severity, entity_id, description, status, created_at

### fraud_alert_events
- id, alert_id, action_by, action, notes, created_at

### user_sessions
- id, user_id, business_id, login_at, logout_at, device_metadata

## Notifications and SaaS

### notifications
- id, business_id, user_id, title, message, read_at, created_at

### notification_preferences
- id, user_id, notification_type, enabled

### subscription_plans
- id, name, price, billing_interval, limits, features, status

### subscriptions
- id, business_id, plan_id, status, start_date, current_period_end

### billing_events
- id, business_id, subscription_id, event_type, provider_reference, created_at

### platform_admins
- id, user_id, role, status

Add any supporting tables required for correct foreign keys, indexes, security, reporting and production workflows.

---

# 6. FINANCIAL BUSINESS RULES

Money must use NUMERIC(18,2), never floating-point data types.

All financial posting operations must use atomic database transactions.

### Income
- Create income records. Select category. Select receiving account. Enter amount. Add reference. Attach receipts. Submit for approval.

### Expenses
- Create expense records. Select category. Select payment account. Add vendor. Enter amount. Attach bills. Submit for approval.

### Transfers
- Transfer between cash and bank accounts.
- Update both account histories.
- Never classify transfers as income or expenses.

### Daily Closing

Formula: **Expected Closing = Opening Balance + Income - Expenses**

Transfers between accounts are excluded from business income and expenses.

Record: Opening balance, Income, Expenses, Expected balance, Actual balance, Difference, Closing employee, Approval status.

Never physically delete posted financial transactions.

Use reversal transactions for corrections.

Prevent duplicate posting and concurrent balance corruption.

---

# 7. INVENTORY BUSINESS RULES

Support: Product creation, SKU, Barcode field, Categories, Units, Warehouses, Opening stock, Stock receiving, Stock issuing, Stock transfers, Stock adjustments, Minimum stock alerts, Movement history.

### Inventory Auditing

Record: Product, Warehouse, System quantity, Actual quantity, Difference, Audit employee, Audit date, Reason, Verification status.

Never update stock balances directly without creating corresponding stock movement records.

Require approval before posting stock discrepancies and adjustments.

---

# 8. TASK MANAGEMENT BUSINESS RULES

Task statuses: Draft, Assigned, In Progress, In Review, Completed, Rejected, Cancelled.

Task fields: Title, Description, Assigned employees, Department, Priority, Start date, Due date, Checklist, Attachments, Comments.

Features: Task creation, Multiple assignments, Reassignment, Recurring tasks, Task dependencies, Kanban board, Calendar, Task history, Overdue notifications, Employee productivity, Manager verification.

---

# 9. APPROVAL ENGINE

Create a reusable approval engine for: Expenses, Income where required, Daily closing, Stock adjustments, Inventory discrepancies, Task completion, Other configurable business operations.

Example:
- Expense below ₹5,000: Manager approval.
- Expense above ₹5,000: Manager and Owner approval.

Support: Sequential approvals, Multiple approvers, Rejection, Request changes, Comments, Approval history, Configurable thresholds.

A requester must not approve their own transaction when separation of duties applies.

Approved records cannot be silently modified.

Material changes require a new approval.

Posting and approval state transitions must be handled safely on the server.

---

# 10. AUDITING AND CONTROLLING

## Financial Auditing
- Review transactions. Verify receipts. Find duplicate transactions. Review reversals. Identify missing documentation. Review daily closing differences. Create audit findings.

## Employee Activity Monitoring
Display: Tasks created, Tasks completed, Tasks overdue, Financial records submitted, Approvals processed, Inventory operations, Login activity, Important modifications.

Monitor only business-relevant application activity.

Do not implement hidden keystroke monitoring or private communication surveillance.

## Inventory Auditing
- Physical stock counts. Stock discrepancies. Stock adjustments. Unusual stock movements. Audit reports.

## Audit Logs
Record: User, Business, Action, Entity, Record ID, Before data, After data, Timestamp, Request correlation ID.

Audit logs must be append-only and inaccessible for editing or deletion by ordinary users.

## Fraud and Unusual Activity Detection

Start with configurable rule-based detection.

Rules: Duplicate expenses, Unusual transaction frequency, Multiple expenses just below approval thresholds, Transactions outside configured operating hours, Unusual inventory adjustments, Repeated failed approval attempts, Unauthorized modifications, Repeated cash discrepancies.

Severity: Low, Medium, High, Critical.

Alert status: New, Under Investigation, Confirmed Issue, False Positive, Resolved.

Do not automatically accuse employees of fraud.

---

# 11. USER ROLES

## Super Admin
- Manage platform. Manage businesses. Manage subscription plans. Manage platform users. Monitor system operations.

## Business Owner
- Complete access to their own business. Manage employees. Manage finances. Manage inventory. Configure approvals. Review audits.

## Manager
- Manage assigned departments. Assign and review tasks. Approve permitted transactions. Review team performance.

## Employee
- View assigned tasks. Submit expenses. Perform permitted inventory operations. View permitted information.

## Auditor
- Review financial transactions. Review inventory. Access permitted audit logs. Create findings. Verify records.

Implement configurable permissions and enforce them on the server and database.

---

# 12. DEVELOPMENT PHASES

Implement the project sequentially. Do not attempt to build the entire application in one step.

- **PHASE 0 — Master Instructions.** Create CLAUDE.md containing: project architecture, technology stack, coding standards, security requirements, UI design standards, testing requirements, development workflow.
- **PHASE 1 — Project Foundation.** Initialize Next.js and TypeScript. Configure Tailwind, shadcn/ui, Lucide, Supabase libraries, form validation, reusable components. Build application layout, sidebar, topbar, business switcher, user menu, notifications, responsive navigation, shared UI components. Do not build business modules yet.
- **PHASE 2 — Authentication and Multi-tenancy.** Registration, login, logout, password reset, user profiles, business registration, business creation, business switching, employee invitations, memberships, roles, permissions, RLS. Test cross-business isolation before continuing.
- **PHASE 3 — Main Dashboard.** Business overview, today's tasks, pending tasks, overdue tasks, today's income, today's expenses, cash and bank balances, monthly finance charts, task performance, inventory alerts, pending approvals, recent activity, audit alerts. Use actual Supabase data.
- **PHASE 4 — Task Management.** Task CRUD, multiple assignments, priorities, deadlines, checklists, comments, attachments, Kanban, calendar, recurring tasks, review workflow, reports, activity history.
- **PHASE 5 — Daily Finance.** Financial accounts, income, expenses, categories, vendors, cash management, bank accounts, transfers, daily closing, expense attachments, financial reports, account balances, transaction reversals. Implement database-level financial consistency and approval requirements.
- **PHASE 6 — Inventory Management.** Products, categories, SKUs, warehouses, stock receiving, stock issuing, stock transfers, stock adjustments, movement history, low-stock alerts, physical stock audits. Use transactional stock updates.
- **PHASE 7 — Approval Engine.** Approval rules, approval requests, approval steps, sequential approvals, rejections, request changes, comments, approval history, notifications, separation of duties.
- **PHASE 8 — Auditing and Fraud Detection.** Audit dashboard, financial auditing, employee activity, inventory auditing, append-only audit logs, audit checklists, audit findings, rule-based fraud alerts, alert investigation, audit reports.
- **PHASE 9 — Super Admin and SaaS.** Platform dashboard, business management, subscription plans, subscription management, billing records, payment integration, feature limits, platform monitoring, support management. Keep platform administration separate from tenant administration.
- **PHASE 10 — Testing and Deployment.** Test authentication, tenant isolation, permissions, financial calculations, concurrent transactions, reversals, inventory movements, approval workflows, audit immutability, fraud rules, storage access, subscription workflows. Deploy using Vercel and Supabase. Configure environment variables, production database, storage policies, domain, HTTPS, email delivery, backups, monitoring. Do not claim production readiness until all critical tests pass.

---

# 13. DEVELOPMENT RULES FOR CLAUDE CODE

1. Inspect the existing project before changing files.
2. Never overwrite working functionality without understanding it.
3. Implement one phase at a time.
4. Create reusable components.
5. Keep business modules independent.
6. Use actual database functionality.
7. Avoid unnecessary mock data.
8. Validate every form.
9. Handle loading, error and empty states.
10. Write database migrations.
11. Apply RLS to tenant-owned tables.
12. Verify server-side permissions.
13. Test financial and inventory calculations.
14. Keep audit records immutable.
15. Never expose Supabase service-role keys in frontend code.
16. Use Git commits after each completed phase.
17. Run TypeScript, lint and tests after implementation.
18. Update README and technical documentation.
19. Report incomplete functionality honestly.
20. Do not start the next phase until the current phase passes its acceptance tests.

---

# 14. FINAL PRODUCT VISION

A business owner should be able to: see what is happening in the business; assign and monitor employee tasks; monitor daily income and expenses; track cash and bank balances; manage inventory; review and approve transactions; audit employee activities; detect unusual financial and stock movements; review business performance; control operations from one dashboard.

The platform must support multiple independent businesses, multiple employees, configurable permissions, business-specific settings and future modules.

Keep the architecture extensible for future additions: CRM, HR Management, Payroll, Procurement, Full Accounting, Project Management, Customer Management, AI Business Analytics.

Build a secure, maintainable and commercially viable SaaS product rather than a collection of disconnected dashboard screens.
