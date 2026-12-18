// =====================================================================
// INMOCENTER — Función "stripe-webhook" (Supabase Edge Function)
// Stripe llama aquí cuando un pago se completa. Comprobamos la firma
// (para saber que el aviso viene de verdad de Stripe) y marcamos el pago.
//
// - Secretos necesarios (Supabase > Edge Functions > Secrets):
//     STRIPE_WEBHOOK_SECRET   whsec_... (lo da Stripe al crear el webhook)
// - Al desplegar: desactivar "Verify JWT" (Stripe no envía sesión de Supabase).
// - En Stripe > Desarrolladores > Webhooks, apuntar a:
//     https://<proyecto>.supabase.co/functions/v1/stripe-webhook
//   con los eventos checkout.session.completed y checkout.session.async_payment_succeeded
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
const WEBHOOK_SECRET = Deno.env.get('STRIPE_WEBHOOK_SECRET') ?? '';
const TOLERANCE_SECONDS = 300;

const serviceHeaders = (): Record<string, string> =>
  SERVICE_KEY.startsWith('eyJ') ? { apikey: SERVICE_KEY, Authorization: 'Bearer ' + SERVICE_KEY } : { apikey: SERVICE_KEY };

const enc = new TextEncoder();
const toHex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Comprueba la cabecera Stripe-Signature (t=...,v1=...) con HMAC-SHA256. */
async function verifyStripeSignature(payload: string, header: string, secret: string, now = Date.now()) {
  const parts = header.split(',').map(p => p.split('=') as [string, string]);
  const t = parts.find(([k]) => k === 't')?.[1];
  const signatures = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || !signatures.length) return false;
  if (Math.abs(now / 1000 - Number(t)) > TOLERANCE_SECONDS) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = toHex(await crypto.subtle.sign('HMAC', key, enc.encode(`${t}.${payload}`)));
  return signatures.some(s => safeEqual(s, expected));
}

async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') return new Response('Método no permitido', { status: 405 });
  if (!WEBHOOK_SECRET) return new Response('Falta STRIPE_WEBHOOK_SECRET', { status: 500 });

  const payload = await req.text();
  const ok = await verifyStripeSignature(payload, req.headers.get('Stripe-Signature') ?? '', WEBHOOK_SECRET);
  if (!ok) return new Response('Firma no válida', { status: 400 });

  const event = JSON.parse(payload);
  const relevant = ['checkout.session.completed', 'checkout.session.async_payment_succeeded'];
  if (!relevant.includes(event.type)) return new Response('ignorado', { status: 200 });

  const s = event.data.object;
  // Con Bizum u otros métodos el cobro puede confirmarse un poco después
  // (llega entonces async_payment_succeeded).
  if (s.payment_status !== 'paid') return new Response('pendiente', { status: 200 });

  const res = await fetch(SUPABASE_URL + '/rest/v1/rpc/mark_payment_paid', {
    method: 'POST',
    headers: { ...serviceHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      p_session_id: s.id,
      p_payment_intent: typeof s.payment_intent === 'string' ? s.payment_intent : null,
      p_amount_cents: s.amount_total,
      p_livemode: Boolean(event.livemode)
    })
  });
  if (!res.ok) {
    // Stripe reintentará el aviso si respondemos con error.
    const text = await res.text();
    console.error('mark_payment_paid falló', res.status, text);
    return new Response('Error al registrar el pago', { status: 500 });
  }
  return new Response('ok', { status: 200 });
}

Deno.serve(handler);
