-- Aplicar DESPUÉS de publicar el código de esta rama (usa enlaces firmados y subidas con sesión).
begin;

-- 1) Fotos de verificación: bucket privado.
update storage.buckets set public = false where id = 'verificaciones';

-- El público solo ve fotos de la unidad de un folio ya dictaminado; factura y tarjeta de circulación, nunca.
create or replace function public.verificacion_foto_publica(p_ruta text)
returns boolean language sql stable security definer set search_path = public as $$
  select split_part(p_ruta, '/', 2) ~ '^(niv_tablero|niv_chasis|numero_motor|chip_repuve)\.'
     and exists (select 1 from verificaciones v
                  where v.folio = split_part(p_ruta, '/', 1) and v.resultado_final is not null);
$$;

drop policy "Público ve fotos de verificación" on storage.objects;
create policy "verificaciones lectura" on storage.objects for select to anon, authenticated
using (bucket_id = 'verificaciones' and (
  public.verificacion_foto_publica(name)
  or public.is_admin()
  or exists (select 1 from public.verificadores v where v.user_id = auth.uid() and v.activo)));

-- 2) Fotos de autos: solo con sesión iniciada.
drop policy "Fotos subida anonima" on storage.objects;
create policy "autos fotos subida con sesion" on storage.objects for insert to authenticated
with check (bucket_id = 'vehicle_photos');

commit;
