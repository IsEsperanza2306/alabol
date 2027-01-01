-- Borrados de la medición por agencia: conservación, excluir a una persona y retirar el historial.
-- PENDIENTE de aplicar: Supabase pide confirmación en pantalla. Va después de mv_wa_receptor.sql.
-- Solo toca mensajes de números de agencias (mv_wa_agencia_mensajes). Aplicarlo antes de conectar a una agencia real.
begin;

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

revoke all on function public.mv_wa_limpiar() from public, anon, authenticated;
grant execute on function public.mv_wa_limpiar() to service_role;
revoke all on function public.mv_wa_excluir(text, text), public.mv_wa_revocar_historial(text) from public, anon;
grant execute on function public.mv_wa_excluir(text, text), public.mv_wa_revocar_historial(text) to authenticated;

commit;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('mv_wa_limpiar', '20 9 * * *', 'select public.mv_wa_limpiar()');
  end if;
end $$;
