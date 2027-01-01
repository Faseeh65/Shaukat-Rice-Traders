-- Read-only historical data from the retired SQLite training workspace.
-- Not a source of customers, stock levels, financial entries or login credentials.
-- Keep this schema outside the Data API. No application role has access.
create schema rice_archive;
revoke all on schema rice_archive from public, anon, authenticated, service_role;

create table rice_archive.training_records (
  source_table text not null check (source_table in (
    'pool','offer','delivery','orders','allocation','event','journal',
    'enquiry','lead','movement','settlement','product_pack','presentation',
    'storefront','pool_alert','inquiry_detail','sample_install'
  )),
  source_key text not null check (length(source_key) > 0),
  details jsonb not null check (jsonb_typeof(details) = 'object'),
  archived_at timestamptz not null default now(),
  primary key (source_table, source_key)
);

create table rice_archive.training_photos (
  source_table text not null default 'presentation' check (source_table = 'presentation'),
  source_key text primary key,
  photo bytea not null check (octet_length(photo) > 0),
  foreign key (source_table, source_key)
    references rice_archive.training_records (source_table, source_key)
);

alter table rice_archive.training_records enable row level security;
alter table rice_archive.training_photos enable row level security;
revoke all on all tables in schema rice_archive from public, anon, authenticated, service_role;
