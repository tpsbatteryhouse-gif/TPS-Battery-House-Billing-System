# Security and Known Limits

> **Applies to:** TPS Power House GST Billing (React + Vite + Firebase Auth + Cloud Firestore)
> **Source of truth:** [`firestore.rules`](../firestore.rules), tested in `tests/*.rules.test.mjs`

The app is a single-page client talking directly to Firestore. **Firestore Security Rules are the only
server-side enforcement.** There are no Cloud Functions in the billing path, no OTP/SMS and no approval
queue. Staff who need something only the admin can do contact the admin directly.

## 1. Who can do what

| Action | Admin | Manager | Cashier | Signed out |
| :--- | :---: | :---: | :---: | :---: |
| Create a new bill at the saved item price | yes | yes | yes | no |
| Enter the old battery value (`scrapExchange`) | yes | yes | yes | no |
| Invoice discount / manual round-off | yes | **no** | **no** | no |
| Edit an issued bill, mark Pending as Paid, cancel | yes | **no** | **no** | no |
| Edit own *Draft* and issue it as a new bill | yes | yes | yes | no |
| Change item prices, products, settings, bank details | yes | no | no | no |
| Delete a Draft | yes | no | no | no |
| Read the audit log | yes | no | no | no |

"Issued" means any bill whose `paymentStatus` is not `Draft`. A bill a staff member saves as Paid or
Pending is a *new bill* and is allowed; changing it afterwards is admin-only.

## 2. What the rules enforce

* **Issued bills:** `canUpdateInvoice` allows an update to a non-Draft bill only when the caller is an active admin.
* **Staff adjustments:** on create, and on staff updates of a Draft, `hasNoStaffAdjustments` requires
  `additionalDiscount` to be absent or `0` and `roundOffManual` to be absent, `null` or `0`.
* **Prices, products, settings:** write access is admin-only.
* **Audit log** (`/businesses/{id}/audit_logs/{logId}`):
  * read: admin only;
  * update and delete: never, for anyone;
  * `createdAt` must equal `request.time` (server time; cannot be backdated);
  * `actorUid` must be the caller and `actorRole` must be their real membership role;
  * an **`allowed`** entry can be written by an admin only, and only if its target document
    (`invoices`, `products` or `settings`) is created, changed or deleted by the **same batch**
    (`existsAfter` / `getAfter`). A standalone or mismatched admin entry is rejected;
  * a **`denied`** entry can be written by any active member, only as themselves.

## 3. Known limits (read before relying on this)

1. **Per-line prices cannot be enforced in rules.** Rules have no loops and cannot read one catalog product
   per bill line, so they cannot check that each line's `rate`, line `discount`, `gstRate` or `isTaxInclusive`
   equals the catalog. The app enforces it (`src/utils/invoiceGuards.js`: saved price, no line discount, item must
   be a catalog item) and the UI shows prices read-only. **A manager or cashier who bypasses the app and writes
   to Firestore directly can still save a bill with a custom line price or line discount.** The invoice-level
   discount and manual round-off *are* blocked in rules. The audit log will not record such a direct write.
   Mitigation: review bills periodically; if this becomes a real risk, add a server-side check (Cloud Function or
   callable) as a separate project.
   Two more ways for staff to lower a bill that the rules cannot see: the **old battery value**
   (`scrapExchange.amount`) is allowed by design and has no cap, and the app checks prices against the
   catalog copy cached in the browser, which a determined user could alter locally.
2. **Denied attempts are logged by the app, not by rules.** Rules cannot write documents. A staff member
   using a modified client can simply not log, or can write extra `denied` entries about themselves
   (there is no rate limit). They cannot forge another user, another role, an `allowed` result or a timestamp.
3. **Admin entries are only guaranteed when the app writes them.** Rules verify an admin entry matches a real
   change in the same batch; they do not *require* every admin change to have an entry. An admin using the
   Firestore console or a custom client can change data without a log entry. The admin is trusted.
4. **Bulk importers and migrations** (`invoiceMigration`, `customerMigration`, `catalogMigration`,
   `initializeBusinessSettings`) write directly and are not logged.
5. **Log content.** Entries list changed field *names*; values are shown only for non-sensitive fields
   (status, amount, price, GST). Bank account numbers, UPI IDs and phone numbers are never copied into the log.
6. **Settings changes are logged per document.** Changing the business profile and bank details in one save
   produces two entries (`business_profile`, `financial_details`).
7. **No stock tracking, single business.** Unchanged from earlier versions.

## 4. Brand name

The shop name shown to users is the `SHOP_NAME` constant in `src/utils/branding.js` ("TPS Power House").
The registered legal name and bank account holder stay "TPS BATTERYS HOUSE" (`LEGAL_NAME`). Business profiles
stored under an old spelling display as the new name on read. Each bill keeps the `businessSnapshot` it was
saved with; bills saved before snapshots existed are shown with the old name.

## 5. Deployment order

Deploy `firestore.rules` **before or together with** the app. If the new app ships first, admin saves
(issued-bill edits, price changes, settings) write an audit entry that the old rules reject, so the whole batch fails.
If the new rules ship first, the old app keeps working for new bills but staff lose the ability to edit issued bills
(intended).

## 6. Tax disclaimer

Default HSN codes and GST rates in the presets are starting configurations. Confirm rates with your tax advisor.
