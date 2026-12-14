-- UNITEE internal order management: additive schema; existing SPK archives remain untouched.
create table if not exists public.internal_orders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  order_no text not null,
  customer_name text not null check (char_length(btrim(customer_name)) between 1 and 200),
  customer_phone text not null default '' check (char_length(customer_phone) <= 80),
  customer_type text not null default 'individual' check (customer_type in ('individual','community','company','institution','other')),
  order_date date not null default current_date,
  deadline date,
  status text not null default 'order_received' check (status in ('order_received','design_in_progress','waiting_customer_approval','design_approved','spk_prepared','waiting_payment','layout_in_progress','layout_qc','ready_for_printing','on_hold','cancelled','completed')),
  notes text not null default '' check (char_length(notes) <= 5000),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (workspace_id, order_no),
  unique (id, workspace_id)
);
create index if not exists internal_orders_workspace_created_idx on public.internal_orders(workspace_id, created_at desc) where deleted_at is null;
create index if not exists internal_orders_workspace_status_idx on public.internal_orders(workspace_id, status) where deleted_at is null;

create table if not exists public.internal_order_designs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  order_id uuid not null,
  spk_no text not null,
  design_name text not null check (char_length(btrim(design_name)) between 1 and 200),
  product_type text not null default 'Jersey',
  material text not null default '',
  collar_model text not null default '',
  base_color text not null default '',
  sleeve_type text not null default 'short' check (sleeve_type in ('short','long','mixed','custom')),
  customization jsonb not null default '{}'::jsonb check (jsonb_typeof(customization) = 'object'),
  quantity integer not null default 0 check (quantity >= 0),
  design_status text not null default 'design_in_progress' check (design_status in ('design_in_progress','waiting_customer_approval','revision','approved')),
  customer_approval_status text not null default 'pending' check (customer_approval_status in ('pending','approved','revision_requested')),
  customer_approved_at timestamptz,
  design_storage_path text,
  design_file_name text,
  notes text not null default '' check (char_length(notes) <= 5000),
  version integer not null default 1 check (version > 0),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint internal_order_designs_order_fk foreign key (order_id, workspace_id)
    references public.internal_orders(id, workspace_id) on delete cascade,
  unique (workspace_id, spk_no),
  unique (id, workspace_id)
);
create index if not exists internal_order_designs_order_idx on public.internal_order_designs(workspace_id, order_id) where deleted_at is null;

create table if not exists public.internal_order_variants (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  design_id uuid not null,
  size_label text not null,
  color text not null default '',
  sleeve_type text not null default 'short' check (sleeve_type in ('short','long')),
  quantity integer not null default 0 check (quantity >= 0),
  created_at timestamptz not null default now(),
  constraint internal_order_variants_design_fk foreign key (design_id, workspace_id)
    references public.internal_order_designs(id, workspace_id) on delete cascade
);
create index if not exists internal_order_variants_design_idx on public.internal_order_variants(workspace_id, design_id);

create table if not exists public.internal_order_approvals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  design_id uuid not null,
  approval_type text not null check (approval_type in ('customer_design','layout_qc')),
  decision text not null check (decision in ('approved','revision_requested','rejected')),
  approver_name text not null default '',
  notes text not null default '' check (char_length(notes) <= 5000),
  file_version integer,
  approved_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id),
  constraint internal_order_approvals_design_fk foreign key (design_id, workspace_id)
    references public.internal_order_designs(id, workspace_id) on delete cascade
);
create index if not exists internal_order_approvals_design_idx on public.internal_order_approvals(workspace_id, design_id, approved_at desc);

create table if not exists public.internal_order_invoices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  order_id uuid not null,
  invoice_no text not null,
  invoice_date date not null default current_date,
  subtotal bigint not null default 0 check (subtotal >= 0),
  discount bigint not null default 0 check (discount >= 0),
  grand_total bigint not null default 0 check (grand_total = greatest(subtotal - discount, 0)),
  dp_required bigint not null default 0 check (dp_required >= 0 and dp_required <= grand_total),
  notes text not null default '' check (char_length(notes) <= 5000),
  version integer not null default 1 check (version > 0),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint internal_order_invoices_order_fk foreign key (order_id, workspace_id)
    references public.internal_orders(id, workspace_id) on delete cascade,
  unique (workspace_id, invoice_no),
  unique (workspace_id, order_id),
  unique (id, workspace_id)
);

create table if not exists public.internal_order_payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  invoice_id uuid not null,
  amount bigint not null check (amount > 0),
  payment_date date not null default current_date,
  payment_method text not null default 'transfer' check (payment_method in ('transfer','cash','qris','other')),
  reference_number text not null default '',
  proof_storage_path text,
  notes text not null default '' check (char_length(notes) <= 2000),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  constraint internal_order_payments_invoice_fk foreign key (invoice_id, workspace_id)
    references public.internal_order_invoices(id, workspace_id) on delete cascade
);
create index if not exists internal_order_payments_invoice_idx on public.internal_order_payments(workspace_id, invoice_id, payment_date);

create table if not exists public.internal_production_layouts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  design_id uuid not null,
  version integer not null check (version > 0),
  file_name text not null default '',
  storage_path text,
  status text not null default 'draft' check (status in ('draft','submitted_for_qc','revision','approved','rejected')),
  qc_notes text not null default '' check (char_length(qc_notes) <= 5000),
  checked_by text not null default '',
  approved_by text not null default '',
  submitted_at timestamptz,
  approved_at timestamptz,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  constraint internal_production_layouts_design_fk foreign key (design_id, workspace_id)
    references public.internal_order_designs(id, workspace_id) on delete cascade,
  unique (workspace_id, design_id, version)
);
create index if not exists internal_production_layouts_design_idx on public.internal_production_layouts(workspace_id, design_id, version desc);

create table if not exists public.internal_order_history (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  order_id uuid not null,
  design_id uuid,
  stage text not null,
  old_status text,
  new_status text,
  notes text not null default '' check (char_length(notes) <= 5000),
  changed_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  constraint internal_order_history_order_fk foreign key (order_id, workspace_id)
    references public.internal_orders(id, workspace_id) on delete cascade,
  constraint internal_order_history_design_fk foreign key (design_id, workspace_id)
    references public.internal_order_designs(id, workspace_id) on delete cascade
);
create index if not exists internal_order_history_order_idx on public.internal_order_history(workspace_id, order_id, created_at desc);

create table if not exists public.internal_document_counters (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  doc_type text not null check (doc_type in ('ORDER','SPK','INV')),
  counter_month date not null,
  last_seq integer not null default 0 check (last_seq >= 0),
  primary key (workspace_id, doc_type, counter_month)
);
revoke all on public.internal_document_counters from public, anon, authenticated;

create or replace function public.next_internal_document_number(p_workspace_id uuid, p_doc_type text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', current_date)::date;
  v_seq integer;
  v_prefix text;
begin
  if (select auth.uid()) is null or not private.is_workspace_member(p_workspace_id) then
    raise exception 'Workspace access denied' using errcode = '42501';
  end if;
  if p_doc_type not in ('ORDER','SPK','INV') then
    raise exception 'Invalid document type' using errcode = '22023';
  end if;
  v_prefix := case p_doc_type when 'ORDER' then 'UT' when 'SPK' then 'SPK' else 'INV' end;
  insert into public.internal_document_counters(workspace_id, doc_type, counter_month, last_seq)
  values (p_workspace_id, p_doc_type, v_month, 1)
  on conflict (workspace_id, doc_type, counter_month)
  do update set last_seq = public.internal_document_counters.last_seq + 1
  returning last_seq into v_seq;
  return v_prefix || '-' || to_char(v_month, 'YYMM') || '-' || lpad(v_seq::text, 4, '0');
end;
$$;
revoke all on function public.next_internal_document_number(uuid,text) from public, anon;
grant execute on function public.next_internal_document_number(uuid,text) to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'internal_orders','internal_order_designs','internal_order_variants',
    'internal_order_approvals','internal_order_invoices','internal_order_payments',
    'internal_production_layouts','internal_order_history'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon', t);
    execute format('grant select, insert, update on table public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_workspace_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (private.is_workspace_member(workspace_id))', t || '_workspace_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_workspace_insert', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (private.is_workspace_member(workspace_id) and created_by = (select auth.uid()))', t || '_workspace_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_workspace_update', t);
    execute format('create policy %I on public.%I for update to authenticated using (private.is_workspace_member(workspace_id)) with check (private.is_workspace_member(workspace_id))', t || '_workspace_update', t);
  end loop;
end $$;

drop policy if exists internal_order_history_no_update on public.internal_order_history;
create policy internal_order_history_no_update on public.internal_order_history
  for update to authenticated using (false) with check (false);
drop policy if exists internal_order_history_no_delete on public.internal_order_history;
create policy internal_order_history_no_delete on public.internal_order_history
  for delete to authenticated using (false);

grant usage on schema public to authenticated;
