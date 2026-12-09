-- Apply a non-blocking per-SPK advisory lock inside the original save RPC.
-- This protects both current guarded clients and already-open older browser tabs.
create or replace function public.save_spk(p_payload jsonb)
returns public.spk_records
language plpgsql
security definer
set search_path = ''
set lock_timeout = '5s'
as $$
declare
  v_id text;
  v_workspace_id uuid;
  v_spk_no text;
  v_base_version integer;
  v_current public.spk_records;
  v_saved public.spk_records;
  v_sizes jsonb := coalesce(p_payload->'sizes', '[]'::jsonb);
  v_approvals jsonb := coalesce(p_payload->'approvals', '[]'::jsonb);
  v_quantity integer := 0;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if coalesce(jsonb_typeof(p_payload), '') <> 'object' then
    raise exception 'Payload SPK tidak valid.' using errcode = '22023';
  end if;

  v_id := nullif(btrim(p_payload->>'id'), '');
  v_workspace_id := nullif(p_payload->>'workspace_id', '')::uuid;
  v_spk_no := nullif(btrim(p_payload->>'spk_no'), '');
  v_base_version := coalesce(nullif(p_payload->>'base_version', '')::integer, 0);

  if v_id is null or v_workspace_id is null or v_spk_no is null then
    raise exception 'ID, workspace, dan nomor SPK wajib diisi.' using errcode = '22023';
  end if;
  if not private.is_workspace_member(v_workspace_id) then
    raise exception 'Workspace tidak dapat diakses oleh akun ini.' using errcode = '42501';
  end if;

  -- Fail fast when this SPK is already being saved by an older or newer client.
  if not pg_catalog.pg_try_advisory_xact_lock(
    pg_catalog.hashtextextended(v_workspace_id::text || ':' || v_id, 0)
  ) then
    raise exception 'SPK_LOCKED: SPK sedang diproses dari sesi lain.' using errcode = '55P03';
  end if;
  if jsonb_typeof(v_sizes) <> 'array' or jsonb_typeof(v_approvals) <> 'array' then
    raise exception 'Rincian ukuran atau approval tidak valid.' using errcode = '22023';
  end if;

  select coalesce(sum(greatest(coalesce(nullif(x->>'quantity','')::integer, 0), 0)), 0)::integer
  into v_quantity
  from jsonb_array_elements(v_sizes) as t(x);

  select * into v_current
  from public.spk_records
  where id = v_id and workspace_id = v_workspace_id
  for update;

  if found then
    if v_current.version <> v_base_version then
      raise exception 'SPK_CONFLICT: record berubah sejak terakhir dimuat.' using errcode = '40001';
    end if;
    update public.spk_records set
      spk_no = v_spk_no,
      version = v_current.version + 1,
      customer = left(coalesce(p_payload->>'customer',''), 200),
      order_name = left(coalesce(p_payload->>'order_name',''), 200),
      order_date = nullif(p_payload->>'order_date','')::date,
      deadline = nullif(p_payload->>'deadline','')::date,
      model_kerah = left(coalesce(p_payload->>'model_kerah',''), 200),
      material = left(coalesce(p_payload->>'material',''), 200),
      colour = left(coalesce(p_payload->>'colour',''), 200),
      quantity = v_quantity,
      notes = left(coalesce(p_payload->>'notes',''), 10000),
      ap_designer = left(coalesce(p_payload->>'ap_designer',''), 200),
      ap_cs = left(coalesce(p_payload->>'ap_cs',''), 200),
      ap_customer = left(coalesce(p_payload->>'ap_customer',''), 200),
      ap_production = left(coalesce(p_payload->>'ap_production',''), 200),
      selected_logo_id = nullif(p_payload->>'selected_logo_id',''),
      selected_logo_label = left(coalesce(p_payload->>'selected_logo_label',''), 200),
      selected_logo_storage_path = nullif(p_payload->>'selected_logo_storage_path',''),
      design_storage_path = nullif(p_payload->>'design_storage_path',''),
      design_file_name = left(coalesce(p_payload->>'design_file_name','design'), 255),
      design_mime_type = left(coalesce(p_payload->>'design_mime_type','image/jpeg'), 120),
      design_file_size = greatest(coalesce(nullif(p_payload->>'design_file_size','')::bigint, 1), 0),
      updated_at = now(),
      deleted_at = null
    where id = v_id and workspace_id = v_workspace_id
    returning * into v_saved;
  else
    insert into public.spk_records(
      id, workspace_id, spk_no, version, customer, order_name, order_date, deadline,
      model_kerah, material, colour, quantity, notes, ap_designer, ap_cs, ap_customer,
      ap_production, selected_logo_id, selected_logo_label, selected_logo_storage_path,
      design_storage_path, design_file_name, design_mime_type, design_file_size
    ) values (
      v_id, v_workspace_id, v_spk_no, 1,
      left(coalesce(p_payload->>'customer',''), 200),
      left(coalesce(p_payload->>'order_name',''), 200),
      nullif(p_payload->>'order_date','')::date,
      nullif(p_payload->>'deadline','')::date,
      left(coalesce(p_payload->>'model_kerah',''), 200),
      left(coalesce(p_payload->>'material',''), 200),
      left(coalesce(p_payload->>'colour',''), 200),
      v_quantity,
      left(coalesce(p_payload->>'notes',''), 10000),
      left(coalesce(p_payload->>'ap_designer',''), 200),
      left(coalesce(p_payload->>'ap_cs',''), 200),
      left(coalesce(p_payload->>'ap_customer',''), 200),
      left(coalesce(p_payload->>'ap_production',''), 200),
      nullif(p_payload->>'selected_logo_id',''),
      left(coalesce(p_payload->>'selected_logo_label',''), 200),
      nullif(p_payload->>'selected_logo_storage_path',''),
      nullif(p_payload->>'design_storage_path',''),
      left(coalesce(p_payload->>'design_file_name','design'), 255),
      left(coalesce(p_payload->>'design_mime_type','image/jpeg'), 120),
      greatest(coalesce(nullif(p_payload->>'design_file_size','')::bigint, 1), 0)
    ) returning * into v_saved;
  end if;

  delete from public.spk_sizes where spk_id = v_id;
  insert into public.spk_sizes(spk_id, category, size_label, quantity)
  select v_id,
    left(coalesce(nullif(x->>'category',''),'dewasa-pendek'), 80),
    left(coalesce(x->>'size',''), 80),
    greatest(coalesce(nullif(x->>'quantity','')::integer, 0), 0)
  from jsonb_array_elements(v_sizes) as t(x)
  where coalesce(x->>'size','') <> ''
  on conflict (spk_id, category, size_label) do update set quantity = excluded.quantity;

  delete from public.spk_approvals where spk_id = v_id;
  insert into public.spk_approvals(spk_id, approval_type, approver_name)
  select v_id, x->>'type', left(coalesce(x->>'name',''), 200)
  from jsonb_array_elements(v_approvals) as t(x)
  where x->>'type' in ('designer','cs','customer','production')
  on conflict (spk_id, approval_type) do update set approver_name = excluded.approver_name;

  delete from public.spk_design_files where spk_id = v_id;
  if v_saved.design_storage_path is not null then
    insert into public.spk_design_files(spk_id, file_size, mime_type, file_name, storage_path)
    values (v_id, v_saved.design_file_size, v_saved.design_mime_type, v_saved.design_file_name, v_saved.design_storage_path);
  end if;

  return v_saved;
end;
$$;

-- Compatibility wrapper for the current browser client. The original save_spk
-- function owns the advisory lock so older clients are protected as well.
create or replace function public.save_spk_guarded(p_payload jsonb)
returns public.spk_records
language plpgsql
security definer
set search_path = ''
set lock_timeout = '5s'
as $$
begin
  return public.save_spk(p_payload);
end;
$$;

revoke all on function public.save_spk_guarded(jsonb) from public, anon;
grant execute on function public.save_spk_guarded(jsonb) to authenticated;
