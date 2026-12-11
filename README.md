# Arena Fields & Grounds

A responsive athletic field maintenance app for phone, tablet, and desktop.

Features: per-day baseball and softball checklists; independent maintenance calendars; rainfall readings; work logs with crew time; before and after image pairs; weekly/monthly reports with print and CSV export. Photo uploads are resized on the device. Records and photos are scoped to the signed-in user.

## Current status

Application source is implemented and its local checks pass. Cloud publication was blocked by the managed environment proxy refusing connections to the Sites Git service. The Site was registered but is not deployed. Do not treat the expected Site URL as live.

The included standalone preview is usable locally and saves records in IndexedDB in that browser. It DOES NOT sync between devices. Its data is separate from the hosted application, and clearing browser storage deletes it. Preview data is not migrated into cloud storage. JPEG, PNG, and WebP photos are supported; HEIC depends on browser decoding and gives a conversion message where unsupported.

## Inventory

Open **Inventory**, then choose **Baseball** or **Softball**. Each field has its own items and quantities.

- **Add item:** enter a name, unit (bags, pounds, gallons, or each), opening quantity, and whether it is a consumable or reusable equipment.
- **Log usage:** deduct consumables and record the date, crew member, and job or reason.
- **Adjust quantity:** add/restock supplies or remove stock to correct a count. Every adjustment stays in the dated history. Corrections do not erase prior entries.
- **Export usage CSV:** download the selected field's usage and adjustment history.

Quantities support three decimal places. Usage/removals cannot make stock negative. Repeated save requests do not deduct stock twice. Full JSON backup/restore includes inventory and its history; the regular maintenance CSV format is unchanged.

Inventory works in the local preview and is implemented in the authenticated server API. The preview remains browser-local; cloud synchronization is still pending deployment. Existing records, photos, branding, and backup/import controls are preserved.

## Bulk inventory counts

In **Inventory**, choose **Download count sheet**, update the **Count** column in a spreadsheet, save as CSV, and choose **Import counts**. You can include both Baseball and Softball in one file.

Required columns: `Field,Item,Unit,Count`. Optional columns: `Consumable,Item ID`.

```csv
Field,Item,Unit,Count,Consumable,Item ID
Baseball,Infield conditioner,bags,12,true,
Softball,Chalk,bags,4.5,true,
```

- Counts are the physical quantity **on hand now**, not additional stock. Zero counts are supported; blank, negative, and over-precision counts are rejected.
- Existing items match by Item ID or by field, name, and unit. Retain IDs from the downloaded sheet when possible. New items are created from unmatched names; consumable defaults to true unless false/no is supplied.
- Review every row before choosing **Apply counts**. Duplicate or invalid rows are rejected before saving. Maximum: 250 rows and a 1 MB CSV file.
- Existing items omitted from the file are unchanged. Each changed count creates a dated stock adjustment with your reason and crew name. Previous usage history remains intact.
- The entire import is saved together. If stock changes after review, review a fresh count file instead of overwriting the newer balance. Retrying the same submitted import does not apply it twice.
- Full backup/restore includes the resulting inventory and adjustment records. Scoring and scheduling are untouched.

Development checks: `node work/inventory-counts-check.mjs` (SQLite) and optional `node work/inventory-counts-browser-check.mjs` (Playwright).

## Phase one of issue #1: centralized inventory reports

Open **Reports → Inventory report**, or use **Inventory → Inventory report**. Both open the same report. The existing weekly/monthly maintenance reports are preserved in **Reports → Maintenance reports**, including the previous maintenance CSV import/export and backup controls.

Choose **Baseball**, **Softball**, or **Both**, then an inclusive **From / Through** date range. Each item and unit stays on a separate row. The report shows opening balance, initial stock entered during the range, restocks, consumption, signed count corrections, and closing balance:

`opening + initial entries + restocks - consumption + count corrections = closing`

Opening balances use dated records strictly before From. Closing balances include Through. Initial inventory entries within the range appear in a separate column, rather than being mislabeled as restocks. No quantities with different units are combined.

Imported physical counts, legacy `Bulk count:` adjustments, removals, and explicitly marked positive count corrections appear separately from restocks and consumption. Existing positive adjustments without a physical-count marker remain classified as restocks; history is not rewritten. Historical movements before an item's opening entry, or negative historical balances, are flagged for review.

When adding an item or restocking, expand **Optional purchase / donation details** to record source and unit price/currency. Blank prices remain unknown; zero prices remain zero. Donation values are recorded estimates and are not presented as verified cost savings. Full backup/restore retains these optional fields and physical-count markers. Inventory records use the existing database schema; no migration is needed.

Use **Print / Save as PDF**, then choose your browser's PDF destination to save a PDF. The printed report includes the selected fields/dates and both the balance summary and movement details. **Export inventory CSV** provides the balance summary without changing the existing maintenance CSV format.

Phase one is implemented. Calendar extensions and performance dashboard work from phases two and three remain future work. Scoring, schedule behavior, existing records, burgundy branding, and logos are preserved. Issue #1 remains open for later phases.

Checks: `node work/inventory-report-check.mjs`; optional Playwright workflow and PDF check: `node work/inventory-report-browser-check.mjs`.

## Preview on your computer

1. On GitHub, choose **Code → Download ZIP**, then extract it (or clone this repository).
2. In a terminal, open the extracted repository folder and run:

   ```sh
   python3 -m http.server 8000 --directory preview --bind 127.0.0.1
   ```

   Windows: use `py -m http.server 8000 --directory preview --bind 127.0.0.1`.
3. Open **http://localhost:8000** in your browser. Press Ctrl+C in the terminal to stop the server.

No Node installation, dependencies, account setup, or cloud service is needed for the included preview. You can also try opening `preview/index.html` directly, but serving it over localhost gives browser storage a consistent origin.

## Preview on your iPhone or iPad

Keep the computer running and connect it and your device to the same trusted Wi-Fi network. Start the preview with:

```sh
python3 -m http.server 8000 --directory preview --bind 0.0.0.0
```

On Windows, replace `python3` with `py`. Find the computer's local IP address in its Wi-Fi/network settings, then open `http://YOUR-COMPUTER-IP:8000` in Safari on the iPhone or iPad. If the computer asks about firewall access, allow it only on your private network. Stop the server with Ctrl+C when finished. The local server does not require authentication; anyone on that network who can reach the port can open the preview.

Each browser stores its own records. Preview data does not sync across devices. Printing and CSV export work from the Reports screen. For the complete authenticated cloud app with shared storage across your devices, the pending Sites deployment must be completed.

## Development

Node.js 22+ is needed only to rebuild or run source checks:

```sh
node work/build.mjs
node work/check.mjs
node work/inventory-check.mjs
node work/local-preview.mjs preview/index.html
```

The generated `preview/index.html` is committed so you can preview without a build.

## Source layout

- work/page.html: application interface and browser logic
- worker/api.js: authenticated API using D1 records and R2 images
- worker/index.js: generated self-contained Worker
- drizzle/0000_records.sql: initial database schema
- .openai/hosting.json: retained Site identity and requested storage bindings
- work/build.mjs: deterministic dependency-free build
- work/check.mjs: screen rendering, calculations, API access, and validation checks
- work/local-preview.mjs: standalone browser-local preview builder
- work/preview-template.html: customized preview source, preserving branding and backup/import controls
- work/inventory-client.js: shared inventory screen and entry forms
- work/local-api.js: IndexedDB adapter, including atomic stock validation
- work/inventory-check.mjs: inventory API tests against SQLite
- work/inventory-browser-check.mjs: optional Playwright workflow tests

Build: `node work/build.mjs`
Check: `node work/check.mjs`

The basic screen checks use a small DOM mock. API checks use Node’s in-memory SQLite database, including inventory balance and ownership checks. Inventory browser checks cover entry, adjustments, persistence, and backup/restore. Real D1/R2 integration, hosting manifest/migration handling, and production deployment have not been verified. Before publishing, use the Sites source workflow with a fresh source credential for the existing project ID, validate the hosting storage configuration using the installed Sites tooling, include the schema migration in the deployment artifact, push the exact source commit, and deploy privately. Do not create a replacement Site.

A running deployment needs DB (Cloudflare D1), BUCKET (Cloudflare R2), the records table from the migration, and dispatch-injected oai-authenticated-user-id headers. Never expose the Worker directly without a trusted authentication layer.

Inventory uses the existing `records` table; no new database migration is needed. Balances use integer thousandths and a conditional SQLite insert to keep simultaneous deductions from overusing stock. Ledger entries cannot be overwritten or deleted through the API; enter a correction instead.

The optional browser check requires Playwright and a Chromium installation. Run `node work/inventory-browser-check.mjs`; set `CHROMIUM_PATH` if using system Chromium. Ordinary preview use needs no Playwright or Node installation.


## Installed iPhone app: phase-one visibility fix

Build `phase1-20261211-r2` shows Reports and Inventory in a two-row mobile navigation, plus a visible phase-one report entry. It checks for later app releases on reopening and offers a manual update without clearing records, IndexedDB, photos, or account storage. An open entry must be saved or closed before updating. Installed apps that already have an older document open need to be closed completely in the app switcher and reopened once to load this fix. Do not delete the home-screen app or clear website data. The installed start address and storage names remain unchanged.
