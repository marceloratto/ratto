-- Buona Salute: registros, originais dos exames e ligação da balança, no Supabase.
-- Cole tudo no SQL Editor e toque em Run. Pode rodar de novo: não apaga nada.
-- Se o editor avisar de "operação destrutiva", é por causa das linhas "drop policy",
-- que só trocam a regra de acesso pela mesma regra. Pode confirmar.
-- Pode ficar no mesmo projeto de outros apps: tudo aqui começa com "buona" e só abre
-- para uma conta: a primeira que entrar no Buona Salute, em até 30 minutos depois do Run.

-- 1. A dona dos dados -------------------------------------------------------------
create table if not exists public.buona_dono (
  unico   boolean primary key default true check (unico),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  desde   timestamptz not null default now()
);

-- Até quando a primeira conta pode entrar. Rodar este arquivo de novo renova o prazo.
create table if not exists public.buona_abertura (
  unico boolean primary key default true check (unico),
  ate   timestamptz not null
);
insert into public.buona_abertura (unico, ate) values (true, now() + interval '30 minutes')
on conflict (unico) do update set ate = excluded.ate;

create or replace function public.buona_e_dono() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.buona_dono d where d.user_id = (select auth.uid()))
$$;

-- A primeira conta que entra no prazo vira a dona. Depois disso, nenhuma outra entra.
-- Responde: dona, outra (já tem dona, e não é esta conta) ou fechada (sem dona, mas o prazo acabou).
create or replace function public.buona_entrar() returns text
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    return 'outra';
  end if;
  insert into public.buona_dono (user_id)
  select auth.uid() where exists (select 1 from public.buona_abertura a where now() <= a.ate)
  on conflict do nothing;
  if public.buona_e_dono() then return 'dona'; end if;
  if exists (select 1 from public.buona_dono) then return 'outra'; end if;
  return 'fechada';
end $$;

-- 2. Registros: um por linha --------------------------------------------------------
create table if not exists public.buona_registros (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id         text not null check (length(id) between 1 and 120),
  data       jsonb not null check (pg_column_size(data) < 1000000),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create or replace function public.buona_toque() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create or replace trigger buona_toque before update on public.buona_registros
  for each row execute function public.buona_toque();

-- 3. Ligação da balança: fica guardado só o resumo (hash) da chave, nunca a chave -----
create table if not exists public.buona_chaves (
  id      uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  hash    text not null unique check (hash ~ '^[0-9a-f]{64}$'),
  pessoa  text not null default 'p1' check (length(pessoa) between 1 and 60),
  criada  timestamptz not null default now(),
  usada   timestamptz
);

-- O programa da balança chama esta função com a chave do código de ligação.
-- Ela só acrescenta pesagens: não devolve, não troca e não apaga nenhum outro dado.
create or replace function public.buona_receber_peso(chave text, pontos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.buona_chaves;
  doc text;
  antigo jsonb;
  novo jsonb;
  novas int;
begin
  select c.* into k from public.buona_chaves c
   where c.hash = encode(sha256(convert_to(coalesce(chave, ''), 'UTF8')), 'hex');
  if not found then raise exception 'chave desligada'; end if;
  if pontos is null or jsonb_typeof(pontos) <> 'array' or jsonb_array_length(pontos) > 2000 then
    raise exception 'lista invalida';
  end if;
  doc := 'peso-balanca' || case when k.pessoa = 'p1' then '' else '-' || k.pessoa end;
  perform pg_advisory_xact_lock(hashtextextended(k.user_id::text || doc, 0));
  select r.data -> 'pts' into antigo from public.buona_registros r where r.user_id = k.user_id and r.id = doc;
  antigo := coalesce(antigo, '[]'::jsonb);

  with bruto as (
    select x.n,
           case when jsonb_typeof(x.e) = 'array' and jsonb_typeof(x.e -> 0) = 'string' then x.e ->> 0 end as em,
           case when jsonb_typeof(x.e) = 'array' and jsonb_typeof(x.e -> 1) = 'number' then round((x.e ->> 1)::numeric, 2) end as kg
      from jsonb_array_elements(pontos) with ordinality as x (e, n)
  ), bons as (
    select distinct on (b.em) b.em, b.kg from bruto b
     where b.em ~ '^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d$' and b.kg between 10 and 400
     order by b.em, b.n desc
  ), velhos as (
    select x.e ->> 0 as em, x.e -> 1 as kg from jsonb_array_elements(antigo) as x (e)
  ), juntos as (
    select v.em, v.kg, false as nova from velhos v
    union all
    select b.em, to_jsonb(b.kg), true from bons b where not exists (select 1 from velhos v where v.em = b.em)
  )
  select coalesce(jsonb_agg(jsonb_build_array(j.em, j.kg) order by j.em), '[]'::jsonb), count(*) filter (where j.nova)
    into novo, novas from juntos j;

  if novas > 0 then
    insert into public.buona_registros (user_id, id, data)
    values (k.user_id, doc, jsonb_build_object('k', 'mb', 'p', k.pessoa, 't', 'peso', 'src', 'Balança Lartec', 'pts', novo))
    on conflict (user_id, id) do update set data = excluded.data;
  end if;
  update public.buona_chaves c set usada = now() where c.id = k.id;
  return jsonb_build_object('novas', novas, 'total', jsonb_array_length(novo));
end $$;

-- 4. Quem pode o quê --------------------------------------------------------------
alter table public.buona_dono enable row level security;
alter table public.buona_abertura enable row level security;
alter table public.buona_registros enable row level security;
alter table public.buona_chaves enable row level security;

revoke all on public.buona_dono, public.buona_abertura, public.buona_registros, public.buona_chaves from public, anon, authenticated;
grant select, insert, update, delete on public.buona_registros to authenticated;
grant select (id, user_id, pessoa, criada, usada), insert (hash, pessoa), delete on public.buona_chaves to authenticated;

revoke all on function public.buona_e_dono(), public.buona_entrar(), public.buona_toque(), public.buona_receber_peso(text, jsonb) from public, anon, authenticated;
grant execute on function public.buona_e_dono(), public.buona_entrar() to authenticated;
grant execute on function public.buona_receber_peso(text, jsonb) to anon;

drop policy if exists "buona registros: so a dona" on public.buona_registros;
create policy "buona registros: so a dona" on public.buona_registros for all to authenticated
  using (user_id = (select auth.uid()) and (select public.buona_e_dono()))
  with check (user_id = (select auth.uid()) and (select public.buona_e_dono()));
drop policy if exists "buona chaves: so a dona" on public.buona_chaves;
create policy "buona chaves: so a dona" on public.buona_chaves for all to authenticated
  using (user_id = (select auth.uid()) and (select public.buona_e_dono()))
  with check (user_id = (select auth.uid()) and (select public.buona_e_dono()));

-- 5. Originais dos exames: espaço privado, só PDF, na pasta da dona ---------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('buona-originais', 'buona-originais', false, 33554432, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "buona originais: so a dona" on storage.objects;
create policy "buona originais: so a dona" on storage.objects for all to authenticated
  using (bucket_id = 'buona-originais' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.buona_e_dono()))
  with check (bucket_id = 'buona-originais' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.buona_e_dono()));

notify pgrst, 'reload schema';
select 'Buona Salute instalado. Entre no app em até 30 minutos.' as resultado;
