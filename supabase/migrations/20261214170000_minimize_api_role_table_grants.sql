-- UNITEE API-role least-privilege grants
-- Keep browser access limited to the exact tables and operations used by the UI.

begin;

-- Remove broad grants inherited from earlier table defaults. RLS remains enabled.
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;

-- Private schema is never a direct browser data surface. Privileged routines execute as their owner.
revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all sequences in schema private from public, anon, authenticated;

-- Main SPK records and their child rows are written only through guarded private RPCs.
grant select on
  public.spk_records,
  public.spk_sizes,
  public.spk_approvals,
  public.spk_design_files
to authenticated;

-- Accessory SPK module uses workspace-scoped direct insert/update policies.
grant select, insert, update on public.accessory_spk_records to authenticated;

-- Logo administration is already restricted to workspace admins by RLS policies.
grant select, insert, update, delete on public.company_logos to authenticated;

-- Delivery notes and design invoices use direct workspace-scoped insert/update policies.
-- Archiving is a soft-delete update; direct SQL DELETE is not required.
grant select, insert, update on
  public.delivery_note_records,
  public.design_invoice_records
to authenticated;

-- Kanban comments are append-only from the browser.
grant select, insert on public.kanban_card_comments to authenticated;

-- Orders and workflow data are read-only from the browser. Mutations go through guarded RPCs.
grant select on
  public.orders,
  public.order_spks,
  public.order_workflows,
  public.order_stage_records,
  public.workflow_activity_logs,
  public.workflow_stages,
  public.workspace_members,
  public.workspaces
to authenticated;

-- Number counters are only changed inside server-side functions.
-- No browser role requires direct access to either counter table.
revoke all on public.design_invoice_number_counters from public, anon, authenticated;
revoke all on public.spk_number_counters from public, anon, authenticated;

do $verify$
declare
  v_bad_rls integer;
  v_bad_anon integer;
begin
  select count(*) into v_bad_rls
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r','p')
    and not c.relrowsecurity;

  if v_bad_rls > 0 then
    raise exception 'Security hardening aborted: % public tables do not have RLS enabled.', v_bad_rls;
  end if;

  select count(*) into v_bad_anon
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r','p')
    and (
      has_table_privilege('anon', c.oid, 'SELECT')
      or has_table_privilege('anon', c.oid, 'INSERT')
      or has_table_privilege('anon', c.oid, 'UPDATE')
      or has_table_privilege('anon', c.oid, 'DELETE')
      or has_table_privilege('anon', c.oid, 'TRUNCATE')
    );

  if v_bad_anon > 0 then
    raise exception 'Security hardening aborted: anonymous table privileges remain on % public tables.', v_bad_anon;
  end if;

  if has_table_privilege('authenticated', 'public.orders', 'INSERT')
     or has_table_privilege('authenticated', 'public.orders', 'UPDATE')
     or has_table_privilege('authenticated', 'public.orders', 'DELETE')
     or has_table_privilege('authenticated', 'public.order_spks', 'INSERT')
     or has_table_privilege('authenticated', 'public.order_spks', 'UPDATE')
     or has_table_privilege('authenticated', 'public.workflow_activity_logs', 'INSERT')
     or has_table_privilege('authenticated', 'public.design_invoice_number_counters', 'UPDATE')
     or has_table_privilege('authenticated', 'public.spk_records', 'UPDATE')
  then
    raise exception 'Security hardening aborted: a direct browser write privilege remains on a server-managed table.';
  end if;
end;
$verify$;

commit;
