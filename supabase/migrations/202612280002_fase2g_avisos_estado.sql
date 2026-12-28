-- =====================================================================
-- INMOCENTER — Fase 2G: avisos por correo de estado, documentos y
-- recordatorios automáticos. La base de datos llama a la Edge Function
-- "notify-case", que decide a quién escribir y registra cada aviso.
-- =====================================================================

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- Registro de avisos enviados (evita duplicados y limita recordatorios)
create table if not exists public.case_notifications (
  id bigint generated always as identity primary key,
  case_id uuid not null references public.transfer_cases(id) on delete cascade,
  kind text not null,            -- status | document | reminder
  ref text not null,             -- id del cambio, documento o fecha del recordatorio
  recipients text,               -- a quién se envió (correos)
  sent_at timestamptz not null default now(),
  unique (case_id, kind, ref)
);
create index if not exists case_notifications_case_idx on public.case_notifications(case_id, kind, sent_at desc);
alter table public.case_notifications enable row level security;
drop policy if exists "staff read notifications" on public.case_notifications;
create policy "staff read notifications" on public.case_notifications
  for select to authenticated using (public.is_staff() and public.can_access_case(case_id));
grant select on public.case_notifications to authenticated;
revoke insert, update, delete on public.case_notifications from anon, authenticated;

-- Llamada común a la función
create or replace function public.call_notify_case(p_body jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform net.http_post(
    url := 'https://dfftkgpvodxlwfasxdsg.supabase.co/functions/v1/notify-case',
    body := p_body,
    headers := jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 8000
  );
exception when others then
  raise warning 'call_notify_case: %', sqlerrm;
end $$;
revoke execute on function public.call_notify_case(jsonb) from public, anon, authenticated;

-- 1) Cambios de estado (todos pasan por case_status_history)
create or replace function public.notify_case_status() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.new_status is distinct from new.old_status and new.new_status <> 'draft' then
    perform public.call_notify_case(jsonb_build_object('event', 'status', 'history_id', new.id));
  end if;
  return new;
end $$;
drop trigger if exists case_status_notify on public.case_status_history;
create trigger case_status_notify after insert on public.case_status_history
  for each row execute function public.notify_case_status();
revoke execute on function public.notify_case_status() from public, anon, authenticated;

-- 2) Documento rechazado o que hay que sustituir
create or replace function public.notify_case_document() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status in ('rejected', 'replacement_required') and new.status is distinct from old.status then
    perform public.call_notify_case(jsonb_build_object('event', 'document', 'document_id', new.id));
  end if;
  return new;
end $$;
drop trigger if exists case_document_notify on public.case_documents;
create trigger case_document_notify after update of status on public.case_documents
  for each row execute function public.notify_case_document();
revoke execute on function public.notify_case_document() from public, anon, authenticated;

-- 3) Recordatorios: todos los días a las 10:00 (hora de Madrid en invierno; 9:00 UTC)
do $$
begin
  if exists (select 1 from cron.job where jobname = 'inmocenter-recordatorios') then
    perform cron.unschedule('inmocenter-recordatorios');
  end if;
  perform cron.schedule('inmocenter-recordatorios', '0 9 * * *',
    $job$ select public.call_notify_case('{"event":"reminders"}'::jsonb) $job$);
end $$;
