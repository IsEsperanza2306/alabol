-- Módulos: fechas y recompra, club de fidelidad, seminuevos y créditos. Solo agrega.
-- Todo se lee y escribe por funciones con permiso; las tablas quedan cerradas (RLS sin políticas).

create table if not exists mv_cliente_datos (
  lead_id uuid primary key references mv_leads(id) on delete cascade,
  cumpleanos date check (cumpleanos between date '1920-01-01' and date '2020-12-31'),
  updated_at timestamptz not null default now());

create table if not exists mv_recompra_toques (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references mv_leads(id) on delete cascade,
  motivo text not null check (motivo in ('cumpleanos','aniversario','fin_credito','renovacion')),
  fecha date not null,
  estado text not null default 'pendiente' check (estado in ('pendiente','contactado','interesado','no_interesado','recompro')),
  nota text, actualizado_at timestamptz, created_at timestamptz not null default now(),
  unique (lead_id, motivo, fecha));

create table if not exists mv_club_movimientos (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references mv_leads(id) on delete cascade,
  puntos integer not null check (puntos <> 0),
  concepto text not null, llave text, creado_por uuid, created_at timestamptz not null default now(),
  unique (lead_id, llave));

create table if not exists mv_club_premios (
  id uuid primary key default gen_random_uuid(),
  agencia text not null, nombre text not null, puntos integer not null check (puntos > 0),
  activo boolean not null default true, created_at timestamptz not null default now());

create table if not exists mv_unidades (
  id uuid primary key default gen_random_uuid(),
  agencia text not null,
  toma_id uuid unique references mv_tomas(id) on delete set null,
  marca text, modelo text not null, version text, anio integer check (anio between 1950 and 2100),
  km integer check (km >= 0), placas text,
  etapa text not null default 'por_llegar' check (etapa in ('por_llegar','inspeccion','reacondicionamiento','en_venta','apartado','vendido','baja')),
  costo_compra numeric(12,2) check (costo_compra >= 0),
  precio_venta_objetivo numeric(12,2) check (precio_venta_objetivo >= 0),
  precio_venta numeric(12,2) check (precio_venta >= 0),
  comprador text, fecha_toma date not null default ((now() at time zone 'America/Mexico_City')::date), fecha_venta date, notas text,
  etapa_cambio_at timestamptz not null default now(), created_at timestamptz not null default now(), updated_at timestamptz not null default now());

create table if not exists mv_unidad_gastos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references mv_unidades(id) on delete cascade,
  concepto text not null, monto numeric(12,2) not null check (monto > 0),
  fecha date not null default ((now() at time zone 'America/Mexico_City')::date), creado_por uuid, created_at timestamptz not null default now());

create table if not exists mv_unidad_eventos (
  id bigint generated always as identity primary key,
  unidad_id uuid not null references mv_unidades(id) on delete cascade,
  texto text not null, actor uuid, created_at timestamptz not null default now());

create table if not exists mv_creditos (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references mv_leads(id) on delete cascade,
  institucion text not null,
  monto numeric(12,2) check (monto >= 0), enganche numeric(12,2) check (enganche >= 0),
  plazo_meses integer check (plazo_meses between 1 and 120),
  comision numeric(12,2) check (comision >= 0),
  etapa text not null default 'documentos' check (etapa in ('documentos','enviada','analisis','condicionada','aprobada','rechazada','firmada','cancelada')),
  documentos jsonb not null default '{}', nota text,
  etapa_cambio_at timestamptz not null default now(), created_at timestamptz not null default now());

create table if not exists mv_credito_eventos (
  id bigint generated always as identity primary key,
  credito_id uuid not null references mv_creditos(id) on delete cascade,
  texto text not null, actor uuid, created_at timestamptz not null default now());

alter table mv_cliente_datos enable row level security;
alter table mv_recompra_toques enable row level security;
alter table mv_club_movimientos enable row level security;
alter table mv_club_premios enable row level security;
alter table mv_unidades enable row level security;
alter table mv_unidad_gastos enable row level security;
alter table mv_unidad_eventos enable row level security;
alter table mv_creditos enable row level security;
alter table mv_credito_eventos enable row level security;

insert into mv_config(clave, valor, nota) values
 ('club', '{"activa":true,"bienvenida":500,"por_servicio":200,"referido":1000,"plata":1000,"oro":3000}', 'Club de fidelidad: puntos y niveles')
on conflict (clave) do nothing;

-- ¿Puedo ver o mover a este cliente? Su asesor, el gerente de su agencia o el admin.
create or replace function mv_lead_permiso(p_lead uuid) returns mv_leads
language plpgsql security definer set search_path = public, pg_temp as $$
declare l mv_leads;
begin
  select * into l from mv_leads where id = p_lead;
  if l.id is null or not (mv_es_mio(l.asesor_id) or mv_es_de_mi_negocio(l.asesor_id) or mv_gestiono_agencia(l.agencia)) then
    raise exception 'No tienes acceso a este cliente.'; end if;
  return l;
end $$;

-- Próxima vez que cae un día y mes (cumpleaños, aniversario)
create or replace function mv_proxima_fecha(p date, p_desde date) returns date
language sql immutable as $$
  select case when f >= p_desde then f else (p + make_interval(years => extract(year from p_desde)::int - extract(year from p)::int + 1))::date end
  from (select (p + make_interval(years => extract(year from p_desde)::int - extract(year from p)::int))::date f) x;
$$;

-- Oportunidades vigentes por cliente entregado
create or replace function mv_recompra_oportunidades()
returns table(lead_id uuid, motivo text, fecha date)
language sql stable security definer set search_path = public, pg_temp as $$
  with h as (select (now() at time zone 'America/Mexico_City')::date hoy),
  c as (select a.lead_id, a.fecha_entrega, a.credito_hasta, d.cumpleanos
        from mv_autos a join mv_leads l on l.id = a.lead_id left join mv_cliente_datos d on d.lead_id = a.lead_id
        where a.estado = 'activo' and l.etapa = 'vendido' and not coalesce(l.opt_out,false))
  select c.lead_id, 'cumpleanos', mv_proxima_fecha(c.cumpleanos, h.hoy) from c, h
    where c.cumpleanos is not null and mv_proxima_fecha(c.cumpleanos, h.hoy) <= h.hoy + 15
  union all
  select c.lead_id, 'aniversario', mv_proxima_fecha(c.fecha_entrega, h.hoy) from c, h
    where mv_proxima_fecha(c.fecha_entrega, h.hoy) <= h.hoy + 15 and mv_proxima_fecha(c.fecha_entrega, h.hoy) > c.fecha_entrega
  union all
  select c.lead_id, 'fin_credito', c.credito_hasta from c, h
    where c.credito_hasta between h.hoy - 30 and h.hoy + 180
  union all
  select c.lead_id, 'renovacion', (c.fecha_entrega + interval '36 months')::date from c, h
    where (c.fecha_entrega + interval '36 months')::date <= h.hoy + 90;
$$;

-- Corrida diaria: deja la oportunidad registrada y le pone tarea al asesor. No manda nada al cliente.
create or replace function mv_recompra_correr() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare x record; n int := 0; l mv_leads; v_id uuid;
begin
  for x in select * from mv_recompra_oportunidades() loop
    v_id := null;
    insert into mv_recompra_toques(lead_id, motivo, fecha) values (x.lead_id, x.motivo, x.fecha)
    on conflict do nothing returning id into v_id;
    if v_id is null then continue; end if;
    select * into l from mv_leads where id = x.lead_id;
    if l.asesor_id is not null then
      insert into mv_tareas(asesor_id, lead_id, tipo, titulo, vence_at, auto)
      values (l.asesor_id, l.id, 'recompra_' || x.motivo,
        case x.motivo when 'cumpleanos' then 'Cumpleaños el ' || to_char(x.fecha,'DD/MM') || ': felicítalo'
          when 'aniversario' then 'Aniversario de su auto el ' || to_char(x.fecha,'DD/MM') || ': salúdalo'
          when 'fin_credito' then 'Termina su crédito el ' || to_char(x.fecha,'DD/MM/YYYY') || ': ofrécele renovar'
          else 'Su auto cumple 3 años: ofrécele cambiarlo' end || ' · ' || coalesce(nullif(l.nombre,''), l.folio),
        now() + interval '8 hours', false);
      n := n + 1;
    end if;
  end loop;
  return jsonb_build_object('tareas', n);
end $$;

create or replace function mv_recompra_panel(p_agencia text default null) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with o as (select * from mv_recompra_oportunidades())
  select coalesce(jsonb_agg(to_jsonb(q) order by q.proxima nulls last, q.cliente), '[]') from (
    select l.id lead_id, l.nombre cliente, l.folio, l.whatsapp, coalesce(l.opt_out,false) baja, s.nombre asesor,
      a.modelo, a.anio, a.fecha_entrega, a.credito_hasta, d.cumpleanos,
      (select min(o.fecha) from o where o.lead_id = l.id) proxima,
      (select coalesce(jsonb_agg(jsonb_build_object('motivo', o.motivo, 'fecha', o.fecha, 'estado', coalesce(t.estado,'pendiente')) order by o.fecha), '[]')
         from o left join mv_recompra_toques t on t.lead_id = o.lead_id and t.motivo = o.motivo and t.fecha = o.fecha where o.lead_id = l.id) oportunidades
    from mv_autos a join mv_leads l on l.id = a.lead_id left join mv_asesores s on s.id = a.asesor_id left join mv_cliente_datos d on d.lead_id = l.id
    where a.estado = 'activo' and l.etapa = 'vendido' and (p_agencia is null or a.agencia = p_agencia)
      and (mv_es_mio(a.asesor_id) or mv_es_de_mi_negocio(a.asesor_id))
  ) q;
$$;

create or replace function mv_recompra_marcar(p_lead uuid, p_motivo text, p_fecha date, p_estado text, p_nota text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform mv_lead_permiso(p_lead);
  insert into mv_recompra_toques(lead_id, motivo, fecha, estado, nota, actualizado_at)
  values (p_lead, p_motivo, p_fecha, p_estado, left(nullif(btrim(p_nota),''),500), now())
  on conflict (lead_id, motivo, fecha) do update set estado = excluded.estado, nota = coalesce(excluded.nota, mv_recompra_toques.nota), actualizado_at = now();
  if p_estado <> 'pendiente' then
    update mv_tareas set hecha_at = now() where lead_id = p_lead and tipo = 'recompra_' || p_motivo and hecha_at is null and cancelada_at is null;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function mv_cliente_cumple(p_lead uuid, p_fecha date) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform mv_lead_permiso(p_lead);
  insert into mv_cliente_datos(lead_id, cumpleanos) values (p_lead, p_fecha)
  on conflict (lead_id) do update set cumpleanos = excluded.cumpleanos, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

-- ---------- club ----------
-- Puntos automáticos: al entregar un auto y por cada servicio. Si algo falla no detiene la venta ni el servicio.
create or replace function mv_club_auto() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare c jsonb := mv_cfg('club'); v_lead uuid; v_pts int; v_llave text; v_txt text;
begin
  begin
    if not coalesce((c->>'activa')::boolean, false) then return null; end if;
    if tg_table_name = 'mv_autos' then
      v_lead := new.lead_id; v_pts := coalesce((c->>'bienvenida')::int,500); v_llave := 'bienvenida'; v_txt := 'Bienvenida al club por tu auto';
    else
      select lead_id into v_lead from mv_autos where id = new.auto_id;
      v_pts := coalesce((c->>'por_servicio')::int,200); v_llave := 'servicio:' || new.id; v_txt := 'Servicio: ' || new.tipo;
    end if;
    if v_pts > 0 then
      insert into mv_club_movimientos(lead_id, puntos, concepto, llave) values (v_lead, v_pts, v_txt, v_llave) on conflict do nothing;
    end if;
  exception when others then perform mv_alerta_sistema('club', 'puntos: ' || sqlerrm, interval '1 hour'); end;
  return null;
end $$;
create or replace trigger mv_club_auto_t after insert on mv_autos for each row execute function mv_club_auto();
create or replace trigger mv_club_serv_t after insert on mv_servicios for each row execute function mv_club_auto();

-- Socios que ya existían
insert into mv_club_movimientos(lead_id, puntos, concepto, llave) select lead_id, 500, 'Bienvenida al club por tu auto', 'bienvenida' from mv_autos where estado = 'activo' on conflict do nothing;

create or replace function mv_club_panel(p_agencia text default null) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'config', mv_cfg('club'),
    'socios', (select coalesce(jsonb_agg(to_jsonb(q) order by q.saldo desc), '[]') from (
      select l.id lead_id, l.nombre cliente, l.folio, l.whatsapp, a.agencia, a.modelo, s.nombre asesor,
        coalesce((select sum(puntos) from mv_club_movimientos m where m.lead_id = l.id),0) saldo,
        coalesce((select sum(puntos) from mv_club_movimientos m where m.lead_id = l.id and puntos > 0),0) ganados,
        (select coalesce(jsonb_agg(jsonb_build_object('puntos',puntos,'concepto',concepto,'fecha',created_at) order by created_at desc),'[]') from mv_club_movimientos m where m.lead_id = l.id) movimientos
      from mv_autos a join mv_leads l on l.id = a.lead_id left join mv_asesores s on s.id = a.asesor_id
      where a.estado = 'activo' and l.etapa = 'vendido' and (p_agencia is null or a.agencia = p_agencia)
        and (mv_es_mio(a.asesor_id) or mv_es_de_mi_negocio(a.asesor_id))) q),
    'premios', (select coalesce(jsonb_agg(to_jsonb(p) order by p.puntos), '[]') from mv_club_premios p
      where p.activo and (p_agencia is null or p.agencia = p_agencia) and mv_mi_agencia_es(p.agencia)));
$$;

create or replace function mv_club_premio_guardar(p_agencia text, p_nombre text, p_puntos int, p_id uuid default null, p_activo boolean default true) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not mv_gestiono_agencia(p_agencia) then raise exception 'Solo el gerente o el administrador cambian los premios.'; end if;
  if p_id is null then
    if nullif(btrim(p_nombre),'') is null or p_puntos is null or p_puntos <= 0 then raise exception 'Pon nombre y puntos del premio.'; end if;
    insert into mv_club_premios(agencia, nombre, puntos) values (p_agencia, left(btrim(p_nombre),120), p_puntos);
  else
    update mv_club_premios set activo = p_activo where id = p_id and agencia = p_agencia;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function mv_club_canjear(p_lead uuid, p_premio uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare l mv_leads := mv_lead_permiso(p_lead); p mv_club_premios; v_saldo int;
begin
  select * into p from mv_club_premios where id = p_premio and activo and agencia = l.agencia;
  if p.id is null then raise exception 'Ese premio no está disponible para la agencia del cliente.'; end if;
  perform pg_advisory_xact_lock(hashtext('club:' || p_lead::text));
  select coalesce(sum(puntos),0) into v_saldo from mv_club_movimientos where lead_id = p_lead;
  if v_saldo < p.puntos then raise exception 'Le faltan % puntos.', p.puntos - v_saldo; end if;
  insert into mv_club_movimientos(lead_id, puntos, concepto, creado_por) values (p_lead, -p.puntos, 'Canje: ' || p.nombre, auth.uid());
  return jsonb_build_object('ok', true, 'saldo', v_saldo - p.puntos);
end $$;

create or replace function mv_club_referido(p_lead uuid, p_referido text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare l mv_leads := mv_lead_permiso(p_lead); c jsonb := mv_cfg('club');
begin
  if not mv_gestiono_agencia(l.agencia) then raise exception 'Solo el gerente o el administrador dan puntos por referido.'; end if;
  if nullif(btrim(p_referido),'') is null then raise exception 'Escribe a quién recomendó.'; end if;
  insert into mv_club_movimientos(lead_id, puntos, concepto, llave, creado_por)
  values (p_lead, coalesce((c->>'referido')::int,1000), 'Referido: ' || left(btrim(p_referido),80), 'referido:' || mv_norm(btrim(p_referido)), auth.uid())
  on conflict do nothing;
  if not found then raise exception 'Ese referido ya se había contado.'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- seminuevos (solo gerente y administrador: lleva costos) ----------
create or replace function mv_seminuevos_panel(p_agencia text default null) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc), '[]') from (
    select u.*, (case when u.etapa = 'vendido' then u.fecha_venta else (now() at time zone 'America/Mexico_City')::date end - u.fecha_toma) dias,
      coalesce((select sum(monto) from mv_unidad_gastos g where g.unidad_id = u.id),0) gastos,
      (select coalesce(jsonb_agg(to_jsonb(g) order by g.fecha desc),'[]') from mv_unidad_gastos g where g.unidad_id = u.id) detalle_gastos,
      (select coalesce(jsonb_agg(jsonb_build_object('texto',e.texto,'fecha',e.created_at) order by e.id desc),'[]') from mv_unidad_eventos e where e.unidad_id = u.id) historia
    from mv_unidades u where (p_agencia is null or u.agencia = p_agencia) and mv_gestiono_agencia(u.agencia)
  ) q;
$$;

create or replace function mv_unidad_guardar(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u mv_unidades; v_etapa text; v_ag text;
begin
  if p_id is null then
    v_ag := nullif(btrim(p->>'agencia'),'');
    if v_ag is null or not mv_gestiono_agencia(v_ag) then raise exception 'Elige una agencia que tú administres.'; end if;
    if nullif(btrim(p->>'modelo'),'') is null then raise exception 'Falta el modelo.'; end if;
    insert into mv_unidades(agencia, modelo) values (v_ag, btrim(p->>'modelo')) returning * into u;
    insert into mv_unidad_eventos(unidad_id, texto, actor) values (u.id, 'Alta de la unidad', auth.uid());
  else
    select * into u from mv_unidades where id = p_id for update;
    if u.id is null or not mv_gestiono_agencia(u.agencia) then raise exception 'No tienes acceso a esta unidad.'; end if;
  end if;
  v_etapa := coalesce(nullif(p->>'etapa',''), u.etapa);
  if v_etapa = 'vendido' and (case when p ? 'precio_venta' then nullif(p->>'precio_venta','')::numeric else u.precio_venta end) is null then
    raise exception 'Pon el precio de venta para marcarlo vendido.'; end if;
  update mv_unidades set
    marca = case when p ? 'marca' then nullif(btrim(p->>'marca'),'') else marca end,
    modelo = coalesce(nullif(btrim(p->>'modelo'),''), modelo),
    version = case when p ? 'version' then nullif(btrim(p->>'version'),'') else version end,
    anio = case when p ? 'anio' then nullif(p->>'anio','')::int else anio end,
    km = case when p ? 'km' then nullif(p->>'km','')::int else km end,
    placas = case when p ? 'placas' then nullif(upper(btrim(p->>'placas')),'') else placas end,
    costo_compra = case when p ? 'costo_compra' then nullif(p->>'costo_compra','')::numeric else costo_compra end,
    precio_venta_objetivo = case when p ? 'precio_venta_objetivo' then nullif(p->>'precio_venta_objetivo','')::numeric else precio_venta_objetivo end,
    precio_venta = case when p ? 'precio_venta' then nullif(p->>'precio_venta','')::numeric else precio_venta end,
    comprador = case when p ? 'comprador' then nullif(btrim(p->>'comprador'),'') else comprador end,
    fecha_toma = coalesce(nullif(p->>'fecha_toma','')::date, fecha_toma),
    notas = case when p ? 'notas' then nullif(left(btrim(p->>'notas'),1000),'') else notas end,
    etapa = v_etapa,
    fecha_venta = case when v_etapa = 'vendido' then coalesce(fecha_venta, (now() at time zone 'America/Mexico_City')::date) end,
    etapa_cambio_at = case when v_etapa <> u.etapa then now() else etapa_cambio_at end,
    updated_at = now()
  where id = u.id;
  if v_etapa <> u.etapa then insert into mv_unidad_eventos(unidad_id, texto, actor) values (u.id, 'Pasa a ' || replace(v_etapa,'_',' '), auth.uid()); end if;
  return jsonb_build_object('ok', true, 'id', u.id);
end $$;

create or replace function mv_unidad_gasto(p_unidad uuid, p_concepto text, p_monto numeric) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u mv_unidades;
begin
  select * into u from mv_unidades where id = p_unidad;
  if u.id is null or not mv_gestiono_agencia(u.agencia) then raise exception 'No tienes acceso a esta unidad.'; end if;
  if nullif(btrim(p_concepto),'') is null or p_monto is null or p_monto <= 0 then raise exception 'Pon concepto y monto del gasto.'; end if;
  insert into mv_unidad_gastos(unidad_id, concepto, monto, creado_por) values (u.id, left(btrim(p_concepto),120), p_monto, auth.uid());
  return jsonb_build_object('ok', true);
end $$;

-- Un auto a cuenta que la agencia toma entra solo al inventario
create or replace function mv_unidad_desde_toma() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    if new.estado in ('tomada_agencia','comprada') and new.agencia is not null then
      insert into mv_unidades(agencia, toma_id, marca, modelo, version, anio, km)
      values (new.agencia, new.id, new.marca, coalesce(nullif(new.modelo,''), nullif(left(new.descripcion,80),''), new.folio), new.version, new.anio, new.km)
      on conflict (toma_id) do nothing;
    end if;
  exception when others then perform mv_alerta_sistema('seminuevos', 'alta desde toma: ' || sqlerrm, interval '1 hour'); end;
  return null;
end $$;
create or replace trigger mv_unidad_desde_toma_t after insert or update of estado on mv_tomas for each row execute function mv_unidad_desde_toma();

create or replace function mv_toma_a_inventario(p_toma uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare t mv_tomas;
begin
  select * into t from mv_tomas where id = p_toma;
  if t.id is null or t.agencia is null or not mv_gestiono_agencia(t.agencia) then raise exception 'No puedes pasar este auto al inventario.'; end if;
  update mv_tomas set estado = 'tomada_agencia', updated_at = now() where id = t.id;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- créditos ----------
create or replace function mv_creditos_panel(p_agencia text default null) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc), '[]') from (
    select c.*, l.nombre cliente, l.folio, l.whatsapp, l.modelo, s.nombre asesor,
      floor(extract(epoch from now() - c.etapa_cambio_at)/86400)::int dias_sin_mover,
      (select coalesce(jsonb_agg(jsonb_build_object('texto',e.texto,'fecha',e.created_at) order by e.id desc),'[]') from mv_credito_eventos e where e.credito_id = c.id) historia
    from mv_creditos c join mv_leads l on l.id = c.lead_id left join mv_asesores s on s.id = l.asesor_id
    where (p_agencia is null or l.agencia = p_agencia) and (mv_es_mio(l.asesor_id) or mv_es_de_mi_negocio(l.asesor_id))
  ) q;
$$;

create or replace function mv_credito_guardar(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c mv_creditos; v_etapa text; v_docs jsonb;
begin
  if p_id is null then
    perform mv_lead_permiso(nullif(p->>'lead_id','')::uuid);
    if nullif(btrim(p->>'institucion'),'') is null then raise exception 'Falta la financiera o banco.'; end if;
    insert into mv_creditos(lead_id, institucion) values ((p->>'lead_id')::uuid, left(btrim(p->>'institucion'),80)) returning * into c;
    insert into mv_credito_eventos(credito_id, texto, actor) values (c.id, 'Solicitud abierta con ' || c.institucion, auth.uid());
  else
    select * into c from mv_creditos where id = p_id for update;
    if c.id is null then raise exception 'No existe la solicitud.'; end if;
    perform mv_lead_permiso(c.lead_id);
  end if;
  v_etapa := coalesce(nullif(p->>'etapa',''), c.etapa);
  -- solo se guarda qué documentos se recibieron, nunca el documento
  select coalesce(jsonb_object_agg(k, coalesce((p->'documentos'->>k) = 'true', false)), '{}') into v_docs
    from unnest(array['identificacion','domicilio','ingresos','buro','solicitud']) k where p->'documentos' ? k;
  update mv_creditos set
    institucion = coalesce(nullif(left(btrim(p->>'institucion'),80),''), institucion),
    monto = case when p ? 'monto' then nullif(p->>'monto','')::numeric else monto end,
    enganche = case when p ? 'enganche' then nullif(p->>'enganche','')::numeric else enganche end,
    plazo_meses = case when p ? 'plazo_meses' then nullif(p->>'plazo_meses','')::int else plazo_meses end,
    comision = case when p ? 'comision' then nullif(p->>'comision','')::numeric else comision end,
    nota = case when p ? 'nota' then nullif(left(btrim(p->>'nota'),1000),'') else nota end,
    documentos = documentos || v_docs, etapa = v_etapa,
    etapa_cambio_at = case when v_etapa <> c.etapa then now() else etapa_cambio_at end
  where id = c.id;
  if v_etapa <> c.etapa then insert into mv_credito_eventos(credito_id, texto, actor) values (c.id, 'Pasa a ' || v_etapa, auth.uid()); end if;
  return jsonb_build_object('ok', true, 'id', c.id);
end $$;

-- permisos: nada para anónimos; las internas tampoco para usuarios
do $$ declare f text; begin
  foreach f in array array['mv_lead_permiso(uuid)','mv_recompra_oportunidades()','mv_recompra_correr()','mv_recompra_panel(text)','mv_recompra_marcar(uuid,text,date,text,text)','mv_cliente_cumple(uuid,date)','mv_club_auto()','mv_club_panel(text)','mv_club_premio_guardar(text,text,integer,uuid,boolean)','mv_club_canjear(uuid,uuid)','mv_club_referido(uuid,text)','mv_seminuevos_panel(text)','mv_unidad_guardar(uuid,jsonb)','mv_unidad_gasto(uuid,text,numeric)','mv_unidad_desde_toma()','mv_toma_a_inventario(uuid)','mv_creditos_panel(text)','mv_credito_guardar(uuid,jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['mv_recompra_panel(text)','mv_recompra_marcar(uuid,text,date,text,text)','mv_cliente_cumple(uuid,date)','mv_club_panel(text)','mv_club_premio_guardar(text,text,integer,uuid,boolean)','mv_club_canjear(uuid,uuid)','mv_club_referido(uuid,text)','mv_seminuevos_panel(text)','mv_unidad_guardar(uuid,jsonb)','mv_unidad_gasto(uuid,text,numeric)','mv_toma_a_inventario(uuid)','mv_creditos_panel(text)','mv_credito_guardar(uuid,jsonb)'] loop
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

select cron.schedule('mv_recompra_diario', '0 15 * * *', 'select public.mv_recompra_correr()');
