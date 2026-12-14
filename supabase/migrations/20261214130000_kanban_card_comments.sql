-- Comments on each UNITEE Kanban Order card. All active workspace members may read and post.
create table if not exists public.kanban_card_comments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete restrict,
  body text not null check (char_length(btrim(body)) between 1 and 3000),
  created_at timestamptz not null default now()
);

create index if not exists kanban_card_comments_order_created_idx
  on public.kanban_card_comments(order_id, created_at);

alter table public.kanban_card_comments enable row level security;

drop policy if exists "Workspace members can read Kanban card comments" on public.kanban_card_comments;
create policy "Workspace members can read Kanban card comments"
  on public.kanban_card_comments for select to authenticated
  using (private.is_workspace_member(workspace_id));

drop policy if exists "Workspace members can post Kanban card comments" on public.kanban_card_comments;
create policy "Workspace members can post Kanban card comments"
  on public.kanban_card_comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and private.is_workspace_member(workspace_id)
    and exists (
      select 1 from public.orders o
      where o.id = order_id
        and o.workspace_id = kanban_card_comments.workspace_id
        and o.deleted_at is null
    )
  );

revoke all on public.kanban_card_comments from anon;
grant select, insert on public.kanban_card_comments to authenticated;
