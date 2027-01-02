# Merchant inputs and approval register

Private working notes • 2 January 2027 • For the owner and operations lead

## Replace a sample without touching the test data

1. Review the example `DEMO-BIR-5` in the loopback shop. Nothing in that database is a production SKU, price, contact or order. Never migrate or rename a demo row into the business database.
2. In the intended authorized environment, the owner signs in at `/admin` with Supabase Auth. Check **Website → Product catalogue → Products & stock**. If Website controls are unavailable, ask the database maintainer to review the pending web migration in staging. Keep production unchanged during design review.
3. Choose **Add a pack**. Use a stable, unique merchant SKU of 1–48 letters, digits, underscores or hyphens. Enter the approved variety, exact size in the form `5 kg` or `0.5 kg`, a positive whole PKR price and the counted number of saleable packs. Leave **Publish in shop** unchecked. Do not edit shared ERP stock as an independent pack or reduce stock below reservations.
4. Under **Pack guidance** enter that SKU, the matching dish and signed-off text. Use the same group code only for genuine sizes of the same variety. Leave it blank for a single pack. Check labels, stock source, price and cooking evidence against the draft. Enter each size once.
5. After separate merchant approval for publication in that environment, reopen the saved SKU in **Product catalogue**, tick **Publish in shop** and save. Refresh home, shop, dish filter, finder, `/rice/<SKU>` and HTML sitemap. A matching in-stock size can be featured. The shelf shows up to four varieties. XML only includes approved public paths when the production origin and indexing gate allow it. Test pricing changes in an isolated environment. Live checkout stays closed independently of publication.
6. Uncheck publication to retire an item. Keep the SKU for history. Old links should show the missing page and carts should require review. Record who approved the change and when.

## Decisions before a public release

| Scope | Owner | Authoritative source | Missing action |
| --- | --- | --- | --- |
| Catalogue | Trading lead | Inventory count, ERP pool, retail price list and front/back labels | Confirm actual SKUs, packs, grades, group codes, stock and one PKR rate per size. Four previews are fictional. |
| Dish mapping | Product lead | Label and repeatable kitchen test | Confirm texture and intended dishes. Add any origin, age, preparation, soak time, water ratio or nutritional facts only with product evidence. |
| Photos | Brand lead | Originals, releases and publishing permissions | Capture the shots below. No approved pack fronts or backs were supplied. Generic rice and food photographs illustrate use only. |
| Business | Owner | Trading identity and verifiable company records | Confirm address, location, history, selection practices and sourcing before adding claims to Shop settings. |
| Channels | Customer care lead | Staff-controlled phone, email and WhatsApp | Confirm each destination, service hours and consent. Enter approved details in Contact & policies. No real contact was tested. |
| Enquiries | Owner and developer | Web settings, restricted inbox, server key and staff permissions | Check migration state, server-only key, owner access, limits and staffing. Test a synthetic enquiry in staging before opening either form. |
| Delivery | Dispatch lead | Approved coverage and charge sheet | Confirm service area, fixed PKR charge, weight limit, timing, restrictions and pickup. Current settings support one area. Additional zones need a shared quote model and SQL validation before advertising. |
| Payment | Finance and developer | Merchant agreement, fulfilment workflow and transaction ledger | Only a simulated offline method exists. Approve payment, acceptance, reconciliation, cancellations, refunds and stock release. A separately reviewed implementation is needed for real checkout. |
| Policies | Owner and counsel | Approved dated documents | Resolve the drafts below. Save approved text and effective dates in Contact & policies. Keep signed revisions in a private register. The web settings revision controls concurrent edits, not a legal archive. |
| Search | Owner and developer | Canonical domain, hosting and DNS | Select the production origin, verify aliases and redirects, then check indexing, sitemap and share previews there. |

## Photography brief

Deliver matched 4:5 front and reverse views for every size with neutral soft daylight, consistent lens, scale, baseline and natural shadow. Show the whole label. Include a close-up of the printed ingredients and preparation directions. Photograph each variety raw against a neutral surface and cooked in natural light with comparable magnification. Supply one horizontal and one portrait serving scene for each of biryani, pulao, dal with rice and a rice bowl. Document a real stock check and packing area, with permission and no readable private paperwork. Obtain a signed release for any staff portrait. Record SKU, view, date, copyright holder, usage permission and alt text for every image. Review responsive crops before replacing the typographic specification. No mock bag is represented as actual stock.

## Private policy drafts for approval

- **Orders and terms** — Effective [date], [legal entity and address] accepts an order when [event]. Prices include [taxes]. Payment is due by [method and time]. Changes before [cutoff] go to [channel]. For shortages or cancellations [approved process].
- **Delivery** — For [service area], [fee] covers [weight limit]. Dispatch days, cutoff, expected arrival, failed delivery and approved collection [details].
- **Problems and returns** — Report wrong, missing or damaged packs to [channel] within [approved window]. Include [evidence]. Eligibility, opened-pack treatment, return transport, replacement or refund decision, method and timescale [approved terms].
- **Privacy** — Effective [date], [controller] uses [data categories] for [purposes]. Confirm Vercel and Supabase processing, hosting region, staff access, retention and deletion intervals, cookie lifetimes, backup retention and [rights contact]. Document any future payment processor before collecting payment data.

Record a version, approval date, reviewer, effective date and superseded version for each document. Do not publish placeholders.
