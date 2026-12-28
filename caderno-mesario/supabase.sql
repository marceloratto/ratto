-- Caderno do mesário — registros e fotos na nuvem (Supabase, mesmo projeto do Matarello)
-- Cole tudo no SQL Editor do Supabase e toque em Run. Pode rodar mais de uma vez sem problema.
-- Cada pessoa só vê e altera os próprios registros e fotos (Row Level Security).

create sequence if not exists public.mesario_seq;

create table if not exists public.mesario_items (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text not null check (kind in ('convocacoes', 'boletins', 'mapas')),
  id         text not null,
  data       jsonb,
  deleted    boolean not null default false,
  seq        bigint not null default nextval('public.mesario_seq'),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, id)
);
create index if not exists mesario_items_seq on public.mesario_items (user_id, seq);

alter table public.mesario_items enable row level security;

drop policy if exists "mesario_select" on public.mesario_items;
drop policy if exists "mesario_insert" on public.mesario_items;
drop policy if exists "mesario_update" on public.mesario_items;
drop policy if exists "mesario_delete" on public.mesario_items;
create policy "mesario_select" on public.mesario_items for select to authenticated using ((select auth.uid()) = user_id);
create policy "mesario_insert" on public.mesario_items for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "mesario_update" on public.mesario_items for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "mesario_delete" on public.mesario_items for delete to authenticated using ((select auth.uid()) = user_id);

-- Cada gravação recebe um número novo e crescente: é assim que os aparelhos sabem o que mudou.
create or replace function public.mesario_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.seq := nextval('public.mesario_seq');
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists mesario_touch on public.mesario_items;
create trigger mesario_touch before insert or update on public.mesario_items
  for each row execute function public.mesario_touch();

revoke all on public.mesario_items from anon;
grant select, insert, update, delete on public.mesario_items to authenticated;
grant usage, select on sequence public.mesario_seq to authenticated;

-- Fotos: espaço privado, uma pasta por pessoa.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mesario', 'mesario', false, 15728640, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false;

drop policy if exists "mesario_fotos_select" on storage.objects;
drop policy if exists "mesario_fotos_insert" on storage.objects;
drop policy if exists "mesario_fotos_update" on storage.objects;
drop policy if exists "mesario_fotos_delete" on storage.objects;
create policy "mesario_fotos_select" on storage.objects for select to authenticated using (bucket_id = 'mesario' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "mesario_fotos_insert" on storage.objects for insert to authenticated with check (bucket_id = 'mesario' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "mesario_fotos_update" on storage.objects for update to authenticated using (bucket_id = 'mesario' and (storage.foldername(name))[1] = (select auth.uid())::text) with check (bucket_id = 'mesario' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "mesario_fotos_delete" on storage.objects for delete to authenticated using (bucket_id = 'mesario' and (storage.foldername(name))[1] = (select auth.uid())::text);
