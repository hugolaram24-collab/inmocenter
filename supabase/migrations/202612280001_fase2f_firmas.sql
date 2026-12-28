-- =====================================================================
-- INMOCENTER — Fase 2F: firma de protección de datos y mandato
-- El cliente firma en la web; el PDF firmado va al almacenamiento privado
-- (<expediente>/firmas/...) y aquí queda la constancia: quién, cuándo,
-- desde qué IP y navegador, qué versión del texto y la huella SHA-256.
-- =====================================================================

create table if not exists public.case_signatures (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.transfer_cases(id) on delete cascade,
  signed_by uuid not null references auth.users(id),
  signer_role text not null check (signer_role in ('comprador','vendedor','representante')),
  signer_name text not null check (length(trim(signer_name)) between 3 and 200),
  signer_dni text not null check (signer_dni ~ '^[0-9XYZ][0-9]{7}[A-Z]$'),
  representing text not null default '',
  documents text[] not null,
  text_version text not null,
  text_sha256 text not null check (text_sha256 ~ '^[0-9a-f]{64}$'),
  file_sha256 text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  storage_path text not null unique,
  signed_at timestamptz not null default now(),
  ip text,
  user_agent text
);
create index if not exists case_signatures_case_idx on public.case_signatures(case_id, signed_at desc);

alter table public.case_signatures enable row level security;
drop policy if exists "read case signatures" on public.case_signatures;
create policy "read case signatures" on public.case_signatures
  for select to authenticated using (public.can_access_case(case_id));
grant select on public.case_signatures to authenticated;
revoke insert, update, delete on public.case_signatures from anon, authenticated;
-- Sin insert/update/delete directos: solo a través de la función de abajo.

create or replace function public.record_case_signature(
  p_case_id uuid, p_storage_path text, p_signer_role text, p_signer_name text, p_signer_dni text,
  p_representing text, p_documents text[], p_text_version text, p_text_sha256 text, p_file_sha256 text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_headers json;
begin
  if (select auth.uid()) is null then raise exception 'Login required'; end if;
  if not exists (select 1 from public.transfer_cases c where c.id = p_case_id and c.client_id = (select auth.uid())) then
    raise exception 'Not allowed';
  end if;
  if p_storage_path not like p_case_id::text || '/firmas/%' then raise exception 'Invalid path'; end if;
  if not exists (select 1 from storage.objects o
                 where o.bucket_id = 'case-documents' and o.name = p_storage_path
                   and o.owner_id = (select auth.uid())::text) then
    raise exception 'Uploaded file not found or not owned by user';
  end if;
  begin
    v_headers := current_setting('request.headers', true)::json;
  exception when others then v_headers := null;
  end;
  insert into public.case_signatures
    (case_id, signed_by, signer_role, signer_name, signer_dni, representing, documents,
     text_version, text_sha256, file_sha256, storage_path, ip, user_agent)
  values
    (p_case_id, (select auth.uid()), p_signer_role, trim(p_signer_name), upper(trim(p_signer_dni)),
     left(coalesce(trim(p_representing), ''), 300), p_documents, p_text_version, lower(p_text_sha256), lower(p_file_sha256),
     p_storage_path,
     left(split_part(coalesce(v_headers->>'x-forwarded-for', v_headers->>'x-real-ip', ''), ',', 1), 64),
     left(coalesce(v_headers->>'user-agent', ''), 400))
  returning id into v_id;
  insert into public.audit_logs(actor_id, action, case_id)
    values ((select auth.uid()), 'case_signed', p_case_id);
  return v_id;
end $$;

revoke all on function public.record_case_signature(uuid, text, text, text, text, text, text[], text, text, text) from public, anon;
grant execute on function public.record_case_signature(uuid, text, text, text, text, text, text[], text, text, text) to authenticated;
