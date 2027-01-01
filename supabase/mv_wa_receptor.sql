-- Mensajes de los números de cada agencia, separados del número central 4303.
-- PENDIENTE de aplicar en producción. Va después de mv_wa_conexiones.sql. No toca mv_mensajes, mv_leads ni mv-webhook-meta.
-- Se guarda quién, cuándo, en qué sentido y de qué tipo. NUNCA el texto, los archivos ni el nombre del contacto.
begin;

-- Mismo teléfono con o sin el 1 que WhatsApp agrega a los celulares de México.
create or replace function public.mv_wa_tel(t text) returns text language sql immutable set search_path = public, pg_temp as $$
  select regexp_replace(regexp_replace(coalesce(t, ''), '\D', '', 'g'), '^(?:521)?(\d{10})$', '52\1');
$$;

-- Prueba de quién autorizó qué, con la versión del texto que vio.
create table if not exists public.mv_wa_autorizaciones (
  id bigint generated always as identity primary key,
  agencia text not null, historial boolean not null, nombre text not null, cargo text not null,
  version text not null, usuario uuid not null,
  created_at timestamptz not null default now(), revocada_at timestamptz
);
create table if not exists public.mv_wa_agencia_mensajes (
  id bigint generated always as identity primary key,
  conexion_id uuid not null references public.mv_wa_conexiones (id) on delete cascade,
  message_id text not null, telefono text not null,
  direccion text not null check (direccion in ('entrante', 'saliente')),
  tipo text not null, enviado_at timestamptz not null, historial boolean not null default false,
  unique (conexion_id, message_id)
);
create index if not exists mv_wa_agencia_mensajes_conv on public.mv_wa_agencia_mensajes (conexion_id, telefono, enviado_at);
-- Personas que pidieron no ser tratadas o chats que no son de clientes.
create table if not exists public.mv_wa_excluidos (
  agencia text not null, telefono text not null, created_at timestamptz not null default now(), primary key (agencia, telefono)
);
alter table public.mv_wa_autorizaciones enable row level security;
alter table public.mv_wa_agencia_mensajes enable row level security;
alter table public.mv_wa_excluidos enable row level security;
revoke all on public.mv_wa_autorizaciones, public.mv_wa_agencia_mensajes, public.mv_wa_excluidos from public, anon, authenticated;

---------- Solo para las funciones del servidor ----------
create or replace function public.mv_wa_autorizar(p_agencia text, p_historial boolean, p_nombre text, p_cargo text, p_version text, p_usuario uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if length(trim(coalesce(p_nombre, ''))) < 3 or length(trim(coalesce(p_cargo, ''))) < 3 then raise exception 'Falta nombre o cargo'; end if;
  insert into mv_wa_autorizaciones (agencia, historial, nombre, cargo, version, usuario)
  values (p_agencia, coalesce(p_historial, false), left(trim(p_nombre), 120), left(trim(p_cargo), 80), p_version, p_usuario);
end $$;

-- Entrega lo necesario para activar una conexión y aparta el historial, que Meta solo deja pedir una vez y en 24 horas.
create or replace function public.mv_wa_activar(p_conexion uuid, p_agencia text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c mv_wa_conexiones; v_hist boolean; v_token text;
begin
  select * into c from mv_wa_conexiones where id = p_conexion and agencia = p_agencia for update;
  if c.id is null or c.estado <> 'conectada' or not c.coexistencia then return null; end if;
  select decrypted_secret into v_token from vault.decrypted_secrets where id = c.token_secreto;
  v_hist := c.historial = 'no_pedido' and c.conectada_at > now() - interval '23 hours 50 minutes'
    and coalesce((select a.historial and a.revocada_at is null from mv_wa_autorizaciones a where a.agencia = p_agencia order by a.id desc limit 1), false);
  update mv_wa_conexiones set receptor_desde = coalesce(receptor_desde, now()),
    historial = case when v_hist then 'pedido' else historial end, updated_at = now() where id = c.id;
  return jsonb_build_object('waba', c.waba_id, 'phone', c.phone_number_id, 'token', v_token, 'pedir_historial', v_hist);
end $$;

-- Deshace lo apartado cuando Meta contestó que no.
create or replace function public.mv_wa_activar_fallo(p_conexion uuid, p_suscripcion boolean, p_historial boolean) returns void
language sql security definer set search_path = public, pg_temp as $$
  update mv_wa_conexiones set receptor_desde = case when p_suscripcion then null else receptor_desde end,
    historial = case when p_historial and historial = 'pedido' then 'no_pedido' else historial end, updated_at = now() where id = p_conexion;
$$;

-- Guarda un lote. Lo que no sea de un número conectado y activo se descarta.
create or replace function public.mv_wa_recibir(p_waba text, p_phone text, p_mensajes jsonb, p_historial boolean default false) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare c mv_wa_conexiones; n int;
begin
  select * into c from mv_wa_conexiones where phone_number_id = p_phone and waba_id = p_waba and receptor_desde is not null;
  if c.id is null or (p_historial and c.historial not in ('pedido', 'recibiendo', 'completo')) then return 0; end if;
  insert into mv_wa_agencia_mensajes as g (conexion_id, message_id, telefono, direccion, tipo, enviado_at, historial)
  select distinct on (x.id) c.id, x.id, mv_wa_tel(x.telefono), x.direccion, left(x.tipo, 40), to_timestamp(x.ts), p_historial
  from jsonb_to_recordset(p_mensajes) as x(id text, telefono text, direccion text, tipo text, ts bigint)
  where mv_wa_tel(x.telefono) <> '' and mv_wa_tel(x.telefono) <> mv_wa_tel(c.telefono)
    and not exists (select 1 from mv_wa_excluidos e where e.agencia = c.agencia and e.telefono = mv_wa_tel(x.telefono))
  on conflict (conexion_id, message_id) do update set tipo = excluded.tipo where g.tipo = 'media_placeholder';
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.mv_wa_historial_avance(p_waba text, p_phone text, p_progreso int, p_rechazado boolean) returns void
language sql security definer set search_path = public, pg_temp as $$
  update mv_wa_conexiones set
    historial = case when p_rechazado then 'rechazado' when greatest(historial_progreso, p_progreso) >= 100 then 'completo' else 'recibiendo' end,
    historial_progreso = greatest(historial_progreso, least(coalesce(p_progreso, 0), 100)), updated_at = now()
  where phone_number_id = p_phone and waba_id = p_waba and historial in ('pedido', 'recibiendo');
$$;

-- Meta avisa de las desconexiones solo al receptor central, que no se toca; por eso se le pregunta a Meta.
-- Aparta las conexiones que toca revisar (máximo una vez cada 10 minutos). Las desconectadas también: pueden volver solas.
create or replace function public.mv_wa_por_revisar(p_agencias text[]) returns table (id uuid, phone text, token text, conectada_at timestamptz)
language sql security definer set search_path = public, pg_temp as $$
  with t as (
    update mv_wa_conexiones c set revisada_at = now()
    where c.agencia = any (p_agencias) and c.coexistencia and c.estado in ('conectada', 'desconectada')
      and (c.token_expira_at is null or c.token_expira_at > now()) and (c.revisada_at is null or c.revisada_at < now() - interval '10 minutes')
    returning c.id, c.phone_number_id, c.token_secreto, c.conectada_at)
  select t.id, t.phone_number_id, s.decrypted_secret, t.conectada_at from t join vault.decrypted_secrets s on s.id = t.token_secreto;
$$;

-- Guarda lo que contestó Meta, salvo que la agencia se haya vuelto a conectar mientras tanto.
create or replace function public.mv_wa_revisada(p_conexion uuid, p_conectada_at timestamptz, p_activa boolean) returns void
language sql security definer set search_path = public, pg_temp as $$
  update mv_wa_conexiones set estado = case when p_activa then 'conectada' else 'desconectada' end, updated_at = now()
  where id = p_conexion and conectada_at = p_conectada_at and estado = case when p_activa then 'desconectada' else 'conectada' end;
$$;

-- Conservación: historial 90 días, mensajes nuevos 12 meses, números desconectados 30 días.
create or replace function public.mv_wa_limpiar() returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  delete from mv_wa_agencia_mensajes g using mv_wa_conexiones c where c.id = g.conexion_id and (
    (g.historial and c.conectada_at < now() - interval '90 days')
    or (not g.historial and g.enviado_at < now() - interval '12 months')
    or (c.estado = 'desconectada' and c.updated_at < now() - interval '30 days'));
  get diagnostics n = row_count; return n;
end $$;

---------- Para la gerencia de la agencia ----------
-- Medición. "Sin contestar" = ningún mensaje de la agencia; "en espera" = el último mensaje fue del cliente (puede ser un "gracias").
create or replace function public.mv_wa_resumen(p_agencia text, p_historial boolean default false, p_dias int default 30) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if p_agencia not in (select mv_wa_mis_agencias()) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return (
    with m as (
      select g.conexion_id, g.telefono, g.direccion, g.enviado_at,
        lag(g.direccion) over w as previa,
        min(g.enviado_at) filter (where g.direccion = 'saliente') over (w rows between current row and unbounded following) as respuesta,
        row_number() over (partition by g.conexion_id, g.telefono order by g.enviado_at desc, g.id desc) as atras
      from mv_wa_agencia_mensajes g join mv_wa_conexiones c on c.id = g.conexion_id
      where c.agencia = p_agencia and g.historial = p_historial
        and (p_historial or g.enviado_at > now() - make_interval(days => least(greatest(p_dias, 1), 365)))
      window w as (partition by g.conexion_id, g.telefono order by g.enviado_at, g.id)
    ), conv as (
      select conexion_id, telefono, bool_or(direccion = 'saliente') as contestada, max(direccion) filter (where atras = 1) as ultima,
        max(enviado_at) as ultimo_at
      from m group by 1, 2 having bool_or(direccion = 'entrante')
    ), esperas as (
      select extract(epoch from respuesta - enviado_at) / 60 as minutos from m
      where direccion = 'entrante' and previa is distinct from 'entrante' and respuesta is not null
    )
    select jsonb_build_object(
      'conversaciones', (select count(*) from conv),
      'sin_contestar', (select count(*) from conv where not contestada),
      'en_espera', (select count(*) from conv where ultima = 'entrante'),
      'mediana_min', (select round((percentile_cont(0.5) within group (order by minutos))::numeric, 1) from esperas),
      'en_10_min', (select round(100.0 * count(*) filter (where minutos <= 10) / nullif(count(*), 0)) from esperas),
      'pendientes', (select coalesce(jsonb_agg(jsonb_build_object('telefono', telefono, 'desde', ultimo_at, 'nunca', not contestada) order by contestada, ultimo_at desc), '[]'::jsonb)
        from (select * from conv where ultima = 'entrante' order by contestada, ultimo_at desc limit 20) p)));
end $$;

-- Saca a una persona de la medición, borra lo suyo y no vuelve a guardarla.
create or replace function public.mv_wa_excluir(p_agencia text, p_telefono text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_agencia not in (select mv_wa_mis_agencias()) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if length(mv_wa_tel(p_telefono)) < 10 then raise exception 'Teléfono inválido'; end if;
  insert into mv_wa_excluidos values (p_agencia, mv_wa_tel(p_telefono)) on conflict do nothing;
  delete from mv_wa_agencia_mensajes g using mv_wa_conexiones c
    where c.id = g.conexion_id and c.agencia = p_agencia and g.telefono = mv_wa_tel(p_telefono);
end $$;

-- Retira el permiso del historial y borra lo recibido.
create or replace function public.mv_wa_revocar_historial(p_agencia text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_agencia not in (select mv_wa_mis_agencias()) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  update mv_wa_autorizaciones set revocada_at = now() where agencia = p_agencia and historial and revocada_at is null;
  update mv_wa_conexiones set historial = 'revocado', updated_at = now() where agencia = p_agencia and historial <> 'no_pedido';
  delete from mv_wa_agencia_mensajes g using mv_wa_conexiones c where c.id = g.conexion_id and c.agencia = p_agencia and g.historial;
end $$;

revoke all on function public.mv_wa_tel(text), public.mv_wa_autorizar(text, boolean, text, text, text, uuid), public.mv_wa_activar(uuid, text),
  public.mv_wa_activar_fallo(uuid, boolean, boolean), public.mv_wa_recibir(text, text, jsonb, boolean),
  public.mv_wa_por_revisar(text[]), public.mv_wa_revisada(uuid, timestamptz, boolean),
  public.mv_wa_historial_avance(text, text, int, boolean), public.mv_wa_limpiar() from public, anon, authenticated;
grant execute on function public.mv_wa_autorizar(text, boolean, text, text, text, uuid), public.mv_wa_activar(uuid, text),
  public.mv_wa_activar_fallo(uuid, boolean, boolean), public.mv_wa_recibir(text, text, jsonb, boolean),
  public.mv_wa_por_revisar(text[]), public.mv_wa_revisada(uuid, timestamptz, boolean),
  public.mv_wa_historial_avance(text, text, int, boolean), public.mv_wa_limpiar() to service_role;
revoke all on function public.mv_wa_resumen(text, boolean, int), public.mv_wa_excluir(text, text), public.mv_wa_revocar_historial(text) from public, anon;
grant execute on function public.mv_wa_resumen(text, boolean, int), public.mv_wa_excluir(text, text), public.mv_wa_revocar_historial(text) to authenticated;

commit;
