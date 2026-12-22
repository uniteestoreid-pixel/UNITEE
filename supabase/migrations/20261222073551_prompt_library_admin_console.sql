-- Central prompt catalog with workspace-member read access and admin-only management.

begin;

create table if not exists public.prompt_library_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  slug text not null check (
    char_length(btrim(slug)) between 1 and 80
    and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  ),
  title text not null check (char_length(btrim(title)) between 1 and 180),
  filename text not null default '' check (char_length(filename) <= 180),
  content text not null check (
    char_length(btrim(content)) > 0
    and char_length(content) <= 250000
  ),
  sort_order integer not null default 0 check (sort_order between 0 and 9999),
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, slug)
);

create index if not exists prompt_library_items_workspace_order_idx
  on public.prompt_library_items(workspace_id, is_active, sort_order, created_at);

alter table public.prompt_library_items enable row level security;

drop policy if exists "workspace members can read prompt library items"
  on public.prompt_library_items;
create policy "workspace members can read prompt library items"
  on public.prompt_library_items
  for select
  to authenticated
  using ((select private.is_workspace_member(workspace_id)));

drop policy if exists "workspace admins can insert prompt library items"
  on public.prompt_library_items;
create policy "workspace admins can insert prompt library items"
  on public.prompt_library_items
  for insert
  to authenticated
  with check (
    (select private.is_workspace_admin(workspace_id))
    and (created_by is null or created_by = (select auth.uid()))
  );

drop policy if exists "workspace admins can update prompt library items"
  on public.prompt_library_items;
create policy "workspace admins can update prompt library items"
  on public.prompt_library_items
  for update
  to authenticated
  using ((select private.is_workspace_admin(workspace_id)))
  with check (
    (select private.is_workspace_admin(workspace_id))
    and (created_by is null or created_by = (select auth.uid()))
  );

drop policy if exists "workspace admins can delete prompt library items"
  on public.prompt_library_items;
create policy "workspace admins can delete prompt library items"
  on public.prompt_library_items
  for delete
  to authenticated
  using ((select private.is_workspace_admin(workspace_id)));

revoke all on public.prompt_library_items from public, anon, authenticated;
grant select, insert, update, delete on public.prompt_library_items to authenticated;

commit;
