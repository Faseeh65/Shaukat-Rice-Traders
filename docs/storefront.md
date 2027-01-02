# Storefront and owner handoff

See the [January redesign report](review/README.md) for archived captures, historical test results and the one-command preview. The earlier results below document the previous release candidate.

This is a local release candidate. No deployment, production migration, real orders, payment collection or customer communication occurred. The five existing SQL migrations are unchanged.

## Why the reviewed site was closed

At baseline `d34346e`, `app/public-site.ts` returned display-only pages, no checkout route and closed copy. `app/[[...path]]/page.tsx` always rendered an empty public cart. `proxy.ts` rejected all public POSTs. `app/load-view.ts` used the local Python commerce bridge only in explicit training mode. `web/supabase/catalogue.ts` collapsed failures into an empty collection. Publishing an ERP pack alone could never open that checkout. The old site already had robots and a conditional four-page XML sitemap.

## Run the private store

Use Node 24.14.1 or newer from the project root. The extra test packages live under the ignored review directory. None are shipped as runtime dependencies. Run in a local shell without database, hosting or production environment variables.

```powershell
npm.cmd ci
npm.cmd install --prefix .review/pg --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.3.16
npm.cmd install --prefix .review --no-audit --no-fund playwright@1.64.0 oxlint@1.100.0
.\.review\node_modules\.bin\playwright.cmd install chromium
npm.cmd run build
npm.cmd run shop:seed
npm.cmd run shop:seed
npm.cmd run shop:demo
```

Open [the loopback shop](http://127.0.0.1:5392). Confirm the synthetic banner. Use a clean private browser window for each independent run. This production bundle runs locally with requests intercepted by an isolated PostgreSQL and Auth transport. Only loopback is allowed. The fixtures live in `.review/shop-v3` with a dedicated ownership schema. The seed accepts no database target. A second seed updates owned offers without replenishing reservations. The four SKUs live only in test files. No notification or payment provider is invoked.

Optional owner walkthrough on the same simulation: before starting `shop:demo`, set a temporary, unique local password of at least 12 characters in the process environment using the following PowerShell prompt. Never reuse the real Supabase password.

```powershell
$env:TEST_OWNER_PASSWORD = (Get-Credential -UserName owner@example.test -Message 'Local simulation only').GetNetworkCredential().Password
npm.cmd run shop:demo
Remove-Item Env:TEST_OWNER_PASSWORD
```

Sign in at [the test admin](http://127.0.0.1:5392/admin) with `owner@example.test` and that temporary password. No default password is provided. The demo owner session follows the existing 15-minute database check. Use a fresh automated browser run for a new disposable session. The desktop shortcut points to production and must not be used for rehearsal.

1. Search **basmati**. Two packs appear. Add the 5 kg Biryani pack at PKR 2,000, or PKR 400/kg. Open the cart and press +. Add the 1 kg Everyday pack and reload. Verify 3 units, 11 kg and PKR 4,300. Remove Everyday.
2. Choose **Checkout**. Use Test Guest, 00000000000, Test City and 1 Sample Street. Check the PKR 150 fee and **Place order · PKR 4,150**. Only the offline simulation is offered. Opening Privacy and returning keeps the draft.
3. Refresh confirmation. One reference remains and the basket clears. In Website → Storefront orders check the saved lines. Product catalogue shows 10 on hand, 2 reserved and 8 available. Reservation follows the existing stock ledger. No financial document is posted.
4. Stop with Ctrl+C. Run the commands below to clear owned fixtures and repeat with one of each pack for PKR 3,550 plus PKR 150. Close the private window to discard browser drafts and cart identifiers.

```powershell
npm.cmd run shop:clean
npm.cmd run shop:seed
npm.cmd run shop:demo
# Stop with Ctrl+C before cleanup
npm.cmd run shop:clean
```

## Owner controls

| Website screen | Public effect |
| --- | --- |
| Shop settings | Homepage, About and order-help copy |
| Product catalogue | Publish or withdraw website packs and ERP listings. Verify price, stock and weight. |
| Pack guidance | Enter the exact SKU, select a dish and add verified notes. Give sizes of one variety the same group code. |
| Contact & policies | Publish phone, email, WhatsApp, location, hours, one delivery area with a flat PKR fee and optional weight cap, delivery notes and approved policy text. Control both enquiry forms independently of checkout. |
| Enquiry inbox | Latest 200 messages in the owner session. General and wholesale requests stay separate from sales. |
| Storefront orders | Latest 50 website purchases with lines, delivery, totals and payment status. |

Reload the public page after saving. Settings use an owner check, request ID, audit entry and revision check. SOPs and business details remain separate. The hosted site must keep `RICE_LOCAL_STORE` and `TEST_OWNER_PASSWORD` unset. The simulation generates its own server connection. In a future approved environment, `RICE_INBOX_KEY` is a private server credential for the service-role-only guest RPC. Keep it out of public keys, source and browser code. Without a private connection and the owner setting, enquiry forms stay closed.

## Code map

| Files | Change |
| --- | --- |
| `app/public-site.ts`, `app/load-view.ts`, `web/supabase/catalogue.ts`, `web/supabase/site.ts` | Public routes, metadata, configuration, published pack guidance and distinct availability states |
| `app/layout.tsx`, `app/shell.tsx`, `app/not-found.tsx`, `app/sitemap.ts`, `web/browser/site.ts` | Shared navigation, footer, motion, focus, 404 and dynamic XML. Existing robots configuration retained. |
| `app/[[...path]]/page.tsx`, `app/_storefront/{journey,store,market,products}.tsx`, `public/static/market.css` | Separate public and training pages, hero, finder, search, product detail, information pages and responsive styling |
| `app/_storefront/{basket,enquiry}.tsx`, `web/shop.ts`, `proxy.ts`, `app/guest/route.ts` | Guest cart and draft, receipt lookup, area and money helpers, server validation, origin and rate checks |
| `app/admin/dashboard/{office,page,shop-manager}.tsx`, `web/office/books.ts` | Owner screens and typed data |
| `supabase/migrations/20270101120000_rice_web.sql` | Additive settings, public projection, owner and guest RPCs. A single database transaction serializes reservations and retries. |
| `supabase/tests/`, `verify_public.cjs`, `package.json`, `.vercelignore` | PostgreSQL tests, local server, browser tests, measurements, commands and evidence exclusion |

## Reproduce checks

```powershell
npm.cmd run check
.\.review\node_modules\.bin\oxlint.cmd --threads 1 app web proxy.ts supabase/tests
npm.cmd test
python -B -m unittest -q
npm.cmd run build
npm.cmd run test:db
npm.cmd run test:shop
npm.cmd run test:office
npm.cmd run test:buyers
npm.cmd run test:public
node supabase/tests/discovery.cjs
node supabase/tests/mobile-lab.cjs
node --wasm-num-compilation-tasks=1 --liftoff-only --no-wasm-tier-up supabase/tests/store.cjs lab
git diff --check
```

Use separate runs on low-memory machines. Python checks need the training requirements. The browser and database suites use isolated data. Test buyers regenerate the captures under `docs/checkout/`.

## Private owner review before launch

- Confirm seller identity, channels, working hours, location, packing capabilities and all product claims. Supply approved pack photography. Current dishes are labelled serving suggestions.
- Review delivery zones and fees, weight caps, pickup, lead times and the one-area limitation. Approve offline or online payment, order acceptance, stock release, dispatch, cancellation and reconciliation. There is no live payment integration. Checkout supports the existing individual website pack pools only. ERP warehouse listings remain browse-only pending a reviewed lot reservation and accounting flow.
- Review the following policy drafts before using the admin fields. Keep ordering closed until this work, production security review and explicit release approval are complete. No approval date or legal timeframe was assumed.

**Returns draft.** Report a missing, damaged or incorrect pack with your reference, pack details and any relevant photos. The shop reviews the issue and confirms the available remedy. Define eligibility, deadlines, evidence requirements, return cost, refund channel and timing.

**Terms draft.** The pack and published PKR price apply equally to each buyer. A supply enquiry does not reserve stock. Availability and applicable delivery charges must be checked before placing an order. Confirm acceptance, payment, cancellation, dispute handling, jurisdiction and effective date.

**Privacy draft.** Hosting and database services support the catalogue, authentication and configured inbox. Submitted details allow the shop to handle a request. Cart and preference storage help restore browsing. Approve processor disclosures, retention schedules, deletion workflow, request contact and effective date. No tracker was added.

**Operational review.** Rehearse the new migration on staging, confirm grants and abuse protection, validate a backup restore, verify the chosen server credential, review Auth expiry and approve release separately. Never activate the local sandbox on hosted infrastructure.

## Acceptance evidence

| Check | Result | Evidence or boundary |
| --- | --- | --- |
| Test data isolation | Passed | Twice-seeded persistent test database, four pack assertions, scoped cleanup retaining unrelated stock and guest, refused production seed and closed POST. |
| Guest journeys | Passed | Chromium 390 and 1440. Search, cart edits and refresh, 11 kg intermediate cart, 10 kg order at PKR 4,150 and 9 kg order at PKR 3,700. All four finder choices. SQL checks validate each saved line, reference replay, stock and guest isolation. |
| Pack variants | Passed | Temporary second Biryani size, distinct lines, remove one, PKR 400 remaining. |
| Failure recovery | Passed locally | Invalid area, address and unsupported payment rejected. Interrupted response recovered by lookup. Reprice, stock shortage, expired pack, missing photo, final pack contention and retry verified. PGlite serializes requests. Independent multi-connection PostgreSQL contention and real payment failures remain untested. |
| Enquiries and admin | Passed | Simulated transport failure preserves draft. Duplicate clicks on general and trade forms yield two enquiries total, zero additional orders. Owner browser reads both types, sees saved purchases and publishes email and pack notes. Non-owner database test rejects both publishing commands and excludes inbox data. |
| Navigation and indexing | Passed | 51 distinct local links per mode. Closed-mode browser crawl, valid XML, robots reference, canonical metadata, keyboard menu, skip and top anchors, persisted motion, authenticated admin redirect. Separate visibility harness removes a published URL, checks sold out, 404, noindex filters, empty and disconnected states. |
| Closed mode | Passed | Missing private configuration keeps forms closed. Guest submissions rejected at the server. No production ordering switch. |
| Release checks | Passed locally | TypeScript, Oxlint, Next production build, 11 Node tests, 73 Python tests, six migrations in disposable PostgreSQL, existing ERP browser suite and buyer checks. |
| Accessibility and devices | Partial | 320, 360, 390, 768, 1024 and 1440 CSS px plus a 720 CSS px viewport at 2× density simulating browser zoom on 1440 px. Checked horizontal fit, keyboard finder, Escape, focus, reduced motion and keyboard order submission. CSS body zoom caused overflow on the wide homepage. Browser zoom changes the layout viewport, so the test uses device metrics. Physical keyboards on phones, native browser zoom, full keyboard-only ordering, assistive technology and contrast conformance are unverified. |
| Hosted systems | Untested | No deployment, hosted RPC, real Auth session, payment, outbound notification, analytics, field performance or real customer test. |

### Synthetic captures

| Screen | Mobile | Desktop |
| --- | --- | --- |
| Search | [390](checkout/search-390.png) | [1440](checkout/search-1440.png) |
| Product | [390](checkout/product-390.png) | — |
| Cart | [390](checkout/cart-390.png) | [1440](checkout/cart-1440.png) |
| Checkout | [390](checkout/checkout-390.png) | [1440](checkout/checkout-1440.png) |
| Confirmation | [390](checkout/confirmation-390.png) | [1440](checkout/confirmation-1440.png) |
| Owner inbox | — | [1440](checkout/inbox-1440.png) |

### Lab performance

Chromium on localhost, 390 × 844, cold browser profile per page, warm app, reduced motion, 4× CPU slowdown, 80 ms latency, 200 kB/s down, 90 kB/s up. One recorded run per case before the final product layout and fallback adjustment. First and largest contentful paints are in milliseconds. Bytes are observed resource and navigation transfers. These samples reflect local resource contention and are unsuitable for field claims.

| Page | Before FCP / LCP / bytes | After FCP / LCP / bytes | After with isolated catalogue |
| --- | --- | --- | --- |
| Home | 1328 / 1328 / 908786 | 1716 / 1716 / 914066 | 1524 / 3148 / 1100620 |
| Shop | 1024 / 3920 / 866258 | 1628 / 1628 / 554943 | 1216 / 4404 / 966192 |
| Product | 404, no working product page | Unavailable view with disconnected catalogue | 1228 / 2788 / 676349 |

The baseline and disconnected runs used the same disabled catalogue endpoint. The populated shop has additional imagery and different content. Its largest paint needs further work on a slow mobile connection. Measure again on representative hardware before launch. No comparable product page existed before this work.
