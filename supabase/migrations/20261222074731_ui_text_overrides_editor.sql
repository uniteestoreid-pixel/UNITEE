-- Workspace-managed visual text overrides for the SPK Generator interface.

begin;

create table if not exists public.ui_text_overrides (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  page_key text not null default 'index' check (page_key = 'index'),
  element_key text not null check (
    char_length(btrim(element_key)) between 1 and 1600
  ),
  original_text text not null check (
    char_length(original_text) between 1 and 2000
  ),
  override_text text not null check (
    char_length(btrim(override_text)) between 1 and 2000
  ),
  updated_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, page_key, element_key)
);

create index if not exists ui_text_overrides_workspace_page_idx
  on public.ui_text_overrides(workspace_id, page_key);

alter table public.ui_text_overrides enable row level security;

drop policy if exists "workspace members can read ui text overrides"
  on public.ui_text_overrides;
create policy "workspace members can read ui text overrides"
  on public.ui_text_overrides
  for select
  to authenticated
  using ((select private.is_workspace_member(workspace_id)));

drop policy if exists "workspace admins can insert ui text overrides"
  on public.ui_text_overrides;
create policy "workspace admins can insert ui text overrides"
  on public.ui_text_overrides
  for insert
  to authenticated
  with check (
    (select private.is_workspace_admin(workspace_id))
    and (updated_by is null or updated_by = (select auth.uid()))
  );

drop policy if exists "workspace admins can update ui text overrides"
  on public.ui_text_overrides;
create policy "workspace admins can update ui text overrides"
  on public.ui_text_overrides
  for update
  to authenticated
  using ((select private.is_workspace_admin(workspace_id)))
  with check ((select private.is_workspace_admin(workspace_id)));

drop policy if exists "workspace admins can delete ui text overrides"
  on public.ui_text_overrides;
create policy "workspace admins can delete ui text overrides"
  on public.ui_text_overrides
  for delete
  to authenticated
  using ((select private.is_workspace_admin(workspace_id)));

revoke all on public.ui_text_overrides from public, anon, authenticated;
grant select, insert, update, delete on public.ui_text_overrides to authenticated;

commit;
