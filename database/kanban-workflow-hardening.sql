-- UNITEE Kanban workflow hardening
-- Review and apply only after PR approval. This file is a deployment SQL script,
-- not a generated Supabase CLI migration.

create or replace function public.initialize_order_workflow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.order_workflows(order_id,current_stage_no,status,assigned_pic)
  values(new.id,1,'active','Customer Service')
  on conflict (order_id) do nothing;

  insert into public.order_stage_records(order_id,stage_no,status,assigned_pic)
  select new.id, s.stage_no, 'pending', s.default_pic
  from public.workflow_stages s
  on conflict (order_id,stage_no) do nothing;

  insert into public.workflow_activity_logs(workspace_id,order_id,from_stage_no,to_stage_no,action,note,pic,actor_id)
  values(new.workspace_id,new.id,null,1,'order_created','Order dibuat dan workflow 16 tahap diinisialisasi.','Customer Service',auth.uid());
  return new;
end;
$$;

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

  select * into v_stage from public.workflow_stages where stage_no = v_current;
  if not found then
    raise exception 'Konfigurasi tahap aktif tidak ditemukan.' using errcode = '22023';
  end if;

  if v_stage.requires_approval and not coalesce(p_approved,false) then
    raise exception 'Tahap ini membutuhkan persetujuan sebelum dilanjutkan.' using errcode = '22023';
  end if;

  update public.order_stage_records
  set status = case when v_stage.requires_approval then 'approved' else 'completed' end,
      notes = coalesce(p_note,''),
      approval_by = case when v_stage.requires_approval then coalesce(v_pic,'') else approval_by end,
      approved_at = case when v_stage.requires_approval then v_now else approved_at end,
      completed_at = v_now,
      updated_by = v_uid,
      updated_at = v_now
  where order_id = p_order_id and stage_no = v_current;

  if not found then
    raise exception 'Data detail tahap aktif tidak ditemukan.' using errcode = 'P0002';
  end if;

  select * into v_next from public.workflow_stages where stage_no = v_current + 1;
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
    set status = 'in_progress', started_at = coalesce(started_at,v_now),
        updated_by = v_uid, updated_at = v_now
    where order_id = p_order_id and stage_no = v_next.stage_no and status = 'pending';
  end if;

  insert into public.workflow_activity_logs(
    workspace_id,order_id,from_stage_no,to_stage_no,action,note,pic,actor_id
  ) values (
    v_workspace,p_order_id,v_current,case when v_final then v_current else v_next.stage_no end,
    case when v_final then 'order_completed' else 'stage_completed' end,
    coalesce(p_note,''),coalesce(v_pic,v_stage.default_pic),v_uid
  );

  return jsonb_build_object(
    'order_id',p_order_id,
    'from_stage_no',v_current,
    'to_stage_no',case when v_final then v_current else v_next.stage_no end,
    'status',case when v_final then 'completed' else 'active' end
  );
end;
$$;

create or replace function private.kanban_set_hold(
  p_order_id uuid,
  p_hold boolean,
  p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_workspace uuid;
  v_stage smallint;
  v_status text;
  v_pic text;
  v_reason text := btrim(coalesce(p_reason,''));
begin
  if v_uid is null then
    raise exception 'Silakan login terlebih dahulu.' using errcode = '42501';
  end if;

  select o.workspace_id,w.current_stage_no,w.status,w.assigned_pic
    into v_workspace,v_stage,v_status,v_pic
  from public.orders o
  join public.order_workflows w on w.order_id=o.id
  where o.id=p_order_id and o.deleted_at is null
  for update of w;

  if not found then raise exception 'Order tidak ditemukan.' using errcode = 'P0002'; end if;
  if not private.is_workspace_member(v_workspace) then
    raise exception 'Akses workspace ditolak.' using errcode = '42501';
  end if;

  if p_hold then
    if v_status = 'completed' then raise exception 'Order sudah selesai.' using errcode = '22023'; end if;
    if v_status = 'hold' then raise exception 'Order sudah berstatus HOLD.' using errcode = '22023'; end if;
    if v_reason = '' then raise exception 'Alasan HOLD wajib diisi.' using errcode = '22023'; end if;
    update public.order_workflows
      set status='hold',hold_reason=v_reason,updated_by=v_uid,updated_at=now()
      where order_id=p_order_id;
  else
    if v_status <> 'hold' then raise exception 'Order tidak sedang HOLD.' using errcode = '22023'; end if;
    update public.order_workflows
      set status='active',hold_reason='',updated_by=v_uid,updated_at=now()
      where order_id=p_order_id;
  end if;

  insert into public.workflow_activity_logs(
    workspace_id,order_id,from_stage_no,to_stage_no,action,note,pic,actor_id
  ) values (
    v_workspace,p_order_id,v_stage,v_stage,
    case when p_hold then 'order_hold' else 'hold_resumed' end,
    case when p_hold then v_reason else 'Order dilanjutkan' end,
    coalesce(v_pic,''),v_uid
  );

  return jsonb_build_object('order_id',p_order_id,'status',case when p_hold then 'hold' else 'active' end);
end;
$$;

create or replace function private.kanban_assign_pic(
  p_order_id uuid,
  p_pic text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_workspace uuid;
  v_stage smallint;
  v_pic text := btrim(coalesce(p_pic,''));
begin
  if v_uid is null then raise exception 'Silakan login terlebih dahulu.' using errcode = '42501'; end if;
  if v_pic = '' then raise exception 'Nama PIC wajib diisi.' using errcode = '22023'; end if;

  select o.workspace_id,w.current_stage_no into v_workspace,v_stage
  from public.orders o
  join public.order_workflows w on w.order_id=o.id
  where o.id=p_order_id and o.deleted_at is null
  for update of w;

  if not found then raise exception 'Order tidak ditemukan.' using errcode = 'P0002'; end if;
  if not private.is_workspace_member(v_workspace) then raise exception 'Akses workspace ditolak.' using errcode = '42501'; end if;

  update public.order_workflows
    set assigned_pic=v_pic,updated_by=v_uid,updated_at=now()
    where order_id=p_order_id;
  update public.order_stage_records
    set assigned_pic=v_pic,updated_by=v_uid,updated_at=now()
    where order_id=p_order_id and stage_no=v_stage;

  insert into public.workflow_activity_logs(
    workspace_id,order_id,from_stage_no,to_stage_no,action,note,pic,actor_id
  ) values (v_workspace,p_order_id,v_stage,v_stage,'pic_assigned','PIC tahap aktif diubah.',v_pic,v_uid);

  return jsonb_build_object('order_id',p_order_id,'stage_no',v_stage,'assigned_pic',v_pic);
end;
$$;

-- Public RPC wrappers: invoker context, with all privileged work isolated in private functions.
create or replace function public.kanban_advance_order(p_order_id uuid,p_note text default '',p_approved boolean default false)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.kanban_advance_order(p_order_id,p_note,p_approved); $$;

create or replace function public.kanban_set_hold(p_order_id uuid,p_hold boolean,p_reason text default '')
returns jsonb language sql security invoker set search_path = ''
as $$ select private.kanban_set_hold(p_order_id,p_hold,p_reason); $$;

create or replace function public.kanban_assign_pic(p_order_id uuid,p_pic text)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.kanban_assign_pic(p_order_id,p_pic); $$;

grant usage on schema private to authenticated;
revoke all on function private.kanban_advance_order(uuid,text,boolean) from public,anon;
revoke all on function private.kanban_set_hold(uuid,boolean,text) from public,anon;
revoke all on function private.kanban_assign_pic(uuid,text) from public,anon;
grant execute on function private.kanban_advance_order(uuid,text,boolean) to authenticated;
grant execute on function private.kanban_set_hold(uuid,boolean,text) to authenticated;
grant execute on function private.kanban_assign_pic(uuid,text) to authenticated;

revoke all on function public.kanban_advance_order(uuid,text,boolean) from public,anon;
revoke all on function public.kanban_set_hold(uuid,boolean,text) from public,anon;
revoke all on function public.kanban_assign_pic(uuid,text) from public,anon;
grant execute on function public.kanban_advance_order(uuid,text,boolean) to authenticated;
grant execute on function public.kanban_set_hold(uuid,boolean,text) to authenticated;
grant execute on function public.kanban_assign_pic(uuid,text) to authenticated;

-- Direct writes are disabled; order creation remains supported by the secured trigger above.
revoke insert,update,delete on public.order_workflows from anon,authenticated;
revoke insert,update,delete on public.order_stage_records from anon,authenticated;
