-- Additive. No live ordering switch is exposed to the API.
begin;
create table rice.web_settings(
 id boolean primary key default true check(id),
 revision integer not null default 0,
 info jsonb not null default '{}',
 products jsonb not null default '{}',
 sandbox boolean not null default false
);
alter table rice.web_settings enable row level security;
revoke all on rice.web_settings from public,anon,authenticated,service_role;
insert into rice.web_settings default values;
alter table rice.enquiry add column web_message jsonb;
alter table rice.orders add column web_order jsonb;

-- No drafts, procedures, recipient addresses or unpublished SKUs in the public projection.
create function public.rice_site() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('info',w.info,'sandbox',w.sandbox,
 'products',coalesce((select jsonb_object_agg(p.sku,w.products->p.sku)
 from rice.published_packs p where w.products ? p.sku),'{}'))
 from rice.web_settings w
$$;
revoke all on function public.rice_site() from public;
grant execute on function public.rice_site() to anon,authenticated;

create function rice.web_office(command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 old rice.erp_audit; w rice.web_settings; result jsonb; profile jsonb:=command->'profile';
 item text:=command->>'sku'; request_id_ uuid:=(command->>'request')::uuid;
begin
 if command is not null and coalesce(command->>'kind','') not in ('WebSettings','WebProduct') then
   return rice.office(command);
 end if;
 if command is null then
   result:=rice.office(null);
   if not (result->'rights' ? 'owner') then return result; end if;
   return result||jsonb_build_object('web',(select to_jsonb(s) from rice.web_settings s),
     'inbox',coalesce((select jsonb_agg(m order by created desc) from (
       select id,created,web_message as message from rice.enquiry where web_message is not null
       order by created desc limit 200) m),'[]'),
     'purchases',coalesce((select jsonb_agg(web_order order by placed desc) from (
       select web_order,placed from rice.orders where web_order is not null order by placed desc limit 50) o),'[]'));
 end if;
 perform 1 from rice.erp_config for update;
 if not ('owner'=any(rice.erp_rights())) then raise insufficient_privilege; end if;
 select * into old from rice.erp_audit where request_id=request_id_;
 if found then
   if old.actor<>auth.uid() or old.payload<>command then raise exception 'Duplicate request'; end if;
   return jsonb_build_object('ref',old.ref);
 end if;
 select * into strict w from rice.web_settings where revision=(command->>'revision')::integer for update;
 if jsonb_typeof(profile) is distinct from 'object' or length(command::text)>32000 or exists(
    select from jsonb_each(profile) where jsonb_typeof(value)<>'string' or length(value#>>'{}')>3500)
 then raise exception 'Invalid public fields'; end if;
 if command->>'kind'='WebSettings' then
   if (profile-array['phone','email','whatsapp','hours','location','area','fee','limitKg','delivery','returns','terms','privacy','inbox'])<>'{}'
     or coalesce(profile->>'phone','') !~ '^(\+?[0-9]{7,15})?$'
     or coalesce(profile->>'whatsapp','') !~ '^([0-9]{7,15})?$'
     or coalesce(profile->>'email','') !~ '^([^[:space:]@?&#%]+@[^[:space:]@?&#%]+\.[a-zA-Z]+)?$'
     or coalesce(profile->>'inbox','') not in ('','open')
     or coalesce(profile->>'fee','') !~ '^([0-9]{1,7})?$'
     or coalesce(profile->>'limitKg','') !~ '^([1-9][0-9]{0,4})?$'
     or ((coalesce(profile->>'area','')='')<>(coalesce(profile->>'fee','')=''))
   then raise exception 'Invalid settings'; end if;
   update rice.web_settings set info=profile,revision=revision+1;
 else
   if (profile-array['dish','description','group'])<>'{}'
    or coalesce(profile->>'dish','') not in ('','Biryani','Pulao','Everyday','Rice bowls')
    or coalesce(profile->>'group','') !~ '^[a-zA-Z0-9_-]{0,48}$'
    or not exists(select from rice.offer where sku=item union all select from rice.erp_item where sku=item)
   then raise exception 'Invalid product'; end if;
   update rice.web_settings set products=products||jsonb_build_object(item,profile),revision=revision+1;
 end if;
 insert into rice.erp_audit(request_id,actor,kind,ref,payload)
 values(request_id_,auth.uid(),command->>'kind','Website',command);
 return jsonb_build_object('ref','Website');
end $$;
revoke all on function rice.web_office(jsonb) from public,anon,authenticated;
grant execute on function rice.web_office(jsonb) to authenticated;
create or replace function public.rice_office(command jsonb default null) returns jsonb
 language sql security invoker set search_path='' as $$ select rice.web_office(command) $$;

-- Server-only. The guest key is a random, HTTP-only browser credential.
create function public.rice_guest(command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 w rice.web_settings; guest_id text:=(command->>'guest')::uuid::text;
 attempt_id text:=(command->>'attempt')::uuid::text; mode text:=command->>'mode';
 details jsonb:=command->'details'; line jsonb; lines jsonb:='[]'; answer jsonb;
 order_id text:=gen_random_uuid()::text; expiry bigint:=extract(epoch from now())::bigint+86400;
 product rice.offer; qty integer; grams integer; weight bigint:=0; subtotal bigint:=0; fee integer;
begin
 select * into strict w from rice.web_settings for update;
 if guest_id is null or attempt_id is null or length(command::text)>20000 then raise exception 'Invalid client'; end if;
 if mode='enquiry' then
   if w.info->>'inbox' is distinct from 'open' then return '{"error":"closed"}'; end if;
   select jsonb_build_object('ref',id) into answer from rice.enquiry where request_key=attempt_id and guest=guest_id;
   if found then return answer; end if;
   if (select count(*) from rice.enquiry where guest=guest_id and created>expiry-87000)>=5 then return '{"error":"limit"}'; end if;
   if (length(trim(details->>'name')) between 2 and 100 and length(details->>'reply') between 6 and 150
     and details->>'topic' in ('General','Order help','Wholesale','Product')) is not true then return '{"error":"invalid"}'; end if;
   insert into rice.guest(id,expires) values(guest_id,expiry) on conflict(id) do update set expires=excluded.expires;
   insert into rice.enquiry(id,guest,request_key,topic,created,web_message)
    values(order_id,guest_id,attempt_id,details->>'topic',expiry-86400,details);
   return jsonb_build_object('ref',order_id);
 end if;
 if not w.sandbox or command->>'test' is distinct from 'true' then return '{"error":"closed"}'; end if;
 select o.web_order into answer from rice.orders o join rice.intent i on i.id=o.intent
   where i.guest=guest_id and i.attempt=attempt_id and o.grant_expiry>expiry-86400;
 if found then return answer; end if;
 if mode='lookup' then return '{"error":"missing"}'; end if;
 if (mode='order' and details->>'payment'='offline' and length(trim(details->>'name')) between 2 and 100
    and details->>'phone' ~ '^\+?[0-9]{7,15}$' and length(trim(details->>'address')) between 6 and 300
    and lower(trim(details->>'area'))=lower(w.info->>'area') and w.info->>'area'<>''
    and jsonb_typeof(command->'lines')='array' and jsonb_array_length(command->'lines') between 1 and 50)
    is not true then return '{"error":"invalid"}'; end if;
 fee:=(w.info->>'fee')::integer;
 for line in select value from jsonb_array_elements(command->'lines') order by value->>'sku' loop
   select * into product from rice.offer where sku=line->>'sku' and published=1 and archived=0 for update;
   if not found or product.pool<>'pack/'||product.sku or product.units<>1 or product.pack !~ '^[0-9]{1,5}(\.[0-9]{1,3})? kg$'
      or product.price is distinct from (line->>'price')::bigint or product.pack is distinct from line->>'pack'
      or product.name is distinct from line->>'name' or lines @> jsonb_build_array(jsonb_build_object('sku',product.sku))
    then return '{"error":"changed"}'; end if;
   qty:=(line->>'qty')::integer;
   perform 1 from rice.pool where id=product.pool for update;
   if (qty between 1 and 99 and (select on_hand-reserved from rice.balance where id=product.pool)>=qty) is not true
    then return '{"error":"stock"}'; end if;
   grams:=(split_part(product.pack,' ',1)::numeric*1000)::integer;
   weight:=weight+grams*qty;
   subtotal:=subtotal+product.price*qty;
   lines:=lines||jsonb_build_object('sku',product.sku,'name',product.name,'price',product.price,'pack',product.pack,'grams',grams,'qty',qty);
 end loop;
 if fee is null or weight<=0 or weight>nullif(w.info->>'limitKg','')::integer*1000
    or fee is distinct from (command->>'fee')::integer or subtotal+fee is distinct from (command->>'total')::bigint
    then return '{"error":"changed"}'; end if;
 answer:=jsonb_build_object('ref',order_id,'lines',lines,'subtotal',subtotal,'grams',weight,'fee',fee,'total',subtotal+fee,
    'details',details,'status','Offline test · no charge');
 insert into rice.guest(id,expires) values(guest_id,expiry) on conflict(id) do update set expires=excluded.expires;
 insert into rice.intent values(attempt_id,guest_id,lines::text,expiry,attempt_id);
 insert into rice.orders(ref,intent,receipt,grant_expiry,web_order) values(order_id,attempt_id,answer::text,expiry,answer);
 insert into rice.allocation select order_id,'pack/'||(x->>'sku'),(x->>'qty')::integer from jsonb_array_elements(lines) x;
 return answer;
end $$;
revoke all on function public.rice_guest(jsonb) from public,anon,authenticated;
grant execute on function public.rice_guest(jsonb) to service_role;
notify pgrst,'reload schema';
commit;
