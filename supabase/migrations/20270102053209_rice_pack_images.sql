-- Independent of guest checkout. Keep a single image per existing, case-sensitive SKU.
begin;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rice-pack-images', 'rice-pack-images', false, 2097152, array['image/webp']);

create function rice.can_manage_pack_image(object_name text) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare item text := split_part(object_name, '.', 1);
begin
  if object_name !~ '^[A-Za-z0-9_-]{1,48}[.]webp$' or auth.uid() is null then return false; end if;
  return 'owner'=any(rice.erp_rights()) and (
    exists(select 1 from rice.offer where sku=item and archived=0)
    or exists(select 1 from rice.erp_item where sku=item)
  );
exception when insufficient_privilege then return false;
end $$;
revoke all on function rice.can_manage_pack_image(text) from public,anon,authenticated;
grant execute on function rice.can_manage_pack_image(text) to authenticated;

create policy rice_photo_owner on storage.objects for all to authenticated
using (bucket_id='rice-pack-images' and rice.can_manage_pack_image(name))
with check (bucket_id='rice-pack-images' and rice.can_manage_pack_image(name));

create policy rice_photo_visible on storage.objects for select to anon,authenticated
using (bucket_id='rice-pack-images' and name in
  (select p.sku||'.webp' from public.rice_catalogue() p));

-- Invoker rights keep draft photos out of the store, including after unpublishing.
create function public.rice_pack_images() returns table(sku text, revision text)
language sql stable security invoker set search_path='' as $$
  select split_part(o.name,'.',1), o.id::text || '-' || (extract(epoch from o.updated_at)*1000000)::bigint::text
  from storage.objects o
  where o.bucket_id='rice-pack-images' and o.name ~ '^[A-Za-z0-9_-]{1,48}[.]webp$'
$$;
revoke all on function public.rice_pack_images() from public,anon,authenticated;
grant execute on function public.rice_pack_images() to anon,authenticated;
notify pgrst,'reload schema';
commit;
