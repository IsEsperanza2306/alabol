-- Módulo de asesor independiente (29-dic). Aplicado en Supabase como mv_asesor_independiente.
-- Aditivo salvo mv_vincular_cuenta y mv_reclamar_invitacion, que ahora exigen probar el correo:
-- el proyecto confirma correos sin verificarlos (mailer_autoconfirm).
-- Módulo de asesor independiente (29-dic). Aditivo: no borra ni cambia datos.
-- Cuenta privada: agencia = null, así ningún gerente la ve.

-- ===== 1. Entrada segura =====
-- El proyecto confirma correos sin verificarlos (mailer_autoconfirm), así que
-- una cuenta con contraseña no prueba que el correo sea de quien la creó.
create or replace function public.mv_vincular_cuenta()
returns uuid language plpgsql security definer set search_path to 'public','pg_temp' as $f$
declare v uuid; e text;
begin
  -- Solo cuentas cuyo único acceso es Google (misma regla que mv_reclamar_invitacion).
  select lower(identity_data->>'email') into e from auth.identities where user_id = auth.uid() and provider = 'google' limit 1;
  if e is null or exists (select 1 from auth.identities where user_id = auth.uid() and provider <> 'google')
     or exists (select 1 from mv_asesores where user_id = auth.uid())
     or (select count(*) from mv_asesores where user_id is null and lower(btrim(email)) = e) <> 1 then
    return null;
  end if;
  update mv_asesores set user_id = auth.uid() where user_id is null and lower(btrim(email)) = e returning id into v;
  return v;
end $f$;

create or replace function public.mv_reclamar_invitacion()
returns integer language plpgsql security definer set search_path to 'public','pg_temp' as $f$
declare n integer := 0; m integer; e text;
begin
  if auth.uid() is null then return 0; end if;
  -- Una sesión abierta con contraseña no puede reclamar invitaciones.
  if not exists (select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) x where x->>'method' = 'password') then
    with u as (select lower(email) e from auth.users where id = auth.uid() and email_confirmed_at is not null),
         inv as (update mv_invitaciones i set usado_at = now() from u where lower(i.email) = u.e and i.usado_at is null returning i.agencia)
    insert into mv_negocio_miembros (user_id, agencia) select auth.uid(), agencia from inv on conflict do nothing;
    get diagnostics n = row_count;
  end if;

  select lower(identity_data->>'email') into e from auth.identities where user_id = auth.uid() and provider = 'google' limit 1;
  if e is not null and not exists (select 1 from auth.identities where user_id = auth.uid() and provider <> 'google')
     and not exists (select 1 from mv_asesores where user_id = auth.uid())
     and (select count(*) from mv_asesores where activo and user_id is null and lower(btrim(email)) = e) = 1 then
    update mv_asesores set user_id = auth.uid() where activo and user_id is null and lower(btrim(email)) = e;
    get diagnostics m = row_count; n := n + m;
  end if;
  return n;
end $f$;

-- ===== 2. Cuenta del independiente =====
create table if not exists public.mv_cuentas_asesor (
  asesor_id uuid primary key references public.mv_asesores(id) on delete cascade,
  precio_mxn numeric not null,
  limite_clientes integer not null check (limite_clientes > 0),
  estado text not null default 'activa' check (estado in ('prueba','activa','suspendida')),
  pagado_hasta date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.mv_cuentas_asesor enable row level security;
revoke all on public.mv_cuentas_asesor from anon, authenticated;
grant select on public.mv_cuentas_asesor to authenticated;
create policy mv_cuentas_asesor_ver on public.mv_cuentas_asesor for select to authenticated using (mv_es_mio(asesor_id));

-- Precio y límite para las altas nuevas. Cambiar aquí; las cuentas ya creadas conservan lo suyo.
insert into public.mv_config (clave, valor, nota)
values ('plan_independiente', '{"precio":599,"limite":50}'::jsonb, 'Asesor independiente: precio + IVA al mes y clientes activos. SIN APROBAR.')
on conflict (clave) do nothing;

create or replace function public.mv_independiente_crear(p_nombre text, p_whatsapp text, p_email text, p_marca text default null)
returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $f$
declare w text := regexp_replace(coalesce(p_whatsapp,''), '\D', '', 'g'); nom text := btrim(coalesce(p_nombre,''));
  em text := lower(btrim(coalesce(p_email,''))); base text; v_slug text; pref text; i int := 0; v_id uuid; plan jsonb;
begin
  if auth.uid() is not null and not mv_soy_admin() then raise exception 'Solo el administrador puede dar de alta.'; end if;
  if length(nom) < 3 or length(nom) > 80 then raise exception 'Escribe el nombre completo del asesor'; end if;
  if length(w) = 10 then w := '52' || w; end if;
  if w !~ '^[0-9]{10,15}$' then raise exception 'WhatsApp inválido: usa 10 dígitos'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Escribe el correo de Google del asesor'; end if;
  if exists (select 1 from mv_asesores where right(regexp_replace(coalesce(whatsapp,''), '\D', '', 'g'), 10) = right(w, 10)) then raise exception 'Ya existe un asesor con ese WhatsApp'; end if;
  if exists (select 1 from mv_asesores where lower(btrim(email)) = em) then raise exception 'Ya existe un asesor con ese correo'; end if;
  base := lower(regexp_replace(translate(nom, 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN'), '[^A-Za-z ]', '', 'g'));
  base := left(coalesce(nullif(array_to_string((regexp_split_to_array(btrim(base), '\s+'))[1:2], '-'), ''), 'asesor'), 30);
  v_slug := base; while exists (select 1 from mv_asesores where slug = v_slug) loop i := i + 1; v_slug := base || '-' || i; end loop;
  i := 0;
  loop
    pref := chr(65 + floor(random()*26)::int) || chr(65 + floor(random()*26)::int) || chr(65 + floor(random()*26)::int);
    exit when not exists (select 1 from mv_asesores where prefijo = pref);
    i := i + 1; if i > 200 then raise exception 'No se pudo generar el prefijo de folio'; end if;
  end loop;
  plan := coalesce(mv_cfg('plan_independiente'), '{"precio":599,"limite":50}'::jsonb);
  insert into mv_asesores (slug, nombre, marca, agencia, rol, prefijo, whatsapp, telefono, email, panel_url, landing_url, activo)
  values (v_slug, nom, coalesce(btrim(p_marca),''), null, 'Asesor de ventas', pref, w, '+' || w, em,
          'https://alabolcar.com.mx/motor/panel/', 'https://alabolcar.com.mx/asesor/', true) returning id into v_id;
  insert into mv_cuentas_asesor (asesor_id, precio_mxn, limite_clientes, estado)
  values (v_id, (plan->>'precio')::numeric, (plan->>'limite')::int, 'activa');
  return jsonb_build_object('ok', true, 'id', v_id, 'slug', v_slug);
end $f$;

-- Cobro a mano: activar, suspender, anotar hasta cuándo pagó. Suspender no borra nada.
create or replace function public.mv_independiente_estado(p_asesor uuid, p_estado text default null, p_pagado_hasta date default null, p_limite integer default null, p_precio numeric default null)
returns void language plpgsql security definer set search_path to 'public','pg_temp' as $f$
begin
  if auth.uid() is not null and not mv_soy_admin() then raise exception 'Solo el administrador.'; end if;
  update mv_cuentas_asesor set estado = coalesce(p_estado, estado), pagado_hasta = coalesce(p_pagado_hasta, pagado_hasta),
    limite_clientes = coalesce(p_limite, limite_clientes), precio_mxn = coalesce(p_precio, precio_mxn), updated_at = now()
   where asesor_id = p_asesor;
  if not found then raise exception 'Esa cuenta no es de un asesor independiente.'; end if;
  if p_estado is not null then update mv_asesores set activo = (p_estado <> 'suspendida') where id = p_asesor; end if;
end $f$;

create or replace function public.mv_independientes()
returns jsonb language plpgsql stable security definer set search_path to 'public','pg_temp' as $f$
begin
  if not mv_soy_admin() then raise exception 'Solo el administrador.'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre, 'slug', a.slug, 'whatsapp', a.whatsapp, 'email', a.email,
      'entro', a.user_id is not null, 'estado', c.estado, 'precio', c.precio_mxn, 'limite', c.limite_clientes, 'pagado_hasta', c.pagado_hasta,
      'activos', (select count(*) from mv_leads l where l.asesor_id = a.id and l.etapa not in ('vendido','perdido'))) order by c.created_at desc), '[]')
    from mv_cuentas_asesor c join mv_asesores a on a.id = c.asesor_id);
end $f$;

-- Lo que el propio asesor ve de su cuenta, incluso suspendido. null = no es independiente.
create or replace function public.mv_mi_cuenta()
returns jsonb language sql stable security definer set search_path to 'public','pg_temp' as $f$
  select jsonb_build_object('asesor_id', a.id, 'slug', a.slug, 'estado', c.estado, 'limite', c.limite_clientes, 'pagado_hasta', c.pagado_hasta,
    'activos', (select count(*) from mv_leads l where l.asesor_id = a.id and l.etapa not in ('vendido','perdido')))
  from mv_asesores a join mv_cuentas_asesor c on c.asesor_id = a.id where a.user_id = auth.uid() limit 1;
$f$;

revoke all on function public.mv_independiente_crear(text,text,text,text), public.mv_independiente_estado(uuid,text,date,integer,numeric),
  public.mv_independientes(), public.mv_mi_cuenta() from public, anon;
grant execute on function public.mv_independiente_crear(text,text,text,text), public.mv_independiente_estado(uuid,text,date,integer,numeric),
  public.mv_independientes(), public.mv_mi_cuenta() to authenticated;

-- ===== 3. Límite de clientes activos =====
-- Solo frena lo que el asesor captura o reabre desde el panel. Lo que llega por su
-- página pública nunca se pierde. SECURITY INVOKER a propósito (usa current_user).
create or replace function public.mv_leads_limite_independiente()
returns trigger language plpgsql set search_path to 'public','pg_temp' as $f$
declare lim integer;
begin
  if current_user <> 'authenticated' then return new; end if;
  if new.etapa in ('vendido','perdido') then return new; end if;
  if tg_op = 'UPDATE' and old.etapa not in ('vendido','perdido') then return new; end if;
  select limite_clientes into lim from mv_cuentas_asesor where asesor_id = new.asesor_id;
  if lim is null then return new; end if;
  if (select count(*) from mv_leads where asesor_id = new.asesor_id and etapa not in ('vendido','perdido')) >= lim then
    raise exception 'Llegaste a tu límite de % clientes activos. Cierra los que ya no sigan o pide ampliar tu plan.', lim;
  end if;
  return new;
end $f$;
create trigger mv_leads_limite_indep before insert or update of etapa on public.mv_leads
  for each row execute function public.mv_leads_limite_independiente();
