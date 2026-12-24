from __future__ import annotations

from datetime import datetime
from pathlib import Path
from textwrap import dedent
from zipfile import ZIP_DEFLATED, ZipFile
from xml.sax.saxutils import escape


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "GLV_System_Documentation.docx"

NS = (
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" '
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
    'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"'
)


def t(value: object) -> str:
    return escape(str(value), {'"': "&quot;"})


def run(text: str, bold: bool = False, italic: bool = False, color: str | None = None) -> str:
    props = []
    if bold:
        props.append("<w:b/>")
    if italic:
        props.append("<w:i/>")
    if color:
        props.append(f'<w:color w:val="{color}"/>')
    rpr = f"<w:rPr>{''.join(props)}</w:rPr>" if props else ""
    return f"<w:r>{rpr}<w:t xml:space=\"preserve\">{t(text)}</w:t></w:r>"


def para(
    text: str = "",
    style: str = "Normal",
    bold: bool = False,
    italic: bool = False,
    color: str | None = None,
    keep_next: bool = False,
) -> str:
    keep = "<w:keepNext/>" if keep_next else ""
    return f"<w:p><w:pPr><w:pStyle w:val=\"{style}\"/>{keep}</w:pPr>{run(text, bold, italic, color)}</w:p>"


def mixed_para(parts: list[tuple[str, dict]], style: str = "Normal") -> str:
    return (
        f"<w:p><w:pPr><w:pStyle w:val=\"{style}\"/></w:pPr>"
        + "".join(run(text, **kwargs) for text, kwargs in parts)
        + "</w:p>"
    )


def page_break() -> str:
    return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'


def cell(content: str, width: int, shade: str | None = None, align: str = "top") -> str:
    fill = f'<w:shd w:fill="{shade}"/>' if shade else ""
    return (
        "<w:tc>"
        f"<w:tcPr><w:tcW w:w=\"{width}\" w:type=\"dxa\"/>"
        f"<w:vAlign w:val=\"{align}\"/>{fill}"
        '<w:tcMar><w:top w:w="80" w:type="dxa"/><w:left w:w="120" w:type="dxa"/>'
        '<w:bottom w:w="80" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tcMar>'
        "</w:tcPr>"
        f"{content}"
        "</w:tc>"
    )


def table(rows: list[list[str]], widths: list[int], header: bool = True) -> str:
    out = table_open(widths)
    for r_index, row in enumerate(rows):
        out.append("<w:tr>")
        for c_index, value in enumerate(row):
            shade = "E8EEF5" if header and r_index == 0 else None
            style = "TableHeader" if header and r_index == 0 else "TableText"
            out.append(cell(para(value, style=style, bold=(header and r_index == 0)), widths[c_index], shade))
        out.append("</w:tr>")
    out.append("</w:tbl>")
    return "".join(out) + para("", "Tiny")


def table_open(widths: list[int]) -> list[str]:
    grid = "".join(f'<w:gridCol w:w="{w}"/>' for w in widths)
    return [
        "<w:tbl>",
        "<w:tblPr>"
        '<w:tblStyle w:val="TableGrid"/>'
        '<w:tblW w:w="9360" w:type="dxa"/>'
        '<w:tblInd w:w="120" w:type="dxa"/>'
        '<w:tblBorders><w:top w:val="single" w:sz="4" w:color="DCE5DF"/>'
        '<w:left w:val="single" w:sz="4" w:color="DCE5DF"/>'
        '<w:bottom w:val="single" w:sz="4" w:color="DCE5DF"/>'
        '<w:right w:val="single" w:sz="4" w:color="DCE5DF"/>'
        '<w:insideH w:val="single" w:sz="4" w:color="DCE5DF"/>'
        '<w:insideV w:val="single" w:sz="4" w:color="DCE5DF"/></w:tblBorders>'
        "</w:tblPr>",
        f"<w:tblGrid>{grid}</w:tblGrid>",
    ]


def code_block(text: str, title: str | None = None) -> str:
    lines = []
    if title:
        lines.append(para(title, "DiagramTitle", bold=True))
    for line in dedent(text).strip("\n").splitlines():
        lines.append(para(line.rstrip(), "CodeBlock"))
    # The lines are already paragraph XML, so they go into the cell as-is.
    # Passing them through table() escaped them and printed raw XML.
    out = table_open([9360])
    out.append("<w:tr>" + cell("".join(lines), 9360) + "</w:tr></w:tbl>")
    return "".join(out) + para("", "Tiny")


def section(title: str, level: int = 1) -> str:
    return para(title, f"Heading{level}", keep_next=True)


def doc_xml(body: str) -> str:
    return (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f"<w:document {NS}><w:body>{body}"
        '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>'
        "</w:body></w:document>"
    )


def styles_xml() -> str:
    return """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/><w:qFormat/>
    <w:pPr><w:spacing w:after="120" w:line="300" w:lineRule="auto"/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/><w:color w:val="24342B"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:qFormat/>
    <w:pPr><w:spacing w:before="0" w:after="160"/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:b/><w:sz w:val="48"/><w:color w:val="17351F"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:qFormat/>
    <w:pPr><w:spacing w:after="240" w:line="300" w:lineRule="auto"/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="24"/><w:color w:val="64736A"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="Heading 1"/><w:qFormat/>
    <w:pPr><w:keepNext/><w:spacing w:before="360" w:after="200"/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:b/><w:sz w:val="32"/><w:color w:val="2E74B5"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="Heading 2"/><w:qFormat/>
    <w:pPr><w:keepNext/><w:spacing w:before="280" w:after="140"/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:b/><w:sz w:val="26"/><w:color w:val="2E74B5"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="Heading 3"/><w:qFormat/>
    <w:pPr><w:keepNext/><w:spacing w:before="200" w:after="100"/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:b/><w:sz w:val="24"/><w:color w:val="1F4D78"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="TableText"><w:name w:val="Table Text"/>
    <w:pPr><w:spacing w:after="40" w:line="280" w:lineRule="auto"/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="18"/><w:color w:val="24342B"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="TableHeader"><w:name w:val="Table Header"/>
    <w:pPr><w:spacing w:after="40" w:line="280" w:lineRule="auto"/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:b/><w:sz w:val="18"/><w:color w:val="17351F"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="CodeBlock"><w:name w:val="Code Block"/>
    <w:pPr><w:spacing w:after="20" w:line="260" w:lineRule="auto"/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="17"/><w:color w:val="17351F"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="DiagramTitle"><w:name w:val="Diagram Title"/>
    <w:pPr><w:spacing w:after="80"/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:b/><w:sz w:val="20"/><w:color w:val="176B3A"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Tiny"><w:name w:val="Tiny"/>
    <w:pPr><w:spacing w:after="60"/></w:pPr>
    <w:rPr><w:sz w:val="4"/></w:rPr>
  </w:style>
</w:styles>"""


def settings_xml() -> str:
    return """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:zoom w:percent="100"/>
  <w:defaultTabStop w:val="720"/>
  <w:characterSpacingControl w:val="doNotCompress"/>
</w:settings>"""


def rels_xml() -> str:
    return """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>"""


def document_rels_xml() -> str:
    return """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
</Relationships>"""


def content_types_xml() -> str:
    return """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>"""


def core_xml() -> str:
    now = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
    return f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>GLV Management System Documentation</dc:title>
  <dc:creator>Codex</dc:creator>
  <cp:lastModifiedBy>Codex</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">{now}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">{now}</dcterms:modified>
</cp:coreProperties>"""


def app_xml() -> str:
    return """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
  <Application>Codex OOXML Builder</Application>
  <DocSecurity>0</DocSecurity>
  <ScaleCrop>false</ScaleCrop>
  <Company>God's Love Ventures</Company>
</Properties>"""


def build_body() -> str:
    generated = datetime.now().strftime("%B %d, %Y")
    body: list[str] = []
    body.append(para("GLV Management System", "Title"))
    body.append(para("Detailed System Documentation and Operator Reference", "Subtitle"))
    body.append(table([
        ["Document", "System documentation"],
        ["Prepared for", "God's Love Ventures / GLV Management System operators"],
        ["Generated", generated],
        ["Workspace", r"C:\Users\andre\glv-management-system"],
        ["Stack", "Next.js 16 App Router, React 19, Auth.js v5, Prisma, Neon Postgres, Tailwind CSS"],
    ], [2200, 7160], header=False))
    body.append(para(
        "This document describes the current GLV Management System as implemented in the repository. It intentionally avoids secrets and shows environment variable names only.",
        "Normal",
        bold=True,
    ))
    body.append(page_break())

    body.append(section("1. Executive Overview"))
    body.append(para("GLV Management System is a business operations application for managing layaway customers, product accounts, installment payments, staff, procurement readiness, credits/refunds, reports, settings, notifications, audit logs, and admin support. The system is built as a server-rendered Next.js App Router application with Prisma-backed persistence in Neon Postgres."))
    body.append(table([
        ["Area", "What it does"],
        ["Customer operations", "Registers customers, assigns staff, creates product accounts, records payments, tracks balances, and keeps customer/account histories together."],
        ["Financial operations", "Records payments, generates receipt numbers, recalculates balances, creates overpayment credits, tracks salaries, and exports weekly Excel reports."],
        ["Procurement operations", "Shows products that should be bought when linked accounts reach at least 70% paid, including fully paid but undelivered accounts. Operators confirm the quantity actually bought and those units leave the list."],
        ["Staff operations", "Manages staff records, applications, salaries, permissions, login accounts, password reset, and staff-specific dashboards."],
        ["Control and governance", "Uses role/permission gates, audit logs, admin confirmations, settings, lifecycle rules, and protected server actions."],
    ], [2100, 7260]))

    body.append(section("2. High-Level Architecture"))
    body.append(para("Interactive popup dialogs are rendered in a portal at the document body so page transitions and table containers cannot shift them outside the viewport. Dialog panels are constrained to the visible screen height and scroll internally when their content is long. Focus moves into the opened dialog without scrolling, which prevents mobile browsers from leaving focus on an underlying select field."))
    body.append(code_block("""
    User Browser
       |
       v
    Next.js App Router pages and layouts
       |
       +--> Server Components read Prisma data for pages
       +--> Server Actions mutate customers, accounts, payments, products, staff, settings
       +--> Route Handlers expose auth, notifications, weekly export, health, AI support
       |
       v
    Auth.js v5 session and route authorization
       |
       v
    Prisma Client / Neon Postgres
       |
       +--> AuditLog records important business changes
       +--> Weekly Excel export composes data with ExcelJS
       +--> AI Support route optionally calls Groq when configured
    """, "Diagram 1: System Architecture"))
    body.append(table([
        ["Layer", "Key files", "Responsibility"],
        ["Presentation shell", "app/layout.tsx, components/app-shell.tsx, components/dashboard-nav.tsx", "Protected layout, sidebar navigation, role-specific menu visibility, notification badges, and authenticated role-scoped AI support bubble. The former floating calculator widget and the cloned per-table top scrollbar have both been removed; scrollbars are styled once in globals.css and tabbed pages share components/ui/tabs-nav.tsx."],
        ["Pages", "app/**/page.tsx", "Server-rendered module screens for dashboard, customers, accounts, payments, products, staff, reports, settings, activity, credits, and audit logs."],
        ["Mutations", "actions/*.ts", "Server Actions for authenticated business writes and audit logging."],
        ["Domain services", "lib/*.ts", "Shared business logic for auth config, reports, lifecycle, procurement, account creation, payment recording, settings, permissions, and utilities. lib/prisma.ts exports a lazy proxy so a build needs no database credentials."],
        ["Persistence", "prisma/schema.prisma, prisma/migrations", "Data model and migration history for Neon Postgres."],
        ["API routes", "app/api/**/route.ts", "Auth route, change-password, logout, notifications, weekly export, system health, and AI support."],
    ], [1900, 3100, 4360]))

    body.append(section("3. Data Model and Relationships"))
    body.append(code_block("""
    Staff 1 ───< Customer 1 ───< CustomerAccount >─── 1 Product
                                  |
                                  +──< Payment
                                  |
                                  +──< CustomerCredit

    Staff 1 ─── 0..1 User
    Staff 1 ───< StaffSalaryPayment
    Customer 1 ───< CustomerCredit
    User / system actions ───< AuditLog
    Setting stores singleton-like business configuration
    StaffApplication stores pending signup requests before staff/user creation
    """, "Diagram 2: Entity Relationship Overview"))
    body.append(table([
        ["Model", "Purpose", "Important fields"],
        ["User", "Login identity and role/permission carrier.", "email, password, role, staffId, permissions, mustChangePassword, online, lastSeenAt"],
        ["Staff", "Employee profile connected to customers, salaries, and optional user.", "code, fullName, email, phone, active, monthlySalary"],
        ["StaffApplication", "Public staff signup request awaiting admin review.", "fullName, email, phone, status, reviewedBy, reviewedAt"],
        ["Customer", "Person buying products through layaway.", "customerId, fullName, phone (primary SMS), alternativePhone, address, nationalId, staffId"],
        ["Product", "Sellable product or combo.", "name, category, costPrice, transportCost, layawayPrice, dailyAmount, duration, stockOnHand, active"],
        ["InventoryMovement", "One change to a product's stock on hand.", "productId, delta, reason, balanceAfter, note, accountId, createdBy, createdAt"],
        ["CustomerAccount", "A customer's product layaway contract.", "targetAmount, dailyAmount, totalPaid, balance, status, deliveryStatus, deliveredAt, deliveredWithBalance, balanceAtDelivery, deliveryNote"],
        ["Payment", "Installment payment record with generated receipt.", "receiptNo, accountId, amount, paymentDate, method, receivedBy"],
        ["CustomerCredit", "Overpayment or closure refund credit.", "amount, remainingAmount, status, source, accountId, paymentId"],
        ["StaffSalaryPayment", "Payroll payment tracking.", "staffId, amount, paymentDate, notes, paidBy"],
        ["AuditLog", "Immutable-style activity history for key changes.", "userId, action, entity, entityId, oldValue, newValue"],
        ["Setting", "Company, layaway, payroll, security, notification, theme, and system configuration.", "companyName, thresholds, prefixes, payrollDay, permissions-related defaults, status fields"],
    ], [1700, 3300, 4360]))

    body.append(section("4. Roles, Permissions, and Authentication"))
    body.append(para("Authentication uses Auth.js v5 credentials flow. Route authorization is centralized in the Auth.js authorized callback, with permission checks repeated in server pages, APIs and server actions. Users with mustChangePassword are redirected to /change-password until they complete the first-login reset. Admin and Staff accounts receive only explicitly assigned module permissions; only Super Admin bypasses the permission list. GLV AI Support applies the same grants to its data tools."))
    body.append(table([
        ["Role / permission", "Access pattern"],
        ["SUPER_ADMIN", "Full administrative role. Treated as admin throughout the UI and server checks."],
        ["ADMIN", "Only the checked module permissions on the user account; role name alone grants no module access. VIEW_REPORTS is read-only. Business Management, Notifications, SMS history and staff administration are Super Admin only."],
        ["STAFF", "Operational access to dashboard, activity, assigned customers/accounts/payments, and change-password."],
        ["MANAGE_CUSTOMERS", "Allows broader customer management beyond assigned staff ownership."],
        ["MANAGE_ACCOUNTS", "Allows account creation/correction/delivery operations beyond assigned ownership. Delivering before a plan is fully paid additionally requires Super Admin authority."],
        ["MANAGE_PAYMENTS", "Allows payment management, credits/refunds, and privileged payment workflows."],
        ["VIEW_REPORTS", "Allows read-only report access and weekly export. Salary/deposit mutations and undo in Reports are Super Admin only."],
        ["MANAGE_PRODUCTS", "Allows product catalog access, the procurement module, and the inventory module (receiving stock and correcting counts)."],
        ["MANAGE_STAFF", "Legacy permission value. Staff administration, applications, salary changes, and password resets are Super Admin only."],
        ["VIEW_AUDIT_LOGS", "Allows read-only audit log access."],
    ], [2300, 7060]))
    body.append(code_block("""
    Login
      |
      v
    Auth.js credentials provider validates user
      |
      v
    JWT callback stores id, role, permissions, staffId, mustChangePassword
      |
      v
    Authorized callback checks route
      |
      +--> no session: redirect to /login
      +--> must change password: redirect to /change-password
      +--> staff without permission: redirect to /dashboard
      +--> allowed: render protected route
    """, "Diagram 3: Authentication and Authorization Flow"))

    body.append(section("5. Module Catalog"))
    body.append(table([
        ["Module", "Route(s)", "What it does"],
        ["Public Home", "/", "Landing/public entry point for GLV."],
        ["Login", "/login", "Credentials login with Auth.js server action integration."],
        ["Forgot Password", "/forgot-password", "Password reset request UI."],
        ["Signup", "/signup", "Staff application submission before admin approval."],
        ["Change Password", "/change-password, /api/change-password", "First-login or forced password change; clears stale auth cookies after success."],
        ["Dashboard", "/dashboard", "Role-shaped summary: admins see animated semicircular KPI gauges where prior-period comparisons are available in a four-column desktop card layout from the large breakpoint, followed by a weekly collections-versus-deposits curved trend and keyed account-status donut; staff see scoped KPIs with their own deposit total and trend indicators. Deposit data comes from StaffDeposit by depositDate and does not represent additional customer revenue. Longer-period comparisons live in the trend chart."],
        ["Activity", "/activity", "Operational activity charts show administrator weekly collections as separate curved daily lines for each collecting staff member, with a keyed legend, plus account-status donuts and ranked dot plots. Staff views remain scoped and hide business financial values."],
        ["Customers", "/customers, /customers/new, /customers/[id], /customers/[id]/edit", "Customer CRUD, search/filtering, assignment, profile, account/payment history, and customer-level actions."],
        ["Accounts", "/accounts, /accounts/new, /accounts/[id]", "Product account creation, automatic terms, status, balance, delivery, corrections, lifecycle-gated cancellation/reactivation documents, payment entry, a payment-threshold filter for all eligible pending-delivery accounts, and installment-day progress."],
        ["Payments", "/payments, /payments/new", "Payment recording, receipt numbers, customer receipt communication, grouped history, deletion/recalculation, and staff-safe filtering."],
        ["Products", "/products, /products/new, /products/[id], /products/[id]/edit", "Catalog management, itemized quantities and unit costs, optional links to component inventory or existing stocked products, and procurement tab. Item costs sum to cost price; transport and layaway pricing remain separate."],
        ["Procurement", "/products?tab=procurement and /products/procurement/[productId]", "Buying list for products whose demand exceeds stock on hand. The per-product page is a read-only breakdown marking each account In stock or To buy."],
        ["Inventory", "/inventory, /inventory?tab=items, /inventory/items and /inventory/[productId]", "Open Components to count items in a floating, scrollable dialog without moving the inventory rows. Phones use stacked product cards. Individual items lists unique stock sources. Link and count creates a stock source or links an existing match without changing its count. Assembly records component deductions and finished stock receipts together."],
        ["Staff", "/staff, /staff/new, /staff/[id], /staff/[id]/edit", "Staff records, permissions, assigned work, salary tracking, deactivation, deletion, and password resets."],
        ["Staff Applications", "/staff/applications", "Admin review queue for signup requests."],
        ["Credits & Refunds", "/credits", "Open credits from overpayments or closures and refund tracking."],
        ["Reports", "/reports, /api/reports/weekly-export", "Admin reports, salary tracking, and Excel workbook export including procurement list. Report sections fill the available viewport; dense tables scroll within their own containers. Metric groups use a four-column desktop layout from the large breakpoint."],
        ["Audit Logs", "/audit-logs", "Read-only trail of important system actions."],
        ["Settings", "/settings?tab=..., /settings/legal", "Super Admin control panel for Company, Business Rules, Payroll, Security, Appearance, Product Categories, Data and System. Each tab saves only its own fields."],
        ["Notifications", "/notifications?tab=...", "Super Admin operational workspace with delivery channels, SMS provider configuration, manual broadcast, message templates, automatic rules, delivery queue and searchable SMS history. Legacy SMS URLs redirect here."],
        ["Notifications", "/api/notifications", "Attention counts for modules such as procurement, overdue/suspended accounts (overdue computed from the expected end date) and paid-off accounts awaiting delivery; sidebar clears opened notifications locally."],
        ["AI Support", "/api/support/assistant, lib/ai-support.ts, lib/ai-support-data.ts, components/ai-support-chat.tsx", "Authenticated Groq assistant with server-executed read-only tools, role-scoped customer data, linked sources, and private 90-day conversation history."],
        ["Health/Logout", "/api/system/health, /api/logout", "Basic health check and logout/cookie cleanup."],
    ], [1700, 2600, 5060]))

    body.append(section("6. Customer, Account, Payment, and Delivery Flow"))
    body.append(code_block("""
    Create customer
      |
      +--> assign staff and generate customer ID
      |
      v
    Create product account
      |
      +--> product sets target amount, daily amount, duration, expected end date
      |
      v
    Record installment payment
      |
      +--> generate receipt
      +--> increase totalPaid
      +--> reduce balance
      +--> complete account when balance reaches zero
      +--> create CustomerCredit for overpayment
      +--> write AuditLog
      |
      v
    Confirm delivery
      |
      +--> fully paid account: any account manager may confirm
      +--> balance still owing: admin only, reason required,
      |      any account status; balanceAtDelivery recorded, account stays open
      |
      +--> deliveryStatus becomes DELIVERED
      +--> stock on hand for the product decreases by one
      |      (admin "past handover": dated, no stock movement)
      +--> account leaves the procurement list
      |
      v
    Archive (daily 09:00 lifecycle job plus hourly post-response freshness guard; configured delay after delivery; 2 days when setting is zero)
      |
      +--> only COMPLETED + DELIVERED + zero balance is archived
      +--> an ARCHIVED account still owed its product returns to
      |      COMPLETED (awaiting delivery); one owing money returns to ACTIVE
      +--> archived plans still count as completed sales in every report
    """, "Diagram 4: Customer Account Lifecycle"))
    body.append(table([
        ["Flow step", "Server code", "Key controls"],
        ["Create customer", "actions/customers.ts, components/customer-form.tsx", "Possible matches by phone or name warn and may be overridden. Exact case-insensitive name plus normalized primary-phone matches are blocked server-side with instructions to contact an administrator; no merge occurs."],
        ["Create account", "actions/accounts.ts, lib/customer-account-creation.ts", "Uses selected product economics, creates expected end date and opening balance."],
        ["Account statement", "app/api/accounts/[id]/statement/route.ts, app/api/customer-statements/[token]/route.ts, actions/customer-statements.ts", "Every account has an authenticated PDF download. Admins can explicitly queue an audited SMS containing a private, point-in-time PDF link; SMS is sent only on action, with current primary phone, SMS-enabled and provider checks."],
        ["Automatic terms", "lib/customer-documents.ts, lib/customer-communications.ts", "Creates addressed terms after account creation and queues one customer channel when contact details exist."],
        ["Record payment", "actions/payments.ts, lib/payment-recording.ts", "Rejects closed/suspended/cancelled/completed accounts, generates receipt, updates balance/status, creates overpayment credit, and queues one receipt channel."],
        ["Delete payment", "actions/payments.ts", "Recalculates account totals and balance; restricted to permitted users."],
        ["Correct account price/product", "actions/accounts.ts", "Admin password confirmation, recalculates balances, can create credit when product/price drops below paid amount."],
        ["Confirm delivery", "actions/accounts.ts, lib/inventory.ts", "Fully paid accounts, COMPLETED or ARCHIVED, are confirmed by any account manager from the account page, the customer profile or the Accounts list (Awaiting delivery filter). Delivering with a balance owing requires an admin role, an explicit opt-in, and a stored reason; it records balanceAtDelivery and leaves the account open. It is available on every account status (canDeliverWithBalance in lib/account-lifecycle-rules.ts): only a positive balance and an undelivered product are required. On a Closed account it voids any OPEN ACCOUNT_CLOSURE_REFUND credit in the same transaction and lists it in the audit entry; on Cancelled, Suspended, Closed or Archived accounts the panel warns that payments are blocked until the status changes. Stock on hand drops by one and a DELIVERED movement is written. An admin can instead record a past handover with its date, which writes no stock movement because the unit already left. Reversing a delivery (Mark pending) returns a unit only when that account's last stock movement took one, and on an archived plan it is admin-only and moves the plan back to COMPLETED. If stock is already zero the delivery still records, the count floors at zero, and the operator is warned to correct it. Revalidates account/customer/product/inventory/dashboard screens."],
        ["Archive", "lib/account-lifecycle.ts, lib/account-lifecycle-rules.ts", "A daily 09:00 CRON_SECRET-protected job runs the lifecycle sweep; page and report requests register a post-response freshness guard that keeps active systems fresh at most hourly. A database lease coordinates instances. The setting deliveryTimeAfterCompletionDays controls the delay; zero keeps the two-day default. A completed, delivered, zero-balance account with no delivery date is archived immediately. Misfiled archived accounts return to the correct work list. Writes are conditional on the status read, so overlapping work cannot duplicate a closure credit."],
        ["Balance changes", "lib/payment-recording.ts, actions/accounts.ts", "Payment edit/delete/undo, price override and product correction share getStatusAfterBalanceChange: paying off completes a plan (an archived plan stays archived); owing again reopens a COMPLETED or ARCHIVED plan as ACTIVE so it can be collected."],
    ], [2200, 3100, 4060]))

    body.append(section("7. Product, Inventory, and Procurement Module"))
    body.append(para("Inventory and procurement are one loop. Inventory is the stored record of what is physically in the store room: Product.stockOnHand, backed by an InventoryMovement ledger row for every change. Procurement is a computed view over that record, not a separate table. It groups pending-delivery customer accounts by product when their payment progress reaches the effective procurement threshold, currently at least 70% paid including fully paid accounts that are not yet delivered, and then subtracts the units already in stock."))
    body.append(para("A product therefore appears on the buying list only when the units its customers are owed exceed the units on the shelf; a product whose stock covers its demand does not appear at all. Stock is allocated to the customers closest to finishing their plan first, so the unit on the shelf is reserved for whoever is due it soonest. The allocation rule is the pure function allocateStockToDemand in lib/procurement.ts, covered by scripts/inventory.test.ts."))
    body.append(para("The Accounts page includes a Payment threshold met (up to 100%) status filter. It selects every pending-delivery account at or above the configured procurement payment threshold, including fully paid accounts. The threshold defaults to 70 percent. Paid Progress displays installment days covered out of the plan duration. This day-based display is separate from the amount threshold used to qualify accounts for the filter. The threshold compares the actual amount paid with the account target in whole pesewas (cents): at 70 percent, GHS 210 paid toward GHS 1,840 (11.41 percent) is excluded and GHS 1,288.00 (exactly 70 percent) is included. Only pending-delivery accounts that are Active, Overdue, Dormant, Probation or Completed qualify; delivered, closed, archived, cancelled and suspended accounts are excluded. The page re-checks every row against this rule immediately before rendering, so a stale candidate list cannot show an under-threshold account, and the count and pagination reflect only the rows that pass. Stock allocation does not affect the Accounts filter; stock only determines which products and quantities appear on the Products procurement list."))
    body.append(para("Receiving stock is the action that closes the loop. On the procurement tab or the inventory page the operator presses Receive on a product row and enters the quantity bought; those units enter stock and the buying list reduces by exactly that quantity, so a partial purchase leaves the remainder listed. Delivery moves stock the other way, and a correction sets the count to what was actually on the shelf. Every movement is stored with its reason, the resulting balance, the person and the time, so any figure can be explained afterwards. Receiving and correcting both require MANAGE_PRODUCTS and are audit logged as RECEIVE_STOCK and CORRECT_STOCK. Because stock on hand is part of the shared procurement query, the products tab, the sidebar attention badge, the procurement Excel export, the weekly report sheet and the reports module all reduce together."))
    body.append(para("This replaced an earlier per-account procured flag and the hand-typed quantity-on-sale field, both dropped by migration 20260917100000_inventory_module. The flag marked units as bought but could not answer how many were actually held, so stock and demand could not be compared. Units marked procured and not yet delivered were converted into opening stock by that migration, attributed to system, so they would not be bought a second time."))
    body.append(code_block("""
    CustomerAccount
      |
      +--> status in ACTIVE / COMPLETED / OVERDUE / DORMANT / PROBATION
      +--> deliveryStatus is PENDING
      +--> totalPaid / targetAmount >= 70%
      |
      v
    Units owed, per Product
      |
      +--> subtract Product.stockOnHand, highest paid % served first
      |
      +--> covered by stock --> waiting for handover, NOT on the buying list
      +--> not covered      --> units to buy
      |
      v
    Products procurement tab + sidebar notification + weekly report sheet
      |    (a product whose stock covers its demand does not appear at all)
      |
      v
    Receive stock (quantity bought)
      |
      +--> Product.stockOnHand increases
      +--> InventoryMovement RECEIVED written with the new balance
      +--> buying list reduces by exactly that quantity
      |
      v
    Confirm delivery on the account completes the handover
      |
      +--> Product.stockOnHand decreases by one
      +--> InventoryMovement DELIVERED written, linked to the account
      +--> zero stock still delivers: floors at zero and warns the operator
    """, "Diagram 5: Inventory and Procurement Flow"))
    body.append(table([
        ["Procurement field", "Meaning"],
        ["Products to buy", "Number of products whose units owed exceed their stock on hand."],
        ["Units to buy", "Eligible pending-delivery accounts across all products, less the units already in stock."],
        ["In stock", "Units of that product currently held, shown beside the units to buy so the figure can be read at a glance."],
        ["Estimated total cost", "Sum of landed product cost for the units still to buy. Units covered by stock are not costed again."],
        ["Average paid", "Average payment progress across eligible accounts for that product."],
        ["Highest paid", "Highest payment progress across eligible accounts, used for sorting."],
        ["Receive", "Operator enters the quantity actually bought in a dialog on the product row. Those units enter stock and leave the buying list immediately."],
        ["Clearing rule", "A product leaves the buying list when stock on hand covers the units its customers are owed, or when delivery confirmation changes deliveryStatus to DELIVERED."],
        ["Movement reasons", "OPENING, RECEIVED, DELIVERED, RETURNED, and CORRECTION. Each row stores the signed change, the resulting balance, an optional note, the linked account where relevant, the person and the time."],
    ], [2300, 7060]))

    body.append(section("8. Staff, Applications, Salary, and Password Management"))
    body.append(para("Staff can enter through an application workflow or be created directly by an admin. Approved staff can receive a user account, staff code, permissions, and a temporary/reset password. Salary tracking records monthly salary obligations and salary payments for reports."))
    body.append(code_block("""
    Public signup
      |
      v
    StaffApplication PENDING
      |
      +--> Admin approves: create Staff + optional User + audit log
      |
      +--> Admin rejects: mark REJECTED + audit log
      |
      v
    Staff profile
      |
      +--> assigned customers/accounts/payments
      +--> monthly salary and salary payments
      +--> password reset and permission edits
    """, "Diagram 6: Staff Application and Management Flow"))
    body.append(table([
        ["Capability", "Details"],
        ["Staff list/detail", "Shows staff code, contact info, active status, assigned customers, and operational work."],
        ["Applications", "Admin queue for public signup requests with approve/reject outcomes."],
        ["Permissions", "Explicit module permissions control access for both Admin and Staff accounts. Super Admin alone receives the full permission bypass."],
        ["Salary", "Monthly salary stored on Staff; salary payment records support report balances and payroll summaries."],
        ["Password reset", "Admin reset produces temporary credentials and can require password change."],
        ["Deletion/deactivation", "Destructive staff operations are admin-gated and protected by confirmation logic where applicable."],
    ], [2100, 7260]))

    body.append(section("9. Credits, Refunds, Lifecycle, and Closure Rules"))
    body.append(para("Credits are created when a payment overpays an account or when lifecycle closure creates a refund credit after deducting the service fee. Lifecycle refresh checks active-like accounts and moves them toward DORMANT, PROBATION, or CLOSED based on inactivity."))
    body.append(table([
        ["Rule", "Current behavior"],
        ["Dormant", "Account becomes DORMANT after 21 days without payment activity."],
        ["Probation", "Account becomes PROBATION after 4 months without payment activity."],
        ["Closed", "Account becomes CLOSED after 6 months without payment activity."],
        ["Activity clock", "Inactivity is measured from the latest of start date, last payment date, and last reactivation date (CustomerAccount.reactivatedAt)."],
        ["Paid-off precision", "When a payment settles the remaining amount, the balance is set to exactly zero and the account becomes COMPLETED. Payment recording and lifecycle refresh treat floating-point residue up to 0.000000001 as zero; a backdated payment still uses its payment date for lifecycle timing."],
        ["Closure refund", "When closing with paid amount and no prior closure credit, the configured refund deduction is applied (32% when the saved setting is zero) and the remainder becomes an open credit."],
        ["Reactivation", "An admin may reactivate a DORMANT, PROBATION or CLOSED account once 6 months of inactivity have passed. The configured refund deduction (32% when zero) is charged against the paid amount, open closure-refund credits are voided, and reactivatedAt is stamped so the ladder restarts from that date."],
        ["Overpayment credit", "Payment amount beyond remaining balance creates CustomerCredit linked to the payment/account."],
        ["Refund action", "Credits can be marked refunded by permitted payment/admin users."],
        ["Retraction window", "Account reactivation, payment deletion, staff deposit deletion, salary deletion, and credit refunds are retractable by an administrator for 3 hours. Each writes a ReversibleAction row inside the action's own transaction; the reverse handler refuses when the record changed after the action rather than overwriting newer work. Retraction writes an UNDO_<ACTION> audit entry."],
    ], [2400, 6960]))

    body.append(section("10. Reports, Weekly Export, and Activity"))
    body.append(para("The reports page is organised as an anchor-navigated sequence of sections: Overview, Analytics, Staff Performance, Monthly Performance, Deposits, Salaries, and Products. Overview presents its figures in four labelled groups - Collections and Banking, Receivables and Exposure, Payroll, and Profitability - rather than one undifferentiated grid, and colours each figure by whether it is favourable, adverse, or worth watching. The wide ledger tables pin the staff or product column while the money columns scroll sideways."))
    body.append(para("The monthly staff report can be filtered by month and exported as PDF or Excel. It totals StaffDeposit records by deposit date and compares them with daily targets for every assigned account with a positive balance, except CANCELLED and CLOSED accounts. The target runs from the account start date through each day of the selected month; lifecycle status and expected end date do not stop it while money remains owed. The current month runs through today, and a future selected month shows its full target. The report shows active account count, target attainment, and new active accounts. Staff are ranked by current ACTIVE account count, matching the Active column in Staff Performance; all listed staff are included and ties share rank. Deposits, target attainment, and new active accounts do not change the rank. A new active account was created in the selected month and remains ACTIVE with a positive balance. Since account status history is not stored, historic target and active-account counts are reconstructed from current status and are estimates."))
    body.append(para("The Customers page offers PDF and Excel exports. Export reruns the selected search, staff and sort filters across the full result set rather than only the current page. It includes customer identity, primary SMS phone and alternative phone, assigned staff, account counts, active accounts, outstanding balance and products. Search matches either phone field. Staff exports remain limited to their own assigned customers; administrators may choose a staff filter or export all staff."))
    body.append(para("Customer profiles have a primary phone field and an optional alternative phone field. Customer SMS, including custom messages, continues to use only the primary phone. The alternative phone is stored for reference and is available in customer directory search and exports; it is not a fallback SMS recipient."))
    body.append(para("Reports combine customer/account/payment/staff/salary data into admin-facing summaries and an Excel workbook. A daily 09:00 CRON_SECRET-protected lifecycle job refreshes statuses, with post-response freshness guards during active use; the weekly export registers its guard before building sheets for executive summary, staff performance, accounts, weekly payment history, product profitability, procurement list, and weekly ledger."))
    body.append(code_block("""
    Report page
      |
      +--> getAdminReportSummary()
      +--> getWeeklyStaffPerformanceReport()
      |
      v
    Weekly export route
      |
      +--> register post-response lifecycle freshness guard
      +--> query staff, customers, accounts, payments, salaries, products
      +--> getProcurementList()
      |
      v
    Excel workbook
      |
      +--> Executive Summary
      +--> Staff Performance
      +--> Customer Accounts
      +--> Payment History
      +--> Product Profitability
      +--> Procurement List
      +--> Weekly Ledger
    """, "Diagram 7: Reporting and Export Flow"))
    body.append(table([
        ["Report component", "Purpose"],
        ["Admin report summary", "High-level business metrics, balances, status counts, salaries, collection data."],
        ["Staff performance report", "Ranks staff by collection and assigned account/customer activity."],
        ["Activity report", "Dashboard/activity charts and recent payment/customer/account signals."],
        ["Weekly Excel export", "Downloadable workbook intended for operations review and management reporting."],
        ["Procurement sheet", "Products ready to buy with quantity, costs, layaway price, average paid %, and highest paid %."],
    ], [2400, 6960]))

    body.append(section("11. Notifications, Customer Communications, and AI Support"))
    body.append(para("Staff profiles show a paginated audit log below Salary Payment History of recorded actions by the linked login. View Staff and View Audit Logs permissions are required. Ordinary page views are not recorded."))
    body.append(para("Product codes can be entered when creating a product or generated automatically. Product accounts have a unique number containing the permanent product code, creation year, and sequence. Product corrections retain the old number as a searchable alias. Apply the account number migration before releasing the application."))
    body.append(para("AI Support resolves a single GLV account number or internal account ID directly to permitted account details and links the account. It applies the same customer access scope as other support lookups. Internal staff IDs resolve to the staff profile for users with View Staff permission."))
    body.append(para("AI Support can search and explain audit events by date, action or internal ID. View Audit Logs is required. Related customer and staff names follow their access rules. Super Admins can see linked SMS status, where provider acceptance does not confirm handset delivery. Follow-up IDs can identify accessible customer, staff and account profiles."))
    body.append(para("For a lifetime paid-total question containing a GLV customer ID, AI Support directly sums the paid figures across all accessible product accounts, including archived accounts, and links the customer profile."))
    body.append(para("AI Support resolves the owner role using the same normalization as sign-in. Other administrators and staff retain their assigned permissions."))
    body.append(para("The system has computed in-app attention items for operators and persisted outbound customer messages. Customer documents and receipts queue exactly one enabled channel. Legal/document messages prefer email, then WhatsApp, then SMS; payment receipts prefer WhatsApp, then SMS, then email. With no email or phone, no outbound row is queued and staff use the in-system receipt/tracking record. Delivery preserves the selected channel and retries provider failures."))
    body.append(code_block("""
    AppShell loads protected page
      |
      v
    GET /api/notifications
      |
      +--> if user can manage products, compute procurement list
      |
      v
    Sidebar badge on Products
      |
      +--> click opens /products?tab=procurement
      +--> store local dismissal signature
      +--> hide same badge until count/label changes
    """, "Diagram 8: Notification Clear-on-Open Flow"))
    body.append(table([
        ["Feature", "Implementation"],
        ["Notification source", "app/api/notifications/route.ts"],
        ["Badge rendering", "components/dashboard-nav.tsx"],
        ["Dismissal storage", "components/app-shell.tsx localStorage key glv-dismissed-attention"],
        ["AI support", "Floating chat bubble for authenticated users; route calls Groq chat completions only when GROQ_API_KEY is configured. Production defaults to openai/gpt-oss-120b with openai/gpt-oss-20b fallback; both support tool use."],
        ["AI support scope", "Answers GLV workflow questions and can read customer account balances/recent payments, new customer counts by customer creation date, combined business snapshots, collection summaries, monthly staff performance, and portfolio totals. Business snapshots separate recorded customer payments from staff deposits and distinguish period measures from current account status. STAFF queries are restricted to currently assigned customers and own staff data; ADMIN and SUPER_ADMIN can query business-wide data. The chat renders common Markdown for readable emphasis, links, and lists."],
        ["AI support privacy and history", "Only minimum account/payment fields needed for the answer are sent to Groq; phone, email, address, and national ID are excluded. Conversations are private to the signed-in user and deleted after 90 days without activity by assistant use or the daily 03:00 UTC CRON_SECRET-protected retention job. Sources link to relevant app pages and show when data was checked."],
        ["AI support actions", "Read-only. The assistant cannot change records, send SMS, or perform privileged actions."],
        ["Customer message queue", "CustomerMessage records are created by lib/customer-communications.ts and dispatched by the notifications route or daily cron."],
        ["No-contact handling", "No message is queued; staff explain terms verbally and show the receipt/product tracking information."],
    ], [2300, 7060]))

    body.append(section("12. Settings Module"))
    body.append(para("Settings is the broad admin control panel. It persists company profile, layaway defaults, fees, procurement threshold, payroll defaults, receipt/customer/staff code prefixes, security toggles, theme settings, and system status labels. Notification channel and message operations are managed in the Notifications sidebar workspace. Effective rules are listed below; administration fee and commission percentages remain saved-only until their calculation bases are defined."))
    body.append(table([
        ["Settings group", "Examples", "Current use"],
        ["Company profile", "companyName, tradingName, tagline, phone, address, tax IDs", "Used for branding and records; visible in shell and settings."],
        ["Layaway rules", "installmentDurationDays, defaultDailyCollection, minimumDeposit, deliveryTimeAfterCompletionDays", "Minimum deposit is enforced on a plan's first payment; delivery setting controls the archive delay (two-day fallback when zero)."],
        ["Refunds", "refundDeductionPercent", "Applied to closure refunds and dormant-account reactivation charges; zero retains the 32% fallback."],
        ["Procurement", "procurementThresholdPercent", "Default and effective procurement readiness floor is 70%."],
        ["Payroll", "defaultMonthlySalary, commission fields, payrollDay", "Salary defaults and reporting support. Commission settings are saved-only until the calculation base and payroll treatment are defined."],
        ["IDs and receipts", "receiptPrefix, customerIdPrefix, staffCodeLength", "Receipt generation and ID/code helper logic."],
        ["Security", "passwordLength, sessionTimeoutMinutes, requirePasswordChange, twoFactorEnabled", "A sessionTimeoutMinutes value of 0 disables inactivity expiry; a positive value enforces that many idle minutes. Signing in clears any expired-session marker. Password-change and 2FA enforcement remain active."],
        ["Legal documents", "editable terms/cancellation/reactivation/receipt templates", "Terms are generated for new accounts and managed in Settings; lifecycle calculations are account-stage gated."],
        ["Notifications", "email/sms/WhatsApp toggles", "Controls the live one-channel customer queue. Provider credentials are required for delivery."],
        ["Appearance/status", "theme, colors, loadingAnimation, currentVersion, databaseStatus", "Stored and partly consumed in UI branding/status surfaces."],
    ], [1900, 3000, 4460]))

    body.append(section("13. Auditability and Data Safety"))
    body.append(para("The system records audit logs for major business writes. Important destructive or financial operations are gated by roles, permissions, staff ownership checks, admin password confirmation, confirmation text, or transaction boundaries. Staff-facing data is shaped server-side so restricted financial totals are not merely hidden in the UI."))
    body.append(table([
        ["Control", "Where it appears"],
        ["Server-side auth", "auth config, page/session checks, server actions"],
        ["Permissions", "UserPermission enum and hasPermission checks"],
        ["Ownership restrictions", "Staff can act on assigned customers/accounts unless broader permission exists"],
        ["Transactions", "Payments, account corrections, staff/customer/product destructive flows, lifecycle closure"],
        ["Audit logs", "Create/update/delete/payment/lifecycle/settings/staff actions"],
        ["Credential safety", "Secrets are environment variables; documentation must never print values."],
        ["Duplicate-submission prevention", "Every form submit control disables itself and shows a pending state while its server action runs (components/ui/submit-button.tsx for shadcn Button, components/ui/plain-submit-button.tsx for bespoke button markup, both backed by useFormStatus), so a slow request can no longer be triggered twice by repeated clicks. Payment, customer, and account creation additionally carry a client-generated Idempotency-Key so a resubmitted request cannot create a second record server-side."],
    ], [2200, 7160]))

    body.append(section("14. Deployment, Verification, and Operations"))
    body.append(para("Geist Sans and Geist Mono are bundled under app/fonts and loaded with next/font/local. Builds do not need network access to Google Fonts. Preserve app/fonts/OFL.txt with the font files when updating them."))
    body.append(table([
        ["Command", "Purpose", "Current note"],
        ["npm run lint", "ESLint project check.", "Passed in latest verification."],
        ["npx tsc --noEmit", "TypeScript check without emitting files.", "Passed in latest verification."],
        ["npx next build", "Next production build without migration deploy.", "Passed in latest verification."],
        ["npm run build", "Runs prisma generate and next build.", "Does not deploy migrations."],
        ["npm run db:deploy", "Deploy migrations explicitly before a dependent release.", "Use DATABASE_URL_UNPOOLED from a trusted operator environment; do not use the port 6543 transaction pooler."],
        ["npm run seed", "Run Prisma seed script.", "Use only when intentionally bootstrapping data."],
    ], [1900, 3400, 4060]))
    body.append(para("Environment variable names used by the system include DATABASE_URL, AUTH_SECRET, AUTH_URL, GROQ_API_KEY, GROQ_MODEL, MNOTIFY_API_KEY, MNOTIFY_SENDER_ID, and CRON_SECRET. Values are intentionally omitted from this document."))

    body.append(section("15. Important Caveats and Known Follow-Ups"))
    body.append(table([
        ["Item", "Current status / recommendation"],
        ["Screenshots", "Live authenticated screenshots were not embedded because the in-app browser connector failed in this Windows session before opening. Diagrams are included instead."],
        ["Settings effectiveness", "Many settings persist today; verify downstream consumers before claiming a setting changes behavior."],
        ["Notification persistence", "Notifications clear locally by signature; there is no database notification/read model yet."],
        ["AI support external service", "Live AI answers require GROQ_API_KEY and an available GROQ_MODEL; production uses openai/gpt-oss-120b with openai/gpt-oss-20b fallback. Questions and approved minimum query results are sent to Groq; account data is not written back by the assistant."],
        ["Prisma package config", "Prisma warns that package.json#prisma is deprecated for Prisma 7; not currently blocking."],
        ["Database reachability", "Full build and migration deploy require Supabase connectivity through the correct pooler."],
        ["Unstaged local file", "app/page.tsx had an unrelated local edit at the time this documentation was generated; it is not part of the pushed procurement/reporting release."],
    ], [2400, 6960]))

    body.append(section("16. Automatic SMS Notifications"))
    body.append(para("BMS Africa provides SMS using the mNotify Quick Bulk SMS API. Configure MNOTIFY_API_KEY, MNOTIFY_SENDER_ID (approved GLV sender GODS LOVE V), and CRON_SECRET server-side. Apply the SmsNotification migration, 20261203100000_sms_customer_staff_reassignment_template, 20261203130000_sms_staff_customer_assignment_template, 20261203140000_staff_login_link_sms_template, and 20261204110000_editable_account_statement_sms_templates before enabling dependent SMS features. Never expose the API key or log request URLs containing it."))
    body.append(para("Super administrators configure twelve database-backed message templates in Notifications > Message templates. The Notifications workspace is organized into Channels, Broadcast, Message templates, Automatic rules, Delivery queue and SMS History tabs. Template tabs group the twelve messages by audience: Customer Messages, Staff Messages, and Business and Payroll. Delivery Queue includes an All Types tab and a separate tab for each notification type, filtering the latest 100 messages without altering queue items or retry behavior. The templates are Salary payment, Customer welcome, 70% progress, Missed payment, Weekly summary - target met, Weekly summary - below target, Weekly staff performance, Customer staff reassignment, New customer assigned to staff, Staff login link, Customer account statement, and Account balance summary. The page lists the placeholders permitted for each event, renders a sample preview including the support footer, validates a 612-character maximum, and can restore all defaults. The reassignment template accepts customerName, staffName, staffCode and staffPhone and is used for single and bulk assignment changes. The New customer assigned to staff template accepts customerName, customerId and customerPhone, and sends the newly assigned staff member the customer name, GLV ID and primary phone. The Staff login link template accepts staffName, staffEmail and signInUrl; it is sent when a staff login is created and can be resent from the staff profile by a Super Admin. It directs the already-created account to sign in, never includes its temporary password, and uses NEXT_PUBLIC_APP_URL or the production GLV URL. Saved templates apply to newly queued messages; existing queue rows keep their original message snapshot. Admins can also compose and send a one-off plain-text SMS from a customer's profile; it does not use a template, checks that SMS is enabled and BMS is configured, queues only after explicit submission, and writes the actor, recipient and body to the audit log. The action is idempotent per rendered form and appears as CUSTOMER_CUSTOM_MESSAGE in Notifications > Delivery queue. The status there and in BMS indicates provider processing; ACCEPTED does not prove handset delivery. This custom path does not change receipt, WhatsApp or automatic message triggers. Salary resolves to the staff member on the salary payment. Customer templates resolve to the qualifying customer. A weekly performance message is queued only for the staff member whose deposit for the immediately previous completed week was just recorded; the collection amount and target percentage use that staff member's assigned customer payments, while rank uses currently active account counts. If that exact deposit is deleted before dispatch, the queued message is cancelled. A message recipient without a usable phone is skipped; no fallback number is used. The new staff-assignment alert can still be sent when the customer primary phone is missing, and then identifies it as not recorded. Staff login link SMS is queued when an active login is created if SMS is enabled and the staff phone is valid; Super Admins can resend from the profile. It contains the sign-in link and staff email, not the temporary password; share that password separately. `/signup` is the staff application form and is not used for existing staff accounts."))
    body.append(para("Each account details page offers Download statement PDF to authenticated users who can open that account. The live download includes customer and product references, the agreed total, current paid and balance amounts, and that account's dated payment history. Administrators can choose Send statement by SMS and preview the recipient and amounts first. They can send a full statement PDF link with payment history, or a balance-only SMS with paid-so-far and remaining-balance amounts and no PDF or payment history. Only an explicit confirmation queues the audited message; the full statement is snapshotted and linked privately. GLV compares the account against the preview and stops for a refreshed review if the account changed. No SMS is triggered by viewing or downloading. Sending requires the SMS master switch, configured provider and valid customer primary phone. The statement snapshot is retained if its account is deleted, but is removed when its customer record is deleted. The SMS queue types are CUSTOMER_ACCOUNT_STATEMENT and CUSTOMER_ACCOUNT_BALANCE_SUMMARY; both appear in customer SMS history with distinct labels. Provider acceptance does not prove handset delivery."))
    body.append(para("Super administrators can edit the Customer account statement and Account balance summary SMS templates in Notifications > Message templates. The statement template can insert the customer's first name, product, current balance and secure statement URL. The balance summary template can insert the customer's first name, product, amount paid and remaining balance; it does not include payment history or a document link. Template edits apply to messages queued after saving."))
    body.append(para("Admins can send a one-off, plain-text SMS from a customer profile. The server action requires an administrator, an enabled SMS setting, a valid customer phone and a configured BMS provider. It queues only after an explicit submit, uses an idempotency token, and audit-logs the sender, recipient and text. The message appears in Notifications > Delivery queue as CUSTOMER_CUSTOM_MESSAGE; ACCEPTED means the provider accepted it, not that it reached the handset. For new receipt/document messages, configured WhatsApp is preferred for payment receipts; when unavailable, SMS is selected if enabled and configured, using Twilio SMS when configured or BMS otherwise. Other customer messages keep email-first preference. Existing WhatsApp queue rows remain on their original channel and are not automatically rerouted or replayed."))
    body.append(para("When an administrator changes a customer's assigned staff member, GLV queues a customer SMS naming the newly assigned staff member and their phone number. Bulk reassignment sends one customer notice and one new-staff alert for each customer whose staff assignment changed. The staff alert contains the customer full name, GLV ID and primary phone. SMS must be enabled. The customer-facing reassignment notice requires valid Ghana phone numbers for both customer and staff. The new-staff alert requires a valid phone for that staff member; it includes not recorded when the customer primary phone is missing. If a recipient number is unusable, only that recipient’s notice is skipped and the staff assignment still saves. If the customer is reassigned again before delivery, the stale notice is cancelled. Every outbound SMS, including staff and custom messages, ends with 'For support, contact 0549565816.' The footer is added once to BMS and Twilio SMS. Email and WhatsApp messages are unchanged."))
    body.append(para("The weekly summary has two wordings and the system picks one per customer. The expected weekly amount is the daily amount of every plan with money still owed, except CANCELLED and CLOSED accounts, multiplied by seven. Paying at or above that amount sends the target-met wording. Paying less sends the below-target wording, which carries the expected amount and the shortfall and refers the customer to their assigned staff member. The praise wording is therefore never sent to a customer who fell short. The comparison is performed in pesewas so floating-point noise cannot turn an exact week into a shortfall, and a customer with no collecting plan counts as on target."))
    body.append(para("Default message text is branded Rock Frost Group, while every staff/customer name placeholder renders only the first whitespace-delimited name. The BMS handset sender is Rock Frost, which fits the provider's 11-character limit and must be approved in the BMS account before production configuration."))
    body.append(para("A saved salary payment queues one staff SMS. A new product account queues one welcome SMS at its start date. Payment totals at or above 70 percent queue one milestone SMS per account. Payment edits also check the milestone. No historical salary or welcome messages are backfilled. These alerts always use SMS, independently of the existing document and receipt channel preference."))
    body.append(para("Recording a staff deposit triggers the weekly customer summary. For that staff member, GLV totals each customer's Payment records from Monday through Sunday across all product accounts and queues one summary only for customers whose total is greater than zero. The dedupe key combines staff, customer and week. Another deposit cannot duplicate an accepted message, but it can refresh a summary that is still Pending or Failed. Customers never receive another staff member's totals."))
    body.append(para("A StaffDeposit dated in the current or immediately preceding Monday-to-Sunday week queues one performance message for that staff member only. The depositDate, including a Sunday backdate, determines the reporting week; the deposit amount is only a send trigger and does not determine performance or rank. The message waits until Monday 08:00 Ghana time. A late deposit entered after that time is sent after the recording transaction commits. The protected /api/cron/weekly-staff-performance job runs every Monday at 08:00 UTC and dispatches due performance messages; figures are refreshed immediately before dispatch so late-recorded Weekly Recorded payments are included. A unique staff-and-week key prevents repeats, and deleting the specific trigger deposit before dispatch cancels the message. The performance figure matches Weekly Recorded in Reports: the sum of Payment.amount rows dated in the reporting week for accounts assigned to the staff member. Rank uses each staff member's currently active account count, matching the Active column in Reports > Staff Performance. All active staff are included, even with zero active accounts; ties share a rank. Recorded payments and target achievement remain in the message but do not determine rank. Monthly Staff Performance uses the same active-account rank basis, while monthly deposits, targets, attainment and new active accounts remain separate reported measures. Staff members with no target receive N/A for achievement. Weekly targets include all assigned accounts with a positive balance except CANCELLED and CLOSED, regardless of lifecycle label or expected end date. The previous week uses accounts started by that Monday, and the following week's target is the sum of daily amounts multiplied by seven for accounts started by that Monday. A monthly report prorates from each account's start date through the reporting period. Missing or unusable staff phone numbers are skipped."))
    body.append(para("Active and overdue accounts with a positive balance qualify for reminders after fourteen full days (two weeks) without payment, and at most once per further two-week period thereafter, so the sequence is day 14, day 28, day 42. The later of account start, latest payment date and latest payment entry time anchors the interval. Backdated entries restart it. Other lifecycle statuses are excluded. The Missed payment template supports staffName, resolved to the first name of the staff member assigned to that customer. The protected /api/cron/sms-notifications job runs at 09:00 UTC daily, queues reminders and dispatches up to 100 messages in groups of five. Authenticated activity and qualifying mutations also dispatch pending messages. Monitor backlog and schedule more frequent runs if volume requires it."))
    body.append(para("SMS History and Delivery queue show the provider HTTP status and a recognized rejection category when available. Raw responses are not saved. Check BMS or contact mNotify support for unrecognized errors. Existing failures retain their original details. Verify unknown outcomes before retrying."))
    body.append(para("Review broadcast locks the message while retaining it for submission. Choose Edit message to revise it before queuing or scheduling. An empty-message validation error queues nothing."))
    body.append(para("The Notifications sidebar workspace lets Super Administrators enable or pause automatic SMS, configure email and WhatsApp channels, verify provider/API/sender configuration, review automatic rules, inspect the latest 100 queue records, retry definitive failures, send manual broadcasts, edit templates, and search SMS history by customer name, GLV ID or phone. History can be filtered by date, type and status and includes staff assignment alerts. Accepted is provider acceptance, not handset delivery. The queue records unique event keys within the business transaction. Conditional claims prevent concurrent workers sending the same item. Before dispatch, source existence, account eligibility and current phone are checked. Correct missing phones or provider errors before Retry. Provider acceptance is labelled ACCEPTED, not confirmed handset delivery. Check BMS campaign history using the saved campaign ID. Rate limits retry after one hour, up to five attempts. Timeouts and interrupted workers become UNKNOWN and require reconciliation rather than blind resending. Restored pending or processing messages become UNKNOWN. Disabling SMS pauses the queue."))
    body.append(para("Super Administrators can manually broadcast a plain-text SMS from Notifications > Broadcast to all customers with valid primary phone numbers or active staff with valid phone numbers. The page shows an eligible-recipient count, adds the standard support footer and requires a final review of the audience and exact text. Choose Send now or schedule a future date and time in Ghana time. The server rechecks permissions, SMS settings, provider configuration, phone eligibility and the 612-character limit, then queues the messages and records an audit entry including the selected send time. Alternative customer numbers are not used. Immediate messages dispatch in batches after the page responds. Scheduled messages remain pending until due; a CRON_SECRET-protected job checks every five minutes and dispatches only manual customer/staff broadcasts, normally within five minutes of the chosen time. This does not change automatic SMS timing. Provider and channel configuration, templates, automatic rules, delivery queue, scheduled broadcasts, and SMS History are all grouped under the Notifications sidebar destination. General Settings no longer contains the notification module. Review BMS campaign history for delivery confirmation; ACCEPTED means provider acceptance only."))
    body.append(para("Implementation checks use mocked provider/database tests in scripts/sms.test.ts, TypeScript, lint and a build without migration deployment. Production migration, credentials, authenticated UI and real delivery must be verified separately before activation is considered complete."))

    body.append(section("17. Integrated Business Management"))
    body.append(para("The administrator-only /business workspace presents People, Payroll, Accounting and Analytics as four connected sections of one GLV workflow. It uses the existing Staff, Payment and StaffSalaryPayment records and adds leave requests, performance reviews and operating expenses. In Accounting, administrators can review the full expense history or filter by date range, and edit a cashbook entry to correct a mistake; each edit stores before and after values and the editor in the audit log. No module activation or duplicate employee setup is required."))
    body.append(table([
        ["Section", "Shared records and behavior"],
        ["People", "Existing staff directory plus leave requests, approve or reject decisions, and dated performance reviews scored 1 to 5."],
        ["Payroll", "Existing monthly salary and salary payment history. Recording payment retains validation, audit logging and the staff-only salary SMS."],
        ["Accounting", "Customer payments are cash inflow. Salary payments and BusinessExpense records are cash outflow. Staff deposits reconcile collections and are not counted twice. Administrators can review expenses across all dates or a selected date range and edit entries; edits are audit logged with before and after values."],
        ["Analytics", "Current month revenue, payroll paid and outstanding, expenses, net cash, headcount, pending leave, review average and all-time cash position. A six-month curved cash-movement chart compares customer collections, payroll and expenses; a keyed donut shows current-month expense categories. Net cash is not accounting profit."],
    ], [1900, 7460]))
    body.append(para("Apply migration 20260909183000_integrated_business_management before deploying the page. The version 1 application backup and restore workflow does not yet contain leave, performance review or business expense tables. Retain database-level backups and do not rely on an older application backup to recover these records until a versioned restore upgrade is released."))

    body.append(section("Appendix A. Source File Map"))
    body.append(table([
        ["Area", "Representative files"],
        ["Pages", "app/dashboard/page.tsx; app/customers/page.tsx; app/accounts/page.tsx; app/payments/page.tsx; app/products/page.tsx; app/staff/page.tsx; app/reports/page.tsx; app/settings/page.tsx"],
        ["Server actions", "actions/customers.ts; actions/accounts.ts; actions/payments.ts; actions/products.ts; actions/staff.ts; actions/settings.ts; actions/salaries.ts; actions/applications.ts"],
        ["Domain libraries", "lib/auth.config.ts; lib/reports.ts; lib/weekly-excel-report.ts; lib/procurement.ts; lib/payment-recording.ts; lib/customer-account-creation.ts; lib/account-lifecycle.ts"],
        ["UI components", "components/app-shell.tsx; components/dashboard-nav.tsx; components/customer-form.tsx; components/account-form.tsx; components/payment-form.tsx; components/product-form.tsx; components/dashboard-analytics.tsx; components/activity-analytics-charts.tsx; components/reports/chart-primitives.tsx (shared SVG curved trend, comparison line, donut, dot plot, tooltip, and legend charts); components/reports/meter-gauge.tsx; components/reports/analytics-charts.tsx"],
        ["API routes", "app/api/notifications/route.ts; app/api/reports/weekly-export/route.ts; app/api/support/assistant/route.ts; app/api/change-password/route.ts; app/api/system/health/route.ts"],
        ["Data model", "prisma/schema.prisma; prisma/migrations/*"],
    ], [2000, 7360]))
    return "".join(body)


def write_docx() -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(OUT, "w", ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", content_types_xml())
        z.writestr("_rels/.rels", rels_xml())
        z.writestr("docProps/core.xml", core_xml())
        z.writestr("docProps/app.xml", app_xml())
        z.writestr("word/_rels/document.xml.rels", document_rels_xml())
        z.writestr("word/styles.xml", styles_xml())
        z.writestr("word/settings.xml", settings_xml())
        z.writestr("word/document.xml", doc_xml(build_body()))
    print(OUT)


if __name__ == "__main__":
    write_docx()
