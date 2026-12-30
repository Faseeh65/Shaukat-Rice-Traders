# Supabase catalogue

The target is [zxneqfnbwnoidciiybqw](https://supabase.com/dashboard/project/zxneqfnbwnoidciiybqw). This setup covers a fresh PostgreSQL installation and read-only Next.js catalogue. The Python rehearsal continues to use SQLite. No local database records, login codes, customers or samples are copied.

Migrations `20261230175521_rice_v6`, `20261230180132_rice_admin_auth` and `20261230181309_rice_dashboard` have been applied through Supabase MCP. Do not paste the SQL again.

## Hosted admin

Use /admin with the approved Supabase email and password. The hosted dashboard reads live orders and edits packs with dedicated stock pools. Save a draft first and check Publish in shop when ready. Other inventory pools are read-only. Checkout remains closed. Sign out when done. Access expires after 15 minutes and the database rechecks the session and admin permission on each operation.

The deployment uses the project's public Supabase settings on Vercel production. SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY can override those values. Do not use a secret or service-role key.

## Owner login on this PC

Open **Admin Login.cmd** and keep the server running. Open http://127.0.0.1:5051/admin and use your Supabase Auth user email and password. The launcher never generates a password. Sign-in needs internet access and the two publishable settings in .env.local. The local session lasts 15 minutes. Use **Operations → Change password** to enter the current password and a new one twice, then sign in again. Accounts with verified MFA factors require an additional challenge which this local panel does not yet support.

For initial provisioning in a fresh project, create a confirmed email/password user under Authentication → Users. In Table Editor → rice → admin_user, insert that exact user's UID as user_id with enabled set to true. Never approve an unknown account. To block future logins set enabled to false. Restart the local server to immediately end active local sessions. No application secret or service key is required.

Only authentication and the admin permission check use Supabase here. Operations, product edits and orders in the training panel still use instance/training.sqlite. They do not publish to the hosted catalogue.

## First installation on another project

Check the selected project and run this preflight in its SQL Editor.

```sql
select to_regnamespace('rice'), to_regprocedure('public.rice_catalogue()');
```

If either value is present, inspect the existing installation before making changes. On a fresh project apply the migrations in timestamp order. The root SQL files are SQLite only. Update the pinned project host in owner_auth.py and app/admin/session.ts and the public settings in web/project.ts when moving to a different project.

Keep the rice schema outside the Data API exposed schemas. The only public endpoint required is the read-only function in public. To verify after installation, run the following in SQL Editor.

```sql
select count(*) as tables_with_rls from pg_class
where relnamespace = 'rice'::regnamespace and relkind='r' and relrowsecurity;
begin;
set local role anon;
select * from public.rice_catalogue();
rollback;
```

Expect 39 tables with RLS and an empty catalogue until packs are published. Run `tests/verify.sql` only in a fresh disposable database with Supabase roles and Auth schema. It inserts fixtures and advances sequences even though the test transaction rolls back.

## Next.js

Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY from .env.example in .env.local and in the deployment environment. Use the project's sb_publishable_ key. Restart the server or redeploy after configuration. Run `npm run dev:public` and open /shop. If configuration is absent, the RPC fails or there are no published packs, the guide remains available.

Use the rice schema in Table Editor. Create a pool first, then an offer with a unique SKU, name, pack, pool, units per pack and price in whole PKR. Publishing with published=1 and archived=0 makes the pack visible. A product_pack mapping is created automatically. Optional presentation data supplies the description and dish. Only enter public copy in those fields.

Checkout, customer sign-in, enquiries and staff writes remain disabled on the public site.
