-- =========================================================
-- Analisador de Partidas — banco da sincronização (Supabase)
-- Rode este arquivo uma vez no SQL Editor do seu projeto Supabase.
--
-- Cada linha é um item de um usuário:
--   kind 'game'     → uma partida analisada   (id = id da partida)
--   kind 'position' → uma posição salva       (id = id da posição)
--   kind 'doc'      → um documento inteiro    (id = 'books' | 'settings' | 'revisao')
-- Apagar no app não apaga a linha: marca deleted = true, para os outros
-- aparelhos saberem que o item saiu.
-- =========================================================

create table if not exists public.xa_items (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text        not null check (kind in ('game', 'position', 'doc')),
  id         text        not null check (char_length(id) between 1 and 80),
  data       jsonb,
  deleted    boolean     not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, id)
);

-- A hora de cada alteração vem do servidor (o relógio dos aparelhos pode estar errado)
create or replace function public.xa_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists xa_items_touch on public.xa_items;
create trigger xa_items_touch before insert or update on public.xa_items
  for each row execute function public.xa_touch();

create index if not exists xa_items_user_updated on public.xa_items (user_id, updated_at);

-- Cada pessoa só enxerga e altera as próprias linhas
alter table public.xa_items enable row level security;

drop policy if exists "xa_items: dono lê"     on public.xa_items;
drop policy if exists "xa_items: dono cria"   on public.xa_items;
drop policy if exists "xa_items: dono altera" on public.xa_items;
drop policy if exists "xa_items: dono apaga"  on public.xa_items;

create policy "xa_items: dono lê"     on public.xa_items for select using (auth.uid() = user_id);
create policy "xa_items: dono cria"   on public.xa_items for insert with check (auth.uid() = user_id);
create policy "xa_items: dono altera" on public.xa_items for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "xa_items: dono apaga"  on public.xa_items for delete using (auth.uid() = user_id);
