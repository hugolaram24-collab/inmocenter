-- INMOCENTER - FASE 2: esquema inicial seguro (proyecto Supabase NUEVO)
-- No ejecutar sobre tablas existentes. Revisar y probar antes de usar datos reales.
-- Ejecutar en SQL Editor con rol de propietario (postgres).

create extension if not exists pgcrypto;

-- ROLES: solo el propietario de la BD puede crear administradores manualmente.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);
create table public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'client' check (role in ('client','employee','admin'))
);

create function public.my_role() returns text
language sql stable security definer set search_path = ''
as $$ select coalesce((select role from public.user_roles where user_id = (select auth.uid())), 'client') $$;
create function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select public.my_role() = 'admin' $$;
create function public.is_staff() returns boolean
language sql stable security definer set search_path = ''
as $$ select public.my_role() in ('employee','admin') $$;

create function public.on_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles(id) values (new.id);
  insert into public.user_roles(user_id, role) values (new.id, 'client');
  return new;
end $$;
create trigger create_user_profile after insert on auth.users
for each row execute function public.on_new_user();

create table public.document_requirements (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z_]+$'),
  name text not null,
  description text not null default '',
  required boolean not null default false,
  active boolean not null default true,
  operation text not null default 'all',
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
create table public.document_requirement_history (
  id bigint generated always as identity primary key,
  requirement_id uuid references public.document_requirements(id),
  old_required boolean,
  new_required boolean,
  changed_by uuid references auth.users(id),
  changed_at timestamptz not null default now()
);

create function public.audit_requirement_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Only administrators can modify requirements'; end if;
  if old.required is distinct from new.required then
    insert into public.document_requirement_history(requirement_id,old_required,new_required,changed_by)
    values (old.id,old.required,new.required,(select auth.uid()));
  end if;
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end $$;
create trigger audit_requirement before update on public.document_requirements
for each row execute function public.audit_requirement_change();

insert into public.document_requirements(code,name,required) values
('buyer','DNI del comprador',true),
('seller','DNI del vendedor',true),
('itv','Ficha técnica / tarjeta ITV',true),
('permit','Permiso de circulación',true),
('contract','Contrato de compraventa',false),
('invoice','Factura de compraventa',false),
('tax','Justificante ITP',false),
('fee','Justificante de tasas',false),
('power','Autorización de representación',false),
('company','Documentación de empresa',false),
('extra','Otros documentos',false);

create table public.transfer_cases (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default ('INC-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,12))),
  client_id uuid not null references auth.users(id),
  assigned_to uuid references auth.users(id),
  operation text not null,
  vehicle_plate text not null,
  vehicle_brand text not null default '',
  vehicle_model text not null default '',
  form_data jsonb not null default '{}'::jsonb,
  case_context jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in
    ('draft','received','pending_documents','reviewing','documents_complete',
     'pending_payment','processing','finished','incident','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index transfer_cases_client_idx on public.transfer_cases(client_id);
create index transfer_cases_assigned_idx on public.transfer_cases(assigned_to);

create table public.case_document_requirements (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.transfer_cases(id) on delete cascade,
  requirement_code text not null,
  requirement_name text not null,
  required boolean not null,
  unique(case_id,requirement_code)
);
create table public.case_documents (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.transfer_cases(id) on delete cascade,
  requirement_code text not null,
  storage_path text not null unique,
  original_name text not null,
  status text not null default 'received' check
    (status in ('received','reviewing','accepted','rejected','replacement_required')),
  rejection_reason text,
  uploaded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique(case_id,requirement_code,storage_path),
  foreign key(case_id,requirement_code)
    references public.case_document_requirements(case_id,requirement_code)
);
create index case_documents_case_idx on public.case_documents(case_id);
create table public.case_status_history (
  id bigint generated always as identity primary key,
  case_id uuid not null references public.transfer_cases(id) on delete cascade,
  old_status text,
  new_status text not null,
  changed_by uuid references auth.users(id),
  changed_at timestamptz not null default now()
);
create table public.case_messages (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.transfer_cases(id) on delete cascade,
  sender_id uuid not null references auth.users(id),
  body text not null check(length(trim(body)) between 1 and 10000),
  created_at timestamptz not null default now()
);
create table public.case_notes (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.transfer_cases(id) on delete cascade,
  author_id uuid not null references auth.users(id),
  body text not null check(length(trim(body)) between 1 and 10000),
  created_at timestamptz not null default now()
);
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id),
  action text not null,
  case_id uuid references public.transfer_cases(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Empleados solo ven expedientes asignados; administradores ven todos.
create function public.can_access_case(p_case uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.transfer_cases c
    where c.id = p_case and (
      c.client_id = (select auth.uid()) or
      public.is_admin() or
      (public.my_role() = 'employee' and c.assigned_to = (select auth.uid()))
    )
  )
$$;
create function public.can_manage_case(p_case uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.transfer_cases c
    where c.id = p_case and (
      public.is_admin() or
      (public.my_role() = 'employee' and c.assigned_to = (select auth.uid()))
    )
  )
$$;

-- Crear borrador y copiar los requisitos del momento (snapshot histórico).
create function public.create_transfer_case(payload jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_operation text; v_form jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Login required'; end if;
  if jsonb_typeof(payload) is distinct from 'object' then raise exception 'Invalid payload'; end if;
  v_form := payload->'form';
  if jsonb_typeof(v_form) is distinct from 'object' then raise exception 'Invalid form'; end if;
  if length(trim(coalesce(v_form->>'matricula',''))) < 4 then raise exception 'Vehicle plate required'; end if;
  v_operation := coalesce(nullif(trim(payload->'context'->>'operation'),''),'Compraventa');
  insert into public.transfer_cases
    (client_id,operation,vehicle_plate,vehicle_brand,vehicle_model,form_data,case_context,status)
  values
    ((select auth.uid()),v_operation,trim(v_form->>'matricula'),
     coalesce(v_form->>'marca',''),coalesce(v_form->>'modelo',''),v_form,
     case when jsonb_typeof(payload->'context') = 'object' then payload->'context' else '{}'::jsonb end,'draft')
  returning id into v_id;
  insert into public.case_document_requirements(case_id,requirement_code,requirement_name,required)
    select v_id,code,name,required from public.document_requirements
    where active and operation in ('all',v_operation);
  insert into public.case_status_history(case_id,new_status,changed_by)
    values(v_id,'draft',(select auth.uid()));
  return v_id;
end $$;

-- Registrar un documento: comprueba objeto real en bucket privado y pertenencia al expediente.
create function public.register_case_document(
  p_case_id uuid, p_code text, p_storage_path text, p_original_name text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_owner uuid; v_status text;
begin
  if (select auth.uid()) is null then raise exception 'Login required'; end if;
  select client_id,status into v_owner,v_status from public.transfer_cases where id=p_case_id;
  if v_owner is null or not (v_owner=(select auth.uid()) or public.can_manage_case(p_case_id)) then
    raise exception 'Forbidden';
  end if;
  if v_status in ('finished','cancelled') then raise exception 'Case closed'; end if;
  if not exists (select 1 from public.case_document_requirements
                 where case_id=p_case_id and requirement_code=p_code) then
    raise exception 'Invalid document requirement';
  end if;
  if p_storage_path not like (p_case_id::text || '/' || p_code || '/%') then
    raise exception 'Invalid file path';
  end if;
  if length(coalesce(p_original_name,'')) not between 1 and 255 then
    raise exception 'Invalid filename';
  end if;
  if not exists (select 1 from storage.objects o
                 where o.bucket_id='case-documents' and o.name=p_storage_path
                   and o.owner_id = (select auth.uid())::text) then
    raise exception 'Uploaded file not found or not owned by user';
  end if;
  insert into public.case_documents
    (case_id,requirement_code,storage_path,original_name,uploaded_by)
  values(p_case_id,p_code,p_storage_path,p_original_name,(select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

-- Enviar borrador solo si todos los documentos obligatorios tienen archivos registrados.
create function public.submit_transfer_case(p_case_id uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare v_ref text;
begin
  select reference into v_ref from public.transfer_cases
  where id=p_case_id and client_id=(select auth.uid()) and status='draft' for update;
  if v_ref is null then raise exception 'Draft not found'; end if;
  if exists (
    select 1 from public.case_document_requirements r
    where r.case_id=p_case_id and r.required and not exists (
      select 1 from public.case_documents d
      where d.case_id=r.case_id and d.requirement_code=r.requirement_code
        and d.status in ('received','reviewing','accepted')
        and exists (select 1 from storage.objects o
                    where o.bucket_id='case-documents' and o.name=d.storage_path)
    )
  ) then raise exception 'Missing required documents'; end if;
  update public.transfer_cases set status='received',updated_at=now() where id=p_case_id;
  insert into public.case_status_history(case_id,old_status,new_status,changed_by)
    values(p_case_id,'draft','received',(select auth.uid()));
  return v_ref;
end $$;

-- Cambios de estado solo para administrador o empleado asignado.
create function public.change_case_status(p_case_id uuid,p_status text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_previous text;
begin
  if not public.can_manage_case(p_case_id) then raise exception 'Forbidden'; end if;
  select status into v_previous from public.transfer_cases where id=p_case_id for update;
  if v_previous is null then raise exception 'Case not found'; end if;
  if v_previous in ('draft','finished','cancelled') then raise exception 'Invalid current state'; end if;
  if p_status not in ('received','pending_documents','reviewing','documents_complete',
                     'pending_payment','processing','finished','incident','cancelled') then
    raise exception 'Invalid target state';
  end if;
  if p_status=v_previous then return; end if;
  if p_status='finished' and exists (
    select 1 from public.case_document_requirements r
    where r.case_id=p_case_id and r.required and not exists (
      select 1 from public.case_documents d
      where d.case_id=r.case_id and d.requirement_code=r.requirement_code and d.status='accepted'
    )
  ) then raise exception 'Required documents must be accepted'; end if;
  update public.transfer_cases set status=p_status,updated_at=now() where id=p_case_id;
  insert into public.case_status_history(case_id,old_status,new_status,changed_by)
    values(p_case_id,v_previous,p_status,(select auth.uid()));
end $$;

-- Actualizar estado documental sin permitir al cliente autoaceptar archivos.
create function public.review_case_document(p_document_id uuid,p_status text,p_reason text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_case uuid;
begin
  select case_id into v_case from public.case_documents where id=p_document_id;
  if v_case is null or not public.can_manage_case(v_case) then raise exception 'Forbidden'; end if;
  if p_status not in ('reviewing','accepted','rejected','replacement_required') then
    raise exception 'Invalid document status';
  end if;
  if p_status in ('rejected','replacement_required') and length(trim(coalesce(p_reason,'')))=0 then
    raise exception 'Reason required';
  end if;
  update public.case_documents set status=p_status,
    rejection_reason=case when p_status in ('rejected','replacement_required') then p_reason else null end
  where id=p_document_id;
end $$;

-- RLS: sin políticas de escritura directas en tablas críticas; usar RPC seguras.
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.document_requirements enable row level security;
alter table public.document_requirement_history enable row level security;
alter table public.transfer_cases enable row level security;
alter table public.case_document_requirements enable row level security;
alter table public.case_documents enable row level security;
alter table public.case_status_history enable row level security;
alter table public.case_messages enable row level security;
alter table public.case_notes enable row level security;
alter table public.audit_logs enable row level security;

create policy "read own profile or authorized staff" on public.profiles
  for select to authenticated using(id=(select auth.uid()) or public.is_admin());
create policy "read own role or admin" on public.user_roles
  for select to authenticated using(user_id=(select auth.uid()) or public.is_admin());
create policy "read requirements" on public.document_requirements
  for select to anon,authenticated using(active or public.is_admin());
create policy "admin update requirements" on public.document_requirements
  for update to authenticated using(public.is_admin()) with check(public.is_admin());
create policy "admin read requirement history" on public.document_requirement_history
  for select to authenticated using(public.is_admin());
create policy "read authorized cases" on public.transfer_cases
  for select to authenticated using(public.can_access_case(id));
create policy "read case requirements" on public.case_document_requirements
  for select to authenticated using(public.can_access_case(case_id));
create policy "read case documents" on public.case_documents
  for select to authenticated using(public.can_access_case(case_id));
create policy "read case history" on public.case_status_history
  for select to authenticated using(public.can_access_case(case_id));
create policy "read case messages" on public.case_messages
  for select to authenticated using(public.can_access_case(case_id));
create policy "write case messages" on public.case_messages
  for insert to authenticated with check(sender_id=(select auth.uid()) and public.can_access_case(case_id));
create policy "read internal notes" on public.case_notes
  for select to authenticated using(public.can_manage_case(case_id));
create policy "write internal notes" on public.case_notes
  for insert to authenticated with check(author_id=(select auth.uid()) and public.can_manage_case(case_id));
create policy "admin read audit" on public.audit_logs
  for select to authenticated using(public.is_admin());

-- Bucket PRIVADO: los archivos van bajo <case_uuid>/<requirement_code>/<random_filename>.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('case-documents','case-documents',false,10485760,
        array['application/pdf','image/jpeg','image/png'])
on conflict(id) do update set public=false,
  file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;

-- Clientes: solo subir a sus expedientes abiertos. Empleados: solo a los asignados.
create policy "upload authorized case files" on storage.objects
for insert to authenticated with check (
  bucket_id='case-documents'
  and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  and exists (
    select 1 from public.transfer_cases c
    where c.id::text=(storage.foldername(name))[1]
      and c.status not in ('finished','cancelled')
      and (c.client_id=(select auth.uid()) or public.can_manage_case(c.id))
      and exists (
        select 1 from public.case_document_requirements r
        where r.case_id=c.id and r.requirement_code=(storage.foldername(name))[2]
      )
  )
);
create policy "read authorized case files" on storage.objects
for select to authenticated using (
  bucket_id='case-documents'
  and exists (
    select 1 from public.transfer_cases c
    where c.id::text=(storage.foldername(name))[1] and public.can_access_case(c.id)
  )
);
-- Sin UPDATE ni DELETE sobre storage.objects: no sobrescribir ni borrar desde cliente.

-- Restringir exposición de funciones auxiliares y de triggers.
revoke all on function public.my_role() from public,anon;
revoke all on function public.is_admin() from public,anon;
revoke all on function public.is_staff() from public,anon;
revoke all on function public.can_access_case(uuid) from public,anon;
revoke all on function public.can_manage_case(uuid) from public,anon;
revoke all on function public.on_new_user() from public,anon,authenticated;
revoke all on function public.audit_requirement_change() from public,anon,authenticated;
revoke all on function public.create_transfer_case(jsonb) from public,anon;
revoke all on function public.register_case_document(uuid,text,text,text) from public,anon;
revoke all on function public.submit_transfer_case(uuid) from public,anon;
revoke all on function public.change_case_status(uuid,text) from public,anon;
revoke all on function public.review_case_document(uuid,text,text) from public,anon;

grant execute on function public.my_role() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.can_access_case(uuid) to authenticated;
grant execute on function public.can_manage_case(uuid) to authenticated;
grant execute on function public.create_transfer_case(jsonb) to authenticated;
grant execute on function public.register_case_document(uuid,text,text,text) to authenticated;
grant execute on function public.submit_transfer_case(uuid) to authenticated;
grant execute on function public.change_case_status(uuid,text) to authenticated;
grant execute on function public.review_case_document(uuid,text,text) to authenticated;

-- Primer administrador: después de registrarte, ejecutar manualmente como propietario,
-- sustituyendo el UUID por el id de Authentication > Users. NO poner esto en frontend.
-- update public.user_roles set role='admin' where user_id='UUID_DEL_ADMIN';
