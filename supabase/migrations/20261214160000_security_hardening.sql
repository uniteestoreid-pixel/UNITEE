-- UNITEE server-side security hardening
-- Keep public RPC signatures stable while moving privileged implementation into private schema.

begin;

create schema if not exists private;

-- Safe-by-default for objects created by future migrations owned by postgres.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke execute on functions from public, anon, authenticated;
alter default privileges for role postgres in schema private
  revoke execute on functions from public, anon, authenticated;

-- Anonymous users must not have direct table or function privileges in public.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from public, anon;

-- TRUNCATE bypasses row-level security; no API role needs it.
revoke truncate on all tables in schema public from anon, authenticated;

-- Keep internal workspace helpers usable by authenticated policies/RPCs, not anonymous users.
revoke usage on schema private from anon;
grant usage on schema private to authenticated;
revoke execute on all functions in schema private from public, anon;

-- Move privileged RPC implementations out of the exposed public schema.
alter function public.create_workspace(text) set schema private;
alter function public.add_workspace_member(uuid, uuid, text) set schema private;
alter function public.remove_workspace_member(uuid, uuid) set schema private;
alter function public.delete_spk(text) set schema private;
alter function public.export_workspace_spk_counters(uuid) set schema private;
alter function public.next_spk_number(uuid) set schema private;
alter function public.save_spk(jsonb) set schema private;
alter function public.save_spk_guarded(jsonb) set schema private;
alter function public.next_design_invoice_number(uuid) set schema private;
alter function private.next_design_invoice_number(uuid) security definer;

-- Public endpoints are SECURITY INVOKER wrappers. The privileged implementation
-- remains in the non-exposed private schema and performs auth.uid()/membership checks.
create or replace function public.create_workspace(p_name text)
returns public.workspaces
language sql
security invoker
set search_path = ''
as $$ select private.create_workspace(p_name); $$;

create or replace function public.add_workspace_member(p_workspace_id uuid, p_user_id uuid, p_role text default 'member')
returns void
language sql
security invoker
set search_path = ''
as $$ select private.add_workspace_member(p_workspace_id, p_user_id, p_role); $$;

create or replace function public.remove_workspace_member(p_workspace_id uuid, p_user_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.remove_workspace_member(p_workspace_id, p_user_id); $$;

create or replace function public.delete_spk(p_id text)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.delete_spk(p_id); $$;

create or replace function public.export_workspace_spk_counters(p_workspace_id uuid)
returns setof public.spk_number_counters
language sql
security invoker
set search_path = ''
as $$ select * from private.export_workspace_spk_counters(p_workspace_id); $$;

create or replace function public.next_spk_number(p_workspace_id uuid)
returns text
language sql
security invoker
set search_path = ''
as $$ select private.next_spk_number(p_workspace_id); $$;

create or replace function public.save_spk(p_payload jsonb)
returns public.spk_records
language sql
security invoker
set search_path = ''
as $$ select private.save_spk(p_payload); $$;

create or replace function public.save_spk_guarded(p_payload jsonb)
returns public.spk_records
language sql
security invoker
set search_path = ''
as $$ select private.save_spk_guarded(p_payload); $$;

create or replace function public.next_design_invoice_number(p_workspace_id uuid)
returns text
language sql
security invoker
set search_path = ''
as $$ select private.next_design_invoice_number(p_workspace_id); $$;

-- Preserve the existing Kanban API, but remove SECURITY DEFINER from the exposed wrappers.
alter function public.kanban_advance_order(uuid, text, boolean) security invoker;
alter function public.kanban_assign_pic(uuid, text) security invoker;
alter function public.kanban_set_hold(uuid, boolean, text) security invoker;

-- Protect the invoice counter: only the private, membership-checked RPC can mutate it.
drop policy if exists "workspace members can create design invoice counters" on public.design_invoice_number_counters;
drop policy if exists "workspace members can update design invoice counters" on public.design_invoice_number_counters;
revoke insert, update, delete, truncate on public.design_invoice_number_counters from anon, authenticated;
grant select on public.design_invoice_number_counters to authenticated;

-- Do not permit clients to forge activity history. Privileged server functions/triggers write logs.
drop policy if exists "workspace members can create workflow activity logs" on public.workflow_activity_logs;
revoke insert, update, delete, truncate on public.workflow_activity_logs from anon, authenticated;
grant select on public.workflow_activity_logs to authenticated;

-- Orders can only be created through the atomic server-side RPC below.
drop policy if exists "workspace members can create orders" on public.orders;
drop policy if exists "workspace members can update orders" on public.orders;
revoke insert, update, delete, truncate on public.orders from anon, authenticated;
grant select on public.orders to authenticated;

-- Order/SPK links are read-only to clients; the server validates both workspace IDs.
drop policy if exists "workspace members can manage order SPK links" on public.order_spks;
drop policy if exists "workspace members can read order SPK links" on public.order_spks;
create policy "workspace members can read order SPK links"
  on public.order_spks for select to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_spks.order_id
        and private.is_workspace_member(o.workspace_id)
    )
  );
revoke insert, update, delete, truncate on public.order_spks from anon, authenticated;
grant select on public.order_spks to authenticated;

-- Workflow state is read-only through the Data API. All changes go through guarded RPCs.
drop policy if exists "workspace members can manage order workflows" on public.order_workflows;
drop policy if exists "workspace members can read order workflows" on public.order_workflows;
create policy "workspace members can read order workflows"
  on public.order_workflows for select to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_workflows.order_id
        and private.is_workspace_member(o.workspace_id)
    )
  );
revoke insert, update, delete, truncate on public.order_workflows from anon, authenticated;
grant select on public.order_workflows to authenticated;

drop policy if exists "workspace members can manage order stage records" on public.order_stage_records;
drop policy if exists "workspace members can read order stage records" on public.order_stage_records;
create policy "workspace members can read order stage records"
  on public.order_stage_records for select to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_stage_records.order_id
        and private.is_workspace_member(o.workspace_id)
    )
  );
revoke insert, update, delete, truncate on public.order_stage_records from anon, authenticated;
grant select on public.order_stage_records to authenticated;

-- Comments are tied to the active stage when inserted. Historic comments remain readable
-- but are not treated as approval evidence because their stage cannot be proven.
alter table public.kanban_card_comments
  add column if not exists stage_no smallint;

create index if not exists kanban_card_comments_order_stage_created_idx
  on public.kanban_card_comments(order_id, stage_no, created_at desc);

create or replace function private.stamp_kanban_comment_stage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace uuid;
  v_stage smallint;
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Silakan login terlebih dahulu.' using errcode = '42501';
  end if;

  select o.workspace_id, w.current_stage_no
    into v_workspace, v_stage
  from public.orders o
  join public.order_workflows w on w.order_id = o.id
  where o.id = new.order_id and o.deleted_at is null
  for share of o, w;

  if not found or v_workspace <> new.workspace_id then
    raise exception 'Order tidak ditemukan pada workspace ini.' using errcode = '42501';
  end if;
  if not private.is_workspace_member(v_workspace) then
    raise exception 'Akses workspace ditolak.' using errcode = '42501';
  end if;
  if new.author_id <> v_uid then
    raise exception 'Identitas penulis komentar tidak valid.' using errcode = '42501';
  end if;

  if new.stage_no is null then
    new.stage_no := v_stage;
  elsif new.stage_no <> v_stage then
    raise exception 'Komentar harus dicatat pada tahap Order yang sedang aktif.' using errcode = '22023';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_stamp_kanban_comment_stage on public.kanban_card_comments;
create trigger trg_stamp_kanban_comment_stage
before insert on public.kanban_card_comments
for each row execute function private.stamp_kanban_comment_stage();

drop policy if exists "Workspace members can post Kanban card comments" on public.kanban_card_comments;
create policy "Workspace members can post Kanban card comments"
  on public.kanban_card_comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and private.is_workspace_member(workspace_id)
    and stage_no between 1 and 16
    and exists (
      select 1
      from public.orders o
      join public.order_workflows w on w.order_id = o.id
      where o.id = kanban_card_comments.order_id
        and o.workspace_id = kanban_card_comments.workspace_id
        and o.deleted_at is null
        and w.current_stage_no = kanban_card_comments.stage_no
    )
  );
revoke update, delete, truncate on public.kanban_card_comments from anon, authenticated;
grant select, insert on public.kanban_card_comments to authenticated;

-- The approval is now checked in the database against the newest APPROVED comment
-- for this exact order AND active stage. The legacy p_approved argument is ignored.
create or replace function private.kanban_advance_order(
  p_order_id uuid,
  p_note text default '',
  p_approved boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_workspace uuid;
  v_current smallint;
  v_status text;
  v_pic text;
  v_stage public.workflow_stages%rowtype;
  v_next public.workflow_stages%rowtype;
  v_final boolean;
  v_now timestamptz := now();
  v_approval_author uuid;
  v_approval_at timestamptz;
  v_approval_body text;
begin
  if v_uid is null then
    raise exception 'Silakan login terlebih dahulu.' using errcode = '42501';
  end if;

  select o.workspace_id, w.current_stage_no, w.status, w.assigned_pic
    into v_workspace, v_current, v_status, v_pic
  from public.orders o
  join public.order_workflows w on w.order_id = o.id
  where o.id = p_order_id and o.deleted_at is null
  for update of w;

  if not found then
    raise exception 'Order tidak ditemukan atau sudah dihapus.' using errcode = 'P0002';
  end if;
  if not private.is_workspace_member(v_workspace) then
    raise exception 'Akses workspace ditolak.' using errcode = '42501';
  end if;
  if v_status = 'hold' then
    raise exception 'Order berstatus HOLD. Lanjutkan terlebih dahulu.' using errcode = '22023';
  end if;
  if v_status = 'completed' then
    raise exception 'Order sudah selesai.' using errcode = '22023';
  end if;

  select * into v_stage
  from public.workflow_stages
  where stage_no = v_current;
  if not found then
    raise exception 'Konfigurasi tahap aktif tidak ditemukan.' using errcode = '22023';
  end if;

  if v_stage.requires_approval then
    select c.author_id, c.created_at, c.body
      into v_approval_author, v_approval_at, v_approval_body
    from public.kanban_card_comments c
    where c.order_id = p_order_id
      and c.workspace_id = v_workspace
      and c.stage_no = v_current
    order by c.created_at desc, c.id desc
    limit 1;

    if not found or coalesce(v_approval_body, '') !~* '^APPROVED([[:space:]:-]|$)' then
      raise exception 'Tahap ini belum memiliki komentar APPROVED terbaru.' using errcode = '22023';
    end if;
  end if;

  update public.order_stage_records
  set status = case when v_stage.requires_approval then 'approved' else 'completed' end,
      notes = coalesce(p_note, ''),
      approval_by = case when v_stage.requires_approval then v_approval_author::text else approval_by end,
      approved_at = case when v_stage.requires_approval then v_approval_at else approved_at end,
      completed_at = v_now,
      updated_by = v_uid,
      updated_at = v_now
  where order_id = p_order_id and stage_no = v_current;

  if not found then
    raise exception 'Data detail tahap aktif tidak ditemukan.' using errcode = 'P0002';
  end if;

  select * into v_next
  from public.workflow_stages
  where stage_no = v_current + 1;
  v_final := not found;

  if v_final then
    update public.order_workflows
    set status = 'completed', completed_at = v_now, updated_by = v_uid, updated_at = v_now
    where order_id = p_order_id;
  else
    update public.order_workflows
    set current_stage_no = v_next.stage_no, status = 'active',
        assigned_pic = v_next.default_pic, hold_reason = '',
        updated_by = v_uid, updated_at = v_now
    where order_id = p_order_id;

    update public.order_stage_records
    set status = 'in_progress', started_at = coalesce(started_at, v_now),
        updated_by = v_uid, updated_at = v_now
    where order_id = p_order_id
      and stage_no = v_next.stage_no
      and status = 'pending';
  end if;

  insert into public.workflow_activity_logs(
    workspace_id, order_id, from_stage_no, to_stage_no, action, note, pic, actor_id
  ) values (
    v_workspace, p_order_id, v_current,
    case when v_final then v_current else v_next.stage_no end,
    case when v_final then 'order_completed' else 'stage_completed' end,
    coalesce(p_note, ''), coalesce(v_pic, v_stage.default_pic), v_uid
  );

  return jsonb_build_object(
    'order_id', p_order_id,
    'from_stage_no', v_current,
    'to_stage_no', case when v_final then v_current else v_next.stage_no end,
    'status', case when v_final then 'completed' else 'active' end
  );
end;
$$;

-- Atomic Order creation: sequence allocation, Order row, workflow trigger and SPK links
-- commit or roll back together. No browser-side MAX(order_no) race.
create table if not exists private.order_number_counters (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  last_seq bigint not null check (last_seq >= 0),
  updated_at timestamptz not null default now()
);
alter table private.order_number_counters enable row level security;
revoke all on private.order_number_counters from public, anon, authenticated;

create or replace function private.create_order_with_spks(
  p_workspace_id uuid,
  p_customer text,
  p_order_name text,
  p_order_date date default null,
  p_deadline date default null,
  p_notes text default '',
  p_spk_ids text[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_customer text := btrim(coalesce(p_customer, ''));
  v_order_name text := btrim(coalesce(p_order_name, ''));
  v_notes text := coalesce(p_notes, '');
  v_max_seq bigint;
  v_seq bigint;
  v_order public.orders%rowtype;
  v_valid_spks bigint;
  v_unique_spks bigint;
begin
  if v_uid is null then
    raise exception 'Silakan login terlebih dahulu.' using errcode = '42501';
  end if;
  if not private.is_workspace_member(p_workspace_id) then
    raise exception 'Akses workspace ditolak.' using errcode = '42501';
  end if;
  if char_length(v_customer) < 1 or char_length(v_customer) > 200 then
    raise exception 'Nama customer wajib diisi dan maksimal 200 karakter.' using errcode = '22023';
  end if;
  if char_length(v_order_name) < 1 or char_length(v_order_name) > 200 then
    raise exception 'Nama order wajib diisi dan maksimal 200 karakter.' using errcode = '22023';
  end if;
  if char_length(v_notes) > 5000 then
    raise exception 'Catatan Order maksimal 5000 karakter.' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_spk_ids), 0) < 1 or cardinality(p_spk_ids) > 50 then
    raise exception 'Pilih minimal satu dan maksimal 50 SPK.' using errcode = '22023';
  end if;

  select count(distinct x) into v_unique_spks
  from unnest(p_spk_ids) as ids(x);
  if v_unique_spks <> cardinality(p_spk_ids) then
    raise exception 'Daftar SPK mengandung ID duplikat.' using errcode = '22023';
  end if;

  -- Lock SPK rows so two concurrent Order creations cannot race each other.
  perform s.id
  from public.spk_records s
  where s.id = any(p_spk_ids)
    and s.workspace_id = p_workspace_id
    and s.deleted_at is null
  order by s.id
  for update;

  select count(*) into v_valid_spks
  from public.spk_records s
  where s.id = any(p_spk_ids)
    and s.workspace_id = p_workspace_id
    and s.deleted_at is null;
  if v_valid_spks <> cardinality(p_spk_ids) then
    raise exception 'Salah satu SPK tidak ditemukan, sudah dihapus, atau bukan milik workspace ini.' using errcode = '42501';
  end if;

  if exists (select 1 from public.order_spks l where l.spk_id = any(p_spk_ids)) then
    raise exception 'Salah satu SPK sudah pernah ditautkan ke Order.' using errcode = '23505';
  end if;

  select coalesce(max(substring(o.order_no from '^ORD-([0-9]+)$')::bigint), 0)
    into v_max_seq
  from public.orders o
  where o.workspace_id = p_workspace_id;

  insert into private.order_number_counters as counter_row(workspace_id, last_seq, updated_at)
  values (p_workspace_id, v_max_seq + 1, now())
  on conflict (workspace_id) do update
    set last_seq = greatest(counter_row.last_seq + 1, excluded.last_seq),
        updated_at = now()
  returning last_seq into v_seq;

  insert into public.orders(
    workspace_id, order_no, customer, order_name, order_date, deadline, notes, created_by
  ) values (
    p_workspace_id,
    'ORD-' || case when v_seq < 100000 then lpad(v_seq::text, 5, '0') else v_seq::text end,
    v_customer, v_order_name, p_order_date, p_deadline, v_notes, v_uid
  )
  returning * into v_order;

  insert into public.order_spks(order_id, spk_id)
  select v_order.id, x
  from unnest(p_spk_ids) as ids(x);

  return jsonb_build_object('id', v_order.id, 'order_no', v_order.order_no);
end;
$$;

create or replace function public.create_order_with_spks(
  p_workspace_id uuid,
  p_customer text,
  p_order_name text,
  p_order_date date default null,
  p_deadline date default null,
  p_notes text default '',
  p_spk_ids text[] default '{}'
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$ select private.create_order_with_spks(
  p_workspace_id, p_customer, p_order_name, p_order_date, p_deadline, p_notes, p_spk_ids
); $$;

-- Grant only the specific API endpoints required by the application.
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon;

grant execute on function public.create_workspace(text) to authenticated;
grant execute on function public.add_workspace_member(uuid, uuid, text) to authenticated;
grant execute on function public.remove_workspace_member(uuid, uuid) to authenticated;
grant execute on function public.delete_spk(text) to authenticated;
grant execute on function public.export_workspace_spk_counters(uuid) to authenticated;
grant execute on function public.next_spk_number(uuid) to authenticated;
grant execute on function public.save_spk(jsonb) to authenticated;
grant execute on function public.save_spk_guarded(jsonb) to authenticated;
grant execute on function public.next_design_invoice_number(uuid) to authenticated;
grant execute on function public.kanban_advance_order(uuid, text, boolean) to authenticated;
grant execute on function public.kanban_assign_pic(uuid, text) to authenticated;
grant execute on function public.kanban_set_hold(uuid, boolean, text) to authenticated;
grant execute on function public.create_order_with_spks(uuid, text, text, date, date, text, text[]) to authenticated;

-- Private function execute is only for authenticated wrapper calls and required RLS helpers.
grant execute on function private.create_workspace(text) to authenticated;
grant execute on function private.add_workspace_member(uuid, uuid, text) to authenticated;
grant execute on function private.remove_workspace_member(uuid, uuid) to authenticated;
grant execute on function private.delete_spk(text) to authenticated;
grant execute on function private.export_workspace_spk_counters(uuid) to authenticated;
grant execute on function private.next_spk_number(uuid) to authenticated;
grant execute on function private.save_spk(jsonb) to authenticated;
grant execute on function private.save_spk_guarded(jsonb) to authenticated;
grant execute on function private.next_design_invoice_number(uuid) to authenticated;
grant execute on function private.kanban_advance_order(uuid, text, boolean) to authenticated;
grant execute on function private.kanban_assign_pic(uuid, text) to authenticated;
grant execute on function private.kanban_set_hold(uuid, boolean, text) to authenticated;
grant execute on function private.create_order_with_spks(uuid, text, text, date, date, text, text[]) to authenticated;
grant execute on function private.is_workspace_member(uuid) to authenticated;
grant execute on function private.is_workspace_admin(uuid) to authenticated;
grant execute on function private.storage_workspace_id(text) to authenticated;

-- Trigger functions must not be callable as public RPC endpoints.
revoke execute on function public.initialize_order_workflow() from public, anon, authenticated;
revoke execute on function public.prevent_workflow_stage_skip() from public, anon, authenticated;

commit;
