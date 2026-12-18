-- =====================================================================
-- INMOCENTER — Fase 2E: aviso por correo de los mensajes del expediente
-- Al insertar un mensaje en case_messages, la base de datos llama a la
-- Edge Function "notify-message", que envía el correo a la otra parte.
-- =====================================================================

create extension if not exists pg_net with schema extensions;

alter table public.case_messages
  add column if not exists notified_at timestamptz,  -- se ha procesado el aviso
  add column if not exists emailed_at timestamptz;   -- se ha enviado un correo

create or replace function public.notify_case_message() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform net.http_post(
    url := 'https://dfftkgpvodxlwfasxdsg.supabase.co/functions/v1/notify-message',
    body := jsonb_build_object('message_id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 5000
  );
  return new;
exception when others then
  -- Si falla el aviso, el mensaje se guarda igualmente
  raise warning 'notify_case_message: %', sqlerrm;
  return new;
end $$;

drop trigger if exists case_message_notify on public.case_messages;
create trigger case_message_notify
  after insert on public.case_messages
  for each row execute function public.notify_case_message();

revoke execute on function public.notify_case_message() from public, anon, authenticated;
