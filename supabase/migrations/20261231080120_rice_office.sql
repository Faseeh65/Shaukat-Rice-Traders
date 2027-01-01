-- New books start empty and posting is disabled. Never infer weight or cost
-- from the storefront's legacy text pack sizes or import training records.
begin;
create table rice.erp_config (
 id boolean primary key default true check(id),
 posting boolean not null default false,
 closed_through date,
 shop jsonb not null default '{}',
 procedures jsonb not null default '{}',
 shop_revision integer not null default 0,
 sop_revision integer not null default 0,
 business jsonb not null default '{"name":"Shaukat Rice Traders","prefix":"SRT","maund":"40000"}'
);
insert into rice.erp_config default values;
create table rice.erp_member (
 uid uuid primary key references auth.users(id),
 name text not null check(length(trim(name)) between 1 and 100),
 permissions text[] not null, active boolean not null default true
);
create table rice.erp_party (
 id uuid primary key, kind text not null check(kind in ('Customer','Supplier','Lead')),
 name text not null check(length(trim(name)) between 1 and 150),
 phone text not null default '', profile jsonb not null, revision integer not null default 0,
 created timestamptz not null default now()
);
create unique index erp_contact on rice.erp_party(kind,phone) where phone<>'';
create table rice.erp_activity (
 id bigint generated always as identity primary key, party uuid not null references rice.erp_party,
 actor uuid not null, note text not null, created timestamptz not null default now()
);
create table rice.erp_item (
 sku text primary key check(sku ~ '^[A-Za-z0-9_-]{1,48}$'),
 name text not null check(length(trim(name)) between 1 and 120),
 barcode text unique, bag bigint not null check(bag between 1 and 10000000),
 retail bigint not null check(retail>0), wholesale bigint not null check(wholesale>0),
 minimum bigint not null check(minimum between 0 and 9007199254740991), profile jsonb not null, revision integer not null default 0,
 listed boolean not null default false,
 check(not listed or (retail%100=0 and retail between 100 and 10000000000))
);
create table rice.erp_stock (
 sku text references rice.erp_item, site text check(length(trim(site)) between 1 and 70),
 batch text check(length(batch) between 1 and 70),
 grams bigint not null default 0 check(grams>=0), value bigint not null default 0 check(value>=0),
 primary key(sku,site,batch), check(grams>0 or value=0)
);
create sequence rice.erp_numbers;
create table rice.erp_doc (
 ref text primary key, kind text not null, party uuid references rice.erp_party,
 source text references rice.erp_doc, actor uuid not null,
 issued timestamptz not null default now(), due date, total bigint not null check(total>=0),
 cost bigint not null check(cost>=0), paid bigint not null check(paid>=0),
 snapshot jsonb not null
);
create index erp_doc_time on rice.erp_doc(issued desc);
create index erp_doc_party on rice.erp_doc(party,issued);
create index erp_doc_source on rice.erp_doc(source);
create unique index erp_one_conversion on rice.erp_doc(source,kind)
 where kind in ('Sale','Purchase','Cancel','Challan','Order','Reverse');
create table rice.erp_entry (
 id bigint generated always as identity primary key, ref text not null references rice.erp_doc,
 debit text not null, credit text not null, amount bigint not null check(amount>0),
 check(debit<>credit)
);
create index erp_entries on rice.erp_entry(ref);
create table rice.erp_move (
 id bigint generated always as identity primary key, ref text not null references rice.erp_doc,
 sku text not null, site text not null, batch text not null,
 grams bigint not null check(grams<>0), value bigint not null,
 foreign key(sku,site,batch) references rice.erp_stock, check(grams::numeric*value>=0)
);
create index erp_moves on rice.erp_move(sku,site,batch);
create table rice.erp_audit (
 seq bigint generated always as identity primary key,
 request_id uuid not null unique, actor uuid not null, kind text not null,
 ref text not null, payload jsonb not null, created timestamptz not null default now()
);
create table rice.erp_hold (
 id uuid primary key, actor uuid not null, cart jsonb not null, created timestamptz not null default now()
);
do $$
declare t text;
begin
 foreach t in array array['erp_config','erp_member','erp_party','erp_activity','erp_item','erp_stock',
    'erp_doc','erp_entry','erp_move','erp_audit','erp_hold'] loop
   execute format('alter table rice.%I enable row level security',t);
   execute format('revoke all on rice.%I from public,anon,authenticated',t);
 end loop;
 foreach t in array array['erp_doc','erp_entry','erp_move','erp_audit','erp_activity'] loop
   execute format('create trigger erp_freeze before update or delete on rice.%I for each row execute function rice.reject_change(''Issued records are immutable'')',t);
 end loop;
end $$;

create function rice.erp_rights() returns text[] language plpgsql security definer set search_path='' as $$
declare rights text[];
begin
 if not exists(
    select 1 from auth.sessions s join auth.users u on u.id=s.user_id
    where s.user_id=auth.uid() and s.id=(auth.jwt()->>'session_id')::uuid
      and u.email_confirmed_at is not null and u.deleted_at is null
      and (u.banned_until is null or u.banned_until < now())
      and (s.not_after is null or s.not_after > now())
      and s.created_at > now()-interval '15 minutes'
      and (auth.jwt()->>'aal'='aal2' or not exists (
        select from auth.mfa_factors f where f.user_id=u.id and f.status='verified'))
 ) then raise insufficient_privilege; end if;
 if public.rice_is_admin() then
   return array['owner','sales','purchase','stock','finance','crm','price','discount','refund','print','export','cost','profit'];
 end if;
 select permissions into rights from rice.erp_member where uid=auth.uid() and active;
 if rights is null or 'owner'=any(rights) then raise insufficient_privilege; end if;
 return rights;
end $$;

create function rice.erp_balance(p uuid) returns bigint language sql stable set search_path='' as $$
 select coalesce(sum(case when e.debit in ('Receivable','Payable') then amount
                          when e.credit in ('Receivable','Payable') then -amount else 0 end),0)::bigint
 from rice.erp_entry e join rice.erp_doc d using(ref) where d.party=p
$$;

-- Quantities are integer grams and money is integer paisa. Outbound cost is
-- the weighted average within the selected lot. Final depletion consumes all rounding residue.
create function rice.erp_stock_change(product text, warehouse text, lot text, delta bigint, incoming bigint)
returns bigint language plpgsql set search_path='' as $$
declare s rice.erp_stock; cost bigint;
begin
 insert into rice.erp_stock(sku,site,batch) values(product,warehouse,lot) on conflict do nothing;
 select * into strict s from rice.erp_stock where sku=product and site=warehouse and batch=lot for update;
 if delta=0 or s.grams+delta<0 then raise exception 'Insufficient stock'; end if;
 cost:=case when delta>0 then incoming else round(-delta::numeric*s.value/s.grams)::bigint end;
 if cost is null or cost<0 then raise exception 'Invalid cost'; end if;
 update rice.erp_stock set grams=grams+delta,value=value+case when delta>0 then cost else -cost end
 where sku=product and site=warehouse and batch=lot;
 return cost;
end $$;

create function rice.erp_pair(doc text, dr text, cr text, amt bigint)
returns void language plpgsql set search_path='' as $$
begin
 if amt<0 or amt is null then raise exception 'Invalid posting'; end if;
 if amt>0 then insert into rice.erp_entry(ref,debit,credit,amount) values(doc,dr,cr,amt); end if;
end $$;
create function rice.erp_post(c jsonb, rights text[]) returns text
language plpgsql set search_path='' as $$
declare
 k text:=c->>'kind'; party_id uuid:=nullif(c->>'party','')::uuid;
 p rice.erp_party; settings rice.erp_config; orig rice.erp_doc; item rice.erp_item;
 src text:=nullif(c->>'source',''); no text; sku_code text;
 rows_in jsonb:=c->'lines'; line jsonb; prior jsonb; lines jsonb:='[]'; payment jsonb;
 warehouse text; lot text; unit text; factor bigint; weight bigint; qty numeric; rate bigint;
 total bigint:=0; subtotal bigint:=0; paid bigint:=0; previous bigint; tax bigint:=0;
 charges bigint:=coalesce((c->>'charges')::bigint,0); discount bigint:=coalesce((c->>'discount')::bigint,0);
 tax_rate bigint:=coalesce((c->>'taxBps')::bigint,0);
 reduction bigint; net bigint; cost bigint:=0; basis bigint; line_cost bigint; moved bigint;
 method text; amount bigint; already bigint; prior_cost bigint; memo text:=coalesce(c->>'memo','');
 stamp date:=(now() at time zone 'Asia/Karachi')::date;
 seller text; payments jsonb:='[]'; snapshot jsonb;
begin
 select * into strict settings from rice.erp_config;
 if not settings.posting then raise exception 'Posting disabled'; end if;
 if stamp<=settings.closed_through then raise exception 'Period closed'; end if;
 if k in ('Adjustment','Transfer','Loss','Expense') and party_id is not null then raise exception 'Unexpected party'; end if;
 if length(memo)>2000 or length(c->>'category')>100 or length(c->>'destination')>100 then raise exception 'Invalid description'; end if;
 if (k not in ('Sale','Purchase','Quote','Order') or (k='Purchase' and src is not null))
    and (charges<>0 or discount<>0 or tax_rate<>0) then raise exception 'Unexpected charges'; end if;
 if k not in ('Collection','Payment','Recovery','Refund','Expense','Purchase','Sale','Sale return','Purchase return')
    and coalesce(c->'payments','[]')<>'[]'::jsonb then raise exception 'Unexpected funds'; end if;
 if party_id is not null then select * into strict p from rice.erp_party where id=party_id; end if;
 if src is not null then
   select * into strict orig from rice.erp_doc where ref=src;
   if orig.party is distinct from party_id or exists(select from rice.erp_doc where source=src and kind in ('Cancel','Reverse'))
   then raise exception 'Invalid source'; end if;
   if not (case k
     when 'Sale' then orig.kind in ('Order','Quote')
     when 'Order' then orig.kind='Quote' and not exists(select from rice.erp_doc where source=src and kind='Sale')
     when 'Receipt' then orig.kind='PO'
     when 'Purchase' then orig.kind='Receipt'
     when 'Challan' then orig.kind='Sale'
     when 'Sale return' then orig.kind='Sale'
     when 'Purchase return' then orig.kind='Purchase'
     when 'Collection' then orig.kind='Sale'
     when 'Payment' then orig.kind='Purchase'
     when 'Cancel' then orig.kind in ('Order','PO','Quote') and not exists(select from rice.erp_doc where source=src)
     when 'Reverse' then orig.kind in ('Expense','Collection','Payment','Refund','Recovery')
     else false end) then raise exception 'Invalid source'; end if;
   if k='Sale' and orig.kind='Quote' and exists(select from rice.erp_doc where source=src and kind='Order')
   then raise exception 'Quote already converted'; end if;
 elsif k in ('Sale return','Purchase return','Challan','Receipt','Cancel','Reverse') then
   raise exception 'Source required';
 end if;
 if k in ('Purchase','PO','Receipt','Purchase return','Payment','Recovery') and p.kind is distinct from 'Supplier'
 or k in ('Collection','Refund') and p.kind is distinct from 'Customer'
 or k in ('Sale','Order','Quote','Sale return') and party_id is not null and p.kind<>'Customer'
 then raise exception 'Invalid party'; end if;
 previous:=rice.erp_balance(party_id);
 no:=coalesce(nullif(settings.business->>'prefix',''),'SRT')||'-'||lpad(extract(year from stamp)::text,4,'0')||'-'||nextval('rice.erp_numbers')::text;
 select name into seller from rice.erp_member where uid=auth.uid();
 if least(charges,discount,tax_rate)<0 or tax_rate>10000 then raise exception 'Invalid charges'; end if;
 if discount>0 and not 'discount'=any(rights) then raise insufficient_privilege; end if;
 if tax_rate>0 and tax_rate<>coalesce((settings.business->>'taxBps')::bigint,0) then raise exception 'Tax not configured'; end if;
 if k in ('Sale','Purchase','Quote','Order','PO','Receipt','Transfer','Loss','Adjustment','Sale return','Purchase return')
  and not (k='Purchase' and src is not null) then
   if jsonb_typeof(rows_in) is distinct from 'array' or jsonb_array_length(rows_in) not between 1 and 100
   then raise exception 'Lines required'; end if;
   if k='Purchase' and tax_rate<>0 then raise exception 'Supplier tax policy required'; end if;
   for line in select * from jsonb_array_elements(rows_in) loop
     sku_code:=line->>'sku';
     select * into strict item from rice.erp_item where sku=sku_code;
     if exists(select from jsonb_array_elements(lines) j where j->>'sku'=sku_code)
       then raise exception 'Duplicate product'; end if;
     warehouse:=coalesce(nullif(trim(line->>'site'),''),'Main');
     lot:=coalesce(nullif(trim(line->>'batch'),''),'General');
     if length(warehouse)>100 or length(lot)>100 then raise exception 'Invalid location'; end if;
     unit:=line->>'unit';
     factor:=case unit when 'g' then 1 when 'kg' then 1000 when 'ton' then 1000000
       when 'maund' then (settings.business->>'maund')::bigint
       when 'bag' then item.bag when 'sack' then item.bag end;
     qty:=(line->>'qty')::numeric;
     if (qty>0 and qty<=10000000 and factor>0 and trunc(qty*factor)=qty*factor and
        (unit not in ('bag','sack') or trunc(qty)=qty)) is not true then raise exception 'Invalid weight'; end if;
     weight:=(qty*factor)::bigint;
     rate:=(line->>'rate')::bigint;
     reduction:=coalesce((line->>'discount')::bigint,0);
     if reduction>0 and not 'discount'=any(rights) then raise insufficient_privilege; end if;
     if k in ('Sale','Order','Quote') and not 'price'=any(rights)
       and rate is distinct from round(coalesce((p.profile->>('price/'||sku_code))::numeric,
         case when p.profile->>'tier'='Wholesale' then item.wholesale else item.retail end)*factor/item.bag)::bigint
     then raise insufficient_privilege; end if;
     if k in ('Transfer','Loss') then rate:=0; reduction:=0; end if;
     if k in ('Sale return','Purchase return','Receipt') then
       select j into strict prior from jsonb_array_elements(orig.snapshot->'lines') j where j->>'sku'=sku_code;
       select coalesce(sum((j->>'grams')::bigint),0) into already from rice.erp_doc d,
          lateral jsonb_array_elements(d.snapshot->'lines') j
          where d.source=src and d.kind=k and j->>'sku'=sku_code;
       if already+weight>(prior->>'grams')::bigint or unit<>prior->>'unit'
         then raise exception 'Quantity exceeds source'; end if;
       rate:=(prior->>'rate')::bigint;
       reduction:=0;
       if k<>'Receipt' then
         warehouse:=prior->>'site'; lot:=prior->>'batch';
         if orig.snapshot->>'tax'<>'0' or orig.snapshot->>'charges'<>'0' or orig.snapshot->>'discount'<>'0'
           then raise exception 'Manual allocation required'; end if;
       end if;
     end if;
     if rate is null or rate<0 or reduction<0 then raise exception 'Invalid rate'; end if;
     net:=round(rate*qty)::bigint-reduction;
     if k in ('Sale return','Purchase return','Receipt') then
       net:=round((prior->>'net')::numeric*(already+weight)/(prior->>'grams')::numeric)-
            round((prior->>'net')::numeric*already/(prior->>'grams')::numeric);
       reduction:=round(rate*qty)::bigint-net;
     end if;
     if net<=0 and k not in ('Loss','Transfer') then raise exception 'Invalid line total'; end if;
     line_cost:=0; moved:=0;
     if k in ('Purchase','Receipt','Adjustment') then
       if charges>0 and jsonb_array_length(rows_in)>1 then raise exception 'Split freight by product'; end if;
       if discount>0 then raise exception 'Use line discount'; end if;
       line_cost:=rice.erp_stock_change(sku_code,warehouse,lot,weight,net+charges); moved:=weight;
     elsif k in ('Sale','Loss','Transfer','Purchase return') then
       line_cost:=rice.erp_stock_change(sku_code,warehouse,lot,-weight,null); moved:=-weight;
       if k='Transfer' then
         if nullif(trim(c->>'destination'),'') is null or trim(c->>'destination')=warehouse then raise exception 'Invalid destination'; end if;
         perform rice.erp_stock_change(sku_code,trim(c->>'destination'),lot,weight,line_cost);
       end if;
     elsif k='Sale return' then
       basis:=(prior->>'cost')::bigint;
       prior_cost:=round(basis::numeric*(already+weight)/(prior->>'grams')::numeric)-
                   round(basis::numeric*already/(prior->>'grams')::numeric);
       line_cost:=rice.erp_stock_change(sku_code,warehouse,lot,weight,prior_cost); moved:=weight;
     end if;
     subtotal:=subtotal+net; cost:=cost+line_cost;
     lines:=lines||jsonb_build_object('sku',sku_code,'name',item.name,'variety',item.profile->>'variety',
       'site',warehouse,'batch',lot,'unit',unit,'qty',qty::text,'grams',weight::text,'rate',rate::text,
       'discount',reduction::text,'net',net::text,'moved',moved::text,'cost',line_cost::text);
   end loop;
   if discount>=subtotal and k not in ('Loss','Transfer') then raise exception 'Excessive discount'; end if;
   tax:=round((subtotal-discount)::numeric*tax_rate/10000);
   total:=subtotal-discount+charges+tax;
   if k in ('Transfer','Loss') then total:=cost; end if;
 elsif k in ('Challan','Purchase','Cancel','Reverse') then
   total:=orig.total; cost:=orig.cost; lines:=orig.snapshot->'lines'; subtotal:=total;
   charges:=0; discount:=0;
 elsif k in ('Expense','Collection','Payment','Refund','Recovery','Opening') then
   total:=(c->>'amount')::bigint;
   if total is null or total<=0 then raise exception 'Positive amount required'; end if;
   subtotal:=total;
   if k='Opening' and (party_id is null or p.kind='Lead' or exists(select from rice.erp_doc where party=party_id))
    then raise exception 'Opening balance must come first'; end if;
   if (k='Refund' and total > -previous) or (k='Recovery' and total>previous)
    then raise exception 'Refund exceeds credit'; end if;
   if k in ('Collection','Payment') and src is not null then
     select coalesce(sum(d.total),0) into already from rice.erp_doc d
     where d.source=src and d.kind in ('Collection','Payment','Sale return','Purchase return')
       and not exists(select from rice.erp_doc x where x.source=d.ref and x.kind='Reverse');
     if total>orig.total-orig.paid-already then raise exception 'Allocation exceeds invoice'; end if;
   end if;
 else raise exception 'Unknown document'; end if;
 if k in ('Collection','Payment','Recovery','Refund','Expense','Purchase','Sale','Sale return','Purchase return') then
   if jsonb_array_length(coalesce(c->'payments','[]'))>4 then raise exception 'Too many splits'; end if;
   for payment in select * from jsonb_array_elements(coalesce(c->'payments','[]')) loop
     method:=payment->>'method'; amount:=(payment->>'amount')::bigint;
     if method is null or method not in ('Cash','Bank','Easypaisa','JazzCash') or amount is null or amount<=0
      then raise exception 'Invalid payment'; end if;
     paid:=paid+amount;
     payments:=payments||jsonb_build_object('method',method,'amount',amount::text);
   end loop;
   if paid>total or (k not in ('Purchase','Sale','Sale return','Purchase return') and paid<>total)
      or (party_id is null and k in ('Sale','Sale return') and paid<>total) then raise exception 'Invalid settlement'; end if;
   if k='Sale return' and party_id is not null and paid>greatest(0,total-previous)
      or k='Purchase return' and paid>greatest(0,total+previous)
   then raise exception 'Refund exceeds credit'; end if;
   if k='Sale' and nullif(p.profile->>'limit','') is not null and total>paid
      and previous+total-paid>(p.profile->>'limit')::bigint then raise exception 'Credit limit exceeded'; end if;
 end if;
 snapshot:=jsonb_build_object('business',settings.business,'party',jsonb_build_object('name',p.name,'phone',p.phone,'address',p.profile->>'address'),
    'seller',coalesce(seller,'Owner'),'previous',previous::text,'lines',lines,'payments',payments,'memo',memo,
    'subtotal',subtotal::text,'charges',charges::text,'discount',discount::text,'tax',tax::text,
    'destination',c->>'destination','category',c->>'category');
 insert into rice.erp_doc(ref,kind,party,source,actor,due,total,cost,paid,snapshot)
 values(no,k,party_id,src,auth.uid(),nullif(c->>'due','')::date,total,cost,paid,snapshot);
 if k not in ('Reverse','Challan','Cancel') and not(k='Purchase' and src is not null) then
   for line in select * from jsonb_array_elements(lines) where (value->>'moved')::bigint<>0 loop
     moved:=(line->>'moved')::bigint;
     insert into rice.erp_move(ref,sku,site,batch,grams,value)
       values(no,line->>'sku',line->>'site',line->>'batch',moved,sign(moved)*(line->>'cost')::bigint);
     if k='Transfer' then
       insert into rice.erp_move(ref,sku,site,batch,grams,value)
         values(no,line->>'sku',trim(c->>'destination'),line->>'batch',-moved,(line->>'cost')::bigint);
     end if;
   end loop;
 end if;
 if k='Sale' then
   perform rice.erp_pair(no,'Receivable','Sales',total-tax);
   perform rice.erp_pair(no,'Receivable','Tax payable',tax);
   perform rice.erp_pair(no,'Cost of goods sold','Inventory',cost);
 elsif k='Purchase' then perform rice.erp_pair(no,case when src is null then 'Inventory' else 'Goods received' end,'Payable',total);
 elsif k='Receipt' then perform rice.erp_pair(no,'Inventory','Goods received',total);
 elsif k='Sale return' then
   perform rice.erp_pair(no,'Sales returns','Receivable',total);
   perform rice.erp_pair(no,'Inventory','Cost of goods sold',cost);
 elsif k='Purchase return' then
   perform rice.erp_pair(no,'Payable','Inventory',least(total,cost));
   if total>cost then perform rice.erp_pair(no,'Payable','Purchase variance',total-cost);
   else perform rice.erp_pair(no,'Purchase variance','Inventory',cost-total); end if;
 elsif k='Loss' then perform rice.erp_pair(no,'Stock loss','Inventory',cost);
 elsif k='Adjustment' then perform rice.erp_pair(no,'Inventory','Inventory adjustment',cost);
 elsif k='Opening' then
   if p.kind='Customer' then perform rice.erp_pair(no,'Receivable','Opening equity',total);
   else perform rice.erp_pair(no,'Opening equity','Payable',total); end if;
 elsif k='Reverse' then
   insert into rice.erp_entry(ref,debit,credit,amount) select no,e.credit,e.debit,e.amount from rice.erp_entry e where e.ref=src;
 end if;
 for payment in select * from jsonb_array_elements(payments) loop
   method:=payment->>'method'; amount:=(payment->>'amount')::bigint;
   if k in ('Sale','Collection') then perform rice.erp_pair(no,method,'Receivable',amount);
   elsif k in ('Purchase','Payment') then perform rice.erp_pair(no,'Payable',method,amount);
   elsif k in ('Sale return','Refund') then perform rice.erp_pair(no,'Receivable',method,amount);
   elsif k in ('Purchase return','Recovery') then perform rice.erp_pair(no,method,'Payable',amount);
   else perform rice.erp_pair(no,'Expenses',method,amount); end if;
 end loop;
 return no;
end $$;
create function rice.erp_read(rights text[]) returns jsonb language plpgsql set search_path='' as $$
declare
 full_access boolean:='owner'=any(rights);
 books boolean:='finance'=any(rights);
 buy boolean:='purchase'=any(rights);
 sell boolean:='sales'=any(rights);
 costs boolean:='cost'=any(rights) or books or buy;
begin
 return jsonb_build_object(
 'uid',auth.uid(),'rights',rights,
 'config',(select to_jsonb(x) from rice.erp_config x),
 'members',case when full_access then (select coalesce(jsonb_agg(x),'[]') from rice.erp_member x) else '[]'::jsonb end,
 'parties',(select coalesce(jsonb_agg(x order by x.name),'[]') from rice.erp_party x where books or
     (x.kind='Supplier' and buy) or (x.kind<>'Supplier' and (sell or 'crm'=any(rights)))),
 'activities',(select coalesce(jsonb_agg(a order by created desc),'[]') from rice.erp_activity a
     where 'crm'=any(rights)),
 'items',(select coalesce(jsonb_agg(to_jsonb(i)||jsonb_build_object('retail',i.retail::text,'wholesale',i.wholesale::text) order by name),'[]')
   from rice.erp_item i),
 'stock',(select coalesce(jsonb_agg(to_jsonb(s)||jsonb_build_object('grams',s.grams::text,'value',case when costs then s.value::text end)),'[]') from rice.erp_stock s),
 'moves',(select coalesce(jsonb_agg(to_jsonb(m)||jsonb_build_object('grams',m.grams::text,'value',case when costs then m.value::text end) order by m.id desc),'[]') from rice.erp_move m where 'stock'=any(rights) or books),
 'docs',(select coalesce(jsonb_agg(jsonb_build_object(
    'ref',d.ref,'kind',d.kind,'source',d.source,'party',d.party,'issued',d.issued,'due',d.due,
    'paid',d.paid::text,'total',d.total::text,'cost',case when costs then d.cost::text end,
    'snapshot',case when costs then d.snapshot else jsonb_set(d.snapshot,'{lines}',
      (select coalesce(jsonb_agg(j-'cost'),'[]') from jsonb_array_elements(d.snapshot->'lines') j)) end
  ) order by d.issued desc,d.ref desc),'[]') from rice.erp_doc d where books or
    (sell and d.kind in ('Sale','Quote','Order','Challan','Sale return','Collection','Refund')) or
    (buy and d.kind in ('PO','Receipt','Purchase','Purchase return','Payment','Recovery')) or
    ('stock'=any(rights) and costs and d.kind in ('Loss','Transfer','Adjustment'))),
 'entries',(select coalesce(jsonb_agg(to_jsonb(e)||jsonb_build_object('amount',e.amount::text) order by e.id),'[]') from rice.erp_entry e where books),
 'holds',(select coalesce(jsonb_agg(h order by created desc),'[]') from rice.erp_hold h where sell and actor=auth.uid()),
 'audit',(select coalesce(jsonb_agg(x),'[]') from (select seq,kind,ref,actor,created from rice.erp_audit where full_access order by seq desc limit 250) x)
 );
end $$;

create function rice.office(command jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 rights text[]; k text:=command->>'kind'; required text; req uuid;
 answer text; who uuid; prev rice.erp_audit; details jsonb; number text; person text;
 prices jsonb; existing_prices jsonb;
begin
 if command='{"kind":"Access"}'::jsonb then
   perform rice.erp_rights();
   return jsonb_build_object('authorized',true);
 end if;
 if command is not null then
   -- Serialize posting, stock and the credit-limit check for this single business.
   perform 1 from rice.erp_config for update;
 end if;
 rights:=rice.erp_rights();
 if command is null then return rice.erp_read(rights); end if;
 if length(command::text)>131072 then raise exception 'Request too large'; end if;
 req:=(command->>'request')::uuid;
 if req is null then raise exception 'Missing request ID'; end if;
 select * into prev from rice.erp_audit where request_id=req;
 if found then
   if prev.actor<>auth.uid() or prev.payload<>command then raise exception 'Duplicate request'; end if;
   return jsonb_build_object('ref',prev.ref);
 end if;
 required:=case
   when k in ('Customer','Lead','Activity','Convert','Stage') then 'crm'
   when k in ('Supplier','PO','Purchase','Receipt') then 'purchase'
   when k in ('Item','Transfer','Loss','Adjustment') then 'stock'
   when k in ('Hold','Discard','Quote','Order','Sale','Challan') then 'sales'
   when k in ('Payment','Collection','Opening','Expense') then 'finance'
   when k in ('Sale return','Purchase return','Cancel','Refund','Recovery','Reverse') then 'refund'
   else 'owner' end;
 if not required=any(rights) then raise insufficient_privilege; end if;
 if k in ('Sale return','Purchase return','Cancel','Refund','Recovery','Reverse') and not 'finance'=any(rights)
 then raise insufficient_privilege; end if;
 details:=coalesce(command->'profile','{}'::jsonb);
 if jsonb_typeof(details)<>'object' or exists(
   select from jsonb_each(details) where jsonb_typeof(value)<>'string' or length(value#>>'{}')>2000
 ) then raise exception 'Invalid profile'; end if;
 person:=trim(command->>'name');
 if k in ('Supplier','Customer','Lead') then
   number:=regexp_replace(coalesce(command->>'phone',''),'[ ()-]','','g');
   if number ~ '^03[0-9]{9}$' then number:='+92'||substr(number,2); end if;
   if number<>'' and number !~ '^[+]?[0-9]{7,15}$' then raise exception 'Invalid phone'; end if;
   if nullif(details->>'limit','')::bigint<0 then raise exception 'Invalid credit limit'; end if;
   if nullif(details->>'expected','')::bigint<0 or details->>'tier' not in ('Retail','Wholesale')
      then raise exception 'Invalid contact'; end if;
   perform nullif(details->>'follow','')::date;
   select coalesce(jsonb_object_agg(key,value),'{}') into prices
     from jsonb_each(details) where key like 'price/%';
   if prices<>'{}' and (k<>'Customer' or exists(
     select from jsonb_each_text(prices) x where not exists(
       select from rice.erp_item i where i.sku=substr(x.key,7))
       or x.value !~ '^[1-9][0-9]{0,14}$'
   )) then raise exception 'Invalid customer price'; end if;
   if not 'price'=any(rights) then
     if prices<>'{}' then raise insufficient_privilege; end if;
     if command ? 'revision' then
       select coalesce(jsonb_object_agg(key,value),'{}') into existing_prices
         from rice.erp_party p,lateral jsonb_each(p.profile) where p.id=(command->>'party')::uuid and key like 'price/%';
       details:=details||existing_prices;
     end if;
   end if;
   if command ? 'revision' then
     who:=(command->>'party')::uuid;
     update rice.erp_party set name=person,phone=number,profile=details,revision=revision+1
       where id=who and kind=k and revision=(command->>'revision')::integer and
         (k<>'Lead' or profile->>'stage' is not distinct from details->>'stage');
     if not found then raise exception 'Contact changed'; end if;
     answer:=who::text;
   else
     insert into rice.erp_party(id,kind,name,phone,profile) values(req,k,person,number,details);
     answer:=req::text;
   end if;
 elsif k in ('Stage','Convert','Activity') then
   who:=(command->>'party')::uuid;
   if k='Stage' and command->>'stage' in ('New','Contacted','Qualified','Quotation Sent','Negotiation','Won','Lost') then
     update rice.erp_party set profile=profile||jsonb_build_object('stage',command->>'stage') where id=who and kind='Lead';
   elsif k='Convert' then
     update rice.erp_party set kind='Customer',profile=profile||'{"stage":"Won"}' where id=who and kind='Lead';
   elsif k='Activity' and length(trim(command->>'memo')) between 1 and 2000 then
     perform nullif(command->>'due','')::date;
     update rice.erp_party set profile=profile||jsonb_build_object('follow',coalesce(command->>'due','')) where id=who and kind<>'Supplier';
   else raise exception 'Invalid activity'; end if;
   if not found then raise exception 'Missing contact'; end if;
   update rice.erp_party set revision=revision+1 where id=who;
   insert into rice.erp_activity(party,actor,note) values(who,auth.uid(),coalesce(nullif(command->>'memo',''),command->>'stage','Converted to customer'));
   answer:=who::text;
 elsif k='Item' then
   answer:=trim(command->>'sku');
   if command ? 'revision' then
     if not 'price'=any(rights) then raise insufficient_privilege; end if;
     update rice.erp_item set name=person,barcode=nullif(trim(command->>'barcode'),''),
       retail=(command->>'retail')::bigint,wholesale=(command->>'wholesale')::bigint,
       minimum=(command->>'minimum')::bigint,profile=details,revision=revision+1
       where sku=answer and revision=(command->>'revision')::integer and bag=(command->>'bag')::bigint
         and (not listed or 'owner'=any(rights));
     if not found then raise exception 'Product changed'; end if;
   else
     insert into rice.erp_item(sku,name,barcode,bag,retail,wholesale,minimum,profile)
       values(answer,person,nullif(trim(command->>'barcode'),''),(command->>'bag')::bigint,
        (command->>'retail')::bigint,(command->>'wholesale')::bigint,(command->>'minimum')::bigint,details);
   end if;
 elsif k='Listing' then
   answer:=command->>'sku';
   if (command->>'listed')::boolean and exists(select from rice.offer where sku=answer)
     then raise exception 'Existing website SKU'; end if;
   update rice.erp_item set listed=(command->>'listed')::boolean,revision=revision+1
     where sku=answer and revision=(command->>'revision')::integer;
   if not found then raise exception 'Product changed'; end if;
 elsif k='Hold' then
   if (jsonb_array_length(command#>'{cart,lines}') between 1 and 100 and
       jsonb_array_length(command#>'{cart,payments}') between 1 and 4) is not true or
       exists(select from jsonb_array_elements(command#>'{cart,lines}') j
         where not exists(select from rice.erp_item i where i.sku=j->>'sku')
         or (j->>'qty' ~ '^[0-9]+([.][0-9]{1,6})?$' and (j->>'qty')::numeric>0) is not true)
       then raise exception 'Invalid cart'; end if;
   insert into rice.erp_hold(id,actor,cart) values(req,auth.uid(),command->'cart'); answer:=req::text;
 elsif k='Discard' then
   delete from rice.erp_hold where id=(command->>'hold')::uuid and actor=auth.uid();
   if not found then raise exception 'Missing sale'; end if;
   answer:=command->>'hold';
 elsif k='Member' then
   who:=(command->>'uid')::uuid;
   if exists(select from rice.admin_user where user_id=who) or not
      (array(select jsonb_array_elements_text(command->'rights')) <@ array['sales','purchase','stock','finance','crm','price','discount','refund','print','export','cost','profit'])
   then raise exception 'Invalid assignment'; end if;
   insert into rice.erp_member values(who,person,array(select jsonb_array_elements_text(command->'rights')),(command->>'active')::boolean)
    on conflict (uid) do update set name=excluded.name, permissions=excluded.permissions,active=excluded.active;
   answer:=who::text;
 elsif k='ShopSettings' then
   if details-array['headline','accent','intro','about','policies']<>'{}'::jsonb
      or length(details->>'headline')>24 or length(details->>'accent')>26
      or length(details->>'intro')>125 or length(details->>'about')>650
      or length(details->>'policies')>650
      or (coalesce(trim(details->>'headline'),'')='')<>(coalesce(trim(details->>'accent'),'')='')
   then raise exception 'Invalid shop copy'; end if;
   update rice.erp_config set shop=details,shop_revision=shop_revision+1
     where shop_revision=(command->>'revision')::integer;
   if not found then raise exception 'Shop settings changed'; end if;
   answer:='Shop';
 elsif k='Procedures' then
   if details-array['sales','purchasing','stock','finance','crm']<>'{}'::jsonb
     then raise exception 'Unknown procedure'; end if;
   update rice.erp_config set procedures=details,sop_revision=sop_revision+1
     where sop_revision=(command->>'revision')::integer;
   if not found then raise exception 'Procedures changed'; end if;
   answer:='SOP';
 elsif k='Settings' then
   if (length(trim(details->>'name')) between 1 and 120 and details->>'prefix' ~ '^[A-Z0-9-]{1,12}$'
       and (details->>'maund')::integer between 1 and 1000000 and (details->>'taxBps')::integer between 0 and 10000) is not true
   then raise exception 'Invalid settings'; end if;
   update rice.erp_config set business=details; answer:='Business';
 elsif k='Close' then
   update rice.erp_config set closed_through=(command->>'date')::date
     where coalesce(closed_through,'-infinity')<(command->>'date')::date
     and (command->>'date')::date<=(now() at time zone 'Asia/Karachi')::date;
   if not found then raise exception 'Invalid close'; end if;
   answer:=command->>'date';
 else
   if k='Sale' and nullif(command->>'hold','') is not null then
     delete from rice.erp_hold where id=(command->>'hold')::uuid and actor=auth.uid();
     if not found then raise exception 'Missing held sale'; end if;
   end if;
   answer:=rice.erp_post(command,rights);
 end if;
 insert into rice.erp_audit(request_id,actor,kind,ref,payload) values(req,auth.uid(),k,answer,command);
 return jsonb_build_object('ref',answer);
end $$;

create function public.rice_office(command jsonb default null) returns jsonb
 language sql security invoker set search_path='' as $$ select rice.office(command) $$;
revoke all on function rice.erp_balance(uuid),rice.erp_read(text[]),rice.erp_rights(),
 rice.erp_stock_change(text,text,text,bigint,bigint),rice.erp_pair(text,text,text,bigint),
 rice.erp_post(jsonb,text[]),rice.office(jsonb),public.rice_office(jsonb) from public,anon,authenticated;
grant execute on function rice.office(jsonb),public.rice_office(jsonb) to authenticated;

-- Existing offers always win SKU conflicts. A listed ERP product derives
-- availability from a full bag in one lot. No shadow stock or duplicate sale.
create or replace view rice.published_packs with (security_barrier=true) as
 select sku,name,pack,price,available,dish,description,position from rice.collection
 union all
 select i.sku,i.name,trim_scale(i.bag::numeric/1000)::text||' kg',i.retail/100,
   exists(select from rice.erp_stock s where s.sku=i.sku and s.grams>=i.bag),
   null::text,null::text,null::bigint
 from rice.erp_item i
 where i.listed and not exists(select from rice.offer o where o.sku=i.sku);
-- Only the owner-published copy is exposed. Never expose the config row,
-- internal procedures, the office RPC or customer records to visitors.
create view rice.shop_copy with (security_barrier=true) as
 select shop->>'headline' as headline,shop->>'accent' as accent,
        shop->>'intro' as intro,shop->>'about' as about,shop->>'policies' as policies
 from rice.erp_config;
revoke all on rice.shop_copy from public,anon,authenticated;
grant select on rice.shop_copy to anon,authenticated;
create function public.rice_shop_copy() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_strip_nulls(to_jsonb(s)) from rice.shop_copy s
$$;
revoke all on function public.rice_shop_copy() from public,anon,authenticated;
grant execute on function public.rice_shop_copy() to anon,authenticated;
notify pgrst,'reload schema';
commit;

