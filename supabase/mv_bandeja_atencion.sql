-- Bandeja de conversaciones y medición de la atención de asesores (28-dic-2026).
-- Solo agrega: funciones y dos triggers nuevos. No cambia funciones existentes ni el flujo de n8n.
-- Las respuestas del panel entran a mv_envios (origen 'panel') y las manda n8n como cualquier otro envío.
-- Las mediciones se calculan sobre mv_mensajes por asesor y cliente, sin depender de qué número de WhatsApp se usó.

-- 1. Contestar desde el panel
create or replace function public.mv_responder(p_lead uuid, p_texto text, p_llave uuid)
returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $f$
declare l mv_leads; a mv_asesores; v_txt text := btrim(coalesce(p_texto,'')); v_id uuid; e mv_envios; v_propio boolean;
begin
  select * into l from mv_leads where id = p_lead;
  if l.id is null or not mv_es_mio(l.asesor_id) then raise exception 'sin permiso'; end if;
  if v_txt = '' or length(v_txt) > 1000 then raise exception 'El mensaje debe tener entre 1 y 1000 caracteres'; end if;
  if coalesce(l.opt_out,false) then raise exception 'El cliente pidió no recibir mensajes'; end if;
  if length(regexp_replace(coalesce(l.whatsapp,''),'\D','','g')) < 10 then raise exception 'El cliente no tiene WhatsApp registrado'; end if;
  if not exists (select 1 from mv_mensajes m where m.lead_id = l.id and m.direccion = 'entrante' and m.enviado_at > now() - interval '23 hours 30 minutes') then
    raise exception 'Pasaron 24 horas desde su último mensaje: WhatsApp ya no permite texto libre';
  end if;
  -- en modo prueba n8n desvía todo al teléfono de prueba: no dar por atendido a un cliente que no recibió nada
  if coalesce((mv_cfg('modo_prueba'))::boolean, true)
     and right(regexp_replace(l.whatsapp,'\D','','g'),10) <> right(coalesce(mv_cfg('telefono_prueba')#>>'{}',''),10) then
    raise exception 'Modo prueba: por ahora solo se puede contestar al cliente de prueba';
  end if;
  select * into a from mv_asesores where id = l.asesor_id;
  v_propio := a.user_id is not distinct from auth.uid();
  v_id := mv_encolar_envio(jsonb_build_object('llave', 'panel:' || p_llave, 'origen', 'panel', 'lead_id', l.id, 'asesor_id', l.asesor_id,
    'destinatario_tipo', 'cliente', 'tipo', 'texto', 'texto', v_txt, 'max_intentos', 3, 'expira_at', now() + interval '1 hour',
    'detalle', jsonb_build_object('por', case when v_propio then 'asesor' else 'admin' end)));
  -- en cuanto escribe una persona, el asistente se calla
  update mv_leads set recep_paso = 'fin' where id = l.id;
  update mv_envios set estado = 'cancelado', error = 'contestó una persona', final_at = now()
   where lead_id = l.id and destinatario_tipo = 'cliente' and origen in ('recepcion','acuse') and estado in ('pendiente','reintentar');
  select * into e from mv_envios where id = v_id;
  return jsonb_build_object('id', e.id, 'estado', e.estado);
end $f$;

-- 2. Cuando WhatsApp acepta la respuesta, queda como mensaje del asesor (cuenta como contacto)
create or replace function public.mv_panel_enviado()
returns trigger language plpgsql security definer set search_path to 'public','pg_temp' as $f$
declare l mv_leads;
begin
  begin
    select * into l from mv_leads where id = new.lead_id;
    if l.id is null then return null; end if;
    insert into mv_mensajes (message_id, dedupe_key, lead_id, asesor_id, telefono, direccion, origen, tipo, cuerpo, enviado_at, emisor, envio_id)
    values (coalesce(new.proveedor_id, 'panel:' || new.id), 'panel:' || new.id, l.id, new.asesor_id,
            regexp_replace(coalesce(l.whatsapp,''),'\D','','g'), 'saliente',
            case when new.detalle->>'por' = 'admin' then 'panel-admin' else 'panel' end,
            'text', new.texto, new.created_at, 'asesor', new.id)
    on conflict do nothing;
    if not found then return null; end if;
    update mv_leads set ultimo_contacto_at = greatest(coalesce(ultimo_contacto_at, new.created_at), new.created_at),
           primer_contacto_at = coalesce(primer_contacto_at, new.created_at),
           etapa = case when etapa = 'nuevo' then 'contactado' else etapa end,
           etapa_cambio_at = case when etapa = 'nuevo' then new.created_at else etapa_cambio_at end
     where id = l.id;
    update mv_tareas set hecha_at = now()
     where lead_id = l.id and tipo in ('primer_contacto','seguimiento') and hecha_at is null and cancelada_at is null
       and vence_at <= now() + interval '1 day';
  exception when others then
    begin perform mv_alerta_sistema('bandeja', 'mv_panel_enviado: ' || sqlerrm, interval '1 hour'); exception when others then null; end;
  end;
  return null;
end $f$;
create or replace trigger mv_envios_panel_t after update of estado on public.mv_envios
  for each row when (new.origen = 'panel' and new.estado in ('aceptado','entregado','leido') and old.estado is distinct from new.estado)
  execute function public.mv_panel_enviado();

-- 3. Segundos dentro del horario de atención entre dos momentos
create or replace function public.mv_segundos_habiles(p_de timestamptz, p_a timestamptz)
returns integer language sql stable set search_path to 'public','pg_temp' as $f$
  select coalesce(sum(greatest(0, extract(epoch from
           least(p_a, (d::date + h.cierra) at time zone h.zona) - greatest(p_de, (d::date + h.abre) at time zone h.zona)))), 0)::int
    from mv_horario_de('*') h,
         generate_series((p_de at time zone h.zona)::date, least((p_a at time zone h.zona)::date, (p_de at time zone h.zona)::date + 60), interval '1 day') d
   where extract(isodow from d)::int = any(h.dias)
     and not exists (select 1 from mv_festivos f where f.fecha = d::date and f.agencia = '*')
$f$;

-- 4. Una conversación completa
create or replace function public.mv_conversacion(p_lead uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public','pg_temp' as $f$
declare l mv_leads; v_ult timestamptz; v_bloq boolean;
begin
  select * into l from mv_leads where id = p_lead;
  if l.id is null or not (mv_es_mio(l.asesor_id) or mv_es_de_mi_negocio(l.asesor_id)) then raise exception 'sin permiso'; end if;
  select max(enviado_at) into v_ult from mv_mensajes where lead_id = l.id and direccion = 'entrante';
  v_bloq := coalesce((mv_cfg('modo_prueba'))::boolean, true)
       and right(regexp_replace(coalesce(l.whatsapp,''),'\D','','g'),10) <> right(coalesce(mv_cfg('telefono_prueba')#>>'{}',''),10);
  return jsonb_build_object(
    'ventana_hasta', v_ult + interval '23 hours 30 minutes',
    'puede_responder', mv_es_mio(l.asesor_id) and not coalesce(l.opt_out,false) and coalesce(v_ult > now() - interval '23 hours 30 minutes', false) and not v_bloq,
    'bloqueo_prueba', v_bloq,
    'mensajes', coalesce((select jsonb_agg(x order by x.at) from (
        select m.enviado_at at, case when m.direccion = 'entrante' then 'cliente' when m.emisor = 'asesor' then 'asesor' else 'asistente' end de,
               coalesce(nullif(m.cuerpo,''), '[' || coalesce(m.tipo,'mensaje') || ']') texto, null::text estado
          from mv_mensajes m where m.lead_id = l.id and m.envio_id is null
        union all
        select e.created_at, case when e.origen = 'panel' then 'asesor' else 'asistente' end,
               coalesce(nullif(e.texto,''), '[plantilla ' || coalesce(e.plantilla,'') || ']'), e.estado
          from mv_envios e where e.lead_id = l.id and e.destinatario_tipo = 'cliente' and e.estado not in ('cancelado','caducado')
      ) x), '[]'::jsonb));
end $f$;

-- 5. Bandeja y mediciones
create or replace function public.mv_atencion(p_agencia text default null, p_dias integer default 30)
returns jsonb language sql stable security definer set search_path to 'public','pg_temp' as $f$
  with leads as (
    select l.*, a.nombre asesor, a.slug
      from mv_leads l join mv_asesores a on a.id = l.asesor_id
     where (mv_es_mio(l.asesor_id) or mv_es_de_mi_negocio(l.asesor_id))
       and (p_agencia is null or a.agencia = p_agencia or l.agencia = p_agencia)
  ), msg as (
    select m.lead_id, m.enviado_at at, m.asesor_id, m.origen,
           case when m.direccion = 'entrante' and coalesce(m.emisor,'cliente') = 'cliente' then 'c'
                when m.direccion = 'saliente' and m.emisor = 'asesor' then 'a' end q
      from mv_mensajes m join leads l on l.id = m.lead_id
     where not exists (select 1 from mv_envios e where e.id = m.envio_id and e.estado = 'fallido')
  ), seq as (
    -- cada turno junta los mensajes del cliente hasta que contesta una persona
    select *, count(*) filter (where q = 'a') over (partition by lead_id order by at rows between unbounded preceding and 1 preceding) turno
      from msg where q is not null
  ), turnos as (
    select lead_id, turno, min(at) filter (where q = 'c') desde, min(at) filter (where q = 'a') resp,
           (array_agg(asesor_id order by at) filter (where q = 'a'))[1] quien,
           (array_agg(origen order by at) filter (where q = 'a'))[1] origen
      from seq group by lead_id, turno
  ), num as (
    select t.*, row_number() over (partition by lead_id order by turno) n from turnos t where desde is not null
  ), tiempos as (
    select quien asesor_id, n, mv_segundos_habiles(desde, resp) seg
      from num where resp is not null and coalesce(origen,'') <> 'panel-admin' and desde >= now() - make_interval(days => p_dias)
  ), estado as (
    select l.id, l.asesor_id, l.asesor, l.slug, l.folio, l.nombre, l.modelo, l.etapa,
           (select min(m.at) from msg m where m.lead_id = l.id and m.q = 'c'
              and m.at > greatest(coalesce((select max(x.at) from msg x where x.lead_id = l.id and x.q = 'a'), '-infinity'), coalesce(l.ultimo_contacto_at, '-infinity'))) espera_desde,
           (select max(m.at) from msg m where m.lead_id = l.id and m.q = 'a') ult_asesor,
           u.at ult_at, u.texto ult_texto
      from leads l
      join lateral (select x.at, x.texto from (
              select m.enviado_at at, coalesce(nullif(m.cuerpo,''), '[' || coalesce(m.tipo,'mensaje') || ']') texto from mv_mensajes m where m.lead_id = l.id
              union all
              select e.created_at, coalesce(e.texto, '[plantilla]') from mv_envios e
               where e.lead_id = l.id and e.destinatario_tipo = 'cliente' and e.estado not in ('cancelado','caducado','fallido')
            ) x order by x.at desc limit 1) u on true
     where not coalesce(l.opt_out,false)
  )
  select jsonb_build_object(
    'conversaciones', coalesce((select jsonb_agg(jsonb_build_object('lead_id', s.id, 'folio', s.folio, 'nombre', s.nombre, 'modelo', s.modelo,
        'etapa', s.etapa, 'asesor_id', s.asesor_id, 'asesor', s.asesor, 'ult_at', s.ult_at, 'ult_texto', left(s.ult_texto, 120),
        'espera_desde', case when s.etapa not in ('vendido','perdido') then s.espera_desde end,
        'espera_seg', case when s.etapa not in ('vendido','perdido') and s.espera_desde is not null then mv_segundos_habiles(s.espera_desde, now()) end,
        'sin_seguimiento', s.etapa not in ('vendido','perdido') and s.espera_desde is null and s.ult_asesor < now() - interval '48 hours')
        order by s.ult_at desc) from (select * from estado order by ult_at desc limit 200) s), '[]'::jsonb),
    'asesores', coalesce((select jsonb_agg(r order by r.nombre) from (
        select a.id asesor_id, a.nombre,
          (select count(*) from tiempos t where t.asesor_id = a.id) respuestas,
          (select percentile_cont(0.5) within group (order by seg)::int from tiempos t where t.asesor_id = a.id and n = 1) primera_seg,
          (select percentile_cont(0.5) within group (order by seg)::int from tiempos t where t.asesor_id = a.id and n > 1) siguiente_seg,
          (select max(seg) from tiempos t where t.asesor_id = a.id) peor_seg,
          (select count(*) from estado s where s.asesor_id = a.id and s.espera_desde is not null and s.etapa not in ('vendido','perdido')) esperando,
          (select count(*) from estado s where s.asesor_id = a.id and s.espera_desde is null and s.etapa not in ('vendido','perdido') and s.ult_asesor < now() - interval '48 hours') sin_seguimiento,
          count(l.id) filter (where l.created_at >= now() - make_interval(days => p_dias)) clientes,
          count(l.id) filter (where l.created_at >= now() - make_interval(days => p_dias) and l.etapa in ('prueba','cotizacion','apartado','vendido')) citas,
          count(l.id) filter (where l.created_at >= now() - make_interval(days => p_dias) and l.etapa in ('cotizacion','apartado','vendido')) cotizaciones,
          count(l.id) filter (where l.created_at >= now() - make_interval(days => p_dias) and l.etapa = 'vendido') ventas
        from mv_asesores a left join leads l on l.asesor_id = a.id
        where a.activo and a.slug <> 'sin-asignar' and (mv_es_mio(a.id) or mv_es_de_mi_negocio(a.id)) and (p_agencia is null or a.agencia = p_agencia)
        group by a.id, a.nombre) r), '[]'::jsonb))
$f$;

-- 6. Piloto: a los asesores de mv_config.bandeja_asesores, el aviso les abre el chat del panel en vez de wa.me
create or replace function public.mv_envios_enlace_panel()
returns trigger language plpgsql security definer set search_path to 'public','pg_temp' as $f$
declare v_url text;
begin
  begin
    if new.destinatario_tipo <> 'asesor' or new.lead_id is null
       or not exists (select 1 from mv_asesores a where a.id = new.asesor_id and coalesce(mv_cfg('bandeja_asesores'),'[]'::jsonb) ? a.slug) then
      return new;
    end if;
    v_url := 'https://alabolcar.com.mx/motor/admin/#chat=' || new.lead_id;
    new.texto := regexp_replace(new.texto, '👉 Escribir a ([^\n]*): https://wa\.me/[0-9]+[^\n ]*', '👉 Contestar a \1: ' || v_url);
    if jsonb_typeof(new.variables) = 'array' then
      new.variables := (select coalesce(jsonb_agg(to_jsonb(regexp_replace(v, 'https://wa\.me/[0-9]+[^ ]*', v_url)) order by i), '[]'::jsonb)
                          from jsonb_array_elements_text(new.variables) with ordinality t(v, i));
    end if;
  exception when others then
    raise warning 'mv_envios_enlace_panel: %', sqlerrm;
  end;
  return new;
end $f$;
create or replace trigger mv_envios_zz_panel_t before insert on public.mv_envios
  for each row execute function public.mv_envios_enlace_panel();

revoke all on function public.mv_responder(uuid,text,uuid), public.mv_conversacion(uuid), public.mv_atencion(text,integer),
  public.mv_panel_enviado(), public.mv_envios_enlace_panel(), public.mv_segundos_habiles(timestamptz,timestamptz) from public, anon;
grant execute on function public.mv_responder(uuid,text,uuid), public.mv_conversacion(uuid), public.mv_atencion(text,integer) to authenticated, service_role;
