-- Conexión del WhatsApp de cada agencia (Embedded Signup de Meta).
-- APLICADA el 31-dic-2026. No toca el número central, mv-webhook-meta ni el emisor de n8n.
-- El token de cada agencia vive cifrado en Vault; ni el panel ni la página lo pueden leer.
begin;

create table if not exists public.mv_wa_conexiones (
  id uuid primary key default gen_random_uuid(),
  agencia text not null,
  waba_id text not null check (waba_id ~ '^[0-9]{5,30}$'),
  phone_number_id text not null unique check (phone_number_id ~ '^[0-9]{5,30}$'),
  business_id text check (business_id ~ '^[0-9]{5,30}$'),
  telefono text,
  nombre_verificado text,
  coexistencia boolean not null default false,
  estado text not null check (estado in ('conectada', 'falta_registro', 'desconectada')),
  token_secreto uuid,
  token_expira_at timestamptz,
  conectado_por uuid,
  conectada_at timestamptz not null default now(),
  receptor_desde timestamptz,
  revisada_at timestamptz,
  historial text not null default 'no_pedido'
    check (historial in ('no_pedido', 'pedido', 'recibiendo', 'completo', 'rechazado', 'revocado')),
  historial_progreso int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mv_wa_conexiones_agencia on public.mv_wa_conexiones (agencia);
create index if not exists mv_wa_conexiones_waba on public.mv_wa_conexiones (waba_id);
alter table public.mv_wa_conexiones enable row level security;
revoke all on public.mv_wa_conexiones from public, anon, authenticated;

-- Agencias en las que la persona puede conectar números: el administrador todas; el gerente las suyas; un asesor ninguna.
create or replace function public.mv_wa_mis_agencias() returns setof text
language sql stable security definer set search_path = public, pg_temp as $$
  select a.nombre from mv_agencias a
  where a.estado = 'activa' and (mv_soy_admin()
     or exists (select 1 from mv_negocio_miembros m where m.user_id = auth.uid() and m.agencia = a.nombre))
  order by 1;
$$;

-- Lo que ve la página: sin token ni referencia a él.
create or replace function public.mv_wa_estado() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('agencia', g.agencia, 'numeros',
    (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'telefono', c.telefono, 'nombre', c.nombre_verificado,
        'coexistencia', c.coexistencia,
        'estado', case when c.estado = 'conectada' and c.token_expira_at < now() then 'vencida' else c.estado end,
        'vence', c.token_expira_at, 'recibiendo', c.receptor_desde is not null, 'revisada', c.revisada_at, 'historial', c.historial, 'progreso', c.historial_progreso, 'desde', c.created_at) order by c.created_at), '[]'::jsonb)
     from mv_wa_conexiones c where c.agencia = g.agencia))), '[]'::jsonb)
  from mv_wa_mis_agencias() as g(agencia);
$$;

-- Guarda una conexión ya comprobada con Meta. Solo la llama la función mv-wa-conectar.
create or replace function public.mv_wa_guardar(
  p_agencia text, p_waba text, p_phone text, p_business text, p_telefono text, p_nombre text,
  p_coexistencia boolean, p_token text, p_expira timestamptz, p_usuario uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v mv_wa_conexiones; v_sec uuid; v_id uuid;
begin
  if coalesce(p_token, '') = '' then raise exception 'Falta el token'; end if;
  if not exists (select 1 from mv_agencias where nombre = p_agencia and estado = 'activa') then
    raise exception 'La agencia no existe o está pausada'; end if;
  -- Evita que dos conexiones simultáneas de la misma cuenta se crucen.
  perform pg_advisory_xact_lock(hashtextextended('mv_wa:' || p_waba, 0));
  if exists (select 1 from mv_wa_conexiones where (waba_id = p_waba or phone_number_id = p_phone) and agencia <> p_agencia) then
    raise exception 'OTRA_AGENCIA'; end if;
  select * into v from mv_wa_conexiones where phone_number_id = p_phone;
  v_sec := v.token_secreto;
  if v_sec is null then
    v_sec := vault.create_secret(p_token, 'mv_wa_' || p_phone, 'Token de WhatsApp de una agencia');
  else
    perform vault.update_secret(v_sec, p_token);
  end if;
  insert into mv_wa_conexiones as c (agencia, waba_id, phone_number_id, business_id, telefono, nombre_verificado,
      coexistencia, estado, token_secreto, token_expira_at, conectado_por)
  values (p_agencia, p_waba, p_phone, p_business, p_telefono, p_nombre, p_coexistencia,
      case when p_coexistencia then 'conectada' else 'falta_registro' end, v_sec, p_expira, p_usuario)
  on conflict (phone_number_id) do update set waba_id = excluded.waba_id, business_id = excluded.business_id,
      telefono = excluded.telefono, nombre_verificado = excluded.nombre_verificado, coexistencia = excluded.coexistencia,
      estado = excluded.estado, token_secreto = excluded.token_secreto, token_expira_at = excluded.token_expira_at,
      conectado_por = excluded.conectado_por, conectada_at = now(), revisada_at = now(), updated_at = now()
  returning c.id into v_id;
  return v_id;
end $$;

revoke all on function public.mv_wa_mis_agencias() from public, anon;
revoke all on function public.mv_wa_estado() from public, anon;
revoke all on function public.mv_wa_guardar(text, text, text, text, text, text, boolean, text, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.mv_wa_mis_agencias() to authenticated;
grant execute on function public.mv_wa_estado() to authenticated;
grant execute on function public.mv_wa_guardar(text, text, text, text, text, text, boolean, text, timestamptz, uuid) to service_role;

commit;
