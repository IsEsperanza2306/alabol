-- Réplica mínima en una base vacía; NO correr en producción.
\set ON_ERROR_STOP 1
create role anon; create role authenticated; create role service_role;
create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
create schema vault; create table vault.s (id uuid primary key default gen_random_uuid(), v text);
create view vault.decrypted_secrets as select id, v as decrypted_secret from vault.s;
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
reset role;
\ir ../mv_wa_receptor.sql
\ir ../mv_wa_receptor.sql
\ir ../mv_wa_borrados.sql
set role service_role;
do $$ declare v uuid; j jsonb; begin
  v := mv_wa_guardar('B','71111','72222',null,'+52 1 55 1111 2222','B',true,'tokB',null,null);
  assert mv_wa_recibir('71111','72222','[{"id":"x","telefono":"5215500000001","direccion":"entrante","tipo":"text","ts":1798700000}]') = 0, 'sin activar no guarda';
  assert mv_wa_activar(v,'A') is null, 'otra agencia';
  j := mv_wa_activar(v,'B'); assert not (j->>'pedir_historial')::boolean and j->>'token' = 'tokB', 'sin permiso';
  perform mv_wa_autorizar('B',true,'Ana Pérez','Gerente','v1','00000000-0000-0000-0000-000000000001');
  assert (mv_wa_activar(v,'B')->>'pedir_historial')::boolean; assert not (mv_wa_activar(v,'B')->>'pedir_historial')::boolean, 'solo una vez';
  perform mv_wa_activar_fallo(v,false,true); assert (mv_wa_activar(v,'B')->>'pedir_historial')::boolean, 'reintento';
  assert mv_wa_recibir('99999','72222','[{"id":"x","telefono":"5215500000001","direccion":"entrante","tipo":"text","ts":1798700000}]') = 0, 'cuenta ajena';
  -- cliente 1: contestado a los 5 min; 2: nunca; 3: espera 20 min y vuelve a escribir; propio: se ignora
  assert mv_wa_recibir('71111','72222', (select jsonb_agg(jsonb_build_object('id',i,'telefono',t,'direccion',d,'tipo','text','ts',extract(epoch from now())::bigint - s)) from (values
    ('m1','5215500000001','entrante',9000),('m2','525500000001','entrante',8940),('m3','525500000001','saliente',8700),
    ('m4','525500000002','entrante',5000),('m5','525500000003','entrante',5000),('m6','525500000003','saliente',3800),('m7','525500000003','entrante',100),
    ('m8','525511112222','entrante',50),('m1','5215500000001','entrante',9000)) as q(i,t,d,s))) = 7;
  assert mv_wa_recibir('71111','72222','[{"id":"m4","telefono":"525500000002","direccion":"entrante","tipo":"text","ts":1798700000}]') = 0, 'repetido';
  assert mv_wa_recibir('71111','72222','[{"id":"h1","telefono":"525500000009","direccion":"entrante","tipo":"media_placeholder","ts":1790000000}]',true) = 1;
  assert mv_wa_recibir('71111','72222','[{"id":"h1","telefono":"525500000009","direccion":"entrante","tipo":"image","ts":1790000000}]',true) = 1;
  perform mv_wa_historial_avance('71111','72222',55,false); perform mv_wa_historial_avance('71111','72222',20,false);
end $$;
reset role;
do $$ begin assert (select historial_progreso = 55 and historial = 'recibiendo' from mv_wa_conexiones where phone_number_id = '72222'); assert (select tipo = 'image' from mv_wa_agencia_mensajes where message_id = 'h1'); end $$;
set role authenticated; set t.uid = '00000000-0000-0000-0000-000000000001';
do $$ declare j jsonb; begin
  j := mv_wa_resumen('B'); raise notice '%', j;
  assert (j->>'conversaciones')::int = 3 and (j->>'sin_contestar')::int = 1 and (j->>'en_espera')::int = 2;
  assert (j->>'mediana_min')::numeric = 12.5 and (j->>'en_10_min')::int = 50; assert j->'pendientes'->0->>'telefono' = '525500000002';
  assert (mv_wa_resumen('B',true)->>'sin_contestar')::int = 1;
end $$;
select mv_wa_excluir('B','55 0000 0002');
do $$ begin assert (mv_wa_resumen('B')->>'conversaciones')::int = 2; end $$;
do $$ begin perform 1 from mv_wa_agencia_mensajes; raise exception 'FALLO'; exception when insufficient_privilege then null; end $$;
do $$ begin perform mv_wa_activar(gen_random_uuid(),'B'); raise exception 'FALLO'; exception when insufficient_privilege then null; end $$;
set t.uid = '00000000-0000-0000-0000-000000000002';
do $$ begin perform mv_wa_resumen('B'); raise exception 'FALLO'; exception when insufficient_privilege then null; end $$;
do $$ begin perform mv_wa_excluir('B','525500000003'); raise exception 'FALLO'; exception when insufficient_privilege then null; end $$;
set t.uid = '00000000-0000-0000-0000-000000000001'; select mv_wa_revocar_historial('B');
reset role; set role service_role;
do $$ begin
  assert mv_wa_recibir('71111','72222','[{"id":"n","telefono":"525500000002","direccion":"entrante","tipo":"text","ts":1798700000}]') = 0, 'excluido';
  assert mv_wa_recibir('71111','72222','[{"id":"h2","telefono":"525500000009","direccion":"entrante","tipo":"text","ts":1790000000}]',true) = 0, 'revocado';
end $$;
reset role;
do $$ begin assert not exists (select 1 from mv_wa_agencia_mensajes where historial); assert mv_wa_limpiar() = 0;
  update mv_wa_agencia_mensajes set enviado_at = now() - interval '13 months' where message_id = 'm1'; assert mv_wa_limpiar() = 1; end $$;
-- Desconexión desde el teléfono
update mv_wa_conexiones set revisada_at = now() - interval '1 hour' where phone_number_id = '72222';
set role service_role;
do $$ declare r record; begin
  select * into r from mv_wa_por_revisar(array['B']); assert r.phone = '72222' and r.token = 'tokB';
  assert not exists (select 1 from mv_wa_por_revisar(array['B'])), 'cada 10 minutos';
  perform mv_wa_revisada(r.id, r.conectada_at - interval '1 second', false);
end $$;
reset role;
do $$ declare c mv_wa_conexiones; begin
  select * into c from mv_wa_conexiones where phone_number_id = '72222'; assert c.estado = 'conectada', 'se reconectó mientras tanto';
  perform mv_wa_revisada(c.id, c.conectada_at, false); assert (select estado from mv_wa_conexiones where id = c.id) = 'desconectada';
  assert mv_wa_estado()::text ~ 'desconectada'; assert mv_wa_activar(c.id, 'B') is null;
  update mv_wa_conexiones set revisada_at = null where id = c.id; assert exists (select 1 from mv_wa_por_revisar(array['B'])), 'puede volver';
  perform mv_wa_revisada(c.id, c.conectada_at, true); assert (select estado from mv_wa_conexiones where id = c.id) = 'conectada';
  assert not exists (select 1 from mv_wa_por_revisar(array[]::text[]));
end $$;
set role authenticated;
do $$ begin perform mv_wa_por_revisar(array['B']); raise exception 'FALLO'; exception when insufficient_privilege then null; end $$;
\echo TODO BIEN
