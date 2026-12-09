-- Export only the authenticated caller's workspace SPK counters without weakening table RLS.
create or replace function public.export_workspace_spk_counters(p_workspace_id uuid)
returns setof public.spk_number_counters
language sql
stable
security definer
set search_path = ''
as $$
  select c.*
  from public.spk_number_counters c
  where c.workspace_id = p_workspace_id
    and (select auth.uid()) is not null
    and private.is_workspace_member(p_workspace_id);
$$;

revoke all on function public.export_workspace_spk_counters(uuid) from public, anon;
grant execute on function public.export_workspace_spk_counters(uuid) to authenticated;
