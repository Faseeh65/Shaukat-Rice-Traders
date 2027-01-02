# Shaukat Rice Traders • archived redesign review

> The storefront and admin screens were restored to the layout from `a6bbb5f`. The screenshots, design notes, performance figures and readiness panel described here document the former redesign. Running the local preview now shows the restored interface with the same isolated catalogue and checkout.

**[Open the populated shop](http://127.0.0.1:5392)** • **[Shop](http://127.0.0.1:5392/shop)** • **[Supply planner](http://127.0.0.1:5392/wholesale)**

Local review only. Keep real sales closed. No deployment, production writes, customer outreach or payment capture. Use fictional details in this environment.

## Follow-up to the six-page website audit

The January 1 desktop audit covered 13 public pages and four filters, with no visible published packs. It did not submit orders or messages. Its findings are a baseline for private rehearsal. The links below show the updated local build with fictional prices.

[First view at the audit's 1363 × 936](after/first-view-1363.jpg) · [First view at 390 × 844](after/first-view-390.jpg) · [Full storefront](after/home-1440.jpg) · [Worked price example](after/faq-390.jpg)

| Audit scope | Implementation and test | Outstanding merchant decision |
| --- | --- | --- |
| Shopping journey, p. 2 | The named pack, weight, two prices and Add appear under the headline. Keyboard view changes preserve the button position. Finder, dish filters, Back, the matching-results anchor, stale cart and retries use the same catalogue. | Approve each SKU, product name, size, rate and release quantity. |
| Brand and service, p. 3 | A worked comparison uses current pack rates. The FAQ explains recurring quantities. Support navigation marks the current page as text. Changes before checkout and requests after submission have distinct instructions. Delivery checks use the checkout quote rules. | Confirm the business account, people, selection process, staffed channels, coverage, handling deadlines and refund terms. |
| Content and evidence, p. 4 | The directory follows published SKUs. Public terms and privacy reflect the available services. The private merchant checklist identifies missing facts and draft clauses. | Approve dated policies and any shipping, retention or payment commitments. |
| Creative direction, p. 5 | The original kernel tracks the study. Four dish controls update the serving photo, rate, recommended size and cooking guidance in place. The captioned grain study explains how texture affects choice. | Replace illustrations with approved photographs when available. No pictured person or field is identified as belonging to Shaukat. |
| Acceptance, p. 6 | Double submission and retry leave one PKR 4,150 receipt, with eight 5 kg packs available. A separate weekly 63 kg trade enquiry and a household message each save exactly once. Tests compare every pool's on-hand and reserved quantities before and after each enquiry. | Approve who receives each request and how they reply before enabling real traffic. |

## Run

On this workstation run `npm.cmd run preview` once from the repository root if the server is stopped. This builds Next, upserts the four isolated offers and serves them at 127.0.0.1 port 5392. A fresh clone needs Node 24.14.1 or newer, npm and the test adapter first.

```powershell
npm.cmd ci
npm.cmd install --prefix .review/pg --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.3.16
npm.cmd run preview
```

The prior test simulator occupied port 5391. The new review has its own database and port. An initial seed and cleanup ran against the prior simulator's owned fixture directory before the port conflict was discovered. Treat that old synthetic session as stale. The newer launcher checks port availability before opening storage.

Use a clean private browser window. Expect a private preview strip. Try **basmati**, narrow to **Biryani**, add the 5 kg pack twice, then add the 1 kg Everyday pack. After reloading, remove Everyday. Use **Test City**, Test Guest, 00000000000 and 1 Sample Street. The only simulated fee is PKR 150. There is no outbound mail path. Receipts and enquiries remain local.

- Run a single instance. Stop a background instance with `npm.cmd run shop:stop` or a foreground instance with Ctrl+C before rebuilding, cleaning or seeding. `npm.cmd run shop:demo` reopens the existing build and database. `npm.cmd run shop:seed` upserts fixtures without resetting reservations. For the original quantities run `npm.cmd run shop:clean`, then `npm.cmd run shop:seed` and `npm.cmd run shop:demo`. Clear the test browser's site data or start a fresh private session. Cleanup is for disposable local sample activity only.
- The optional [test owner login](../storefront.md#run-the-private-store) requires a temporary local password set before starting. The Windows admin shortcut targets production. For a walkthrough of the owner dashboard use the test owner URL on port 5392 only.
- `npm.cmd run dev` runs ordinary development. It never seeds the store. The separate Python training environment and existing ERP tools remain in place.

## Reproduce the checks

Stop the persistent preview first. Run one browser test at a time. Tools are isolated from application dependencies.

```powershell
npm.cmd install --prefix .review --no-audit --no-fund playwright@1.64.0 oxlint@1.100.0
.\.review\node_modules\.bin\playwright.cmd install chromium
$env:TEMP=(Resolve-Path -LiteralPath .review).Path
$env:TMP=$env:TEMP
.\.review\node_modules\.bin\oxlint.cmd --threads 1 app web proxy.ts supabase/tests verify_public.cjs
npm.cmd run check
npm.cmd test
npm.cmd run build
npm.cmd run test:db
npm.cmd run test:shop
npm.cmd run test:buyers
npm.cmd run test:office
npm.cmd run test:public
node supabase/tests/discovery.cjs
node --wasm-num-compilation-tasks=1 --liftoff-only --no-wasm-tier-up supabase/tests/store.cjs lab
# Windows x64 only, disposable two-session PostgreSQL test
npm.cmd install --prefix .review/concurrency --ignore-scripts --no-audit --no-fund pg@8.23.1 @embedded-postgres/windows-x64@19.0.0-beta.20
npm.cmd run test:concurrency
```

## What kept the previous site closed

Baseline on main at `a6bbb5f`, including the local standalone sign-in changes. The public reference showed no published packs. The review used isolated data to reproduce the states and compare layouts. The exact cause of each missing merchant value in production remains unconfirmed.

| Capability | Evidence and current behavior |
| --- | --- |
| Shop and stock | The owner dashboard writes offers. The SQL views use publication, pack mapping, archival status and balances after reservations. `public.rice_catalogue()` feeds `web/supabase/catalogue.ts`. Missing connection, failed or malformed RPC and successful empty array are distinct. An unavailable pack still gets a product page if it remains published. |
| Guidance and brand | `app/load-view.ts` reads the catalogue, shop copy and `rice_site` on the server without a response cache. Website → Pack guidance overrides individual SKU descriptions, dish and size groups. `web/shop.ts` intersects search and filters. Published sizes flow to home, shop, guide, detail and sitemap on fresh requests. `app/_storefront` separates the study, guide, shelf, buying, worksheet and help. `public/static/market.css` styles the public experience only. |
| Sales | `web/supabase/site.ts` requires the development adapter on the exact loopback host, the local key and sandbox settings. `app/guest/route.ts` enforces the origin, cookie and operation. Neither a URL nor a client preference can open sales. The database checks the offline method, pack snapshot, total, fee and stock and records an idempotent order and allocation atomically. No real payment integration exists. |
| Contact and delivery | The sixth migration, `20270101120000_rice_web.sql`, supplies the web RPCs. Public inbox status requires a valid site response, an open setting and a server key. The owner reads messages through Website → Enquiry inbox. This gate is independent of sales. A valid service area and fee are required for a quote. No verified live fee, support channel or policy dates have been assumed. |
| Visibility | `app/public-site.ts`, `app/layout.tsx`, `app/sitemap.ts` and `app/robots.ts` separate indexing and merchant publication. A production build, valid HTTPS origin and explicit indexing opt-in are needed. Preview uses noindex, no XML entries and no external provider traffic. Filtered and private paths are excluded. No SITE_ORIGIN assignment was found in .env.local. Candidate checks use https://rice.test without sending traffic there. |
| Isolation | `supabase/tests/store.cjs` accepts no database target and checks its local ownership schema. Persistent test storage is under ignored `.review/shop-v3`. `local-shop.cjs` uses the real migrated functions, simulated Auth, request interception and a test-only stock ceiling. Run browser and lab checks in ephemeral stores. The six migration files were left unchanged. |

For current gaps open **Website → Product catalogue → Store readiness**. See [merchant inputs](../merchant-inputs.md) for ownership, evidence, the photo list, the sample-to-approved workflow and private policy drafts.

## Verification record

| Check | Outcome | Evidence |
| --- | --- | --- |
| Initial baseline | Partial | Lint, TypeScript, production build, 11 unit checks, SQL examples and public navigation passed. The buyer run completed both purchase journeys but its old admin assertion waited for storefront JS on the standalone login. The test now checks the actual sign-in form. |
| Final static and build checks | PASS | Oxlint, TypeScript, Node tests (14) and optimized Next build. |
| Database | PASS | Fresh replay of 6 unchanged migrations, permissions and accounting. Seed twice produced 4 offers. Ownership cleanup retained unrelated rows. |
| Money and persistence | PASS | 3 packs, 11 kg, PKR 4,300. Removal left 10 kg, PKR 4,000 + 150 = 4,150. One reference, available stock 10 → 8. Independent four-pack basket 9 kg, PKR 3,550 + 150 = 3,700. |
| Contention | PASS | Real separate PostgreSQL sessions in a disposable Windows cluster. Confirmed blocking, one final-pack receipt, one stock rejection and idempotent replay. The separate ERP test also rejected overselling. |
| Buying and contact | PASS | Double click, dropped response, recovery, confirmation reload, private lookup, unsupported area, invalid payment method, unavailable cart, separate sizes, changed price and closed sales. One saved record per enquiry, including a retry. A further contact submission succeeded with sales paused. No extra orders. |
| Navigation and layout | PASS | Basmati search yielded two and the Biryani intersection one. All dish keys, alias and space encodings, filter reset, Back and refresh, finder dismissal and focus return, tab keyboard, empty results, missing image, mobile menu, skip link and motion preference. No sideways overflow at 320, 360, 390, 768, 1024, 1366 and 1440 CSS pixels. Simulated 200% reflow at 720 CSS pixels and scale factor 2. |
| Owner | PASS | Local simulated sign-in, readiness panel, order and enquiry visibility, contact and pack guidance publication. |
| Closed shop and discovery | PASS | Ordinary and index-enabled simulations, unique titles and descriptions, one H1, canonical and social tags, redirects, error routes, local links and anchors, XML and robots, Product/Offer stock, withdrawal and an injected catalogue outage. |
| Device and field testing | UNTESTED | Physical phone keyboards, actual browser zoom, screen reader, native Safari and real-user INP. Tests used Chromium with viewport and keyboard emulation. No field analytics integration was present to validate. |
| Live readiness | BLOCKED | No approved pack images, confirmed live configuration, dated terms, delivery commitment or live payment path. Hosted Auth, inbox, canonical domain and real fulfilment need separate authorization and merchant input. No live order was attempted. |

## Mobile performance after the audit follow-up

The same three-run local lab procedure was repeated on the updated build. Median LCP met the 2.5 s target on all three templates. CLS was zero in all nine samples. Timings varied considerably from the earlier run under memory pressure. These figures cannot isolate the effect of code changes or predict the live site's speed. Field INP remains unmeasured.

| Route | Median FCP | LCP samples in ms | Median LCP | Median transfer |
| --- | --- | --- | --- | --- |
| Home | 1,872 ms | 2212, 1820, 1872 | 1,872 ms | 671,542 B |
| Shop | 1,288 ms | 1840, 1432, 1528 | 1,528 ms | 635,411 B |
| Biryani detail | 1,428 ms | 2024, 1456, 1988 | 1,988 ms | 603,553 B |

### Earlier comparison before the PDF follow-up

Measured with the same Playwright Chromium harness. Nine cold browser pages per build, warm loopback server, 390 × 844 viewport, 4× CPU throttling, 80 ms latency, 200,000 B/s down and 90,000 B/s up, reduced motion. FCP and LCP are milliseconds. Transfer is the sum recorded by the browser at the sampling point. CLS uses the sum of layout shifts with no recent input. These are local samples, not field measurements.

| Route | Before FCP / LCP / CLS median | First redesign FCP / LCP / CLS median | First redesign transfer median |
| --- | --- | --- | --- |
| Home | 1768 / 3124 / 0.00237 | 5304 / 5304 / 0 | 670,202 B |
| Shop | 1160 / 4376 / 0.00054 | 3228 / 3556 / 0 | 634,172 B |
| Biryani detail | 1160 / 2756 / 0.00054 | 4952 / 5164 / 0 | 602,315 B |

LCP samples before → after in ms

- Home — 2884, 3184, 3124 → 5304, 8848, 4516
- Shop — 4368, 4376, 4420 → 4760, 3556, 3388
- Detail — 2756, 2840, 2632 → 4560, 5164, 7672

All first redesign CLS samples stayed below 0.1. The first collection image is prioritized, secondary photos have low priority, and the shop median improved. Home and detail were slower in the first redesign runs. All three missed the 2500 ms LCP target. One prior browser launch crashed under resource pressure. With temporary files redirected to the workspace drive, the complete browser suites passed. Available physical memory was below 1 GB during the performance review. This limits attribution of timing changes to the design. Re-profile on a quiet device and a staging host, tracing initial HTML response, font timing, hydration and image paint before sign-off. No field data was available for the 200 ms INP target.

## Captures

The [before](before) folder contains the initial 1366 × 768 desktop views in the same synthetic catalogue. The [after](after) folder contains full page captures with test-only information. The tests generate fresh references each run.

| Page | Before | Desktop | Phone |
| --- | --- | --- | --- |
| Home | [Before](before/home.jpg) | [1440](after/home-1440.jpg) | [390](after/home-390.jpg) |
| Collection | [Before](before/shop.jpg) | [1440](after/shop-1440.jpg) | [390](after/shop-390.jpg) |
| Filtered guide | [Before](before/filtered.jpg) | [1440](after/filtered-1440.jpg) | — |
| Search | — | [1440](after/search-1440.jpg) | [390](after/search-390.jpg) |
| Pack detail | — | [1440](after/product-1440.jpg) | [390](after/product-390.jpg) |
| Cart | — | [1440](after/cart-1440.jpg) | [390](after/cart-390.jpg) |
| Checkout | — | [1440](after/checkout-1440.jpg) | [390](after/checkout-390.jpg) |
| Receipt | — | [1440](after/confirmation-1440.jpg) | [390](after/confirmation-390.jpg) |
| Supply worksheet | [Before](before/trade.jpg) | [1440](after/trade-1440.jpg) | [390](after/trade-390.jpg) |
| Contact | — | [1440](after/contact-1440.jpg) | [390](after/contact-390.jpg) |
| Story | [Before](before/about.jpg) | [1440](after/about-1440.jpg) | [390](after/about-390.jpg) |
| Delivery | — | [1440](after/delivery-1440.jpg) | [390](after/delivery-390.jpg) |
| Frequently asked questions | — | [1440](after/faq-1440.jpg) | [390](after/faq-390.jpg) |
| Returns | — | [1440](after/returns-1440.jpg) | [390](after/returns-390.jpg) |
| Owner inbox | — | [1440](after/inbox-1440.jpg) | — |
