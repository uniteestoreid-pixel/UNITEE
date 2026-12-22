-- Allow any active workspace admin to edit prompt records, including prompts created by another admin.

begin;

drop policy if exists "workspace admins can update prompt library items"
  on public.prompt_library_items;
create policy "workspace admins can update prompt library items"
  on public.prompt_library_items
  for update
  to authenticated
  using ((select private.is_workspace_admin(workspace_id)))
  with check ((select private.is_workspace_admin(workspace_id)));

commit;
