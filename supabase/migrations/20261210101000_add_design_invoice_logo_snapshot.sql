alter table public.design_invoice_records
  add column if not exists selected_logo_id text,
  add column if not exists selected_logo_label text not null default '',
  add column if not exists selected_logo_storage_path text;