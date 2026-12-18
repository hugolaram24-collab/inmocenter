// =====================================================================
// INMOCENTER — Función "create-checkout" (Supabase Edge Function)
// Crea la página de pago de Stripe para el pago pendiente de un expediente.
//
// - El importe SIEMPRE sale de la base de datos (lo fija el gestor), nunca del navegador.
// - Solo puede pagar quien puede ver el expediente (el cliente, o la gestoría).
// - Secretos necesarios (Supabase > Edge Functions > Secrets):
//     STRIPE_SECRET_KEY   sk_test_... (modo prueba) o sk_live_... (real)
//     ALLOWED_ORIGINS     opcional, direcciones de la web separadas por comas
// - Al desplegar: desactivar "Verify JWT" (la función comprueba el usuario ella misma).
// Sin librerías externas: usa fetch contra las API de Stripe y de Supabase.
// =====================================================================

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
// Clave de servicio: sistema nuevo (SUPABASE_SECRET_KEYS = {"default":"sb_secret_..."}) o antiguo.
function keyFromJson(name: string): string {
  try {
    const o = JSON.parse(Deno.env.get(name) ?? '');
    return o.default ?? Object.values(o)[0] ?? '';
  } catch {
    return '';
  }
}
const SERVICE_KEY = keyFromJson('SUPABASE_SECRET_KEYS') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
// Las claves antiguas (JWT, "eyJ...") van también en Authorization; las nuevas (sb_secret_) solo en apikey.
const serviceHeaders = (): Record<string, string> =>
  SERVICE_KEY.startsWith('eyJ') ? { apikey: SERVICE_KEY, Authorization: 'Bearer ' + SERVICE_KEY } : { apikey: SERVICE_KEY };
const STRIPE_KEY = Deno.env.get('STRIPE_SECRET_KEY') ?? '';
const ALLOWED = (Deno.env.get('ALLOWED_ORIGINS') ??
  'http://localhost:5173,https://hugolaram24-collab.github.io').split(',').map(s => s.trim()).filter(Boolean);

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

type Payment = {
  id: string; case_id: string; status: string; fee: number; tax_dgt: number; itp: number;
  other: number; other_label: string | null; amount_cents: number; stripe_session_id: string | null;
};

async function stripe(path: string, method = 'GET', form?: URLSearchParams, idempotencyKey?: string) {
  const res = await fetch('https://api.stripe.com/v1/' + path, {
    method,
    headers: {
      Authorization: 'Bearer ' + STRIPE_KEY,
      ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {})
    },
    body: form?.toString()
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message ?? 'Error de Stripe');
  return data;
}

const cents = (n: number) => Math.round(Number(n) * 100);

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { message: 'Método no permitido' });
  if (!STRIPE_KEY) return json(501, { message: 'Los pagos todavía no están configurados (falta STRIPE_SECRET_KEY).' });

  const auth = req.headers.get('Authorization') ?? '';
  const apikey = req.headers.get('apikey') || keyFromJson('SUPABASE_PUBLISHABLE_KEYS') || Deno.env.get('SUPABASE_ANON_KEY') || '';
  const { case_id, return_url } = await req.json().catch(() => ({}));
  if (typeof case_id !== 'string' || typeof return_url !== 'string') return json(400, { message: 'Datos incompletos' });

  // La dirección de vuelta tiene que ser la de nuestra web.
  let back: URL;
  try { back = new URL(return_url); } catch { return json(400, { message: 'Dirección de vuelta no válida' }); }
  if (!ALLOWED.includes(back.origin)) return json(400, { message: 'Dirección de vuelta no permitida' });
  const base = back.origin + back.pathname;

  // 1. ¿Quién es el usuario?
  const userRes = await fetch(SUPABASE_URL + '/auth/v1/user', { headers: { apikey, Authorization: auth } });
  if (!userRes.ok) return json(401, { message: 'Inicia sesión' });
  const user = await userRes.json();

  // 2. Pago pendiente del expediente, leído CON LOS PERMISOS DEL USUARIO (RLS).
  const q = `${SUPABASE_URL}/rest/v1/case_payments?select=*&status=eq.pending&case_id=eq.${encodeURIComponent(case_id)}`;
  const payRes = await fetch(q, { headers: { apikey, Authorization: auth } });
  const payments: Payment[] = payRes.ok ? await payRes.json() : [];
  const p = payments[0];
  if (!p) return json(404, { message: 'No hay ningún pago pendiente en este expediente.' });

  const caseRes = await fetch(`${SUPABASE_URL}/rest/v1/transfer_cases?select=reference,vehicle_plate&id=eq.${encodeURIComponent(case_id)}`,
    { headers: { apikey, Authorization: auth } });
  const c = (await caseRes.json())[0] ?? { reference: '', vehicle_plate: '' };

  // 3. Si ya hay una página de pago abierta para este pago, se reutiliza.
  if (p.stripe_session_id) {
    try {
      const old = await stripe('checkout/sessions/' + p.stripe_session_id);
      if (old.status === 'open') return json(200, { url: old.url });
      if (old.status === 'complete') return json(409, { message: 'Este pago ya se ha completado. Se actualizará en unos segundos.' });
    } catch { /* sesión caducada o inexistente: se crea otra */ }
  }

  // 4. Crear la página de pago de Stripe con el desglose.
  const lines: [string, number][] = [
    ['Honorarios de gestoría', p.fee],
    ['Tasa DGT', p.tax_dgt],
    ['Impuesto de Transmisiones Patrimoniales (ITP)', p.itp],
    [p.other_label || 'Otros gastos', p.other]
  ];
  const form = new URLSearchParams();
  form.set('mode', 'payment');
  form.set('locale', 'es');
  form.set('success_url', `${base}#/expediente/${case_id}?pago=ok`);
  form.set('cancel_url', `${base}#/expediente/${case_id}?pago=cancelado`);
  form.set('client_reference_id', p.id);
  form.set('metadata[payment_id]', p.id);
  form.set('metadata[case_id]', p.case_id);
  form.set('payment_intent_data[metadata][payment_id]', p.id);
  form.set('payment_intent_data[description]', `Inmocenter ${c.reference} ${c.vehicle_plate}`.trim());
  form.set('expires_at', String(Math.floor(Date.now() / 1000) + 60 * 60)); // la página caduca en 1 hora
  if (user.email) form.set('customer_email', user.email);
  let i = 0;
  for (const [name, amount] of lines) {
    if (cents(amount) <= 0) continue;
    form.set(`line_items[${i}][quantity]`, '1');
    form.set(`line_items[${i}][price_data][currency]`, 'eur');
    form.set(`line_items[${i}][price_data][unit_amount]`, String(cents(amount)));
    form.set(`line_items[${i}][price_data][product_data][name]`, name);
    i++;
  }
  const total = lines.reduce((s, [, a]) => s + cents(a), 0);
  if (total !== p.amount_cents) return json(500, { message: 'El desglose no coincide con el total.' });

  let session;
  try {
    session = await stripe('checkout/sessions', 'POST', form, `checkout-${p.id}-${Math.floor(Date.now() / 60000)}`);
  } catch (e) {
    return json(502, { message: 'Stripe no ha podido crear el pago: ' + (e as Error).message });
  }

  // 5. Guardar el identificador de la página de pago (con la clave de servicio).
  await fetch(`${SUPABASE_URL}/rest/v1/case_payments?id=eq.${p.id}&status=eq.pending`, {
    method: 'PATCH',
    headers: { ...serviceHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ stripe_session_id: session.id })
  });

  return json(200, { url: session.url });
});
