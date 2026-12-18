-- =====================================================================
-- INMOCENTER - FASE 2B: equipo, asignación de expedientes y registro A9
-- Ejecutar UNA VEZ en Supabase > SQL Editor, después de la migración
-- 202611130001_phase2.sql (la que ya está ejecutada).
-- No borra ni modifica datos existentes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Registro de expedientes pasados a A9 Tráfico
--    mode = 'manual' (el gestor copió los datos), 'file' (se importó un
--    archivo en A9) o 'api' (envío automático, cuando GESCO lo permita).
-- ---------------------------------------------------------------------
create table public.case_a9_exports (
  id bigint generated always as identity primary key,
  case_id uuid not null references public.transfer_cases(id) on delete cascade,
  mode text not null check (mode in ('manual','file','api')),
  external_ref text check (external_ref is null or length(external_ref) <= 100),
  exported_by uuid not null references auth.users(id),
  exported_at timestamptz not null default now()
);
create index case_a9_exports_case_idx on public.case_a9_exports(case_id);
alter table public.case_a9_exports enable row level security;

-- Solo administradores y el empleado asignado pueden verlo. Sin escritura directa.
create policy "staff read a9 exports" on public.case_a9_exports
  for select to authenticated using (public.can_manage_case(case_id));
-- Lectura por la API (las filas visibles las limita la política de arriba).
grant select on public.case_a9_exports to authenticated;

create function public.mark_case_a9(p_case_id uuid, p_mode text, p_external_ref text default null)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.can_manage_case(p_case_id) then raise exception 'Forbidden'; end if;
  if p_mode not in ('manual','file','api') then raise exception 'Invalid mode'; end if;
  insert into public.case_a9_exports(case_id, mode, external_ref, exported_by)
  values (p_case_id, p_mode, nullif(trim(coalesce(p_external_ref,'')),''), (select auth.uid()));
  insert into public.audit_logs(actor_id, action, case_id)
  values ((select auth.uid()), 'a9_export_' || p_mode, p_case_id);
end $$;

-- ---------------------------------------------------------------------
-- 2. Equipo de la gestoría (solo administradores)
-- ---------------------------------------------------------------------

-- Lista de empleados y administradores con su correo.
create function public.list_staff()
returns table(user_id uuid, email text, role text)
language sql stable security definer set search_path = ''
as $$
  select u.id, u.email::text, r.role
  from auth.users u
  join public.user_roles r on r.user_id = u.id
  where public.is_admin() and r.role in ('employee','admin')
  order by r.role, u.email
$$;

-- Cambiar el rol de una cuenta ya registrada, buscándola por correo.
create function public.set_user_role(p_email text, p_role text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if not public.is_admin() then raise exception 'Forbidden'; end if;
  if p_role not in ('client','employee','admin') then raise exception 'Invalid role'; end if;
  select id into v_id from auth.users where lower(email) = lower(trim(p_email));
  if v_id is null then raise exception 'User not found'; end if;
  if v_id = (select auth.uid()) then raise exception 'Cannot change own role'; end if;
  update public.user_roles set role = p_role where user_id = v_id;
  -- Si deja de ser personal de la gestoría, se le quitan sus expedientes asignados.
  if p_role = 'client' then
    update public.transfer_cases set assigned_to = null, updated_at = now() where assigned_to = v_id;
  end if;
  insert into public.audit_logs(actor_id, action) values ((select auth.uid()), 'set_role_' || p_role);
end $$;

-- Asignar (o quitar, con p_user = null) un expediente a un empleado.
create function public.assign_case(p_case_id uuid, p_user uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Forbidden'; end if;
  if p_user is not null and not exists (
    select 1 from public.user_roles where user_id = p_user and role in ('employee','admin')
  ) then raise exception 'Invalid employee'; end if;
  update public.transfer_cases set assigned_to = p_user, updated_at = now() where id = p_case_id;
  if not found then raise exception 'Case not found'; end if;
  insert into public.audit_logs(actor_id, action, case_id)
  values ((select auth.uid()), 'assign_case', p_case_id);
end $$;

-- ---------------------------------------------------------------------
-- 3. Permisos de ejecución
-- ---------------------------------------------------------------------
revoke all on function public.mark_case_a9(uuid,text,text) from public, anon;
revoke all on function public.list_staff() from public, anon;
revoke all on function public.set_user_role(text,text) from public, anon;
revoke all on function public.assign_case(uuid,uuid) from public, anon;

grant execute on function public.mark_case_a9(uuid,text,text) to authenticated;
grant execute on function public.list_staff() to authenticated;
grant execute on function public.set_user_role(text,text) to authenticated;
grant execute on function public.assign_case(uuid,uuid) to authenticated;

-- Cada función comprueba dentro si el usuario es administrador o está asignado,
-- así que un cliente que las llame solo recibe 'Forbidden'.
