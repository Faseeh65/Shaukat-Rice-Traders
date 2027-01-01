# Supabase catalogue

The target is [zxneqfnbwnoidciiybqw](https://supabase.com/dashboard/project/zxneqfnbwnoidciiybqw). Next.js uses the hosted PostgreSQL database. The separate Python training environment uses SQLite. The archived training data is excluded from all live reporting and catalogue queries.

Migrations `20261230175521_rice_v6`, `20261230180132_rice_admin_auth`, `20261230181309_rice_dashboard`, `20261231080120_rice_office` and `20270101070344_rice_training_archive` have been applied through Supabase MCP. Do not paste the SQL again.

## Pending storefront upgrade

`20270101120000_rice_web.sql` is a new, unapplied migration. Rehearse it in an isolated database. It adds RLS-protected website settings, nullable order and enquiry snapshots and a session-checked owner wrapper around the office RPC. The public projection includes approved fields and metadata for published products. Direct guest writes require a private server connection. Existing owners and roles are preserved. Database sandbox mode defaults to false. Never enable it in a hosted database.

The existing publishable key remains the only key for public reads and owner sign-in. Leave `RICE_INBOX_KEY` unset on the hosted site pending a server-side credential and privacy review. Never put it in a public variable. Both enquiry forms require this separate private connection and an explicit owner setting. See [the local simulation and launch checklist](../docs/storefront.md).

## Hosted admin

Use /admin with the approved Supabase email and password. If only Operations, Products & stock and Orders appear, check both the deployment version and the installed migration list. The full workspace requires the matching Next.js release and the office migration. A new login alone cannot install either one. Sign out when done. Access expires after 15 minutes and the database rechecks the session and permissions on each operation.

The deployment uses the project's public Supabase settings on Vercel production. SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY can override those values. Do not use a secret or service-role key.

## Owner login on this PC

Open **Admin Login.cmd** to launch the [hosted ERP](https://shaukat-rice-traders245.vercel.app/admin) in your browser. Sign in with your Supabase Auth email and password. The shortcut needs no local server or credentials. Use **Administration → My account** to change your password.

For initial provisioning in a fresh project, create a confirmed email/password user under Authentication → Users. In Table Editor → rice → admin_user, insert that exact user's UID as user_id with enabled set to true. Never approve an unknown account. To block future logins set enabled to false. Restart the local server to immediately end active local sessions. No application secret or service key is required.

Only the explicit `npm run start:training` and `npm run dev:training` commands launch the legacy Python panel. Its local store is separate. The private transfer is documented in the [migration audit](../README.md#migration-audit).

## First installation on another project

Check the selected project and run this preflight in its SQL Editor.

```sql
select to_regnamespace('rice'), to_regprocedure('public.rice_catalogue()');
```

If either value is present, inspect the existing installation before making changes. On a fresh project apply the migrations in timestamp order. The files in `database/sqlite/` are for local training only. When moving projects, review the pinned host in `owner_auth.py` and the production settings in `web/supabase/project.ts`.

Keep the rice schema outside the Data API exposed schemas. The anonymous storefront calls `public.rice_catalogue` for products and `public.rice_shop_copy` for published website text. The internal SOPs are separate and require authenticated office access. To verify after installation, run the following read-only check in SQL Editor.

```sql
select count(*) as tables_with_rls from pg_class
where relnamespace = 'rice'::regnamespace and relkind='r' and relrowsecurity;
begin;
set local role anon;
select * from public.rice_catalogue();
rollback;
```

Expect 39 tables with RLS before the office migration and 50 after it. Run `tests/verify.sql` only in a fresh disposable database with Supabase roles and Auth schema. It inserts fixtures and advances sequences even though the test transaction rolls back.

For offline checks use `npm run test:db` after installing the optional tool documented in the root README. This creates a new in-memory PostgreSQL database with simulated Auth objects. It does not read credentials. See the [migration audit](../README.md#migration-audit) for coverage and limitations.

The office migration adds the authenticated `public.rice_office` RPC with posting locked. Website listings for the new inventory start private. Owners can opt in using Website → Product catalogue. Existing packs are independent and have priority on SKU collisions. Hosted checkout stays closed.

## Next.js

Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY from .env.example in .env.local and in the deployment environment. Use the project's sb_publishable_ key. Restart the server or redeploy after configuration. Run `npm run dev:public` and open /shop. If configuration is absent, the RPC fails or there are no published packs, the guide remains available.

Use the rice schema in Table Editor. Create a pool first, then an offer with a unique SKU, name, pack, pool, units per pack and price in whole PKR. Publishing with published=1 and archived=0 makes the pack visible. A product_pack mapping is created automatically. Optional presentation data supplies the description and dish. Only enter public copy in those fields.

Public checkout, customer sign-in and online enquiries remain disabled. The hosted owner dashboard can update dedicated inventory and offers.
