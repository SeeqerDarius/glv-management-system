import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent / ".docx_deps"))

from PIL import Image
from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parent
SCREENSHOTS = ROOT / "screenshots"
PREPARED = ROOT / "prepared_screenshots"
OUTPUT = ROOT / "GLV_Management_System_Training_and_Feature_Guide.docx"

GREEN = RGBColor(23, 107, 58)
DARK = RGBColor(23, 53, 31)
LIME = RGBColor(183, 235, 85)
MUTED = RGBColor(92, 108, 98)
LIGHT = RGBColor(239, 249, 221)
RED = RGBColor(153, 27, 27)


SECTIONS = [
    ("Business Dashboard", "01-dashboard.png",
     "Provides an executive view of customers, staff, accounts, collections, deposits, receivables, product exposure, payroll, refunds, and projected profitability. Administrator KPI cards use a compact four-column desktop layout, followed by curved weekly lines comparing customer collections with staff deposits and a keyed donut showing account status shares. Staff see scoped KPI indicators and their own deposit trend.",
     "Use it as the daily starting point for assessing business position and identifying areas that need attention. Read the chart keys to distinguish customer payments from staff deposits: deposit timing can differ and deposits are not new revenue. Administrator KPI cards show current values; use the trend charts for period comparisons. Staff indicators compare dated values where reliable historical records exist."),
    ("Activity Monitoring", "02-activity.png",
     "Summarises recent customer, account, and payment activity. Administrators can compare weekly daily collection trends using a separate curved line for each staff member, with a legend identifying each line.",
     "Use it for operational awareness, follow-up, and quick investigation of newly recorded work. Staff users see only their own payment-count trend; collection amounts remain restricted to administrators."),
    ("Customer Directory", "03-customers.png",
     "Centralises customer records with search, sorting, assignment, account counts, quick actions, and PDF/Excel exports.",
     "Use it to locate customers, review ownership, open profiles, create accounts, manage assignments, or export all results matching the current filters across every page."),
    ("Customer Profile", "24-customer-profile.png",
     "Combines customer identity, primary and alternative phone numbers, assigned staff, accounts, payment progress, credits, delivery status, and account actions in one profile. The primary phone is used for SMS; the alternative phone is stored for reference.",
     "Use it when assisting a specific customer or reviewing the customer’s complete relationship with GLV. Keep the SMS recipient in the primary phone field and use the alternative field for an additional contact number."),
    ("Create Customer", "14-create-customer.png",
     "Captures customer details including the primary SMS phone, an optional alternative phone, and staff responsibility.",
     "Use it for onboarding. The primary phone remains the SMS recipient; the alternative phone is retained for reference."),
    ("Edit Customer", "28-edit-customer.png",
     "Allows authorised users to correct or update customer information without recreating the record.",
     "Use it when contact, address, identity, or assignment information changes."),
    ("Account Management", "04-accounts.png",
     "Lists customer product accounts with balances, progress, lifecycle status, delivery state, filters, and payment shortcuts.",
     "Use it to monitor active agreements, overdue exposure, completed accounts, and account-level actions."),
    ("Account Details", "25-account-details.png",
     "Shows the complete financial and operational history of a single product account, including payments, balance, delivery, credits, lifecycle controls, and statement actions.",
     "Use Download statement PDF for the current account balance and payment ledger. Administrators can send the same point-in-time statement as a secure PDF link by SMS; delivery status appears in SMS history."),
    ("Create Customer Account", "15-create-account.png",
     "Creates a layaway account by linking a customer to a product and automatically calculating the applicable terms.",
     "Use it for first and additional customer accounts. After creation, the same customer can be carried forward to create another account."),
    ("Payments Ledger", "05-payments.png",
     "Organises recorded collections by staff and customer, with receipt, method, amount, date, credit, search, and filtering information.",
     "Use it to verify collections, locate receipts, review payment history, and investigate recorded amounts."),
    ("Payment Recording Popup", "32-payment-popup.png",
     "Records a payment without leaving the current operational page, reducing repeated page loading during collection entry.",
     "Use it to select an account, enter the amount, date, method, and notes, then confirm the payment and receipt."),
    ("Full Payment Form", "16-record-payment.png",
     "Provides the complete standalone payment-entry workflow for selecting customers and eligible accounts.",
     "Use it when starting payment recording from a general shortcut rather than a specific customer or account."),
    ("Credits and Refunds", "06-credits-refunds.png",
     "Tracks overpayments, closure refunds, remaining credit, and resolution status.",
     "Use it to control money owed back or available to customers and to preserve an auditable refund process."),
    ("Product Catalogue", "07-products-catalog.png",
     "Maintains product pricing, cost, transport, layaway terms, images, profitability, and active status.",
     "Use it to manage the commercial rules that drive customer accounts and profit calculations."),
    ("Product Details", "26-product-details.png",
     "Explains the pricing and profitability of a single product and provides access to its linked operational information.",
     "Use it to validate product economics before selling or procuring additional units."),
    ("Create Product", "17-create-product.png",
     "Captures product cost, pricing, category, image, duration, and daily installment rules.",
     "Use it to introduce a product into the catalogue with consistent financial terms."),
    ("Edit Product", "29-edit-product.png",
     "Allows authorised correction of product descriptions, pricing inputs, images, and operating rules.",
     "Use it when the commercial terms or product presentation changes."),
    ("Procurement Overview", "08-procurement.png",
     "Lists products whose customers are owed more units than the store room currently holds, so it shows only what still has to be bought.",
     "Use it to plan a buying trip from customer commitments and money already collected, then receive the stock so the list reflects what is still outstanding."),
    ("Procurement Details", "31-procurement-details.png",
     "Shows the customer accounts contributing to procurement demand for a selected product, marking each one In stock or To buy.",
     "Use it to validate quantities, collection progress, and the evidence behind a procurement decision. It is a read-only breakdown; receive stock from the Procurement List tab or the Inventory page."),
    ("Inventory", "36-inventory.png",
     "Shows how many units of each product are physically in the store room, how many customers are owed, and how many still have to be bought.",
     "Use it to receive purchased stock, correct a shelf count after a stock take, and check the stock value held."),
    ("Inventory Movements", "37-inventory-movements.png",
     "Lists every change to stock: units received, units delivered to customers, reversals, and corrections, each with the person, the time, the reason and the resulting balance.",
     "Use it to explain any stock figure, investigate a discrepancy, and trace who changed a count and why."),
    ("Staff Management", "09-staff.png",
     "Maintains staff records, roles, permissions, status, customer assignments, inventory, and access-related actions.",
     "Use it to administer the workforce and control what each user can see or manage."),
    ("Staff Profile", "27-staff-profile.png",
     "Combines staff identity, assigned customers, performance information, permissions, and related operational records.",
     "Use it for staff supervision, responsibility reviews, and access-control decisions."),
    ("Create Staff", "18-create-staff.png",
     "Registers a staff profile with the core information needed for assignment and system access.",
     "Use it during onboarding before creating or linking the corresponding user account."),
    ("Edit Staff and Permissions", "30-edit-staff.png",
     "Allows authorised administrators to maintain staff details and module permissions for Admin and Staff accounts.",
     "Each checked permission grants its module. Reports access is read-only; only Super Admins can change report records. Audit Logs require the explicit audit permission. GLV AI Support follows the same data permissions. Super Admins retain full access."),
    ("Financial Intelligence and Reports", "10-reports.png",
     "Combines business performance, weekly staff collections, physical deposits, shortage or surplus, payroll, product profitability, and Excel export. The page opens with a section menu and groups the headline figures under Collections and Banking, Receivables and Exposure, Payroll, and Profitability in a compact four-column desktop layout from the large breakpoint. Sections fill the available mobile width, and dense tables scroll inside their own containers.",
     "Use it for weekly control meetings, staff accountability, salary tracking, reconciliation, and management reporting. Jump straight to a section from the menu under the page title, and read each group together rather than card by card."),
    ("Audit Logs", "11-audit-logs.png",
     "Records important system actions with user, entity, action, and timing information.",
     "Use it to investigate changes, support accountability, and demonstrate operational traceability."),
    ("My Profile", "12-profile.png",
     "Provides personal profile information and controlled requests for sensitive profile changes.",
     "Use it to review account identity, request permitted updates, and access personal security controls."),
    ("Profile Change Approvals", "20-profile-approvals.png",
     "Allows authorised administrators to review pending email and profile-image change requests.",
     "Use it to keep sensitive identity changes controlled rather than immediately self-approved."),
    ("System Settings", "13-settings.png",
     "Centralises company identity, business rules, payroll, security, appearance, product categories, and data administration. Notifications has a separate operational workspace in the sidebar.",
     "Use it for system-wide administration, including addressed Terms and Conditions. Each tab has its own Save button and saves only that tab, so finish one tab before moving to the next. Changes here can affect all users and workflows."),
    ("Weekly Report Import and Recovery", "21-import-recovery.png",
     "Provides a controlled preview-and-import workflow for recovering supported data from exported weekly reports.",
     "Use it only after reviewing the preview and matching recovered records to current staff and products."),
]


def set_cell_shading(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), fill)
    tc_pr.append(shd)


def set_repeat_table_header(row):
    tr_pr = row._tr.get_or_add_trPr()
    tbl_header = OxmlElement("w:tblHeader")
    tbl_header.set(qn("w:val"), "true")
    tr_pr.append(tbl_header)


def add_page_number(paragraph):
    paragraph.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = paragraph.add_run("Page ")
    run.font.name = "Calibri"
    run.font.size = Pt(9)
    run.font.color.rgb = MUTED
    fld_char1 = OxmlElement("w:fldChar")
    fld_char1.set(qn("w:fldCharType"), "begin")
    instr_text = OxmlElement("w:instrText")
    instr_text.set(qn("xml:space"), "preserve")
    instr_text.text = "PAGE"
    fld_char2 = OxmlElement("w:fldChar")
    fld_char2.set(qn("w:fldCharType"), "end")
    run._r.append(fld_char1)
    run._r.append(instr_text)
    run._r.append(fld_char2)


def prepare_image(filename):
    PREPARED.mkdir(parents=True, exist_ok=True)
    src = SCREENSHOTS / filename
    dst = PREPARED / filename
    with Image.open(src) as image:
        image = image.convert("RGB")
        width, height = image.size
        max_height = 600
        if height > max_height:
            image = image.crop((0, 0, width, max_height))
        image.save(dst, quality=92)
    return dst


def configure_styles(doc):
    normal = doc.styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(10.5)
    normal.font.color.rgb = DARK
    normal.paragraph_format.space_after = Pt(6)
    normal.paragraph_format.line_spacing = 1.15

    for style_name, size, before, after, color in [
        ("Heading 1", 17, 16, 8, GREEN),
        ("Heading 2", 13, 12, 6, GREEN),
        ("Heading 3", 11.5, 9, 4, DARK),
    ]:
        style = doc.styles[style_name]
        style.font.name = "Calibri"
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = color
        style.paragraph_format.space_before = Pt(before)
        style.paragraph_format.space_after = Pt(after)
        style.paragraph_format.keep_with_next = True


def add_feature_page(doc, number, title, filename, description, use):
    doc.add_page_break()
    kicker = doc.add_paragraph()
    kicker.paragraph_format.space_after = Pt(2)
    run = kicker.add_run(f"FEATURE {number:02d}")
    run.bold = True
    run.font.size = Pt(8.5)
    run.font.color.rgb = GREEN

    heading = doc.add_paragraph(title, style="Heading 1")
    heading.paragraph_format.space_before = Pt(0)

    lead = doc.add_paragraph(description)
    lead.paragraph_format.space_after = Pt(5)
    lead.runs[0].font.size = Pt(10.5)

    use_p = doc.add_paragraph()
    use_p.paragraph_format.space_after = Pt(10)
    label = use_p.add_run("How it is used: ")
    label.bold = True
    label.font.color.rgb = GREEN
    use_p.add_run(use)

    image_path = prepare_image(filename)
    image_paragraph = doc.add_paragraph()
    image_paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    image_paragraph.paragraph_format.keep_together = True
    image_paragraph.add_run().add_picture(str(image_path), width=Inches(6.2))

    caption = doc.add_paragraph(f"Figure {number}. {title}")
    caption.alignment = WD_ALIGN_PARAGRAPH.CENTER
    caption.paragraph_format.space_before = Pt(4)
    caption.paragraph_format.space_after = Pt(0)
    for run in caption.runs:
        run.italic = True
        run.font.size = Pt(8.5)
        run.font.color.rgb = MUTED


def build():
    doc = Document()
    section = doc.sections[0]
    section.top_margin = Inches(0.75)
    section.bottom_margin = Inches(0.7)
    section.left_margin = Inches(1.0)
    section.right_margin = Inches(1.0)
    section.header_distance = Inches(0.35)
    section.footer_distance = Inches(0.35)
    configure_styles(doc)

    header = section.header
    header_p = header.paragraphs[0]
    header_p.text = "GLV MANAGEMENT SYSTEM  |  TRAINING AND FEATURE GUIDE"
    header_p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    for run in header_p.runs:
        run.font.name = "Calibri"
        run.font.size = Pt(8)
        run.font.bold = True
        run.font.color.rgb = MUTED

    add_page_number(section.footer.paragraphs[0])

    cover_space = doc.add_paragraph()
    cover_space.paragraph_format.space_after = Pt(58)

    kicker = doc.add_paragraph()
    kicker.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = kicker.add_run("SYSTEM MANUAL • FEATURE GUIDE • TRAINING RESOURCE")
    run.bold = True
    run.font.size = Pt(9)
    run.font.color.rgb = GREEN

    title = doc.add_paragraph()
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title.paragraph_format.space_before = Pt(16)
    title.paragraph_format.space_after = Pt(8)
    title_run = title.add_run("GLV Management System")
    title_run.bold = True
    title_run.font.name = "Calibri"
    title_run.font.size = Pt(30)
    title_run.font.color.rgb = DARK

    subtitle = doc.add_paragraph()
    subtitle.alignment = WD_ALIGN_PARAGRAPH.CENTER
    subtitle.paragraph_format.space_after = Pt(28)
    subtitle_run = subtitle.add_run(
        "A visual guide to customer management, installment accounts, "
        "collections, procurement, staff control, reporting, and security"
    )
    subtitle_run.font.size = Pt(14)
    subtitle_run.font.color.rgb = GREEN

    summary_table = doc.add_table(rows=1, cols=3)
    summary_table.autofit = False
    widths = [2.12, 2.12, 2.12]
    labels = [
        ("OPERATIONS", "Customers • Accounts • Payments"),
        ("CONTROL", "Audit • Permissions • Security"),
        ("INTELLIGENCE", "Reports • Deposits • Profitability"),
    ]
    for i, cell in enumerate(summary_table.rows[0].cells):
        cell.width = Inches(widths[i])
        set_cell_shading(cell, "EFF9DD")
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(8)
        p.paragraph_format.space_after = Pt(8)
        r1 = p.add_run(labels[i][0] + "\n")
        r1.bold = True
        r1.font.size = Pt(9)
        r1.font.color.rgb = GREEN
        r2 = p.add_run(labels[i][1])
        r2.font.size = Pt(8.5)
        r2.font.color.rgb = DARK

    prepared = doc.add_paragraph()
    prepared.alignment = WD_ALIGN_PARAGRAPH.CENTER
    prepared.paragraph_format.space_before = Pt(42)
    prepared.add_run("Prepared for God's Love Ventures\n").bold = True
    detail = prepared.add_run("Training, onboarding, demonstrations, and feature communication")
    detail.font.size = Pt(9.5)
    detail.font.color.rgb = MUTED

    doc.add_page_break()
    doc.add_paragraph("How to Use This Guide", style="Heading 1")
    doc.add_paragraph(
        "This guide explains what each major GLV Management System screen does, "
        "how it supports daily operations, and where it fits into management control. "
        "Screenshots were captured from the live system in read-only fashion; no form "
        "was submitted and no business record was created, changed, approved, or deleted."
    )

    note = doc.add_table(rows=1, cols=1)
    note.autofit = False
    note.columns[0].width = Inches(6.5)
    set_cell_shading(note.cell(0, 0), "FFF4E5")
    p = note.cell(0, 0).paragraphs[0]
    p.paragraph_format.space_before = Pt(7)
    p.paragraph_format.space_after = Pt(7)
    rr = p.add_run("Privacy note: ")
    rr.bold = True
    rr.font.color.rgb = RED
    p.add_run(
        "Some screenshots contain live operational names and figures. Before using "
        "this guide in public advertising, replace or anonymise sensitive customer, "
        "staff, receipt, and financial information."
    )

    doc.add_paragraph("Core Business Flow", style="Heading 2")
    doc.add_paragraph(
        "In Inventory > Products & components, select Components to view the items needed per unit and their physical stock. "
        "The floating dialog scrolls independently and adapts to phone screens. Close it with the close button, Escape or the backdrop. "
        "Save a count with a reason. Link and count creates a stock item for an unlinked component or links an existing match without changing its count. "
        "Individual items lists each stock source once. Finished stock remains separate and assembly is recorded in inventory details."
    )
    doc.add_paragraph(
        "Products can contain multiple items. Add quantities and unit costs in the product editor to calculate the cost price. "
        "Create and receive individual items in Inventory > Component inventory, or link existing stocked products in the editor. "
        "Open the finished product in Inventory to record assembly. Assembly deducts component stock and increases finished stock. "
        "Transport and layaway pricing remain separate."
    )
    doc.add_paragraph(
        "Products define the commercial terms. Staff are assigned customers. Customers "
        "receive one or more product accounts. Payments reduce account balances and create "
        "receipts. A payment that settles the remaining amount sets the balance to zero and "
        "completes the account, including when only a tiny decimal-rounding residue remains. "
        "Lifecycle refresh also corrects existing sub-cent rounding residue to zero. "
        "Completed accounts move into delivery control and are archived after the "
        "configured delivery delay; zero in Settings keeps the two-day default. "
        "A daily 09:00 lifecycle job updates statuses, with an hourly post-response freshness guard. "
        "An archived plan still counts as a completed sale. Collections feed reports, "
        "procurement readiness, payroll analysis, deposits, reconciliation, credits, and audits."
    )

    doc.add_paragraph("Guide Contents", style="Heading 2")
    contents = doc.add_table(rows=1, cols=2)
    contents.autofit = False
    contents.columns[0].width = Inches(0.75)
    contents.columns[1].width = Inches(5.75)
    contents.cell(0, 0).text = "No."
    contents.cell(0, 1).text = "Screen / capability"
    set_repeat_table_header(contents.rows[0])
    for cell in contents.rows[0].cells:
        set_cell_shading(cell, "DDEBC0")
        for run in cell.paragraphs[0].runs:
            run.bold = True
            run.font.color.rgb = DARK
    for index, (title, *_rest) in enumerate(SECTIONS, start=1):
        cells = contents.add_row().cells
        cells[0].text = str(index)
        cells[1].text = title
        cells[0].paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER

    for index, section_data in enumerate(SECTIONS, start=1):
        add_feature_page(doc, index, *section_data)

    doc.add_page_break()
    doc.add_paragraph("Operational Training Notes", style="Heading 1")
    for heading, body in [
        ("Accuracy before speed",
         "Confirm the customer, product account, amount, and payment date before submitting financial information. Use the confirmation summary before final payment recording."),
        ("Open popups from any scroll position",
         "Confirmation dialogs, forms, and image previews open centered in the visible screen even when launched from a lower section of a long list. Focus moves into the popup without shifting the page, including on phones. If a dialog is taller than the screen, scroll inside the dialog to reach its remaining fields and buttons; the page behind it does not need to be scrolled to find the popup."),
        ("Use assigned ownership",
         "Customer and account reporting attributes collections to the staff member responsible for the customer. Keep staff assignments current so performance reports remain meaningful."),
        ("Reconcile collections and deposits",
         "Recorded weekly collections represent payments entered for a staff member’s assigned customers. Staff deposits represent money physically deposited into company accounts. A negative variance is a shortage; a positive variance is a surplus."),
        ("Protect administrator access",
         "Use the least privilege necessary. Super administrator and administrator functions include sensitive configuration, deletion, approvals, payroll, deposits, recovery, and access management."),
        ("Preserve the audit trail",
         "Correct records through authorised edit or controlled delete workflows. Avoid informal workarounds that leave financial information outside the system."),
        ("Use exports and backups",
         "Weekly Excel exports support analysis and recovery, while database backups provide broader protection. Exports are useful business records but should not be treated as a full substitute for tested database restoration."),
        ("Issue customer legal documents at the correct stage",
         "A new product account automatically creates addressed Terms and Conditions. Administrators regenerate terms from Settings. Cancellation calculations are available only for closed or cancelled accounts, while reactivation calculations require lifecycle eligibility. Generated documents remain attached to the account for audit and PDF access."),
        ("Know what reactivation does to a closed account",
         "An administrator can bring back a dormant, probation or closed account once six months of inactivity have passed, using the amber Reactivate panel on the account page and confirming with an administrator password. GLV deducts the configured refund service-fee percentage (32% when the setting is zero) from what the customer had already paid, recalculates the balance, sends the customer a reactivation calculation, and voids any closure refund credit still open on that account, because the customer cannot keep the refund and the plan. A product already handed over stays delivered; an undelivered plan returns to pending. The account then restarts the dormancy ladder from the day it was reactivated, so it is not closed again by the next lifecycle check and is not charged the deduction twice. Collect a payment as soon as the plan restarts."),
        ("Retract a mistake within three hours",
         "Five actions can be taken back after they are done: reactivating an account, deleting a payment, deleting a staff deposit, deleting a salary payment, and marking a customer credit as refunded. For three hours afterwards an administrator sees the action listed with an Undo button, on the page where it was done and on the Activity page, with the time remaining shown. Retracting puts the affected records back exactly as they were. If something has changed in the meantime, such as a payment recorded against a reactivated account, GLV refuses the retraction and asks you to correct the record directly, so a retraction never quietly erases newer work. Messages and documents already sent to a customer are not withdrawn. After three hours the record stands and must be corrected through the normal workflow."),
        ("Use the correct customer communication channel",
         "The system queues only one enabled channel. Legal and document messages prefer email, then WhatsApp, then SMS. Payment receipts prefer WhatsApp, then SMS, then email. If the customer has neither email nor phone, nothing is queued; staff explain the terms verbally and show the in-system receipt and product tracking information."),
        ("Wait for the button to finish saving",
         "Every Save, Record, Approve, Reject, and Delete button shows a brief loading state and disables itself while GLV processes the request. Wait for that state to clear before moving on. Clicking the same button again while it is disabled does not start a second request, so it no longer creates duplicate payments, deposits, or other records."),
        ("Receive stock after every buying trip",
         "Inventory and procurement are one loop. A product reaches the procurement list only when the units its customers are owed are more than the units already in the store room, so anything on that list is genuinely still to buy. On the Accounts page, choose Payment threshold met (up to 100%) in the status filter to see every pending-delivery account at or above the configured procurement payment threshold, including fully paid accounts. The threshold defaults to 70 percent. Paid Progress on Accounts measures installment days covered out of the plan duration. The threshold filter separately compares the actual amount paid with the account target, in whole pesewas (cents), so only accounts meeting the configured amount threshold appear: at 70 percent, GHS 210 paid toward GHS 1,840 is 11.41 percent and does not appear, while GHS 1,288.00 (exactly 70 percent) does. Only pending-delivery accounts that are Active, Overdue, Dormant, Probation or Completed (fully paid, awaiting delivery) qualify; delivered, closed, archived, cancelled and suspended accounts never appear. Each row is checked against this rule again just before the list is shown, and the account count and pages reflect only the rows that pass. Stock allocation does not affect this account filter; stock only determines the products and quantities shown on the buying list. After a buying trip, press Receive on the product's row, either on the Procurement List tab or on the Inventory page, and enter how many units you bought. Those units go into stock and the list reduces by exactly that quantity, so a part purchase leaves the rest outstanding instead of clearing the whole product. Receiving stock is not the same as delivering: you still confirm delivery on the customer's account when they receive the product, and that is what takes the unit back off the shelf."),
        ("Keep the shelf count honest",
         "Confirming a delivery reduces stock by one automatically, and reversing a delivery puts the unit back if that delivery took one. If stock shows zero when you confirm a delivery, GLV still records the delivery, because the customer is standing there and must not be turned away, but it warns you that the count did not have the unit. Fix it on the Inventory page using the correct-count action, which asks for the counted figure and a written reason. Every receipt, delivery, reversal and correction is kept in the movement history against your name, so any figure can be explained later."),
        ("Work the delivery queue and trust the archive",
         "When a customer pays off a plan it waits for delivery. Find every such plan with the Awaiting delivery filter on the Accounts page, the Paid, Awaiting Delivery card on the dashboard, or the sidebar alert. Press the package icon in the list, or Mark delivered on the account or customer page, when the customer receives the product. Two days after delivery the plan moves to the archive. The archive only ever holds plans that are paid off and handed over: if an archived plan is found to be still owed its product, GLV returns it to the delivery queue automatically, and if it owes money again, for example after a payment is deleted, it returns to collection. Archived plans still count as completed and delivered on the dashboard and in reports, and their profit stays in the profit figures. If a product was handed over earlier and nobody recorded it, an administrator opens the account and uses Handed over earlier and never recorded to enter the real date; this records the delivery without taking a unit off the shelf, because that unit already left. Marking an archived plan pending again is an administrator correction and puts the plan back in the delivery queue."),
        ("Deliver before full payment only for customers who have earned it",
         "Some long-standing customers receive their product before they finish paying. Only an Admin or Super Administrator can do this, from the account page, using Deliver with balance owing. GLV asks for a written reason and an explicit confirmation, and records how much was still owed at the moment of handover. This works on an account in any status, including Dormant, Probation, Closed, Suspended, Cancelled and Archived accounts. Payments cannot be recorded on a Closed, Suspended, Cancelled or Archived account, so the page warns you that the balance can only be collected after the account is reactivated or its status changed. Releasing a Closed account also cancels any open closure refund on it, because a customer who has the product is not owed a refund; the page shows that amount before you confirm. The account stays open: the customer must keep paying until the balance reaches zero, and the outstanding amount stays visible on the accounts list, the customer profile and in reports. An account delivered this way shows a blue delivery badge instead of the green one, so anyone reviewing the records can see at a glance that money is still owed on a product the customer already has. Use this sparingly, for consistent and well-behaved customers, and never as a way to clear a slow-paying account."),
        ("Save one settings tab at a time",
         "Settings is split into tabs: Company, Business Rules, Payroll, Security, Appearance, Product Categories, and Data and System. The Notifications workspace is a separate operational destination in the sidebar. Each tab has its own Save button and saves only the fields on that tab. The delivery delay and refund deduction are effective rules. Zero keeps the existing two-day delivery and 32% refund defaults; a zero minimum deposit means no minimum. In Security, Session Timeout 0 means no inactivity timeout; positive values expire idle sessions after that many minutes. Administration fee and commission controls remain disabled until their calculation bases are defined. On a brand-new system, save Company Information first, because the company name and phone number are required before anything else can be stored. The System Notes fields on the Data and System tab are labels the operator maintains by hand; editing them records a note and does not change anything about the live database or storage."),
        ("Read the dashboard trend charts and comparison indicators",
         "Dashboard, Reports, Activity, and Business Management use curved trend lines for time series, donut charts with labeled keys for category shares, and ranked dot plots for comparisons. Collections and deposits are shown as separate series because deposit timing can differ from payment timing. Administrator KPI cards with a valid prior-period comparison use animated semicircular gauges; the trend charts carry longer period comparisons. The Amount Deposited This Week gauge compares the current-week total with last week. Staff KPI indicators compare dated values where reliable historical records exist."),
    ]:
        doc.add_paragraph(heading, style="Heading 2")
        doc.add_paragraph(body)

    doc.add_paragraph("When creating a customer, GLV warns about possible matches by primary phone or name. If both the exact customer name and normalized primary phone match an existing record, creation is blocked even when the user tries to continue; contact an administrator for assistance. A possible match on only one field can still be overridden with Add Anyway. No records are merged.")
    doc.add_paragraph("Automatic SMS notifications", style="Heading 1")
    doc.add_paragraph("Before deploying SMS template changes, apply migration 20261203100000_sms_customer_staff_reassignment_template, 20261203130000_sms_staff_customer_assignment_template, 20261203140000_staff_login_link_sms_template and 20261204110000_editable_account_statement_sms_templates. They add nullable text fields to company settings; existing settings remain valid and use built-in templates until an administrator saves customized messages.")
    doc.add_paragraph("Enable SMS Notifications in Notifications after configuring BMS Africa. The approved GLV sender is GODS LOVE V. New salary payment records send a staff alert. New product payment plans send one welcome message at their start date. Payments reaching at least 70 percent of the target send one progress message per plan, including payments that jump beyond 70 percent.")
    doc.add_paragraph("Active or overdue plans with an outstanding balance receive a missed-payment reminder after fourteen full days without payment, which is two full weeks, then at most once per further two-week period. A newly entered payment, including a backdated one, restarts the interval, and so does reactivating an account, so a reactivated plan is never texted about the months it spent dormant. Completed, closed, cancelled, archived, suspended, dormant and probation accounts do not receive missed-payment reminders. The Missed payment template supports staffName, which inserts the assigned staff member's first name. A daily job checks at 09:00 Ghana time; messages are also dispatched after qualifying actions and during signed-in use.")
    doc.add_paragraph("When a staff deposit is recorded for a week, GLV totals each assigned customer's payments from Monday through Sunday across all product accounts. Each customer who paid receives one weekly summary. Customers with no payment receive no summary. The staff, customer and week key prevents duplicates if another deposit is recorded; a pending summary may be refreshed, but an accepted summary is never resent automatically.")
    doc.add_paragraph("The weekly summary comes in two versions and GLV chooses the right one for each customer. A customer's expected weekly amount is the daily amount of every plan with money still owed, except Cancelled and Closed accounts, multiplied by seven. If the customer paid that amount or more, GLV sends the encouraging version that congratulates them for meeting the target. If the customer paid less, GLV sends a different, respectful version that states the weekly target, states how much is still short, and asks the customer to contact their staff member to catch up. This means a customer who fell short is never congratulated for a good week. A customer with no unpaid eligible plan counts as on target.")
    doc.add_paragraph("A StaffDeposit dated in the current or immediately preceding Monday-to-Sunday week queues one performance message for that staff member only. The depositDate, including a Sunday backdate, determines the reporting week; the deposit amount is only a send trigger and does not determine performance or rank. The message waits until Monday 08:00 Ghana time. A late deposit entered after that time is sent after the recording transaction commits. The protected /api/cron/weekly-staff-performance job runs every Monday at 08:00 UTC and dispatches due performance messages; figures are refreshed immediately before dispatch so late-recorded Weekly Recorded payments are included. A unique staff-and-week key prevents repeats, and deleting the specific trigger deposit before dispatch cancels the message. The performance figure matches Weekly Recorded in Reports: the sum of Payment.amount rows dated in the reporting week for accounts assigned to the staff member. Rank uses each staff member's currently active account count, matching the Active column in Reports > Staff Performance. All active staff are included, even with zero active accounts; ties share a rank. Recorded payments and target achievement remain in the message but do not determine rank. Monthly Staff Performance uses the same active-account rank basis, while monthly deposits, targets, attainment and new active accounts remain separate reported measures. Weekly targets include all assigned accounts with a positive balance except Cancelled and Closed, regardless of lifecycle label or expected end date. The previous week uses accounts started by that Monday; the following week uses the daily amounts of accounts started by that Monday multiplied by seven. Monthly targets count daily amounts from the account start date through each day in the selected month. A staff member with no target for the reported week is sent N/A for achievement. Staff without a usable phone number are skipped.")
    doc.add_paragraph("Monthly Staff Performance in Reports can be filtered by month and exported to PDF or Excel. It compares staff deposits dated in the month with daily targets for every assigned account with a positive balance, except Cancelled and Closed accounts, from the account start date through each eligible day. Lifecycle label and expected end date do not stop the target while money remains owed. The current month runs through today; a future month shows the full-month target. Staff are ranked by their current count of ACTIVE accounts, matching the Active column in Staff Performance; all listed staff are included and ties share a rank. The table also shows deposits, target, attainment, new active accounts, and active account count; these measures do not change the rank. Since status history is not stored, historical target eligibility and current active counts are reconstructed from today's account status; interpret past-month values as estimates based on current state.")
    doc.add_paragraph("SMS History and Delivery queue show the provider HTTP status and a recognized rejection category when available. Raw responses are not saved. Check BMS or contact mNotify support for unrecognized errors. Existing failures retain their original details. Verify unknown outcomes before retrying.")
    doc.add_paragraph("Review broadcast locks the message while retaining it for submission. Choose Edit message to revise it before queuing or scheduling. An empty-message validation error queues nothing.")
    doc.add_paragraph("Super administrators open Notifications in the sidebar to manage the full message operations workspace. Its Channels, Broadcast, Message templates, Automatic rules, Delivery queue and SMS History tabs keep all notification tasks together. Templates are grouped into Customer Messages, Staff Messages, and Business and Payroll tabs. Delivery Queue has an All Types tab and a separate tab for each notification type, showing the latest 100 messages; filtering does not change message contents or retry rules. It shows provider, API key status, approved sender and schedule; the master switch is saved there. The same page retries failures after correcting a phone number, credit balance or provider setup. Accepted means BMS accepted the campaign; verify delivery in BMS campaign history. Unknown outcomes require operator reconciliation before resending. Turning SMS off pauses new alerts and queued delivery. Old welcome and salary events are not backfilled. Restored pending messages are held as Unknown to prevent duplicate sends.")
    doc.add_paragraph("The Notifications workspace lets super administrators edit twelve messages: Salary payment, Customer welcome, 70 percent progress, Missed payment, Weekly summary - target met, Weekly summary - below target, Weekly staff performance, Customer staff reassignment, New customer assigned to staff, Staff login link, Customer account statement and Account balance summary. Each editor shows the valid placeholders and a live preview that includes the support footer. The reassignment template supports customerName, staffName, staffCode and staffPhone and applies to single and bulk staff changes. The New customer assigned to staff template supports customerName, customerId and customerPhone. It is sent to the newly assigned staff member with the customer full name, GLV customer ID and primary phone. The Staff login link template supports staffName, staffEmail and signInUrl; it is sent when a staff login is created and can be resent from the staff profile by a Super Admin. It links to the sign-in page for the existing login, never includes the temporary password, and uses NEXT_PUBLIC_APP_URL or the production GLV URL. Both customer weekly messages can show the expected weekly amount; only the below-target message can show the shortfall. Messages must contain text, stay within 612 template characters and use only the listed placeholders. Reset all restores GLV defaults. Saved changes apply only to notifications queued afterward; an already queued message keeps its reviewed wording. Super Admins can search Customer SMS History in the Notifications sidebar workspace. Its filters wrap to fit the screen on mobile and use flexible columns on desktop; the Search button stays within the form. It matches by customer name, GLV ID, primary phone or alternative phone and combines the SMS queue with customer communication records, including assignment alerts to staff. The selected customer's timeline can be filtered by date, message type and status; ACCEPTED means provider acceptance, not confirmed handset delivery. Administrators can also write a plain-text, one-off SMS directly on a customer's profile. It does not use a template and is sent only after the administrator submits it. The system checks SMS is enabled, the BMS provider is configured and the profile has a valid Ghana primary number; it then queues the text in the SMS delivery log and writes the sender, customer, recipient and body to the audit log. Duplicate form submissions share an idempotency key. The page says queued, not delivered: check Notifications > Delivery queue and BMS campaign history for the provider outcome. Staff cannot send custom messages. This feature does not alter existing receipt, WhatsApp or automatic SMS triggers. Salary messages go only to the staff member on the salary payment. The customer messages go only to the customer on the qualifying account or weekly payment total. A staff member's own deposit for the previous completed week triggers only that staff member's performance message; its weekly recorded figure and target percentage use customer payments dated in that week, while rank uses the current active account count shown in Reports > Staff Performance. The monthly report uses the same active-account rank basis. The trigger deposit amount does not affect these figures. If the deposit is deleted before sending, the message is cancelled.")
    doc.add_paragraph("Super Administrators can send a manual SMS broadcast from Notifications > Broadcast. Choose Customers or Active staff, review the live count of eligible recipients, write the message and inspect its exact text with the standard support footer before confirming. Customer broadcasts use valid primary phone numbers only, not alternative numbers; staff broadcasts include active staff only. Choose Send now or schedule a future date and time in Ghana time. The server rechecks the recipient list, SMS enablement, provider configuration and message length, then queues and audit logs each broadcast. Scheduled messages stay pending until their selected time; a protected job checks every five minutes and dispatches due manual broadcasts. Immediate messages are dispatched after the response in batches; any remaining pending items are picked up by the scheduled job. A scheduled send is normally initiated within five minutes of its chosen time. The delivery log shows provider status, and ACCEPTED is not proof of handset delivery. Review the audience and wording carefully because a broadcast can message many recipients. Provider and channel configuration, templates, automatic rules, delivery queue, broadcast, and SMS History are all grouped under the Notifications sidebar destination. General Settings is for system configuration.")
    doc.add_paragraph("Administrators can send a plain-text, one-off SMS from a customer profile. It requires administrator access, SMS enabled, a valid Ghana phone and a configured BMS provider. It is sent only after explicit submission, queues a direct message rather than a template and is audit logged. Use Notifications > Delivery queue and BMS campaign history to check provider status; acceptance is not confirmation of handset delivery. New payment receipts prefer configured WhatsApp, then SMS when available; SMS uses Twilio when configured or BMS otherwise. Other document messages keep email-first preference. Existing queued WhatsApp items are not automatically changed or retried; review their errors before manually requeueing."),
    doc.add_paragraph("Each account detail page provides Download statement PDF. The authenticated download contains that account customer and product identifiers, agreed total, recorded payments, current balance and payment ledger. Administrators can choose Send statement by SMS and preview both the amounts and recipient first. They may send the full statement PDF with payment history, or send a balance-only SMS with paid-so-far and remaining-balance amounts but no PDF or payment history. Only an explicit confirmation queues an audited message; full statements are snapshotted and linked privately. If the account changes after preview, GLV stops and requires a refreshed review. SMS must be enabled, BMS configured and the customer primary phone valid. The saved PDF is a point-in-time statement and remains available if the account is later removed; it is still removed if the customer record is deleted. Check Notifications > SMS History for provider status; acceptance is not confirmation of handset delivery.")
    doc.add_paragraph("Super administrators can edit the Customer account statement and Account balance summary templates in Notifications > Message templates. The statement template supports customerName, productName, balance and statementUrl. The balance summary template supports customerName, productName, paidAmount and balance, without a statement link or payment history. Template edits affect messages queued after saving.")
    doc.add_paragraph("When an administrator changes a customer's assigned staff member, GLV queues a customer SMS naming the new staff member and giving their phone number. Bulk reassignment queues a customer notice and a new-staff alert for each customer whose assigned staff actually changed. The staff alert includes the customer name, GLV ID and primary phone. SMS must be enabled. The customer-facing notice needs valid Ghana phone numbers for both customer and staff, while the staff alert needs a valid staff phone and includes 'not recorded' if the customer phone is missing. An unusable recipient number skips only that recipient's message; the assignment still saves. A notice is cancelled if the customer is reassigned again before delivery. Every outbound SMS, including staff and custom messages, ends with 'For support, contact 0549565816.' The footer is added once to BMS and Twilio SMS; email and WhatsApp messages are unchanged."),
    doc.add_paragraph("A customer or staff member with no phone number, or with a number GLV cannot read as a valid Ghana number, is skipped completely. No message is queued for them, no message is attempted, and no failed entry appears in the delivery list. So if an expected message is missing, check the phone number on the customer or staff record first rather than looking for a failure to retry. Correct the number and the next qualifying event will queue normally. If a number is removed after a message was already queued, GLV cancels that message instead of trying to send it.")
    doc.add_paragraph("Default message text is branded Rock Frost Group. Staff and customer name placeholders always render only the first name. The BMS handset sender is Rock Frost, which fits the provider's 11-character limit and must remain approved in BMS before it is configured in production.")
    doc.add_paragraph("The app bundles Geist Sans and Geist Mono in app/fonts and uses next/font/local so production builds do not need to fetch fonts from Google. Preserve app/fonts/OFL.txt when updating those font files.")
    doc.add_paragraph("Server setup requires MNOTIFY_API_KEY, MNOTIFY_SENDER_ID and CRON_SECRET, plus the SMS queue database migration. The protected /api/cron/scheduled-sms route runs every five minutes and dispatches only manual customer and staff broadcasts. This keeps the timing of automatic SMS unchanged. Deploy migrations explicitly with npm run db:deploy from a trusted operator environment using DATABASE_URL_UNPOOLED before releasing dependent code. Vercel builds do not migrate through the port 6543 transaction pooler. Store secrets only in approved environments. These alerts use a separate SMS queue; existing document and receipt channel preferences remain separate. Provider configuration and live delivery must be verified before describing the feature as operational.")

    doc.add_paragraph("Integrated Business Management", style="Heading 1")
    doc.add_paragraph("Administrators use one Business Management page for People, Payroll, Accounting and Analytics. These sections share GLV staff, customer payment, salary and expense records; they are not separate modules and do not require duplicate setup.")
    doc.add_paragraph("People records leave requests with approve or reject decisions and dated performance reviews scored from one to five. Payroll records salary payments using the existing salary history and sends the existing salary SMS only to the paid staff member. Accounting records operating expenses and builds a cash position from customer collections less salary payments and expenses; staff deposits are reconciliation records and are not counted again as revenue. In the expense cashbook, administrators can review all recorded entries or filter by date range, then edit an entry to correct a mistake. The system records the before and after values and the editor in the audit log. Analytics shows current month revenue, payroll, expenses, net cash, headcount, leave and performance figures from the same records.")
    doc.add_paragraph("Only administrators can open this page or change its records. Writes are audit logged. Apply migration 20260909183000_integrated_business_management before release. Version 1 application backup and restore does not yet carry the new leave, performance review and expense records, so operators must retain database-level backups and must not rely on an older application backup to recover this data.")

    doc.add_paragraph("AI Support", style="Heading 1")
    doc.add_paragraph(
        "Staff profiles show a paginated audit log below Salary Payment History of actions recorded under the "
        "staff member's login. Viewing it requires View Staff and View Audit Logs "
        "permissions. Ordinary page views are not recorded in this log."
    )
    doc.add_paragraph(
        "Each product has a permanent code, entered at creation or generated automatically. "
        "Each product account has its own number, "
        "such as GLV/ACC/MAT8/26/000001. Search for it on Accounts or ask AI Support "
        "for the amount paid. A product correction changes the product code in the "
        "number. The previous number remains searchable."
    )
    doc.add_paragraph(
        "The floating AI Support chat is available to signed-in staff and administrators. "
        "A single GLV account number or internal account ID returns the permitted account details directly, including customer, product, status, paid amount, balance and delivery status. The answer links to the account. An internal staff ID returns the staff name, code and active status with a profile link for users with View Staff permission. "
        "For a copied audit entry or a question about an event, AI Support can explain the actor, permitted record names and recorded changes. View Audit Logs is required. Super Admins can also see linked SMS status. Provider acceptance does not confirm handset delivery. Narrow the date, time or record ID if multiple events match. Follow-up IDs can identify accessible customer, staff and product account profiles. "
        "For a lifetime paid-total question with a GLV customer ID, it gives the total across "
        "the customer's product accounts directly and links the customer profile. "
        "AI access uses the same owner role and permission rules as sign-in. "
        "It answers GLV workflow questions and can look up a customer's account balances and "
        "recent payments, customer records created during supported periods, combined business "
        "snapshots, collection totals, staff deposits, monthly staff performance, and account-status totals. "
        "Business snapshots separate recorded customer payments from staff deposits and combine "
        "period performance with current account status. New-customer "
        "counts use the customer record creation date, not new product accounts. Staff "
        "are limited to their own assigned customers and records; administrators can ask for "
        "business-wide figures. Each live answer links to the relevant GLV page and indicates "
        "when the data was checked. Recorded customer payments and staff deposits are separate "
        "measures. The assistant is read-only and cannot make changes or send messages. "
        "Conversation history is private to the signed-in user and is removed after 90 days "
        "without activity; a protected daily job removes expired conversations. AI answers send the question and only the minimum approved data "
        "needed to Groq; phone numbers, email, address, and national ID are not sent. "
        "The chat formats common Markdown, including emphasis, lists, and approved internal links, "
        "so raw formatting markers do not show in replies. "
        "Live answers require the server-side GROQ_API_KEY configuration and a Groq model available to that key. "
        "The production default is openai/gpt-oss-120b, with openai/gpt-oss-20b as a fallback."
    )

    doc.add_paragraph("Feature Summary for Demonstrations", style="Heading 1")
    doc.add_paragraph(
        "GLV Management System brings customer onboarding, installment account management, "
        "payment collection, receipt tracking, product profitability, procurement readiness, "
        "staff accountability, physical deposit reconciliation, payroll, refunds, audit logs, "
        "security, backups, and recovery into one role-controlled platform."
    )
    doc.add_paragraph(
        "The system is designed for organisations that collect many small installments and "
        "need a reliable way to connect every payment to a customer, account, product, staff "
        "member, receipt, balance, and management report."
    )

    core = doc.core_properties
    core.title = "GLV Management System Training and Feature Guide"
    core.subject = "Visual system documentation, training guide, and feature overview"
    core.author = "God's Love Ventures"
    core.keywords = "GLV, management system, layaway, payments, staff, reports, training"

    doc.save(OUTPUT)
    print(OUTPUT)


if __name__ == "__main__":
    build()
