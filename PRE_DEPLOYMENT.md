# Shaukat Rice Traders · Vercel pre-deployment review

29 December 2026 · Local working tree based on 43df774 · No deployment or push

**Decision:** Suitable for a read-only preview. Online sales, sign-in, order processing and contact delivery are blocked. Use the updated files in this workspace when preparing the Vercel build. GitHub main at the time of verification lacks these changes.

## Environment and availability

The project owner clarified that the production deployment is pending. Before that clarification, the homepage recorded in GitHub returned an HTTP 308 redirect to HTTPS. Its HTTPS root, shop, about, delivery, policies, contact, wholesale, cart, sitemap and robots returned Vercel 404 NOT_FOUND. Two static assets responded 200. That host was not confirmed as the intended release. This review establishes no production uptime, certificate, DNS, CDN or indexing status.

The original app depended on a private Python process feeding a separate Next.js renderer. The new public server uses the existing Next.js design and a bounded read-only model with a dish guide. It never uses sample product records, customer records or login codes. The local Python workflow remains available for rehearsals. The change does not migrate the SQLite store or provide a hosted commerce backend.

## Verified locally

- Next.js 16.5.3 production build and TypeScript check passed. All 69 isolated Python tests and three Node tests passed. The isolated suite covers local session controls, roles, enquiry handling, checkout, correction and recovery. Production API credentials, real authentication and message delivery were not exercised.
- Chromium ran twice against local production builds with different runtime settings. Each run checked 31 distinct internal links and 30 requested resource URLs with zero recorded console or page errors. There was no horizontal overflow at 320, 390, 768 or 1440 CSS pixels. Menu, hero slide changes, finder and dish selection worked. Real phones and other browser engines remain untested.
- GET /, /shop, /about, /wholesale, /contact, /delivery, /policies and /cart returned 200. The cart is informational. /shop/ redirected permanently to /shop. Missing pages, unknown dishes, unsupported page parameters, unknown products, /admin, /team and /receipt returned 404. A branded error boundary was added. No live failure was induced.
- Local public POST attempts to /enquiry, /cart/add, /place and /admin returned 405. There were no live form submissions. No public transactional API or external analytics service is configured. No email, payment, customer or WhatsApp activity occurred.
- Dynamic pages returned private no-store and a nonce-based script policy. Frame restrictions, nosniff, referrer and browser permission policies are configured. Static artwork returned public caching with 300 seconds browser and 3,600 seconds shared cache lifetime. A matching conditional ETag returned 304. Actual edge caching, purges, production headers and redirect chains remain unverified.
- In the default build all pages carry noindex, there are no shared canonicals and the XML sitemap is empty. Robots allows fetching so crawlers can see the directive. In an isolated launch simulation using https://rice.test the sitemap parsed successfully with four unique canonical pages, /, /shop, /about and /wholesale. Those pages had matching Open Graph URLs, image metadata and canonical links. The homepage WebSite JSON-LD parsed. No unverified Product or Offer markup is emitted. Search, cart and utility pages stay excluded. Actual social network rendering and Google indexing have not been verified.

## Lighthouse 13.9.1

One local run per profile on the homepage with indexable test configuration. Values vary by machine and load. The 100 SEO score relates to the simulated candidate only.

| Profile | Performance | Accessibility | Best practices | SEO | FCP | LCP | CLS | TBT | Transfer |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mobile | 88 | 100 | 100 | 100 | 1.0 s | 2.0 s | 0 | 460 ms | 348 KiB |
| Desktop | 90 | 100 | 100 | 100 | 0.3 s | 0.6 s | 0.001 | 260 ms | 472 KiB |

Mobile previously loaded the larger desktop artwork, with 472 KiB total and 2.7 s LCP. A responsive picture source now selects the smaller file. Main-thread execution is still a performance concern. TBT does not establish field INP. Field Core Web Vitals, traffic and accessibility acceptance remain unverified. Local evidence is in .review/mobile-lh.json, .review/desktop-lh.json and .review/public-{390,1440}.png.

## Vercel settings and launch checklist

1. Review the changes before sending them to a Git-connected deployment branch. A push may trigger Vercel. The project includes vercel.json and a .vercelignore for local-only files. Use the repository root, Next.js preset, Node 24 matching package.json, npm ci and npm run build. Leave Output Directory at the Next.js default. Do not set it to public, out or .next. Do not run the local Python training command on Vercel.
2. Start with ALLOW_INDEXING=false. Leave SITE_ORIGIN unset for an unbranded test host or set it to the verified HTTPS origin only. Do not use rice.test in Vercel. Do not upload instance, private credentials or RICE_VIEW_URL / RICE_RENDER_KEY. Vercel previews remain noindex. Use Vercel access protection if confidentiality is required.
3. Before selling, connect an authenticated production backend, durable database, private media storage, approved catalogue, stock and fulfillment configuration. Replace the read-only public mode only after authorization and recovery testing. Confirm contact recipients, policies, prices and delivery rules. Arrange analytics, consent and monitoring if required.
4. Verify the production host, DNS, HTTPS and preferred-domain redirect in the dashboard. Inspect public and private routes, resources, headers, error pages, social previews and caching on the actual deployment. If the deployment fails, roll back to a known working version or keep preview access restricted. Never replace business data from test fixtures.
5. Only once approved for discovery set SITE_ORIGIN to the final HTTPS origin and ALLOW_INDEXING=true in Production, then rebuild. Verify the XML and canonical set, inspect the rendered metadata and use a verified Search Console property to check discovery and indexing. A public page or submitted sitemap does not prove indexing.

## Reproduce without deployment

Build with npm run build. For the default profile use npm run start:public -- --port 5318 and run node verify_public.cjs. For the second profile, set SITE_ORIGIN=https://rice.test and ALLOW_INDEXING=true in a disposable local shell, start port 5317, then run node verify_public.cjs --candidate. The verifier only contacts loopback. It expects Playwright at .review/node_modules/playwright with Chromium installed. npm test and python -m unittest -q cover the isolated test suites. The existing Python environment and .review tooling were reused.

Reference guidance: [Next.js CSP](https://nextjs.org/docs/app/guides/content-security-policy), [Vercel project configuration](https://vercel.com/docs/project-configuration/vercel-json) and [Google Search technical requirements](https://developers.google.com/search/docs/essentials/technical).
