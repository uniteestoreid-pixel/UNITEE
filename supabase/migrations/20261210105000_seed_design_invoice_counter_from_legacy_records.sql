create or replace function public.next_design_invoice_number(p_workspace_id uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_date date := (now() at time zone 'Asia/Jakarta')::date;
  v_seq integer;
begin
  if (select auth.uid()) is null
     or not private.is_workspace_member(p_workspace_id) then
    raise exception 'Workspace tidak dapat diakses oleh akun ini.'
      using errcode = '42501';
  end if;

  insert into public.design_invoice_number_counters as counter_row
    (workspace_id, last_seq, updated_at)
  values (
    p_workspace_id,
    greatest(
      coalesce((
        select max(substring(invoice_row.invoice_no from '([0-9]{6})$')::integer)
        from public.design_invoice_records invoice_row
        where invoice_row.workspace_id = p_workspace_id
          and invoice_row.invoice_no ~ '^UCA/[0-9]{8}/[0-9]{6}$'
      ), 100000),
      100000 + (
        select count(*)::integer
        from public.design_invoice_records existing_invoice
        where existing_invoice.workspace_id = p_workspace_id
      )
    ) + 1,
    now()
  )
  on conflict (workspace_id) do update
    set last_seq = counter_row.last_seq + 1,
        updated_at = now()
  returning last_seq into v_seq;

  if v_seq > 999999 then
    raise exception 'Nomor invoice enam digit sudah mencapai batas maksimum.'
      using errcode = '22003';
  end if;

  return 'UCA/' || to_char(v_date, 'YYYYMMDD') || '/' || lpad(v_seq::text, 6, '0');
end;
$function$;

revoke all on function public.next_design_invoice_number(uuid) from public, anon;
grant execute on function public.next_design_invoice_number(uuid) to authenticated;