# Shaukat Rice Traders

**[Open the private shop](http://127.0.0.1:5392)** after running `npm run preview`. It opens with four fictional packs, a local inbox and offline checkout. Use **Test City** for delivery. For a new clone, see the [preview setup and archived redesign review](docs/review/README.md). [Merchant inputs and the approval checklist](docs/merchant-inputs.md) describe the path to real products.

Open **Admin Login.cmd** to sign in at the [live office](https://shaukat-rice-traders245.vercel.app/admin). The default development and production commands run the Next.js application with Supabase PostgreSQL. The Python/SQLite environment is reserved for explicit training and tests.

## Test the storefront and admin together

For a local test purchase use the [isolated store setup, walkthrough and evidence](docs/storefront.md). The Next.js guest checkout is restricted to the loopback simulator. It uses the PostgreSQL migrations and never contacts customers. The regular server keeps ordering closed.

Owners can manage Website → Shop settings, Product catalogue, Pack guidance and Contact & policies. Website → Storefront orders and Enquiry inbox show incoming records. The last four enhancements require the pending web migration documented in [Supabase setup](supabase/README.md). No new production migration or deployment is part of this change.

## Start locally

Use Node.js 24.14.1 or later and npm. From the repository root in PowerShell run the following commands.

```powershell
npm ci
npm run dev
```

Open http://127.0.0.1:3000. The public guide works without a database. To use a dedicated test project, create an ignored `.env.local` using the names in `.env.example`. Review the allowed Supabase project in `web/supabase/project.ts` and `owner_auth.py` before changing projects. A local Next.js server can still use a live Supabase project when configured. Use the isolated tests below for experimental transactions.

| Setting | Purpose |
| --- | --- |
| SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY | Project URL and publishable client key. Never use a service role key. Production Vercel has project defaults. |
| SITE_ORIGIN | Optional HTTPS origin for canonical URLs. |
| ALLOW_INDEXING | Set to `true` only for the approved production origin. |
| VERCEL, VERCEL_ENV, NODE_ENV | Managed by the hosting platform or build. |
| RICE_VIEW_URL | Internal Python renderer bridge. Leave unset for the standalone Next.js app. |

Run `npm run build` followed by `npm start` for the production build on loopback. The aliases `start:public` and `dev:public` remain available. For the separate Python environment, use Python 3.12, install `requirements.txt` in a virtual environment and run `npm run start:training` or `npm run dev:training`. Training can create a new local fixture. `npm run demo` creates disposable sample data. Keep `instance/`, `.backups/`, credentials and test outputs out of Git.

## Office access and controls

Use Supabase Authentication to create the confirmed owner account with a private password. Approve only its exact UID in `rice.admin_user` as described in [Supabase setup](supabase/README.md). Sign in at `/admin`. Change the password under My account, then sign in again. Employees use their own Auth identities and the permissions assigned under Administration → Employees. An owner UID must never be assigned to a shared employee account.

The office requires the fourth migration. Older installations fall back to the catalogue dashboard when the office RPC is absent. Posting starts locked. Verify opening stock by warehouse and lot, supplier and customer balances, cash and bank balances, period, invoice prefix, tax rules, unit weights and costing with the business and accountant before authorizing a database operator to enable `rice.erp_config.posting`. There is no automatic go-live step. Period locks are forward-only. Keep an independent verified database backup and test its restoration in staging before release.

Quantities use integer grams and money uses integer paisa. Weighted average cost is calculated per SKU, warehouse and lot. Bag and sack share each SKU's configured weight. Check the initial 40 kg maund conversion. A receipt books goods received, and invoicing that receipt clears the interim account without adding stock again. Use the original invoice to allocate collections or payments. Independent advances remain on the party ledger. Corrections use linked returns or reversals. Taxed or invoice-discounted returns and returns with charges require separate review. Cash balances can go negative without opening funds.

A4 and thermal previews use stored transaction details. Printing and PDF export do not post entries. Disable printer headers and footers and check actual margins and paper width on the intended hardware. Cash, bank and wallet entries record prior settlements only. No payment or message is sent automatically. Hosted checkout remains closed. Inventory listings are private until the owner publishes them. Public availability requires one lot with a full bag. Independently maintained website packs take priority on SKU collisions.

### Finding the workspace

Owners start with module shortcuts while the books are empty or locked. Use the menu on mobile. Sales → Point of sale opens the counter, CRM → Customers opens contacts, and Finance → Customer Khata opens statements. Administration → Business settings controls invoice details. Administration → SOPs is the internal team handbook. Only owners can publish changes there. Website → Shop settings updates the homepage, story and policies. Empty public fields restore the original site text. Website → Product catalogue manages listings separately.

An “ERP and CRM are unavailable” notice means the authenticated catalogue is reachable but the office endpoint was not found. Check the selected Supabase project and pending migration before retrying. A zero pack count alone says nothing about the ERP installation.

## Organization and cleanup

| Before | Current location and responsibility |
| --- | --- |
| Mixed components directly under app | `app/_storefront/` contains journey, scene and store. `app/_training/` contains catalogue, checkout, forms, operations and place. Next routes stay under `app/`. |
| app/model.ts contained request logic | `app/model.ts` holds types. `app/load-view.ts` loads the request view. |
| Admin session and HTTP logic together | `app/admin/` handles login, cookies and routes. `web/supabase/` contains the project, catalogue and admin clients. |
| Hosted catalogue panel | `app/admin/dashboard/` contains office navigation, editor, controls, reports and documents. `web/office/books.ts` holds decimal, ledger, date and unit rules. |
| Browser scripts directly under web | `web/browser/` contains film, grain, shop, site and shared quantity handling. |
| Root SQLite files and repeated upgrade branches in commerce.py | `database/sqlite/` owns connection and migration logic, schema.sql and migration_002 through migration_006. `commerce.py` retains the existing API. |
| Postgres migration directory | `supabase/migrations/` holds timestamped SQL. `supabase/tests/` holds isolated checks. |
| Public assets and Python business modules | `public/static/` and the root Python modules retain their paths for runtime links and existing commands. |

Removed redundant storefront rendering wrappers, unused exports and parameters, duplicate quantity handling and recursive migration dispatch. The historical pre-deployment checklist is absent from this tree. No assets, existing dependencies or historical SQL files were discarded. Browser variants, fonts and dynamically selected dish assets are still used. PDF downloads load `pdf-lib` on demand.

## Migration audit

The private `rice_archive` schema holds the one-time snapshot of the retired SQLite training workspace. In Supabase Table Editor, choose `rice_archive` → `training_records` and filter by `source_table` for orders, offers, leads or journal entries. The `training_photos` table links images to presentations. The application has no access to this schema. Session identifiers, request keys and credentials stay out of the archive. Orders contain the complete checkout snapshot. Training records do not post to live sales, inventory, customer balances or accounts.

Migration `20270101070344_rice_training_archive.sql` creates only the protected empty tables. The one-time data transfer ran separately. Never commit a data dump, expose this schema to the Data API or replay the archive into the production books.

- SQLite schema and five upgrades remain byte-preserved. The versioned runner restores the historical immutability triggers and uses transactions. Never run these files in Supabase.
- The three historical PostgreSQL migrations establish the rice schema and published catalogue, owner authorization and the catalogue dashboard. Retain their order and avoid replay on existing installations.
- Applied `20261231080120_rice_office.sql` adds 11 RLS-protected tables, immutable journal and document records, stock movements, activity and audit history, an authenticated RPC and opt-in publication through the existing restricted view. A fresh installation has 50 protected tables. Stock and finance changes share one transaction. Request IDs prevent duplicate retries and a configuration row serializes writes for this business.
- Rehearse the upgrade on a disposable restored copy. Compare roles, grants, catalogue results, balances and row counts. If verification fails, leave posting disabled and investigate. Preserve all posted history and use a forward correction after release. Never run fixture scripts against production.

## Validation

```powershell
npm run check
npm test
python -m unittest -q
npm run build
npm install --prefix .review/pg @electric-sql/pglite@0.3.16
npm install --prefix .review playwright@1.64.0 @axe-core/playwright@4.13.0 sharp@0.34.5
.\.review\node_modules\.bin\playwright.cmd install chromium
npm run test:db
npm run test:office
npm run acceptance
```

The database test builds an empty in-memory PostgreSQL database with simulated Supabase Auth objects. The office browser test serves the compiled routes with a process-local Auth stub and the same disposable database. Neither tests the hosted identity provider or independent database sessions. The acceptance suite uses local Python fixtures. Run `node verify_public.cjs` against a loopback build on port 5320 with site origin and indexing unset. Use `--candidate` on 5317 with SITE_ORIGIN set to https://rice.test and indexing enabled. Disable Supabase during these checks.

For an independent two-session stock test on Windows x64, install `npm install --prefix .review/concurrency @embedded-postgres/windows-x64@17.12.0-beta.19 pg@8` in addition to the PGlite tool. Run `npm run test:concurrency`. It initializes a private temporary PostgreSQL cluster on loopback, uses two connections to compete for the last bag and shuts down the cluster. It accepts no database URL.

For clean-install checks, cache npm packages with `npm ci`, download Python wheels using `python -m pip download --only-binary=:all: --dest .review/wheels -r requirements.txt` and run `python verify_clean.py`. This installs from cache and checks the build, types, unit tests and isolated SQLite restore. Optional lint tools are Oxlint for TypeScript and Ruff with `--select F,E9` for Python.

