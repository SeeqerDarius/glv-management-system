# GLV Management System Operator Handoff

## Product components and inventory assembly

- Select Components on a product to open a floating dialog. The list stays in place. Close the dialog with the close button, Escape or by selecting the backdrop. Count and reason fields adapt to the available space.

- Inventory > Products & components opens each combo in a floating dialog showing its required items, showing quantity per combo and the physical count for each item. Search also matches component names. Individual items shows each linked stock source once.
- Use Save count with a reason to reconcile a linked item. For an unlinked item, Link and count creates component inventory using the saved item name and cost with the entered opening count. If a matching stock source already exists, it links without changing that source's count. If several match, choose the correct source in the product editor.
- For Anwa Moo (6), select Components to count cylinder, rice 5 kg, sardine, 1l oil and 2 burner stove. Each is required once per combo. Enter actual shelf counts; existing finished stock is kept separately. Assembly remains an explicit action in inventory details.

- In Inventory > Component inventory, add individual items with their unit cost and opening stock. Receive stock or record a counted quantity with a reason. The recent movement list records these changes.
- In Products > Create/Edit, add each item and its quantity per finished product. Link it to component inventory or an existing stocked product to enable assembly. The sum of quantity times unit cost sets the product cost price. Transport remains separate and layaway pricing still uses daily amount times duration. Products without items can retain a manually entered cost.
- In Inventory, open a finished product to see its components and how many additional units can be assembled. Record assembly to deduct components and add finished stock in one transaction. Unlinked items prevent assembly. Existing finished stock and customer account prices stay unchanged.
- Component costs are saved on the product as entered. Updating a product does not consume stock. Assembly uses the physical stock of linked products, without expanding their own components. Check customer commitments before using finished products as components. Receiving finished stock directly remains available for products bought already assembled.
- Apply migration `20261224120000_add_product_components` with `npm run db:deploy` before releasing the application. It adds tables and indexes and removes no existing data.

## Manual SMS broadcast confirmation

- Review broadcast locks the message while keeping it in the submitted form.
  Choose Edit message to change the text before queuing or scheduling.
- If an earlier attempt showed “Write a message before sending,” review the
  Delivery queue before trying again. The validation error queues nothing.

## SMS provider rejection diagnostics

- Notifications > SMS History and Delivery queue show the HTTP status and a
  recognized rejection category when mNotify supplies one. Raw provider responses
  are never saved because they may contain credentials or customer data.
- An unrecognized response still shows the HTTP status. Check BMS or contact
  mNotify support for the exact reason. Existing failed entries do not change.
- Check provider records before retrying unknown outcomes. Provider acceptance
  does not confirm handset delivery.

## Staff activity audit log

- Open a staff profile and scroll below Salary Payment History to see recorded actions by that staff member's linked
  login. The log is paginated and shows the action, time, record type and
  reference. It requires both View Staff and View Audit Logs permissions.
- Actions that were never audited, including ordinary page views, do not appear.
  Staff without a linked login have no activity to display.
- Migration `20261217130000_index_staff_audit_activity` indexes the audit
  log by user and time for profile lookups.

## Product account numbers

- Each product has a permanent code. Enter an optional code when creating a
  product, or let GLV generate one from its name. Generated duplicates receive
  a numeric suffix. The product detail page displays the code.
- Each product account receives a number such as `GLV/ACC/MAT8/26/000001`.
  The year comes from its creation date and the serial is allocated by a
  database sequence. Existing accounts receive numbers in creation order.
- Accounts shows and searches the number. GLV AI can answer lifetime paid
  questions using it within the signed-in user's access scope.
- Correcting the product changes the product part of the account number.
  The previous number remains searchable as an alias for that account.
- Apply migration `20261217120000_add_product_account_numbers` with
  `npm run db:deploy` before releasing the application. It backfills codes and
  numbers without removing existing records. Back up the database first.

## Dashboard figure reference

- `docs/GLV_Dashboard_and_Business_Overview_Guide.pdf` explains every administrator
  dashboard figure, the staff dashboard figures, and every Business Overview figure
  on Reports. It states the record scope, calculation, reporting period, and practical
  interpretation, including the difference between operational estimates and formal
  accounting profit.
- Regenerate the guide with `docs/build_dashboard_figures_guide.py` whenever a card,
  formula, lifecycle inclusion rule, salary period, or weekly deposit calculation changes.

This file is for AI coding agents and human operators who need to continue work
without rediscovering the system from scratch.

## Project Identity

- App: GLV Management System for God's Love Ventures.
- Purpose: Manage layaway/installment customers, product accounts, payments,
  staff, procurement signals, credits/refunds, reports, settings, and audit logs.
- Stack: Next.js App Router on Next 16, React 19, Auth.js v5 credentials auth,
  Prisma, Supabase Postgres, Tailwind CSS, lucide-react.
- Workspace: `C:\Users\andre\glv-management-system`.
- Main branch: `main`.

## Durable Agent Rules

- Read `AGENTS.md` before code edits. `CLAUDE.md` points to `AGENTS.md`.
- This is Next 16; read the relevant guide in `node_modules/next/dist/docs/`
  before changing pages, route handlers, layouts, data fetching, or auth.
- Keep changes additive and targeted. The owner does not want restarts,
  redesigns, or architecture rewrites unless explicitly requested.
- Preserve staff/admin role boundaries. Do not only hide restricted data in the
  UI; gate or shape it server-side too.
- For GLV UI responsiveness, prefer horizontal scroll wrappers around dense
  operational tables using `overflow-x-auto` plus stable `min-w-[...]` values.
  Keep the outer wrapper `overflow-hidden` so the inner `.overflow-x-auto` stays
  the single horizontal scroller. Nesting two scrollers stacks two scrollbars on
  one table, which is what the old `:has(table)` override did.
- Tabbed pages use the shared `components/ui/tabs-nav.tsx`. Do not hand-roll a
  tab row: Settings and Products each had their own filled-pill version and they
  did not match. The control is underline-style on purpose, so it does not
  compete with the page's primary buttons.
- `overscroll-behavior` on an in-page scroller must name the axis that scroller
  actually scrolls (`overscroll-behavior-x` for a table wrapper,
  `overscroll-behavior-y` for a dialog or list). The bare shorthand sets both
  axes, and on a horizontal-only scroller that blocks the page from scrolling
  whenever the pointer is over it, because the element has no vertical scroll
  range to consume the wheel. That shipped once and made the app feel like it
  only scrolled from the scrollbar. Do not reintroduce the shorthand here.
- Keep the app-shell page wrapper and report sections `w-full min-w-0` so mobile
  content fills its viewport and wide children cannot force their parent
  narrower or create page-level horizontal overflow. Filter forms should use
  responsive grid columns and `w-full min-w-0` controls, with the submit button
  inside the grid at every breakpoint.
- Scrollbars are styled once, globally, in `app/globals.css`. There is no
  per-component scrollbar CSS and no JavaScript involved. An earlier build
  cloned a second scrollbar above every table from the app shell, driven by a
  `MutationObserver` on `document.body`; that is removed and should not come
  back. A tab strip hides its own bar via `.glv-tabs`.
- Popup dialogs must render through a body-level portal, not inside page or
  table containers. `.glv-main-content > div` uses a transform animation,
  which makes nested `position: fixed` dialogs anchor to the page section and
  appear outside the visible screen. Keep dialog panels within `100dvh` and
  allow the panel itself to scroll when its content is taller than the screen.
  When a popup opens, move focus into it with `preventScroll` so mobile browsers
  do not leave focus on an underlying select and shift the viewport.

## Verification Gates

Run these before claiming a production-ready change:

```powershell
npm run lint
npx tsc --noEmit
npm run build
```

`npm run build` runs `prisma migrate deploy && prisma generate && next build`.
On Windows, Prisma can hit an `EPERM` rename lock on
`query_engine-windows.dll.node` if local GLV dev/build workers are holding the
engine. Stop only GLV-related Node/Next processes, then rerun the gate. Do not
kill unrelated Node processes.

If `next build` fails on stale `.next/dev/types/validator.ts`, remove only the
generated `.next/dev` folder inside this project and rerun the build.

## Authentication Guardrails

### Role and module permissions

- `SUPER_ADMIN` has full access. `ADMIN` and `STAFF` receive only the explicit
  `UserPermission` grants on their user record. `hasPermission()` bypasses the
  grant list only for `SUPER_ADMIN`.
- The Staff edit permissions apply to both Admin and Staff login accounts. A
  checked permission allows that module; an unchecked permission must deny its
  sidebar link, direct route, API/export endpoint, and server action.
- `VIEW_REPORTS` is read-only. Salary/deposit entry, deletion and undo controls
  in Reports are Super Admin only. `VIEW_AUDIT_LOGS` is required to open audit
  logs. Business Management and SMS History are Super Admin only because they
  do not have separate module grants.
- GLV AI Support uses the same permission boundary for its data tools. Admin
  users without a relevant grant receive only staff-assigned customer data;
  broad collection and ranking data requires `VIEW_REPORTS` or
  `MANAGE_PAYMENTS` as appropriate.
- Keep the route checks in `lib/auth.config.ts`, page-level data checks, and
  server-action permission checks aligned. Hiding a link is never authorization.
- The Auth.js session refreshes role and permissions from the database. After a
  grant changes, a fresh request should use the current database permissions.

The first-login/password-reset loop was previously fixed. Do not regress it.

- `app/api/change-password/route.ts` must update `mustChangePassword` to `false`.
- It must return a `NextResponse.redirect(...)` with
  `clearAuthCookiesOnResponse(request, response)` attached.
- `lib/auth.config.ts` intentionally lets `/login` render when the only issue is
  a stale `mustChangePassword` token, so users are not trapped back at
  `/change-password`.
- Debug the route, outgoing cookies, and `authorized()` callback together.
- Security > Session Timeout now uses `0` to disable idle-session expiration;
  this is the default for existing and new GLV settings. Positive values remain
  available if the operator later wants an inactivity cutoff. A successful
  sign-in clears any expired-token marker and starts a fresh timeout clock. If
  a protected route has no valid session, AppShell shows a sign-in prompt and
  does not render the protected page underneath it.

## Current System Shape

- `/dashboard`: role-shaped dashboard; admins see business metrics, staff see
  assigned operational metrics. Main KPI cards use four columns from the `lg`
  breakpoint so the compact four-card desktop layout remains available at
  moderate browser zoom levels.
- `/reports`: admin-only financial and salary reporting. Summary metric groups
  also use four columns from the `lg` breakpoint to preserve the compact card
  layout at moderate browser zoom levels.
- `/customers`: customer list, filters, staff assignment, customer detail.
- `/accounts`: customer product accounts, lifecycle status, delivery status,
  payment entry points, product/price correction for admins. Admins can also
  deliver to a trusted customer before the plan is paid off. See "Delivery with
  an outstanding balance" below. The **Awaiting delivery** and **Delivered on
  credit** filters are the delivery and credit work queues; see "Delivery Queue
  and the Archive".
- `/payments`: payment recording and grouped searchable payment history.
- `/products`: product catalog plus procurement tab. Procurement items appear
  when product accounts cross the configured payment threshold, are not
  delivered yet, and inventory does not already hold the units. See
  "Inventory and procurement" below.
- `/inventory`: stock on hand per product and the movement ledger behind it.
  Receiving stock here is what takes a product off the procurement list.
  Requires `MANAGE_PRODUCTS`.
- `/staff`: staff records, detail view, applications, salary support, and
  password reset flow. Per-staff stock allocation is retired; see "Retired Staff
  Inventory Details".
- `/credits`: overpayment credits and refunds.
- `/reports`: admin financial intelligence and salary tracking.
- Customer Directory exports: PDF and Excel exports reapply the active search,
  staff and sort filters to the entire matching result set rather than only the
  current page. Admins can export all customers or one staff member; staff
  exports remain scoped to their own customers unless granted
  `MANAGE_CUSTOMERS`.
- `/reports` includes Monthly Staff Performance. Deposits are summed by
  `StaffDeposit.depositDate`; the monthly expected target sums daily amounts for
  every assigned account with a positive balance, except CANCELLED and CLOSED,
  from the plan start date through each eligible day in the selected month.
  Expected end date and lifecycle labels do not stop the target while money is
  still owed. The current month runs through today; future selected months show
  the full month's target. Attainment is deposits divided by expected
  collections. Monthly ranking is based on each staff member's current count of
  ACTIVE accounts, matching the Active column in Staff Performance; all listed
  staff are included, zero counts rank too, and ties share rank. Deposits,
  target, attainment, and new active accounts remain separate report measures.
  PDF/Excel exports show the same data. Historical status has no effective-date
  history, so past targets and active-account counts are reconstructed from
  current account status and should be treated as current-state estimates.
- `/activity`: collection/activity charts. Administrators see weekly daily
  collection trends split into one curved line per staff member, with a keyed
  legend; staff users see only their own payment-count trend.
- `/audit-logs`: read-only audit history.
- `/settings`: Super Admin control panel, organised as tabs driven by `?tab=`:
  Company, Business Rules, Payroll, Security, Appearance,
  Product Categories, and Data & System. Each tab saves on its own and writes
  only its own columns. Important: many fields are stored but not fully wired
  downstream yet. Always distinguish "saved" from "effective".
- `/settings/legal`: Super Admin legal-template editor and customer selector for
  generating addressed Terms and Conditions.
- AI Support: floating chat bubble for signed-in staff and administrators.
  Staff lookups are constrained server-side to their own staff profile and
  assigned customers; ADMIN and SUPER_ADMIN can ask for business-wide figures.
  It can answer GLV workflow questions and use read-only tools for customer
  account balances/recent payments, new customer counts, combined business
  snapshots, collection and deposit summaries, monthly staff performance, and
  portfolio totals. Business snapshots distinguish recorded customer payments
  from staff deposits and pair period results with current account status.
  New-customer
  counts use the customer record creation date for the requested period; staff
  see only currently assigned customers. Answers show in-app source links and
  when live data was checked. Assistant replies render common Markdown so
  emphasis, lists, and approved internal links display as formatting instead
  of raw Markdown markers.
  Conversations are private per user and expire after 90 days without
  activity. See "AI Support Configuration" for data handling and setup.
- The floating calculator widget has been removed. `components/calculator-widget.tsx`
  is deleted and the app shell no longer renders it. AI Support is now the only
  floating bubble.

## Recent Endpoint And UI Work

- Geist Sans and Geist Mono are stored in `app/fonts/` and loaded with
  `next/font/local`. Production builds no longer fetch fonts from Google Fonts;
  keep `app/fonts/OFL.txt` with the font assets when updating them.

- Customer Directory has PDF and Excel exports. They include every record
  matching the current search/staff/sort filters, across every page, with staff
  ownership, account counts, active account counts, balances and product names.
- Customer profiles store a primary phone and an optional alternative phone.
  Only the primary phone is used for customer SMS and the custom SMS form. The
  alternative is for reference, searchable in the directory, and included in
  customer PDF/Excel exports. Migration `20261203120000_add_customer_alternative_phone`
  adds the nullable `Customer.alternativePhone` column without changing existing
  phone values or SMS recipients.
- Customer creation warns on possible matches by primary phone or matching/partial
  name. A matching normalized primary phone plus exact name is treated as an exact
  duplicate and blocked even if the form is resubmitted with the override flag;
  the user is told to contact an administrator. A possible match on only one field
  still offers Add Anyway. The check does not merge records.
- Reports has a selectable monthly staff performance report and PDF/Excel
  exports. It compares recorded monthly deposits with expected daily collections
  for every assigned unpaid account except Cancelled and Closed over eligible
  dates. Ranking uses each staff member's current active account count, matching
  the Active column in Staff Performance. Ties share rank. Deposits, target
  attainment, and new active account plans remain visible as separate measures.
  New active accounts are plans opened in the selected month that remain ACTIVE
  with a positive balance. Because account status is not versioned, historical
  plan eligibility and active counts are reconstructed from current state; the
  report labels this limitation.

- `app/api/notifications/route.ts` exposes protected computed attention counts.
  It groups module badges for account/customer follow-up, today's customer,
  account, and payment activity, procurement readiness, product image hygiene,
  open credits/refunds, staff applications, profile approvals, inactive staff
  assignment risk, salary balances, and database-backup review.
- Sidebar badges are locally dismissed when opened and the destination page
  shows an "Attention needed here" callout for the opened notification.
- Wide list/detail tables were hardened for mobile with scroll wrappers in:
  Accounts, Customers, Customer detail, Account detail, Staff detail,
  Staff Applications, Audit Logs, Reports salary tracking.
- `app/api/support/assistant/route.ts` calls OpenAI server-side only when
  `OPENAI_API_KEY` is configured.
- `components/ai-support-chat.tsx` renders the floating support chat UI and
  loads the signed-in user's persisted conversation history.
- `lib/ai-support-data.ts` contains the allowlist of server-side read-only GLV
  data lookups. It omits customer phones, emails, addresses, and national IDs
  from model context.
- Every form submit control across the app now shows a pending/loading state
  and disables itself while its server action is in flight, closing the gap
  where a slow request let staff click Save/Record/Approve/Reject/Delete
  repeatedly and create duplicate records. `components/ui/submit-button.tsx`
  wraps the shadcn `Button`; `components/ui/plain-submit-button.tsx` covers
  bespoke `<button>` markup (icon-only actions, inline table buttons). Both
  read `useFormStatus`, so they work inside Server Component forms without
  those pages needing `useActionState`. Client components that already
  manage their own submission (`useActionState`/local `pending` state, e.g.
  payment, customer, account, product, staff forms) were left as-is. Native
  GET filter/sort forms (Accounts, Customers, Payments, Products, Staff,
  Credits, Audit Logs) were intentionally left alone: they do not call a
  server action, so `useFormStatus` cannot see them, and the route's
  `loading.tsx` already covers the navigation.
- The dashboard (`app/dashboard/page.tsx`) replaced its wall of plain numbers
  with compact KPI cards before its charts. The admin view now has a "Trends"
  section (`components/dashboard-analytics.tsx`
  `AdminDashboardCharts`) with curved weekly collections and staff deposit
  lines plus a keyed account-status donut. It includes an Amount Deposited
  This Week card; staff see their own deposit total and scoped
  collections-versus-deposits chart. Deposits use `StaffDeposit.depositDate` and
  are not new revenue. Reports compares the same separate weekly series;
  Activity uses curved daily trends, keyed donuts, and dot plots; Business
  Management adds a six-month cash movement trend and current-month expense
  category donut. Admin KPI cards show the current figures without radial
  meters; use the trend charts for period comparisons. Staff KPI cards retain
  their own scoped week-over-week indicators. The existing
  hand-rolled dependency-free SVG chart system from the Reports page
  (`components/reports/analytics-charts.tsx`) was extracted into
  `components/reports/chart-primitives.tsx` (`ChartCard`, curved trend and
  comparison charts, `DonutChart`, `DotPlotChart`, `Tooltip`, and `TrendBadge`)
  so Reports
  and Dashboard share one implementation instead of duplicating ~300 lines
  of SVG. `TrendBadge` shows a green up-arrow / red down-arrow / grey dash
  comparing this week to last week; per the dataviz skill's contrast rule it
  colors only the icon and keeps the label text in the neutral
  `--chart-ink-secondary` token, since `--chart-good` green fails 4.5:1 text
  contrast on white at small sizes (icon-only color use only needs 3:1,
  which it passes).
  `lib/reports.ts` gained `getAdminDashboardTrend`/`getStaffDashboardTrend`
  and `getWeeklyCollectionTrend` gained an optional `staffId` filter. Deltas
  are only computed for flow metrics that are safely reconstructible from
  immutable `createdAt`/`paymentDate` history (new customers/staff/accounts
  this week vs last week, collected this week/today vs the prior period).
  Status-based snapshot figures (Active/Overdue/Completed accounts, cash
  position) intentionally show no arrow: the `status` column has no history
  table, so there is no honest way to reconstruct "as it was last week" for
  those — showing a fabricated delta there would be worse than showing none.
  The Business Dashboard screenshot in the training manual
  (`documentation/screenshots/01-dashboard.png`) was not recaptured (no
  database access in this sandbox to render the live page); the manual's
  description text was updated to match the new page, but the embedded image
  is now stale until someone regenerates it from a real environment.
- The dashboard KPI cards that have a real previous-period value
  (Total Customers, Total Staff, Amount Deposited This Week, New Accounts
  This Week and Collected This Week for admins; My Customers, Collected
  Today, Collected This Week and My Deposits This Week for staff) render as
  an animated analog meter
  (`components/reports/meter-gauge.tsx` `AnimatedMeter`, composed into
  `components/dashboard-analytics.tsx` `GaugeMetricCard`) instead of a
  static number. Per the dataviz skill's form table ("a single ratio
  against a limit -> Meter, same-ramp track"), each is a semicircular
  progress arc in one hue. On page load the arc animates from last week's
  position to this week's (a `requestAnimationFrame`-delayed CSS
  transition on `stroke-dashoffset`, double-buffered so the browser paints
  the starting position before the transition fires; skipped when
  `prefers-reduced-motion` is set), and a static tick mark stays on the
  track at the previous position so both ends of the movement are still
  visible after it settles — growth visibly advances the arc, decline
  visibly pulls it back. The numeric value is always shown beneath the arc
  (never color/position alone). For Total Customers/Total Staff/My
  Customers, whose headline number is a cumulative total rather than a
  weekly count, the previous-week total is reconstructed as
  `current total - this week's new count` — valid because those records
  are effectively immutable (not backdated or bulk-deleted), the same
  integrity standard already used for the `TrendBadge` deltas. Metrics
  without an honest previous value (Active/Overdue Accounts, cash
  position, etc.) were intentionally left as plain `MetricCard`s.
- New accounts automatically create addressed Terms and Conditions. Terms are
  manually regenerated from Settings, not from ordinary account pages.
- Cancellation calculations appear only for CLOSED/CANCELLED accounts.
  Reactivation calculations appear only after the lifecycle eligibility check.
- The reports page (`/reports`) is organised into anchored sections — Overview,
  Analytics, Staff Performance, Deposits, Salaries, Products — reachable from the
  section menu under the page title. Overview groups its figures under
  Collections and Banking, Receivables and Exposure, Payroll, and Profitability
  instead of one flat grid, and tones each figure (green favourable, red adverse,
  amber worth watching). Shared presentation lives in
  `components/reports/report-layout.tsx`; the wide ledger tables pin the staff or
  product column while the money columns scroll sideways. Adding a figure means
  adding it to the group it belongs to, not to the end of a list.
- Customer communications queue exactly one enabled channel. Legal/document
  messages prefer email, then WhatsApp, then SMS. Payment receipts prefer
  WhatsApp, then SMS, then email. If no email or phone exists, no outbound
  message is queued; staff show the receipt/tracking record and explain terms
  verbally.
- Every account detail page has an authenticated **Download statement PDF** action.
  It renders the current account snapshot and ledger for users already allowed to
  view that account; staff downloads stay scoped to their assigned customers.
  Administrators may explicitly choose **Send statement by SMS**. The review
  dialog previews the recipient and account totals and offers two choices: a full
  statement PDF link with payment history, or a balance-summary SMS with paid-so-far
  and remaining-balance amounts only, with no PDF link or payment history. Only
  **Confirm and send** queues a message and writes an audit entry. Full statements
  are snapshotted in `CustomerDocument` and linked by a private downloadable PDF
  token. The action verifies the account still matches the preview; if it changed,
  it stops and requires a refreshed review. Viewing or downloading never sends a
  message. Sending requires SMS enabled, a configured BMS provider, and a valid
  primary phone. The snapshot
  survives account deletion because it is not linked by account FK, but customer
  deletion still removes it. Provider acceptance is not handset delivery; check
  Notifications > SMS History and BMS campaign history. Super administrators can edit the full statement and balance-summary SMS wording in Notifications > Message templates. The statement template supports `customerName`, `productName`, `balance`, and `statementUrl`; the balance summary supports `customerName`, `productName`, `paidAmount`, and `balance`, without a document link or payment history. Changes apply only to messages queued after saving.

- Notifications in the sidebar is organized into Channels, Broadcast, Message
  templates, Automatic rules, Delivery queue and SMS History tabs. Templates are
  grouped into customer, staff, and business/payroll audiences. The delivery queue
  can be filtered by exact notification type; it shows the latest 100 messages.
  Filtering does not alter queued messages or retry rules.

## AI Support Configuration

AI Support runs on Groq. Set these environment variables server-side (Vercel
project settings for production, `.env.local` for local development):

```env
GROQ_API_KEY=...
GROQ_MODEL=openai/gpt-oss-120b
```

`GROQ_MODEL` is optional. When unset, `lib/ai-support.ts` uses the supported
`openai/gpt-oss-120b` and `openai/gpt-oss-20b` candidates. These models support
the assistant's read-only tool calls. Groq retires hosted models on notice, so
the route tries the configured model first and falls through the remaining
production candidates when a model is unknown or decommissioned. If every
candidate is rejected, check the Groq model permissions and set `GROQ_MODEL` to
a current model available to the API key.

Production currently sets `GROQ_MODEL=openai/gpt-oss-120b` in Vercel. The
`llama-3.3-70b-versatile` and `llama-3.1-8b-instant` models may require
enterprise access and are not the default fallback for this deployment.

Never expose `GROQ_API_KEY` to client components and never commit it. The key
is read only inside the server route.

The system prompt in `lib/ai-support.ts` carries GLV's real operating
knowledge: modules and their page paths, role boundaries, the payment edit
window, the procurement threshold, the procurement confirmation step, the
deliver-with-balance rule, and the SMS rules. Keep it aligned with `lib/`
whenever a workflow changes, or the assistant will confidently describe
behaviour the system no longer has.

The in-app assistant is scoped to GLV workflows and appears as a floating chat
bubble on protected pages for signed-in staff and administrators. It helps with
navigation, permissions, payments, accounts, products, procurement, staff
workflows, reports, settings, and troubleshooting. Its approved live lookups
cover customer accounts and recent payments, customer records created during
supported periods, combined business snapshots, recorded customer collections,
staff deposits, monthly staff performance, and account portfolio totals.
AI Support can identify a single product account from its GLV account number or internal account ID. It returns the customer, product, status, paid amount, balance and delivery status with a link, subject to the signed-in user's customer access. An unknown or inaccessible ID returns a clear message. An internal staff ID identifies the staff profile when the user has View Staff permission. The answer links to that profile.

AI Support can explain a copied audit entry or search audit events by date, action or internal record ID. It resolves permitted customer and staff names and describes recorded changes. View Audit Logs is required. Linked SMS status is available to Super Admins only. ACCEPTED confirms provider acceptance, not handset delivery. For an ambiguous result, narrow the date, time or record ID. Follow-up questions such as "and this [ID]?" can identify an accessible customer, staff profile or product account.

For an unqualified lifetime paid-total question containing one GLV customer ID,
the server directly sums the paid figures across all that customer's product
accounts, including archived accounts, and links the customer profile. The
lookup uses the same customer access scope as other support queries. Period
questions continue through the normal assistant lookup flow.
The support route normalizes the owner role using the same rule as sign-in.
This lets the owner access business-wide lookups while preserving the explicit
permissions required for other Admin and Staff users.
New-customer counts use the
customer record creation date, not the number of new product accounts. STAFF
lookups are restricted to
the signed-in user's linked staff profile and assigned customers. Other users receive business-wide customer data only with the relevant permissions.
SUPER_ADMIN has business-wide access. The system executes only seven named
read-only tools; model-generated tool names or arguments outside the allowlist
are rejected. The assistant cannot edit records, record payments, send SMS, or
otherwise take business actions.

Live customer lookups send the customer's GLV ID and name, account product and
status, target/paid/balance figures, start date, and recent payment amount/date/
receipt number to Groq for answer generation. Customer phone numbers, email,
address, photo, and national ID are excluded. Other live questions send only
the returned totals and staff breakdown required for the question. Questions
and approved query results are processed by Groq when `GROQ_API_KEY` is set;
keep the key server-side and use the configured provider account's applicable
data controls. Answers based on live data include relevant in-app source links
and an as-of timestamp. Recorded customer payments and staff deposits are
distinct measures and must never be conflated.

Each user's conversation is stored privately under their user ID. The support
route deletes expired conversations when it is opened or used; every successful
turn resets expiry to 90 days after activity. Do not reuse another user's
conversation ID or expose one user's chat history to another user. Migration
`20261211100000_ai_support_conversations` adds conversation/message tables with
cascading deletion. Apply it with `npm run db:deploy` using
`DATABASE_URL_UNPOOLED` before deploying the dependent application build. A
daily `CRON_SECRET`-protected Vercel job at 03:00 UTC also removes expired
conversations; the job is defined in `vercel.json` and
`/api/cron/ai-support-retention`.

## Current Caveats

- Live AI answers require `GROQ_API_KEY`. The assistant fails clearly when the
  key is absent or the provider is unavailable; it must not invent live values.
- Expired conversation rows are removed on assistant use and by the daily
  retention cron. Confirm the Vercel cron schedule and `CRON_SECRET` after
deployment.
- `api.groq.com` is not reachable from every sandboxed agent session, so the Groq
  integration may not be live-testable during development. Verify it in a deployed
  environment with `GROQ_API_KEY` set.
- Browser-based visual checks may fail in some Codex Windows sessions because
  the in-app browser connector can fail before opening. If that happens, state
  the limitation and rely on code audit plus lint/type/build gates.
- `documentation/build_glv_system_manual.py` and `docs/build_system_documentation.py`
  are kept current and both DOCX deliverables were regenerated for the
  inventory module, procurement, deliver-with-balance, SMS rule, Groq and
  settings changes. The training manual gained two feature pages, Inventory and
  Inventory Movements, with fresh screenshots; the procurement pages were
  re-shot to show the new In stock / To buy columns.
- PDF regeneration: the earlier "`soffice` cannot load even a one-line file"
  failure was a missing component, not a broken install. Sandboxes ship
  `libreoffice-core` without Writer, so every document fails with
  `Error: source file could not be loaded`. Install it with
  `apt-get install -y --no-install-recommends libreoffice-writer`, then run
  `soffice --headless --convert-to pdf --outdir <dir> <file>.docx`. All three
  PDFs (`docs/GLV_System_Documentation.pdf`,
  `docs/GLV_Dashboard_and_Business_Overview_Guide.pdf`,
  `documentation/GLV_Management_System_Training_and_Feature_Guide.pdf`) were
  regenerated this way on 2026-10-01 and match their DOCX sources. The sandbox
  has no Aptos font, so those PDFs render in a fallback sans-serif; exporting
  from Word on a machine with Aptos restores the intended typeface.
  Regenerating the training-manual DOCX also needs
  `pip install --target documentation/.docx_deps python-docx Pillow`, because
  `documentation/.docx_deps/` is gitignored; the dashboard figures guide needs
  the same packages (`PYTHONPATH=documentation/.docx_deps`).
- Prisma `package.json#prisma` config emits a deprecation warning during build.
  It is not currently blocking.

## Database Client Construction

- `lib/prisma.ts` exports a lazy proxy. The `PrismaClient` and the
  `DATABASE_URL` check are deferred to the first real property access instead of
  running at import time.
- This exists because `app/layout.tsx` imports the client, so `next build`
  evaluated the module while collecting page data for `/_not-found` and failed
  with `DATABASE_URL is not configured.` That broke **every** Vercel preview
  deployment, where the variable is not set, while production builds passed.
  Builds no longer need database credentials; a request still fails loudly if
  the environment is genuinely misconfigured.
- Only `get` and `has` are trapped. Prisma's delegates rely on dynamic property
  descriptors, so forwarding `ownKeys`/`getOwnPropertyDescriptor` through a
  proxy over an empty target risks violating the proxy invariants. Nothing in
  this codebase enumerates or spreads the client; if that changes, extend the
  proxy deliberately rather than by reflex.
- Functions are bound to the real client, so `$transaction`, `$connect` and the
  other `$`-methods keep the correct `this`.
- A preview deployment still needs `DATABASE_URL` set for the Preview
  environment to be *usable*; the lazy client only stops the build from
  failing. Point Preview at a branch or staging database, never production.

## Migration Status

The following migrations are applied to production:

|| Migration | Status | Effect |
|| --- | --- | --- |
|| `20261022100000_add_receipt_counter` | Applied 2026-10-22 | `ReceiptCounter` table for atomic receipt number generation, fixing race condition where concurrent payments could generate duplicate receipt numbers. |
|| `20261022110000_lifecycle_sweep_state` | Applied 2026-10-22 | Shared lifecycle sweep lease and last-completed timestamp. |
|| `20261022120000_receipt_counter_seed_prefixes` | Applied 2026-10-22 | Seeds counters for existing receipt numbers whose configured prefix contains slash-separated segments, such as `GLV/RCPT`. |
|| `20261028120000_weekly_staff_performance_sms` | Applied 2026-10-28 | Adds the editable weekly staff performance SMS template to `Setting`; the checksum was recorded and verified after applying the additive SQL through Supabase. |
|| `20261116100000_catch_up_weekly_staff_sms` | Applied 2026-11-16 | Adds an index on `StaffDeposit.createdAt`. The later event-driven behavior no longer scans that index: the completed-week performance SMS is queued only for the staff member whose deposit was just recorded. |
|| `20261203100000_sms_customer_staff_reassignment_template` | Applied 2026-12-03 | Adds the saved customer staff reassignment SMS template to `Setting`; the Prisma migration ledger row and SHA-256 checksum were verified after applying the additive SQL through Supabase. |
|| `20261203120000_add_customer_alternative_phone` | Applied 2026-12-03 | Adds nullable `Customer.alternativePhone`; production column and Prisma ledger checksum verified. Existing primary phone values and SMS recipients are unchanged. Checksum: `5c935b199ae69c1339a9ec04994e80151689e2f41e86f01470ee6be7297e78c9`. |
|| `20261203130000_sms_staff_customer_assignment_template` | Applied 2026-12-03 | Adds the editable template for SMS alerts to newly assigned staff members. SHA-256: `f7f6415fad859268d9b1033fc8eb86f6d623bc77a9f0c882fddd293f82eca952`. |
|| `20261203140000_staff_login_link_sms_template` | Applied 2026-12-03 | Adds the editable SMS template for staff login links. SHA-256: `70df8935c195dfc27cdda5f9c5a3af64971cc045b5029532bbd4bb6b0702faa0`. |
|| `20261204110000_editable_account_statement_sms_templates` | Applied 2026-12-11 | Adds nullable SMS template fields for full account statements and balance summaries. SHA-256: `b05341f0364d2d88c3ca23d6bd5e9f6821c589ce8073122f9bc74b57274fbf21`. Applied through Supabase and registered in `_prisma_migrations`; both production columns were verified. |

All previous migrations are applied to the production Supabase project (`pgwpiujoghimdtjkzaed`), most recently:

| Migration | Applied (UTC) | Effect |
| --- | --- | --- |
| `20260917090000_sms_weekly_summary_short_template` | 2026-09-17 20:39 | `Setting.smsWeeklySummaryShortTemplate` for the below-target weekly summary. |
| `20260917091000_procurement_confirmation` | 2026-09-17 20:40 | `CustomerAccount.procuredAt`, `procuredBy`, index on `procuredAt`. Superseded by the inventory migration, which drops all three, but still required in sequence. |
| `20260917092000_delivery_with_outstanding_balance` | 2026-09-17 20:40 | `CustomerAccount.deliveredWithBalance`, `balanceAtDelivery`, `deliveryNote`. |
| `20260917100000_inventory_module` | 2026-09-18 00:43 | `Product.stockOnHand`, the `InventoryMovement` table, opening stock seeded from units already marked procured, and the removal of `procuredAt`, `procuredBy` and `quantityOnSale`. |

### What the receipt counter migration does

The `ReceiptCounter` table stores one row per (prefix, year) combination with a
`nextValue` counter. Payment recording now uses an atomic `upsert` with
`increment: 1` to claim the next receipt number, eliminating the race condition
where concurrent payments scanned the same max value and tried to create
duplicate receipt numbers. The migration seeds counters from existing payment
data by extracting the full configurable prefix (including slash-separated
segments) and year from the highest receipt number for each combination. The
follow-up seed migration reconciles all existing receipts against those counters.

### What the inventory migration did to live data

It seeded 6 units of opening stock from the 6 accounts that were marked
procured and still pending delivery, one `OPENING` movement per product:

| Product | Opening stock |
| --- | --- |
| Aware Pa (8) | 1 |
| GLV Fiber Mattress 8" (10) | 4 |
| Washing Machine (14) | 1 |

Those three products consequently no longer appear on the procurement list,
because stock now covers what their customers are owed. Before the migration
they were hidden by the `procuredAt` flag; they are now hidden for the honest
reason, and the units are visible on `/inventory`.

The migration dropped columns, which no later migration restores. The data is
not lost, though: the `CONFIRM_PROCUREMENT` audit log entries still hold every
account ID, quantity and timestamp that `procuredAt`/`procuredBy` carried, so
the per-account attribution can be reconstructed from `AuditLog` if it is ever
needed. `quantityOnSale` was zero on all 55 products, so nothing was lost there.

## Deploying Future Migrations

Apply migrations **before** releasing the code that depends on them. Vercel's
`npm run build` does not deploy migrations.

- Normal route: `npm run db:deploy` from a trusted operator environment using
  `DATABASE_URL_UNPOOLED`.
- Route used for the migrations above, when only the Supabase MCP connection is
  available: run the migration SQL, then insert the `_prisma_migrations`
  bookkeeping row in the same statement, with `checksum` set to the **SHA-256 of
  that migration's `migration.sql`** (`sha256sum prisma/migrations/<name>/migration.sql`).
  Prisma verifies that checksum on the next `migrate deploy`, so a wrong value
  turns into a failed deploy later, not an error now.
- Before a migration that drops or rewrites data, check what it will destroy and
  whether an audit trail already preserves it, then record the finding here.

Also set `GROQ_API_KEY` in the Vercel project environment before expecting AI
Support to answer. Without it the chat returns the "not configured yet" message.

## Good Next Tasks

- Configure Resend/Twilio credentials before enabling production email, SMS, or
  WhatsApp delivery. The queue and retry workflow are live.
- Workflow review (2026-10-01) items not yet built, in rough priority order:
- **Lifecycle sweep off request path. DONE (2026-10-22).**
    `/api/cron/account-lifecycle` runs daily at 09:00 with `CRON_SECRET`, aligned with
    the existing SMS schedule. Pages and reports register a cheap post-response
    guard, so active use also refreshes at most hourly. `LifecycleSweepState`
    uses a ten-minute database lease and a one-hour completion window to prevent
    overlapping sweeps across serverless instances. Apply migration
    `20261022110000_lifecycle_sweep_state` before release.
  - **Business Rules settings. PARTLY EFFECTIVE (2026-10-22).**
    `deliveryTimeAfterCompletionDays` controls the archive delay (zero retains
    the existing two-day fallback); `refundDeductionPercent` controls closure
    refunds and reactivation charges (zero retains 32%); `minimumDeposit` is
    enforced on the first payment (plans may still be created without a payment);
    and `sessionTimeoutMinutes` expires existing JWT sessions using the current
    saved value. `administrationFeePercent` has no corresponding fee amount or
    account ledger field, and commission has no defined calculation base. Per
    the owner, both controls are disabled in Settings and server writes keep
    them at zero until their rules are defined.
  - ~~**Receipt numbers.** `generateReceiptNo` scans every receipt with the prefix
    and takes max + 1, so two payments recorded at the same moment compute the
    same number and the second fails on the unique constraint ("Unable to
    record payment"). Use a counter row or database sequence.~~ **DONE (2026-10-22)** - Implemented `ReceiptCounter` table with atomic upsert increment and seeded its starting value from existing receipts. Migrations `20261022100000_add_receipt_counter` and `20261022120000_receipt_counter_seed_prefixes` applied.
  - **Delivery lead time.** There is no "paid off on" date, so nobody can see
    how long a customer has waited for delivery. Add `completedAt`, show the
    wait on the Awaiting delivery list, and (with
    `deliveryTimeAfterCompletionDays` as the target) alert on late deliveries.
  - **"Ready for collection" SMS.** Customers are told about 70% progress but
    not that their product is ready. A sixth SMS rule on payoff (or when stock
    arrives for a paid-off plan) would close the loop.
  - **Product correction on a delivered plan** resets delivery to pending but
    does not return the original unit to stock or record what happened to it.
    Decide whether a correction is an exchange (return old unit, deliver new)
    or a data-entry fix, and make the stock follow.
  - **Notification scope for admins with a staff profile.** The attention
    counts scope to `session.user.staffId` regardless of role, so an admin
    linked to a staff record sees only their own customers' counts.
  - **Account status history.** Status has no history table, so status-based
    dashboard figures cannot show week-over-week movement. The sweep's audit
    entries could seed one.
- Add support actions only after strict permission checks and confirmation UI.
  - `administrationFeePercent` and commission remain disabled and are forced to
  zero until their calculation bases and accounting treatment are defined.

## SMS integration with BMS Africa

- **Manual broadcasts:** Super Admins can use Notifications > Broadcast to send a
  reviewed plain-text message to all customers with a valid primary phone,
  or all active staff with a valid phone. The page shows the eligible count,
  appends the standard support footer, and requires a final review before queueing.
  The server rechecks authorization, SMS enablement, provider setup, recipients,
  and message length, and records an aggregate audit entry. No alternative customer
  numbers are used. Queued messages are dispatched after the response in batches;
  any messages still pending remain available to the normal SMS cron. Check the
  delivery queue and BMS campaign history; provider acceptance is not proof of
  handset delivery. A broadcast can contact many people, so review audience and
  exact wording before confirming. The form can send immediately or schedule the
  reviewed broadcast for a future Ghana date and time. Scheduled rows stay PENDING
  until their due time and are labelled in the delivery queue. A protected worker
  dispatches manual broadcasts every five minutes; no SMS is sent during scheduling.
  This reuses `SmsNotification.scheduledAt`, so no schema migration is needed.
  Provider configuration, channel switches, templates, automatic rules, delivery
  queue, broadcast, and SMS History are grouped in the Notifications sidebar
  workspace. General Settings is for company, business, payroll, security,
  appearance, and system configuration.

- Configure `MNOTIFY_API_KEY`, `MNOTIFY_SENDER_ID=GODS LOVE V`, and `CRON_SECRET`
  on the server. The sender was verified approved in the signed-in BMS dashboard.
  API contract: https://developer.bms.africa/#tag/SMS/operation/campaign/sms_quick
  Never log the API request URL because BMS authenticates using a query parameter.
- Apply migration `20260909090000_sms_notifications` before enabling SMS in Notifications.
  Credential configuration and live activation are separate from implementation.
- Database migrations are deployed explicitly with `npm run db:deploy` from a trusted
  operator environment using `DATABASE_URL_UNPOOLED`. Vercel's `npm run build` does
  not deploy migrations because its runtime database URL uses Supavisor transaction
  mode on port 6543. Apply and verify migrations before pushing a dependent release.
- Salary: one SMS per saved salary payment, queued in the payroll transaction.
  Welcome: one SMS per new product payment plan, sent no earlier than its start date.
  Progress: once per account when recorded payments reach or exceed 70% of target;
  edits also evaluate the threshold. Existing salary/welcome events are not backfilled.
- Missed-payment reminder: ACTIVE or OVERDUE accounts with balance > 0, after
  **fourteen full days (two weeks)** since the latest of start date, latest payment
  date and payment entry time. Backdated payments reset the interval. At most one
  reminder per further unpaid fortnight, so the sequence is day 14, day 28, day 42.
  The window lives in `MISSED_PAYMENT_WINDOW_MS` / `MISSED_PAYMENT_WINDOW_DAYS`
  in `lib/sms-rules.ts`; change it there rather than in the template text.
  Completed, closed, cancelled, suspended, archived, dormant and probation accounts
  are excluded. A payment or lifecycle change suppresses obsolete queued reminders.
  The editable Missed payment template supports `{{staffName}}`, resolved from the
  customer's assigned staff profile and rendered as that staff member's first name.
- Weekly payment summary: recording a staff deposit is the end-of-week settlement
  trigger. GLV totals that staff member's customers' Payment records from Monday
  through Sunday across all their product accounts, then queues one summary for each
  customer whose total is greater than zero. The key is unique by staff, customer,
  and week, so another deposit cannot duplicate an accepted summary. A later deposit
  refreshes the amount and the wording only while the summary remains PENDING.
  Customers who paid nothing that week receive no summary, and no customer receives
  another staff member's totals.
- Weekly staff performance: recording a `StaffDeposit` dated in the current or
  immediately preceding Monday–Sunday week queues a performance SMS for that staff
  member only. `depositDate`, including a Sunday backdate, determines the reporting
  week. Messages wait until Monday at 08:00 Ghana time; deposits entered after
  that time are dispatched after their recording transaction commits. The
  protected `/api/cron/weekly-staff-performance` runs every Monday at 08:00 UTC
  and dispatches due performance messages; the general SMS cron remains in place
  for other notification types. Figures are recalculated just before dispatch to
  include payments recorded through Sunday. A trigger deposit is linked to the
  queued message; if that exact deposit is deleted before dispatch, the message
  is cancelled. The deposit amount only switches on sending and is not used for the
  performance figure or rank. The message's collection figure matches **Weekly
  Recorded** in Reports: assigned customer `Payment.amount` records whose
  `paymentDate` falls Monday through Sunday in the completed week. Rank is based
  on each staff member's currently active account count, matching the **Active**
  column in Reports > Staff Performance. All active staff are ranked, including
  staff with zero active accounts; ties share a rank. Weekly recorded payments
  and target achievement remain in the message but do not determine rank. This
  weekly SMS rank uses the same active-account basis as Monthly Staff
  Performance; the monthly report still shows monthly deposits, targets,
  attainment, and new active accounts as separate measures. The default wording is
  “GLV: Hello {{staffName}}, last week you collected {{previousWeekCollection}},
  reaching {{targetAchievement}} of target. You ranked {{rank}} of
  {{rankedStaffCount}} staff. This week's collection target is {{newWeekTarget}}.
  Keep going!” The legacy `{{previousWeekDeposit}}` placeholder remains an alias
  for the recorded collection total. Previously shipped default templates are
  upgraded on read; custom saved wording is preserved.
  new-week target sums each assigned unpaid plan's daily amount times seven;
  every account with a balance qualifies except CANCELLED and CLOSED, regardless
  of lifecycle label or expected end date, when it started by Monday. The target is a
  full seven-day target and can differ from the week-prorated target shown in Staff
  Performance when plans start midweek. Dedupe by staff and week prevents
  repeats. A missing or unusable staff phone prevents queueing.
  Weekly customer payments entered at different times can change the available totals;
  each queued message uses the records present when the rank is calculated.
- The weekly summary has **two wordings** and GLV picks one per customer. The
  expected weekly amount is the daily amount of every plan that customer still
  owes money on, except CANCELLED and CLOSED accounts, multiplied by seven.
  Paying at or above that amount sends the encouraging "target met" message.
  Paying less sends the separate "below target" message, which carries the target
  and the shortfall and asks the customer to contact their staff member. The
  praise wording is therefore never sent to a customer who fell short. A customer
  with no collecting plan counts as on target, because there is nothing to fall
  short of. The comparison is done in pesewas so float noise cannot turn an exact
  week into a shortfall.
- **No phone number means no message at all.** A customer or staff member whose
  number is missing or unusable is skipped before anything is queued: no row is
  created, no failed entry is logged, and the provider is never called for them.
  If a number is cleared after a message was queued, dispatch retires that message
  as CANCELLED rather than attempting a send that cannot arrive. Fix the phone
  number on the customer or staff record and the next qualifying event queues
  normally.
- `/api/cron/sms-notifications` requires `Authorization: Bearer <CRON_SECRET>`.
  Vercel schedule: daily at 09:00 UTC/Ghana. Dispatches up to 100 messages in groups
  of five. `/api/cron/scheduled-sms` uses the same secret and runs every five minutes,
  dispatching only manual customer and staff broadcasts so the established timing of
  automatic SMS remains unchanged. A scheduled broadcast is eligible at its selected
  Ghana time and is normally picked up within five minutes. Qualifying mutations and
  authenticated notification polling continue draining other due messages.
- Super administrators open Notifications in the sidebar to configure the master
  SMS enable switch, verify the BMS API/sender status, review all ten automatic
  notification rules, inspect the latest 100 messages, and retry FAILED entries
  after fixing their cause. ACCEPTED means
  provider acceptance, not handset delivery; check BMS campaign history with its ID.
  HTTP 429 retries hourly, up to five
  attempts. UNKNOWN results (timeouts/interrupted workers) require BMS reconciliation
  before any manual resend. Turning the SMS setting off pauses sends and new events.
  Messages with unusable recipient numbers are skipped before queueing. For staff
  assignment alerts, the staff phone is required; a missing customer phone is shown
  as "not recorded". Check each intended recipient's phone before investigating a
  missing alert.
- Queue events use unique dedupe keys and transactional insertion; conditional claims
  protect concurrent dispatch. Backups include the SMS log; restored PENDING or
  PROCESSING entries become UNKNOWN to prevent re-sending messages accepted since backup.
- Verification: `npx tsx --test scripts/*.test.ts`, `npx tsc --noEmit`, `npm run lint`,
  `npm run build`. Run `npm run db:deploy` separately before releasing schema changes.
  Production migration, authenticated UI and real SMS delivery remain separate gates.
- Super administrators can edit twelve templates in Notifications > Message templates: Salary payment,
  Customer welcome, 70% progress, Missed payment, Weekly summary - target met, and
  Weekly summary - below target, Weekly staff performance, Customer staff reassignment, New customer assigned to staff, Staff login link, Customer account statement, and Account balance summary. The below-target message is stored in
  `Setting.smsWeeklySummaryShortTemplate` (migration
  `20260917090000_sms_weekly_summary_short_template`) and is the only template that
  offers `{{shortfallAmount}}`; the two customer weekly templates offer `{{expectedAmount}}`. Each editor lists only the
  placeholders valid for that message and shows a sample preview. Templates cannot
  be empty, exceed 612 characters, or contain an unavailable/incomplete placeholder.
  Saving affects newly queued notifications only; an existing queue row keeps its
  reviewed message snapshot. Reset all restores GLV's twelve defaults. The Customer staff reassignment template accepts `{{customerName}}`, `{{staffName}}`, `{{staffCode}}`, and `{{staffPhone}}`; it is used for single and bulk staff changes. New customer assigned to staff accepts `{{customerName}}`, `{{customerId}}`, and `{{customerPhone}}`, and sends the newly assigned staff member an alert for actual single and bulk assignment changes. The Staff login link template accepts `{{staffName}}`, `{{staffEmail}}`, and `{{signInUrl}}`; it is queued when a staff login is created and can be resent by a Super Admin from the staff profile. It links to the existing account's sign-in page, never sends the temporary password, and requires administrators to share that password separately. The sign-up page is an application form, so the SMS directs already-created staff to sign in. Staff without a valid phone, an active login, or enabled SMS are skipped. The sign-in link uses `NEXT_PUBLIC_APP_URL` when set, otherwise the production GLV URL. Salary messages
  resolve only to the staff member on that salary payment, weekly staff performance
  resolves to the staff member on the report, and customer templates resolve only
  to the customer on the qualifying account. A missing or invalid phone number
  means the message is never queued and never sent to anyone else.
- Admins can send a one-off plain-text SMS from a customer's profile. The server
  action rechecks admin authorization, customer phone, the SMS master switch and
  BMS configuration; it queues the exact text as `CUSTOMER_CUSTOM_MESSAGE` through
  the BMS SMS dispatcher. A per-form idempotency key prevents duplicate submits,
  and the audit log stores the actor, customer, recipient and message text. Staff
  cannot use this control. The page reports that the message was queued, not that
  it reached the handset; use Notifications > Delivery queue and BMS campaign history to inspect
  provider acceptance/delivery. Sending only happens after an administrator submits
  the form. This feature does not change the existing receipt, WhatsApp or automatic
  customer SMS triggers.
- Receipt/document channel selection now checks that the selected provider is
  configured. For new queued messages, configured WhatsApp remains preferred for
  payment receipts; when WhatsApp is unavailable, a usable SMS route is selected
  if SMS is enabled (Twilio SMS when configured, otherwise BMS). Other customer
  messages preserve email-first preference, then configured WhatsApp, then SMS.
  Existing rows already queued on WhatsApp remain on that channel and are not
  silently converted or sent by this change; review their provider error before
  manually requeueing to avoid duplicate receipts. A provider `ACCEPTED` status on
  an SMS row confirms submission acceptance, not handset delivery.
- When an administrator changes a customer's assigned staff member, GLV queues a
  customer SMS naming the new staff member and giving their phone number. Bulk
  reassignment queues one notice for each customer whose assigned staff actually
  changed. SMS must be enabled. The customer-facing notice needs valid Ghana numbers
  for both parties; the new-staff alert only needs the staff member's valid number.
  Unusable recipient numbers skip only that recipient's message, while the
  assignment still saves. If the
  customer is reassigned again before delivery, the old notice is cancelled.
- On an actual staff assignment or reassignment, GLV also queues an SMS to the
  newly assigned staff member with the customer's full name, GLV customer ID and
  primary phone number (or "not recorded" when missing). The template is editable
  in Notifications > Message templates. Staff alerts are skipped when SMS is paused, the new staff
  member is inactive or their phone is unusable. A queued staff alert is cancelled
  if the customer is assigned to someone else before dispatch.
- When a staff login is created, GLV queues a sign-in link SMS if SMS is enabled
  and the active staff profile has a valid phone. The SMS includes the staff email
  and production sign-in URL, never the temporary password. A Super Admin can
  resend it from the staff profile; resend is audited and shown in Notifications > Delivery queue.
  The temporary password displayed after creation must be shared separately.
  This is a sign-in link for the existing account, not `/signup`, which is an
  application form. Provider acceptance still does not confirm delivery.
- Super Admins can search Notifications > SMS History by customer name, GLV
  ID, primary phone or alternative phone, then filter by date, message type and
  status. The timeline combines SMS queue records and customer communication
  records, includes assignment alerts sent to staff, and shows provider campaign
  IDs and errors. `ACCEPTED` means provider accepted, not handset delivery; check
  BMS campaign history for delivery confirmation. The view shows the latest 200
  matches for the selected customer.
- Every outbound SMS, including staff messages and administrator-written custom
  SMS, ends with `For support, contact 0549565816.` The footer is added once across
  the BMS and Twilio SMS routes. Email and WhatsApp messages are unchanged.
- Default message text is branded `Rock Frost Group`, and staff/customer name
  placeholders render only the first whitespace-delimited name. The BMS handset
  sender is `Rock Frost`, which fits the provider's 11-character limit and must be
  approved in the BMS account before `MNOTIFY_SENDER_ID` is changed in production.

## Settings pane layout

- Settings is organised as tabs driven by `?tab=`: `company`, `operations`,
  `payroll`, `notifications`, `security`, `appearance`, `catalog`, `data`. Staff and
  Admins see only Appearance; Super Admins see all of them.
- **Each tab saves on its own.** `updateSettings` takes the section being saved and
  writes only that section's columns, validating only that section's fields. This is
  load-bearing, not cosmetic: the action previously wrote every column on every
  submit, so once the form was split across tabs, a tab that did not render a field
  would have blanked it and flipped every unrendered checkbox to false. If a new
  field is added, register it in one section in `actions/settings.ts` and render it
  on that tab.
- Section keys live in `lib/settings-sections.ts`, not in `actions/settings.ts`,
  because a `"use server"` module may only export async functions. Moving them back
  breaks the build.
- The first save on a fresh system must come from **Company**, because
  `companyName` and `phone` are required columns. Any other section attempted before
  a Setting row exists redirects with `company-required-first` and explains this.
- The appearance, product-category and database-restore actions redirect back to
  their own tab, so feedback lands on the section that produced it. A new action
  that redirects to `/settings` should include its `tab=`.
- Data & System holds backup, restore, weekly report import, and the **System
  Notes** fields. Those notes are operator-maintained labels only; editing
  "Database Status" or "Neon Status" changes nothing about the live infrastructure.
  The tab says so, and support answers should too.

## Inventory and procurement

This is one loop, not two features. Read it as a loop.

- **Inventory** (`/inventory`) is the record of what is physically in the store
  room: `Product.stockOnHand`, plus an `InventoryMovement` ledger row for every
  change (migration `20260917100000_inventory_module`).
- **Procurement** (`/products?tab=procurement`) is the shopping list, and it is
  a computed view — nothing is stored. A product appears only when the units its
  customers are owed exceed the units already in stock:

      units to buy = accounts at or above the threshold and still PENDING
                     − stock on hand

  A product whose shelf covers everything it owes does not appear at all. That
  is the whole rule, and it is what the owner asked for: *"when a product is
  over the threshold and is not in the inventory, that is when it should show in
  the procurement list."*
- **Receiving stock is the action that closes the loop.** Press **Receive** on
  the procurement row (or on the inventory page) and enter how many units were
  bought. Those units enter stock and the product drops off the buying list by
  that quantity. A partial purchase leaves the rest listed. The dialog defaults
  to the outstanding quantity, so the common case is one click.
- **Delivery takes stock back off the shelf.** Confirming delivery on an account
  decrements that product by one and writes a `DELIVERED` movement linked to the
  account. Reversing a delivery with **Mark pending** puts the unit back with a
  `RETURNED` movement, but only when that account's most recent movement is the
  `DELIVERED` one that took it. A past handover, a delivery made when the shelf
  was already at zero, or a delivery recorded before stock was tracked never
  took a unit, so reversing it returns nothing instead of inventing stock.
  - If stock is already zero the delivery still records — the customer is at the
    counter and must not be blocked. The count floors at zero, no phantom
    negative row is written, and the account page shows a warning telling the
    operator to correct the count. Never change this to block the handover.
- **Correcting a count** is a separate action on the inventory page and requires
  a written reason. The difference is recorded as a `CORRECTION` movement
  against the operator's name, so a count that keeps drifting is visible rather
  than silently overwritten.
- Stock is allocated to the customers nearest completion first, so the unit on
  the shelf is reserved for whoever is due it soonest. The per-product
  procurement page (`/products/procurement/[productId]`) and the Excel export
  both mark each account **In stock** or **To buy** on that basis, and the
  export totals only the units still to buy.
- The allocation rule is `allocateStockToDemand` in `lib/procurement.ts`, kept as
  a pure function and covered by `scripts/inventory.test.ts`. Change the rule
  there, not in a page.
- Both stock actions require `MANAGE_PRODUCTS` (admins have it implicitly) and
  are audit logged as `RECEIVE_STOCK` and `CORRECT_STOCK` with the before and
  after balances.
- Every consumer reduces together because they all read the same procurement
  query: the products tab, the sidebar attention badge, the Excel export, the
  weekly report sheet and the reports module.
- Keep this flow as small as it is. An earlier version put a number box and a
  full button inside every table row, which added a column, widened the table
  and buried the figures the list exists to show. It also grew a second
  "bought, awaiting delivery" table and an undo action that nobody asked for.
  All of that was removed.

### What this replaced

The earlier "confirm procured" flag on the account
(`CustomerAccount.procuredAt` / `procuredBy`) is gone, dropped by the inventory
migration. It marked units as bought but could not answer "how many do we
actually have?", so stock and demand could not be compared. The hand-typed
`Product.quantityOnSale` catalogue field is gone with it; stock on hand is the
real number and is maintained by the ledger, not by typing.

Units that were marked procured and not yet delivered were really bought, so the
migration converts them into opening stock (one `OPENING` movement per product,
attributed to `system`). Without that those products would have reappeared on
the procurement list and been bought a second time. Units already delivered are
correctly excluded.

## Delivery with an outstanding balance

- Some consistent customers receive their product before finishing payment. An
  **Admin or Super Admin** can confirm that from the account page via **Deliver with
  balance owing**. Staff cannot, even for their own customers, because releasing
  goods against an unpaid balance is an owner-level decision.
- The dialog requires a written reason and an explicit acknowledgement. Both the
  reason and the balance owed at handover are stored on the account
  (`deliveredWithBalance`, `balanceAtDelivery`, `deliveryNote`; migration
  `20260917092000_delivery_with_outstanding_balance`) and captured in the audit log
  as `DELIVER_ACCOUNT_WITH_OUTSTANDING_BALANCE`. `balanceAtDelivery` is frozen at
  handover, so later payments never hide how much credit was extended.
- The account stays open and collectible. It is not marked COMPLETED and it is not
  archived, so the debt stays visible in the accounts list, on the customer page and
  in reports. Collection continues until the balance reaches zero, at which point
  the account completes and archives on the normal schedule.
- Early delivery is offered on **every account status**: Active, Overdue,
  Dormant, Probation, Completed, Closed, Suspended, Cancelled and Archived. The
  only conditions are an admin role, a balance still owing, a product not yet
  handed over, and a written reason (`canDeliverWithBalance` in
  `lib/account-lifecycle-rules.ts`, used by both the button and the server
  action). The old `delivery-not-collectible` rejection is gone (changed 16 Oct
  2026; before that Dormant accounts and the statuses below could not be
  released on credit).
- Payments cannot be recorded on Cancelled, Suspended, Closed or Archived
  accounts. Delivering one of those on credit is allowed, and the delivery panel
  warns that the balance can only be collected after the account is reactivated
  or its status is changed. An Archived account that owes money is moved back
  to Active by the lifecycle sweep, so it can be collected normally.
- Delivering a Closed account on credit voids any OPEN closure refund credit on
  it in the same transaction, because a customer who holds the product is not
  owed a refund. The panel shows the amount that will be voided, and the voided
  credits are listed in the `DELIVER_ACCOUNT_WITH_OUTSTANDING_BALANCE` audit
  entry (`voidedClosureCredits`). Reversing the delivery with **Mark pending**
  does not reopen those credits; an admin must re-issue a refund manually if it
  is still owed. A closure refund that was already paid out (REFUNDED) is not
  touched, so check the account's credits before releasing a product on a
  closed plan.
- The fully-paid path is unchanged: a COMPLETED account with a zero balance is
  marked delivered by anyone who can manage that account, with no reason required.
- On-credit delivery shows as a blue truck badge, distinct from the green
  fully-paid badge, on the accounts list, the customer page and the account page.
  An admin can reverse it with **Mark pending**, which clears all three fields.
- Two consequences of this feature were fixed at the same time and must not
  regress:
  - Reactivating a dormant account no longer wipes a delivery that already
    happened. Previously any non-COMPLETED outcome reset delivery to PENDING.
  - The lifecycle sweep no longer issues a closure refund credit for an account
    whose product was already delivered. Auto-closing such an account used to
    refund most of what the customer had paid while they kept the goods. What
    remains on a delivered account is a receivable, not a refundable deposit.

## Delivery Queue and the Archive

- **The archive holds finished work only: paid off and delivered.** The
  lifecycle sweep archives a COMPLETED, DELIVERED, zero-balance plan after the
  configured `deliveryTimeAfterCompletionDays` delay (two days when zero), or straight away when the
  delivery has no date. Nothing can be done to an archived account, so the
  sweep also enforces the rule in reverse: an ARCHIVED plan that is not
  delivered goes back to COMPLETED (the delivery queue) and one that owes money
  goes back to ACTIVE (collection). Each repair is audit logged by `system` as
  `RESTORE_ARCHIVED_ACCOUNT` with the reason. The rule is
  `getArchiveRepairStatus` in `lib/account-lifecycle-rules.ts`, covered by
  `scripts/account-lifecycle.test.ts`.
- **Why this exists:** archived plans were showing "pending delivery" with no
  way to mark them delivered, and they had dropped out of every delivery queue
  and the procurement list. They came from three paths, all now closed: the
  weekly-report recovery import set status but never delivery, so every
  recovered archived plan arrived pending; **Mark pending** on an archived
  delivered-with-balance plan left it archived; and deleting a payment or
  raising the price on an archived plan left it archived with money owing,
  where payments are refused.
- **After deploying this change**, the first sweep moves any such plans back to
  COMPLETED, so they appear under Accounts > Awaiting delivery and, being fully
  paid, in procurement demand. Review that list before acting on the
  procurement list. For a plan whose product was in fact handed over long ago,
  an admin uses **Handed over earlier and never recorded?** on the account page
  and enters the real date: the delivery is recorded on that date without
  taking a unit off inventory (audit entry carries `pastHandover: true`), and
  the plan archives on the next sweep.
- **Delivery controls follow payment, not the status label.** Any fully paid
  plan, COMPLETED or ARCHIVED, can be marked delivered by whoever can manage the
  account: on the account page, from the customer profile, or with the package
  icon on the Accounts list. **Mark pending** on an archived plan is
  admin-only (`delivery-archived-requires-admin`) and moves it back to
  COMPLETED. Recording a past handover is admin-only
  (`delivery-past-requires-admin`) and the date cannot be in the future
  (`delivery-past-date-invalid`).
- **Balance changes never strand a plan in the archive.** Payment edit, delete
  and undo, price override and product correction all use
  `getStatusAfterBalanceChange`: paying off completes a plan (an archived plan
  stays archived), owing again reopens a COMPLETED or ARCHIVED plan as ACTIVE.
  A product correction resets delivery to pending, so it never leaves the plan
  archived.
- **Archived plans count as completed sales everywhere.** Completed counts
  (dashboard Completed & Delivered, Reports staff Completed, product page
  Completed Accounts, weekly report staff sheet) include ARCHIVED. The money
  figures use `countsAsSale` in `lib/accounts.ts`, which excludes only CANCELLED
  and CLOSED. Before this, Profit Estimate / Total Expected Profit dropped by a
  plan's margin, and Net Profit So Far rose by its product cost, two days after
  every delivery, because archiving removed the plan from the included set
  while its cash stayed in Total Collected. Staff contract value, outstanding
  balance and expected collection now also exclude CANCELLED plans, matching the
  business-wide figures.
- **Queues and alerts.** Accounts has two extra filters: **Awaiting delivery**
  (COMPLETED or ARCHIVED, zero balance, delivery PENDING) and **Delivered on
  credit** (delivered with balance, still owing). The admin dashboard has a
  **Paid, Awaiting Delivery** card and the staff dashboard an **Awaiting
  Delivery** tile, both linking to the queue. Reports > Overview > Receivables
  and Exposure has **Owed on Delivered Goods**. The sidebar alert for Accounts
  counts overdue accounts the same way the Overdue filter does (ACTIVE, owing,
  past expected end date; the stored status is never OVERDUE, so the old count
  missed them) plus suspended accounts, and a separate "paid-off accounts
  awaiting delivery" alert.
- **Payment-threshold account filter.** On Accounts, choose **Payment threshold
  met (up to 100%)** under status to see every pending-delivery account at or
  above the configured procurement payment threshold, including fully paid
  accounts. The threshold defaults to 70%. An account appears only when its
  actual amount paid is at least the threshold percentage of its target amount,
  compared in whole pesewas (cents): at 70%, GHS 210 paid toward GHS 1,840 is
  11.41% and does not appear, while GHS 1,288.00 (exactly 70%) does. Eligible
  accounts are pending delivery and Active, Overdue, Dormant, Probation or
  Completed (fully paid, awaiting delivery); delivered, closed, archived,
  cancelled and suspended accounts never appear. Every row is re-checked
  against this rule immediately before the list is shown, and the account
  count and page numbers reflect only the rows that pass. Stock allocation does
  not affect this account filter; stock only determines which products and
  quantities appear on Products > Procurement. Paid Progress on Accounts
  measures installment days covered out of the plan duration and is unchanged;
  it is a display only and does not decide who meets the amount threshold.
  (Fixed 16 Oct 2026: with no search, staff or product filter set, the filter
  had been listing every account, including ones far below the threshold.)
- **Weekly report export and recovery import carry delivery.** The Customer
  Accounts sheet has **Delivery Status** (`DELIVERED`, `DELIVERED ON CREDIT`,
  `PENDING`) and **Delivered On** columns, and the recovery import restores
  them without moving stock. A report exported before these columns existed is
  still accepted: its ARCHIVED rows are restored as delivered (GLV only ever
  archived delivered plans) and other rows stay pending. Recovered OVERDUE rows
  are stored as ACTIVE, because overdue is computed, never stored. The ledger's
  Collection / Release Status column now reads DELIVERED, DELIVERED (ARCHIVED)
  or DELIVERED ON CREDIT for handed-over plans instead of READY FOR RELEASE or a
  red ARCHIVED flag.
- **Concurrency.** The lifecycle sweep may be scheduled by cron and guarded after
  requests, so two can
  overlap. Every sweep write is now conditional on the status it read
  (`updateMany` with the old status in the `where`), so the second sweep is a
  no-op instead of archiving twice, or closing an account twice and minting two
  closure refund credits.

## Account Reactivation and the Lifecycle Clock

- Inactivity is measured from the **latest of** the account start date, the last
  payment date and `CustomerAccount.reactivatedAt` (migration
  `20260921090000_account_reactivation_clock`). That single clock drives the whole
  ladder: DORMANT at 21 days, PROBATION at 4 months, CLOSED at 6 months.
- Reactivating a DORMANT, PROBATION or CLOSED account deducts the configured
  `refundDeductionPercent` service fee (32% when zero)
  from the paid amount, recalculates the balance, queues the customer's
  reactivation calculation, voids any open `ACCOUNT_CLOSURE_REFUND` credit, and
  stamps `reactivatedAt`. It is administrator-only and requires the admin
  password. The whole write is one transaction plus a
  `REACTIVATE_DORMANT_ACCOUNT` audit entry.
- **Why the stamp matters, and what must not regress:** reactivation records no
  payment. Before `reactivatedAt` existed the clock still read the pre-closure
  payment date, so the lifecycle sweep — which is scheduled daily and guarded
  after requests
  is redirected to — immediately re-closed the account and, because the old
  closure credit had just been voided, minted a second closure credit on the
  already-reduced paid amount. The customer lost the configured fee twice while the screen
  showed "Account reactivated". Any change to the lifecycle clock must keep
  `scripts/account-lifecycle.test.ts` passing.
- Reactivation eligibility is measured from the same clock, so a reactivated
  account cannot be reactivated again (and charged again) until it has been
  inactive for a further six months.
- Missed-payment reminders use the same rule: `missedPaymentPeriod` anchors on
  `reactivatedAt` too, so a reactivated plan is not texted about the dormant
  months. Reminders after a reactivation use a separate dedupe key namespace
  (`<paymentId>:r<timestamp>:<period>`) so the restarted period count cannot
  collide with a reminder sent before closure. Accounts that were never
  reactivated keep their original key.
- A payment that settles the remaining amount completes the account and sets
  its balance to exactly zero. Payment recording treats floating-point residue
  up to `0.000000001` as zero, preventing a fully paid account from returning
  to DORMANT or creating a tiny overpayment credit. The lifecycle refresh also
  normalizes old sub-epsilon balances to zero and COMPLETED. Lifecycle timing
  still uses the payment date, so a backdated payment does not restart the
  inactivity clock.
- Pure lifecycle arithmetic lives in `lib/account-lifecycle-rules.ts` (no database
  or server-only imports, so it is unit testable); `lib/account-lifecycle.ts`
  applies it to real accounts and re-exports it so callers keep one import site.

## Retracting a Recent Action

- Five consequential administrator actions can be retracted for
  **three hours** after they are taken: account reactivation, payment deletion,
  staff deposit deletion, salary payment deletion, and marking a customer credit
  refunded. The window lives in `UNDO_WINDOW_HOURS` in `lib/undo-rules.ts`;
  change it there rather than in the UI copy.
- Each of those actions writes a `ReversibleAction` row **inside its own
  transaction** (migration `20260921120000_reversible_actions`), carrying the
  values needed to restore the record and the values the action wrote. Recording
  it in the same transaction means an action is never left without its undo
  record, and an undo record never survives an action that rolled back.
- Administrators see the pending retractions on the page where the action was
  taken — the account page, Payments, Credits & Refunds, Reports — and all of
  them together on Activity. Each entry shows what was done, by whom, and how
  long is left.
- **A retraction is refused rather than forced.** Every handler first checks the
  record still looks the way the action left it. If a payment was recorded
  against a reactivated account, or a restored credit was already spent, the
  operator is told to correct the record directly instead. Without that check a
  retraction would silently overwrite whatever happened in between, which is
  worse than having no undo at all.
- The retraction is claimed with a conditional update inside the transaction, so
  two administrators pressing Undo at once cannot both run the handler. A
  refused retraction rolls back the claim and leaves the window open.
- Retraction is administrator-only and writes an `UNDO_<ACTION>` audit entry. It
  does not ask for the administrator password again: the action being retracted
  already did, and restoring a record is the safer direction.
- **What undo cannot reach:** messages and documents already sent to a customer.
  Retracting a reactivation puts the money and status back but does not withdraw
  the reactivation calculation the customer received. The panel says so before
  the operator confirms.
- Deliberately not covered: deleting a customer, staff member, product or
  account. Those cascade to related rows, so restoring the parent alone would
  produce a misleading half-record. They keep the existing typed confirmation.
  Delivery status is also not covered because **Mark pending** already reverses
  it explicitly.

## Integrated Business Management

- Administrators open `/business` from the single **Business Management** sidebar item. The page keeps People, Payroll, Accounting, and Analytics together; these are sections of one GLV workflow, not separately activated modules.
- People uses the existing `Staff` record and adds leave requests with approve/reject decisions plus dated 1-to-5 performance reviews. Every write is administrator-only and audit logged.
- Payroll uses the existing staff monthly salary and `StaffSalaryPayment` history. Recording salary from Business Management uses the same transaction, validation, and staff-only salary SMS as the detailed Reports workflow.
- Accounting treats customer `Payment` rows as cash inflow and saved salary payments plus `BusinessExpense` rows as cash outflow. Staff deposits reconcile collections and are not counted again as revenue. Administrators can record dated expenses with category, payment method, reference, and notes; the expense cashbook can show all recorded expenses or filter by an inclusive date range. Use **Edit** on a row to correct it. Edits retain the original recorder and write before/after values plus the editor to the audit log.
- Analytics calculates the current month revenue, payroll paid and outstanding, operating expenses, net cash, headcount, pending leave, review average, and all-time cash position directly from those shared records. It also shows a six-month curved cash movement trend for collections, payroll, and expenses and a keyed donut of current-month expense categories. The cash movement chart is not an accounting profit statement.
- Apply migration `20260909183000_integrated_business_management` before deploying the route. The legacy version-1 database restore does not yet include leave, review, or expense tables. Do not use an old full-database restore as the recovery method for these records; retain database-level backups until a versioned restore upgrade is released.
- Verification: Prisma generate, TypeScript, lint, build, explicit migration deployment, authenticated `/business` review, and production error-log review.

## Retired Staff Inventory Details

- This is the *old* per-staff stock experiment, and is unrelated to the
  `/inventory` module described above. That module tracks company stock on hand
  per product; this one allocated stock to individual staff and is gone.
- Staff product inventory allocation has been deactivated.
- Staff, customer, account, product, report, notification, backup, and restore
  flows no longer create, consume, restore, export, or display staff stock.
- Historical production tables/columns from the old inventory experiment are not
  dropped automatically; they are left untouched to avoid destructive live data
  changes.
