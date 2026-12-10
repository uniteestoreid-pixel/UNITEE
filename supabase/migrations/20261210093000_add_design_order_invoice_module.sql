-- Dedicated invoice archive for design-order billing, separate from SPK and delivery records.
create table if not exists public.design_invoice_records (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  invoice_no text not null check (char_length(btrim(invoice_no)) between 1 and 64),
  version integer not null default 1 check (version > 0),
  invoice_date date not null default current_date,
  payment_method text not null default '' check (char_length(payment_method) <= 80),
  sales_person text not null default '' check (char_length(sales_person) <= 160),
  customer_name text not null check (char_length(btrim(customer_name)) between 1 and 200),
  customer_phone text not null default '' check (char_length(customer_phone) <= 80),
  items jsonb not null default '[]'::jsonb
    check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 30),
  subtotal bigint not null default 0 check (subtotal >= 0),
  discount bigint not null default 0 check (discount >= 0),
  grand_total bigint not null default 0 check (grand_total = greatest(subtotal - discount, 0)),
  down_payment bigint not null default 0 check (down_payment >= 0 and down_payment <= grand_total),
  notes text not null default '' check (char_length(notes) <= 5000),
  bank_account text not null default '' check (char_length(bank_account) <= 300),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (workspace_id, invoice_no)
);

create index if not exists design_invoice_records_workspace_updated_idx
  on public.design_invoice_records(workspace_id, updated_at desc)
  where deleted_at is null;

alter table public.design_invoice_records enable row level security;

drop policy if exists "workspace members can read design invoices" on public.design_invoice_records;
create policy "workspace members can read design invoices"
  on public.design_invoice_records
  for select to authenticated
  using (private.is_workspace_member(workspace_id));

drop policy if exists "workspace members can create design invoices" on public.design_invoice_records;
create policy "workspace members can create design invoices"
  on public.design_invoice_records
  for insert to authenticated
  with check (
    private.is_workspace_member(workspace_id)
    and created_by = (select auth.uid())
  );

drop policy if exists "workspace members can update design invoices" on public.design_invoice_records;
create policy "workspace members can update design invoices"
  on public.design_invoice_records
  for update to authenticated
  using (private.is_workspace_member(workspace_id))
  with check (private.is_workspace_member(workspace_id));

revoke all on table public.design_invoice_records from public, anon;
grant select, insert, update on table public.design_invoice_records to authenticated;