-- Chat del asesor en /chat/. Aplicado el 30-dic-2026 con el sí de Israel (manda WhatsApp a asesores reales).
-- 1) El enlace de los avisos abre el chat del celular en vez del panel.
do $do$
declare d text := pg_get_functiondef('public.mv_envios_enlace_panel()'::regprocedure);
  a text := 'https://alabolcar.com.mx/motor/admin/#chat=';
begin
  if position(a in d) > 0 then execute replace(d, a, 'https://alabolcar.com.mx/chat/#'); end if;
end $do$;

-- 2) Avisar al asesor cuando el cliente contesta (hoy solo se avisa al asignar y por retraso).
--    Máximo un aviso cada 30 minutos por cliente mientras no le contesten.
create or replace function public.mv_aviso_respuesta() returns trigger
language plpgsql security definer set search_path to 'public','pg_temp' as $f$
declare l mv_leads; a mv_asesores; v_cli text; v_ult timestamptz;
begin
  begin
    if new.direccion <> 'entrante' or new.lead_id is null or coalesce(new.emisor,'cliente') <> 'cliente' then return null; end if;
    select * into l from mv_leads where id = new.lead_id;
    -- mientras el asistente lleva la plática no se avisa
    if l.id is null or coalesce(l.opt_out,false) or l.etapa in ('vendido','perdido')
       or coalesce(l.recep_paso,'fin') <> 'fin' or l.asesor_id = mv_bandeja_id() then return null; end if;
    select max(enviado_at) into v_ult from mv_mensajes where lead_id = l.id and direccion = 'saliente' and emisor = 'asesor';
    if exists (select 1 from mv_envios e where e.lead_id = l.id and e.destinatario_tipo = 'asesor'
                 and e.created_at > greatest(coalesce(v_ult,'-infinity'), now() - interval '30 minutes')
                 and e.estado not in ('cancelado','fallido','caducado')) then return null; end if;
    select * into a from mv_asesores where id = l.asesor_id and activo;
    if a.id is null then return null; end if;
    v_cli := coalesce(nullif(l.nombre,''), l.folio);
    perform mv_encolar_envio(jsonb_build_object(
      'llave', 'aviso:respuesta:' || new.id, 'origen', 'aviso_asesor', 'lead_id', l.id, 'asesor_id', a.id,
      'destinatario_tipo', 'asesor', 'tipo', 'texto',
      'texto', 'Hola ' || a.nombre || ', ' || v_cli || ' te contestó. Folio: ' || l.folio || '. Acción: contéstale desde el chat.',
      'plantilla', 'nt_alerta_motor_ventas', 'idioma', 'es',
      'variables', jsonb_build_array(a.nombre, 'tu cliente te contestó', v_cli, l.folio, 'contéstale desde el chat'),
      'expira_at', now() + interval '2 hours', 'evento_tipo', 'nota'));
  exception when others then
    raise warning 'mv_aviso_respuesta: %', sqlerrm;
  end;
  return null;
end $f$;
create or replace trigger mv_mensajes_zz_aviso after insert on public.mv_mensajes
  for each row execute function public.mv_aviso_respuesta();
revoke all on function public.mv_aviso_respuesta() from public, anon, authenticated;
