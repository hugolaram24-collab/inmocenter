-- =====================================================================
-- INMOCENTER - FASE 2D: precios y pagos con Stripe
-- Ejecutar UNA VEZ en Supabase > SQL Editor, después de la fase 2C.
-- No borra datos.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tarifas de la gestoría (una sola fila, la edita el administrador)
-- ---------------------------------------------------------------------
create table public.pricing (
  id int primary key default 1 check (id = 1),
  fee_transfer numeric(10,2) not null default 0 check (fee_transfer between 0 and 10000),
  tax_dgt numeric(10,2) not null default 55.70 check (tax_dgt between 0 and 1000),
  tax_dgt_moped numeric(10,2) not null default 27.85 check (tax_dgt_moped between 0 and 1000),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
insert into public.pricing(id) values (1);
alter table public.pricing enable row level security;
-- Cualquiera puede ver las tarifas (se enseñan en el presupuesto antes de registrarse).
create policy "read pricing" on public.pricing for select to anon, authenticated using (true);
grant select on public.pricing to anon, authenticated;

create function public.set_pricing(p_fee numeric, p_tax numeric, p_tax_moped numeric)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Forbidden'; end if;
  update public.pricing
     set fee_transfer = round(p_fee, 2), tax_dgt = round(p_tax, 2), tax_dgt_moped = round(p_tax_moped, 2),
         updated_at = now(), updated_by = (select auth.uid())
   where id = 1;
  insert into public.audit_logs(actor_id, action) values ((select auth.uid()), 'set_pricing');
end $$;

-- ---------------------------------------------------------------------
-- 2. Pagos de cada expediente
--    El gestor fija el importe; el cliente solo puede pagarlo.
--    Solo el servidor (webhook de Stripe) puede marcarlo como pagado.
-- ---------------------------------------------------------------------
create table public.case_payments (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.transfer_cases(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','paid','cancelled')),
  fee numeric(10,2) not null check (fee >= 0),
  tax_dgt numeric(10,2) not null check (tax_dgt >= 0),
  itp numeric(10,2) not null default 0 check (itp >= 0),
  other numeric(10,2) not null default 0 check (other >= 0),
  other_label text check (other_label is null or length(other_label) <= 80),
  amount_cents integer generated always as (round((fee + tax_dgt + itp + other) * 100)::integer) stored,
  note text check (note is null or length(note) <= 500),
  stripe_session_id text unique,
  stripe_payment_intent text,
  livemode boolean,
  requested_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  cancelled_at timestamptz
);
create index case_payments_case_idx on public.case_payments(case_id);
-- Como mucho un pago pendiente por expediente.
create unique index case_payments_one_pending on public.case_payments(case_id) where status = 'pending';
alter table public.case_payments enable row level security;
create policy "read own or managed payments" on public.case_payments
  for select to authenticated using (public.can_access_case(case_id));
grant select on public.case_payments to authenticated;

-- El gestor pide el pago: cancela el pendiente anterior (si lo hay), crea el nuevo
-- y pasa el expediente a «Pendiente de pago».
create function public.request_payment(
  p_case_id uuid, p_fee numeric, p_tax_dgt numeric, p_itp numeric,
  p_other numeric default 0, p_other_label text default null, p_note text default null
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_status text; v_id uuid; v_total numeric;
begin
  if not public.can_manage_case(p_case_id) then raise exception 'Forbidden'; end if;
  select status into v_status from public.transfer_cases where id = p_case_id for update;
  if v_status is null then raise exception 'Case not found'; end if;
  if v_status in ('draft','finished','cancelled') then raise exception 'Invalid current state'; end if;
  if least(p_fee, p_tax_dgt, coalesce(p_itp,0), coalesce(p_other,0)) < 0 then raise exception 'Invalid amount'; end if;
  v_total := p_fee + p_tax_dgt + coalesce(p_itp,0) + coalesce(p_other,0);
  if v_total < 0.50 or v_total > 20000 then raise exception 'Invalid amount'; end if;

  update public.case_payments set status = 'cancelled', cancelled_at = now()
   where case_id = p_case_id and status = 'pending';

  insert into public.case_payments(case_id, fee, tax_dgt, itp, other, other_label, note, requested_by)
  values (p_case_id, round(p_fee,2), round(p_tax_dgt,2), round(coalesce(p_itp,0),2), round(coalesce(p_other,0),2),
          nullif(trim(coalesce(p_other_label,'')),''), nullif(trim(coalesce(p_note,'')),''), (select auth.uid()))
  returning id into v_id;

  if v_status <> 'pending_payment' then
    update public.transfer_cases set status = 'pending_payment', updated_at = now() where id = p_case_id;
    insert into public.case_status_history(case_id, old_status, new_status, changed_by)
    values (p_case_id, v_status, 'pending_payment', (select auth.uid()));
  end if;
  insert into public.audit_logs(actor_id, action, case_id) values ((select auth.uid()), 'request_payment', p_case_id);
  return v_id;
end $$;

create function public.cancel_payment(p_payment_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_case uuid;
begin
  select case_id into v_case from public.case_payments where id = p_payment_id and status = 'pending';
  if v_case is null then raise exception 'Payment not pending'; end if;
  if not public.can_manage_case(v_case) then raise exception 'Forbidden'; end if;
  update public.case_payments set status = 'cancelled', cancelled_at = now() where id = p_payment_id;
  insert into public.audit_logs(actor_id, action, case_id) values ((select auth.uid()), 'cancel_payment', v_case);
end $$;

-- SOLO para el servidor (función stripe-webhook, con la clave de servicio).
-- Marca el pago como cobrado y pasa el expediente a «En tramitación».
-- Si el pago estaba cancelado pero Stripe confirma el cobro, se registra igualmente
-- (el dinero ha llegado) para que la gestoría lo vea.
create function public.mark_payment_paid(
  p_session_id text, p_payment_intent text, p_amount_cents integer, p_livemode boolean
) returns text language plpgsql security definer set search_path = ''
as $$
declare v_pay public.case_payments; v_status text;
begin
  select * into v_pay from public.case_payments where stripe_session_id = p_session_id for update;
  if v_pay.id is null then raise exception 'Payment not found'; end if;
  if v_pay.status = 'paid' then return 'already_paid'; end if;
  if v_pay.amount_cents <> p_amount_cents then raise exception 'Amount mismatch'; end if;

  update public.case_payments
     set status = 'paid', paid_at = now(), stripe_payment_intent = p_payment_intent, livemode = p_livemode
   where id = v_pay.id;

  select status into v_status from public.transfer_cases where id = v_pay.case_id for update;
  if v_status = 'pending_payment' then
    update public.transfer_cases set status = 'processing', updated_at = now() where id = v_pay.case_id;
    insert into public.case_status_history(case_id, old_status, new_status, changed_by)
    values (v_pay.case_id, v_status, 'processing', null);
  end if;
  insert into public.audit_logs(actor_id, action, case_id) values (null, 'payment_paid', v_pay.case_id);
  return 'paid';
end $$;

-- ---------------------------------------------------------------------
-- 3. Permisos
-- ---------------------------------------------------------------------
revoke all on function public.set_pricing(numeric,numeric,numeric) from public, anon;
revoke all on function public.request_payment(uuid,numeric,numeric,numeric,numeric,text,text) from public, anon;
revoke all on function public.cancel_payment(uuid) from public, anon;
revoke all on function public.mark_payment_paid(text,text,integer,boolean) from public, anon, authenticated;

grant execute on function public.set_pricing(numeric,numeric,numeric) to authenticated;
grant execute on function public.request_payment(uuid,numeric,numeric,numeric,numeric,text,text) to authenticated;
grant execute on function public.cancel_payment(uuid) to authenticated;
grant execute on function public.mark_payment_paid(text,text,integer,boolean) to service_role;
