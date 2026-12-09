-- Reject concurrent writes to the same SPK before they queue on spk_records row locks.
-- The advisory transaction lock is scoped to (workspace_id, SPK id), allowing other SPKs to save in parallel.
create or replace function public.save_spk_guarded(p_payload jsonb)
returns public.spk_records
language plpgsql
security definer
set search_path = ''
set lock_timeout = '5s'
as $$
declare
  v_id text;
  v_workspace_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if coalesce(jsonb_typeof(p_payload), '') <> 'object' then
    raise exception 'Payload SPK tidak valid.' using errcode = '22023';
  end if;

  v_id := nullif(btrim(p_payload->>'id'), '');
  v_workspace_id := nullif(p_payload->>'workspace_id', '')::uuid;
  if v_id is null or v_workspace_id is null then
    raise exception 'ID dan workspace SPK wajib diisi.' using errcode = '22023';
  end if;
  if not private.is_workspace_member(v_workspace_id) then
    raise exception 'Workspace tidak dapat diakses oleh akun ini.' using errcode = '42501';
  end if;

  if not pg_catalog.pg_try_advisory_xact_lock(
    pg_catalog.hashtextextended(v_workspace_id::text || ':' || v_id, 0)
  ) then
    raise exception 'SPK_LOCKED: SPK sedang diproses dari sesi lain.' using errcode = '55P03';
  end if;

  return public.save_spk(p_payload);
end;
$$;

revoke all on function public.save_spk_guarded(jsonb) from public, anon;
grant execute on function public.save_spk_guarded(jsonb) to authenticated;
