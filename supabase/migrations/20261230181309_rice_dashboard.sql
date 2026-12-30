-- Private implementation with one narrowly scoped entry point. No table grants.
create function rice.dashboard(change jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid();
  item text := btrim(change->>'sku');
  title text := btrim(change->>'name');
  pack_name text := btrim(change->>'pack');
  unit_price bigint;
  quantity bigint;
  version bigint;
  visible integer;
  bucket text;
  available_now bigint;
  event_id bigint;
begin
  if not public.rice_is_admin() or not exists (
    select 1 from auth.sessions s join auth.users u on u.id=s.user_id
    where s.user_id=actor_id and s.id=(auth.jwt()->>'session_id')::uuid
      and u.email_confirmed_at is not null and u.deleted_at is null
      and (u.banned_until is null or u.banned_until < now())
      and (s.not_after is null or s.not_after > now())
      and s.created_at > now() - interval '15 minutes'
      and (auth.jwt()->>'aal'='aal2' or not exists (
        select from auth.mfa_factors f where f.user_id=actor_id and f.status='verified'))
  ) then raise insufficient_privilege; end if;

  if change is not null then
    unit_price := (change->>'price')::bigint;
    quantity := (change->>'stock')::bigint;
    version := (change->>'revision')::bigint;
    visible := (change->>'published')::integer;
    if (item ~ '^[A-Za-z0-9_-]{1,48}$' and length(title) between 1 and 100
        and length(pack_name) between 1 and 40 and unit_price between 1 and 100000000
        and quantity between 0 and 10000000 and visible in (0,1)
        and version >= -1) is not true then raise exception 'Invalid pack'; end if;
    if version=-1 then
      bucket := 'pack/' || item;
      insert into rice.pool(id,opening) values(bucket,quantity);
      insert into rice.offer(sku,name,pack,pool,units,price,published)
        values(item,title,pack_name,bucket,1,unit_price,visible);
    else
      select o.pool into strict bucket from rice.offer o where o.sku=item
        and o.revision=version and o.archived=0 and o.units=1 and o.pool='pack/'||o.sku for update;
      perform 1 from rice.pool where id=bucket for update;
      select on_hand into strict available_now from rice.balance where id=bucket
        and reserved<=quantity and on_hand=(change->>'previous')::bigint;
      update rice.offer set name=title, pack=pack_name, price=unit_price,
        published=visible, revision=revision+1 where sku=item;
    end if;
    insert into rice.event(actor,subject,action,detail)
      values(actor_id::text,'pack/'||item||'/'||(version+1)::text,'save',change::text)
      returning seq into event_id;
    if version>=0 and available_now<>quantity then
      insert into rice.movement(source,pool,delta) values(event_id,bucket,quantity-available_now);
    end if;
    return 'true'::jsonb;
  end if;

  return jsonb_build_object(
    'packs', coalesce((select jsonb_agg(jsonb_build_object(
       'sku',o.sku,'name',o.name,'pack',o.pack,'price',o.price,'published',o.published=1,
       'revision',o.revision,'stock',b.on_hand,'reserved',b.reserved,
       'editable',o.units=1 and o.pool='pack/'||o.sku) order by o.name,o.sku)
       from rice.offer o left join rice.balance b on b.id=o.pool where o.archived=0),'[]'::jsonb),
    'total',(select count(*) from rice.orders),
    'orders',coalesce((select jsonb_agg(recent order by recent.placed desc) from (
      select o.ref,o.placed,coalesce((select action from rice.order_timeline t
        where t.subject=o.ref order by t.seq desc limit 1),'placed') as status
      from rice.orders o order by o.placed desc limit 50) recent),'[]'::jsonb));
end $$;
revoke all on function rice.dashboard(jsonb) from public,anon,authenticated;
grant execute on function rice.dashboard(jsonb) to authenticated;
create function public.rice_dashboard(change jsonb default null) returns jsonb
language sql security invoker set search_path='' as $$
  select rice.dashboard(change)
$$;
revoke all on function public.rice_dashboard(jsonb) from public,anon;
grant execute on function public.rice_dashboard(jsonb) to authenticated;
notify pgrst,'reload schema';
