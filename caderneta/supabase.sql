-- Caderneta de Vacinação — banco de dados (Supabase)
-- Cole tudo no SQL Editor do Supabase (mesmo projeto do Matarello) e toque em Run.
-- Pode rodar mais de uma vez sem problema.
-- Cada conta só vê e altera a própria caderneta (Row Level Security).
-- Ninguém mais tem acesso, nem outras contas, nem visitantes sem login.

create table if not exists public.caderneta_dados (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  dados      jsonb not null,
  atualizado timestamptz not null default now()
);

alter table public.caderneta_dados enable row level security;

drop policy if exists "caderneta_select" on public.caderneta_dados;
drop policy if exists "caderneta_insert" on public.caderneta_dados;
drop policy if exists "caderneta_update" on public.caderneta_dados;
drop policy if exists "caderneta_delete" on public.caderneta_dados;
create policy "caderneta_select" on public.caderneta_dados for select to authenticated using ((select auth.uid()) = user_id);
create policy "caderneta_insert" on public.caderneta_dados for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "caderneta_update" on public.caderneta_dados for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "caderneta_delete" on public.caderneta_dados for delete to authenticated using ((select auth.uid()) = user_id);

create or replace function public.caderneta_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.atualizado := now();
  return new;
end $$;
drop trigger if exists caderneta_touch on public.caderneta_dados;
create trigger caderneta_touch before insert or update on public.caderneta_dados
  for each row execute function public.caderneta_touch();

revoke all on public.caderneta_dados from anon;
grant select, insert, update, delete on public.caderneta_dados to authenticated;
