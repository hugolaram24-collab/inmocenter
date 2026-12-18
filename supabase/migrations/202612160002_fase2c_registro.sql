-- =====================================================================
-- INMOCENTER - FASE 2C: registro de clientes y datos de contacto
-- Ejecutar UNA VEZ en Supabase > SQL Editor, después de la fase 2B.
-- No borra datos. Las cuentas que ya existen siguen funcionando igual.
-- =====================================================================

-- 1. Datos de contacto del cliente en su perfil
alter table public.profiles
  add column if not exists full_name text check (full_name is null or length(full_name) <= 120),
  add column if not exists phone text check (phone is null or phone ~ '^[0-9 +()-]{6,20}$'),
  add column if not exists privacy_accepted_at timestamptz;

-- 2. Al registrarse, guardar nombre, teléfono y aceptación de privacidad.
--    IMPORTANTE: el rol SIEMPRE es 'client'. Lo que envíe el navegador no puede
--    convertir a nadie en empleado o administrador.
create or replace function public.on_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_name  text := left(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), 120);
  v_phone text := nullif(trim(new.raw_user_meta_data->>'phone'), '');
begin
  if v_phone is not null and v_phone !~ '^[0-9 +()-]{6,20}$' then v_phone := null; end if;
  insert into public.profiles(id, full_name, phone, privacy_accepted_at)
  values (new.id, v_name, v_phone,
          case when new.raw_user_meta_data->>'privacy_accepted' = 'true' then now() end);
  insert into public.user_roles(user_id, role) values (new.id, 'client');
  return new;
end $$;
revoke all on function public.on_new_user() from public, anon, authenticated;

-- 3. El usuario puede editar su nombre y teléfono (nada más).
create function public.update_my_profile(p_full_name text, p_phone text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_phone text := nullif(trim(coalesce(p_phone, '')), '');
begin
  if (select auth.uid()) is null then raise exception 'Login required'; end if;
  if v_phone is not null and v_phone !~ '^[0-9 +()-]{6,20}$' then raise exception 'Invalid phone'; end if;
  update public.profiles
     set full_name = left(nullif(trim(coalesce(p_full_name, '')), ''), 120),
         phone = v_phone
   where id = (select auth.uid());
end $$;

-- 4. Contacto del cliente de un expediente, solo para administradores y
--    el empleado asignado (para llamarle o escribirle si falta algo).
create function public.case_client_contact(p_case_id uuid)
returns table(full_name text, email text, phone text)
language sql stable security definer set search_path = ''
as $$
  select p.full_name, u.email::text, p.phone
  from public.transfer_cases c
  join auth.users u on u.id = c.client_id
  left join public.profiles p on p.id = c.client_id
  where c.id = p_case_id and public.can_manage_case(p_case_id)
$$;

revoke all on function public.update_my_profile(text, text) from public, anon;
revoke all on function public.case_client_contact(uuid) from public, anon;
grant execute on function public.update_my_profile(text, text) to authenticated;
grant execute on function public.case_client_contact(uuid) to authenticated;
