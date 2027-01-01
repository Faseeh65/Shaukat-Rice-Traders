-- Run against a disposable test database after applying the migration.
BEGIN;
SET LOCAL search_path = rice, pg_catalog;
DO $$
BEGIN
  IF (SELECT count(*) FROM pg_class WHERE relnamespace='rice'::regnamespace AND relkind='r' AND relrowsecurity) <> 51 THEN
    RAISE EXCEPTION 'Missing tables or RLS';
  END IF;
  IF (SELECT count(*) FROM pg_class WHERE relnamespace='rice_archive'::regnamespace AND relkind='r' AND relrowsecurity) <> 2
    OR EXISTS (
      SELECT FROM pg_class c CROSS JOIN (VALUES ('anon'),('authenticated'),('service_role')) r(role_name)
      WHERE c.relnamespace='rice_archive'::regnamespace AND c.relkind='r'
        AND (has_schema_privilege(r.role_name, 'rice_archive', 'USAGE')
          OR has_table_privilege(r.role_name,c.oid,'SELECT,INSERT,UPDATE,DELETE'))
    ) THEN
    RAISE EXCEPTION 'Training archive must be private';
  END IF;
END $$;
INSERT INTO pool VALUES ('stock', 5);
INSERT INTO offer(sku,name,pack,pool,units,price,published,archived) VALUES
  ('shown','Rice','5 kg','stock',5,2000,1,0),
  ('draft','Private','1 kg','stock',1,300,0,0),
  ('old','Archived','1 kg','stock',1,350,1,1);
SET LOCAL ROLE anon;
DO $$
BEGIN
  IF has_function_privilege('anon','public.rice_guest(jsonb)','execute')
     OR has_function_privilege('authenticated','public.rice_guest(jsonb)','execute')
     OR (public.rice_site()->>'sandbox')::boolean THEN RAISE EXCEPTION 'Unsafe guest access'; END IF;
  IF (SELECT count(*) FROM public.rice_catalogue()) <> 1 OR
     NOT EXISTS (SELECT FROM public.rice_catalogue() WHERE sku='shown' AND available) THEN
    RAISE EXCEPTION 'Catalogue filtering failed';
  END IF;
  BEGIN
    PERFORM * FROM rice.team_login;
    RAISE EXCEPTION 'Private table accessible';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF public.rice_is_admin() OR has_table_privilege('rice.admin_user','INSERT')
     OR has_table_privilege('rice.admin_user','UPDATE') THEN
    RAISE EXCEPTION 'Unexpected admin privilege';
  END IF;
  IF has_table_privilege('rice.orders','SELECT') OR has_table_privilege('rice.offer','UPDATE') THEN
    RAISE EXCEPTION 'Unexpected customer permissions';
  END IF;
END $$;
RESET ROLE;
INSERT INTO supplier VALUES ('supplier','Test');
INSERT INTO purchase VALUES ('purchase','supplier','stock',5,100);
INSERT INTO event(actor,subject,action,detail)
  SELECT 'test','receipt',i::text,'{}' FROM generate_series(1,5) i;
INSERT INTO delivery_note VALUES (1,'purchase',5,0);
INSERT INTO invoice VALUES (2,1,200),(3,1,300);
INSERT INTO journal VALUES (1,'Inventory','Goods received',500);
INSERT INTO period_close VALUES (4,(CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date::text);
DO $$
BEGIN
  IF (SELECT remaining FROM unmatched WHERE source=1) <> 0 THEN
    RAISE EXCEPTION 'Wrong remaining amount';
  END IF;
  BEGIN
    INSERT INTO invoice VALUES (5,1,100);
    RAISE EXCEPTION 'Overbilling accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Invoice mismatch' THEN RAISE; END IF;
  END;
  BEGIN
    INSERT INTO journal VALUES (5,'Inventory','Cash',100);
    RAISE EXCEPTION 'Closed period accepted a posting';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Period closed' THEN RAISE; END IF;
  END;
END $$;
ROLLBACK;
