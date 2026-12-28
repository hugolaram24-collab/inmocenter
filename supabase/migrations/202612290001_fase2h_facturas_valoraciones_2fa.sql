-- =====================================================================
-- INMOCENTER — Fase 2H
--   1. Facturas: numeración correlativa automática cuando se cobra un pago.
--   2. Valoraciones del cliente al terminar el trámite.
--   3. Verificación en dos pasos obligatoria para la gestoría
--      (sin código del móvil, el personal se trata como un cliente más).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. FACTURAS
-- ---------------------------------------------------------------------
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.transfer_cases(id) on delete restrict,
  payment_id uuid not null unique references public.case_payments(id) on delete restrict,
  series text not null,                -- año (2027) o PRUEBA-2027 para pagos de prueba
  number integer not null check (number > 0),
  full_number text not null unique,    -- 2027-0001
  issued_at timestamptz not null default now(),
  client_name text not null default '',
  client_nif text not null default '',
  client_address text not null default '',
  fee numeric(10,2) not null,
  tax_dgt numeric(10,2) not null,
  itp numeric(10,2) not null,
  other numeric(10,2) not null,
  other_label text,
  total_cents integer not null,
  unique (series, number)
);
alter table public.invoices enable row level security;
drop policy if exists "read invoices" on public.invoices;
create policy "read invoices" on public.invoices
  for select to authenticated using (public.can_access_case(case_id));
grant select on public.invoices to authenticated;
revoke insert, update, delete on public.invoices from anon, authenticated;

-- Emite la factura de un pago cobrado (una sola vez por pago).
create or replace function public.issue_invoice(p_payment_id uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_pay public.case_payments%rowtype;
  v_form jsonb; v_sig record; v_series text; v_num integer; v_id uuid;
  v_name text; v_nif text; v_addr text; v_role text;
begin
  select * into v_pay from public.case_payments where id = p_payment_id;
  if v_pay.id is null or v_pay.status <> 'paid' then return null; end if;
  select id into v_id from public.invoices where payment_id = p_payment_id;
  if v_id is not null then return v_id; end if;

  select form_data into v_form from public.transfer_cases where id = v_pay.case_id;
  -- Destinatario: quien firmó el mandato; si no hay firma, el comprador
  select signer_role, signer_name, signer_dni into v_sig
    from public.case_signatures where case_id = v_pay.case_id order by signed_at desc limit 1;
  v_role := case when v_sig.signer_role = 'vendedor' then 'vendedor' else 'comprador' end;
  v_name := coalesce(nullif(v_sig.signer_name, ''),
            trim(coalesce(v_form->>(v_role || 'Nombre'), '') || ' ' || coalesce(v_form->>(v_role || 'Apellidos'), '')));
  v_nif := upper(coalesce(nullif(v_sig.signer_dni, ''), v_form->>(v_role || 'Dni'), ''));
  v_addr := concat_ws(', ', nullif(v_form->>(v_role || 'Direccion'), ''),
            nullif(trim(coalesce(v_form->>(v_role || 'Cp'), '') || ' ' || coalesce(v_form->>(v_role || 'Municipio'), '')), ''),
            nullif(v_form->>(v_role || 'Provincia'), ''));

  v_series := case when coalesce(v_pay.livemode, false) then to_char(coalesce(v_pay.paid_at, now()) at time zone 'Europe/Madrid', 'YYYY')
                   else 'PRUEBA-' || to_char(coalesce(v_pay.paid_at, now()) at time zone 'Europe/Madrid', 'YYYY') end;
  -- Numeración sin huecos ni duplicados aunque se cobren dos pagos a la vez
  perform pg_advisory_xact_lock(hashtext('invoices-' || v_series));
  select coalesce(max(number), 0) + 1 into v_num from public.invoices where series = v_series;

  insert into public.invoices (case_id, payment_id, series, number, full_number, issued_at,
    client_name, client_nif, client_address, fee, tax_dgt, itp, other, other_label, total_cents)
  values (v_pay.case_id, v_pay.id, v_series, v_num, v_series || '-' || lpad(v_num::text, 4, '0'),
    coalesce(v_pay.paid_at, now()), coalesce(v_name, ''), coalesce(v_nif, ''), coalesce(v_addr, ''),
    v_pay.fee, v_pay.tax_dgt, v_pay.itp, v_pay.other, v_pay.other_label, v_pay.amount_cents)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.issue_invoice(uuid) from public, anon, authenticated;

create or replace function public.on_payment_paid() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'paid' and old.status is distinct from 'paid' then
    perform public.issue_invoice(new.id);
  end if;
  return new;
end $$;
revoke all on function public.on_payment_paid() from public, anon, authenticated;
drop trigger if exists case_payment_invoice on public.case_payments;
create trigger case_payment_invoice after update of status on public.case_payments
  for each row execute function public.on_payment_paid();

-- Pagos ya cobrados antes de esta versión
select public.issue_invoice(id) from public.case_payments where status = 'paid' order by paid_at nulls last;

-- ---------------------------------------------------------------------
-- 2. VALORACIONES
-- ---------------------------------------------------------------------
create table if not exists public.case_reviews (
  case_id uuid primary key references public.transfer_cases(id) on delete cascade,
  client_id uuid not null references auth.users(id),
  rating smallint not null check (rating between 1 and 5),
  comment text check (comment is null or length(comment) <= 1000),
  created_at timestamptz not null default now()
);
alter table public.case_reviews enable row level security;
drop policy if exists "read reviews" on public.case_reviews;
create policy "read reviews" on public.case_reviews
  for select to authenticated using (public.can_access_case(case_id));
grant select on public.case_reviews to authenticated;
revoke insert, update, delete on public.case_reviews from anon, authenticated;

create or replace function public.submit_case_review(p_case_id uuid, p_rating int, p_comment text default null)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.transfer_cases c
                 where c.id = p_case_id and c.client_id = (select auth.uid()) and c.status = 'finished') then
    raise exception 'Not allowed';
  end if;
  if p_rating not between 1 and 5 then raise exception 'Invalid rating'; end if;
  insert into public.case_reviews (case_id, client_id, rating, comment)
    values (p_case_id, (select auth.uid()), p_rating, nullif(left(trim(coalesce(p_comment, '')), 1000), ''))
  on conflict (case_id) do update set rating = excluded.rating, comment = excluded.comment, created_at = now();
end $$;
revoke all on function public.submit_case_review(uuid, int, text) from public, anon;
grant execute on function public.submit_case_review(uuid, int, text) to authenticated;

-- ---------------------------------------------------------------------
-- 3. VERIFICACIÓN EN DOS PASOS PARA LA GESTORÍA
--    my_role() solo devuelve 'employee'/'admin' si la sesión está verificada
--    con el código del móvil (aal2). Así todo lo que depende del rol
--    (is_admin, is_staff, can_access_case, can_manage_case…) lo exige.
-- ---------------------------------------------------------------------
create or replace function public.my_role() returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when r.role in ('employee', 'admin') and coalesce((select auth.jwt()->>'aal'), 'aal1') <> 'aal2' then 'client'
    else coalesce(r.role, 'client')
  end
  from (select (select ur.role from public.user_roles ur where ur.user_id = (select auth.uid())) as role) r
$$;

-- Para la web: rol real, nivel de la sesión y si ya tiene el código configurado
create or replace function public.my_staff_status() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'role', coalesce((select ur.role from public.user_roles ur where ur.user_id = (select auth.uid())), 'client'),
    'aal', coalesce((select auth.jwt()->>'aal'), 'aal1'),
    'has_mfa', exists (select 1 from auth.mfa_factors f where f.user_id = (select auth.uid()) and f.status = 'verified')
  )
$$;
revoke all on function public.my_staff_status() from public, anon;
grant execute on function public.my_staff_status() to authenticated;

-- Si alguien de la gestoría pierde el móvil, el propietario puede ejecutar aquí:
--   delete from auth.mfa_factors where user_id = (select id from auth.users where email = 'correo@ejemplo.es');
-- y esa persona volverá a configurar el código al entrar.
