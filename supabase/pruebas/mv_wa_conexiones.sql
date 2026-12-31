-- Réplica mínima en una base vacía; NO correr en producción.
\set ON_ERROR_STOP 1
create role anon; create role authenticated; create role service_role;
create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
create schema vault; create table vault.s (id uuid primary key default gen_random_uuid(), v text);
create function vault.create_secret(a text, b text, c text) returns uuid language sql as $$ insert into vault.s (v) values (a) returning id $$;
create function vault.update_secret(i uuid, a text) returns void language sql as $$ update vault.s set v = a where id = i $$;
grant usage on schema auth, public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated;
create table mv_agencias (nombre text, estado text); create table mv_admins (user_id uuid);
create table mv_negocio_miembros (user_id uuid, agencia text);
create function mv_soy_admin() returns boolean language sql stable security definer as $$ select exists (select 1 from mv_admins where user_id = auth.uid()) $$;
insert into mv_agencias values ('A','activa'),('B','activa'),('C','pausada');
insert into mv_admins values ('00000000-0000-0000-0000-000000000001');
insert into mv_negocio_miembros values ('00000000-0000-0000-0000-000000000002','A');
\ir ../mv_wa_conexiones.sql
\ir ../mv_wa_conexiones.sql
set role service_role;
select mv_wa_guardar('A','11111','22222',null,'+52','Ag',true,'tok1',now()+interval '60 days',null);
select mv_wa_guardar('A','11111','22222',null,'+52','Ag',true,'tok2',now()-interval '1 day',null);
select mv_wa_guardar('A','11111','33333',null,'+53','Ag2',false,'tok3',null,null);
do $$ begin perform mv_wa_guardar('B','11111','44444',null,null,null,true,'x',null,null); raise exception 'FALLO'; exception when others then if sqlerrm <> 'OTRA_AGENCIA' then raise; end if; end $$;
do $$ begin perform mv_wa_guardar('C','55555','66666',null,null,null,true,'x',null,null); raise exception 'FALLO'; exception when others then if sqlerrm = 'FALLO' then raise; end if; end $$;
reset role;
do $$ begin
  assert (select count(*) from mv_wa_conexiones) = 2; assert (select count(*) from vault.s) = 2; assert exists (select 1 from vault.s where v = 'tok2');
end $$;
set role authenticated;
set t.uid = '00000000-0000-0000-0000-000000000002';
do $$ declare j jsonb := mv_wa_estado(); begin
  assert jsonb_array_length(j) = 1 and j->0->>'agencia' = 'A'; assert j->0->'numeros'->0->>'estado' = 'vencida'; assert j->0->'numeros'->1->>'estado' = 'falta_registro';
  assert j::text !~ 'token|tok[0-9]|waba';
end $$;
do $$ begin perform 1 from mv_wa_conexiones; raise exception 'FALLO'; exception when insufficient_privilege then null; end $$;
do $$ begin perform mv_wa_guardar('A','1','2',null,null,null,true,'x',null,null); raise exception 'FALLO'; exception when insufficient_privilege then null; end $$;
set t.uid = '00000000-0000-0000-0000-000000000001'; do $$ begin assert jsonb_array_length(mv_wa_estado()) = 2; end $$;
set t.uid = '00000000-0000-0000-0000-000000000009'; do $$ begin assert mv_wa_estado() = '[]'::jsonb; end $$;
set role anon; do $$ begin perform mv_wa_estado(); raise exception 'FALLO'; exception when insufficient_privilege then null; end $$;
\echo TODO BIEN
