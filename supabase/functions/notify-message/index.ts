// =====================================================================
// INMOCENTER — Función "notify-message" (Supabase Edge Function)
// Cuando alguien escribe en los mensajes de un expediente, avisa por correo
// a la otra parte:
//   - si escribe la gestoría → al cliente
//   - si escribe el cliente → al empleado asignado (o a los administradores)
//
// La llama la base de datos (trigger con pg_net) con { "message_id": "..." }.
// No necesita clave: solo envía el aviso de un mensaje que existe de verdad y
// una sola vez (marca case_messages.notified_at). Desplegar con "Verify JWT" OFF.
//
// Secretos (Supabase > Edge Functions > Secrets):
//   BREVO_API_KEY    clave API de Brevo (xkeysib-...)
//   MAIL_FROM        remitente verificado en Brevo (ej.: avisos@tudominio.es)
//   MAIL_FROM_NAME   opcional, por defecto "Inmocenter"
//   SITE_URL         opcional, por defecto https://hugolaram24-collab.github.io/inmocenter/
//   MAIL_REPLY_TO    opcional: correo de la gestoría para las respuestas
// =====================================================================

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
function keyFromJson(name: string): string {
  try {
    const o = JSON.parse(Deno.env.get(name) ?? '');
    return o.default ?? Object.values(o)[0] ?? '';
  } catch {
    return '';
  }
}
const SERVICE_KEY = keyFromJson('SUPABASE_SECRET_KEYS') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const BREVO_API_KEY = Deno.env.get('BREVO_API_KEY') ?? '';
const MAIL_FROM = Deno.env.get('MAIL_FROM') ?? '';
const MAIL_FROM_NAME = Deno.env.get('MAIL_FROM_NAME') || 'Inmocenter';
const MAIL_REPLY_TO = Deno.env.get('MAIL_REPLY_TO') ?? '';
const SITE_URL = (Deno.env.get('SITE_URL') || 'https://hugolaram24-collab.github.io/inmocenter/').replace(/\/?$/, '/');
/** Si ya se avisó a la misma persona de este expediente hace menos de esto, no se repite el correo. */
const QUIET_MINUTES = 10;

const headers = (): Record<string, string> => ({
  ...(SERVICE_KEY.startsWith('eyJ') ? { apikey: SERVICE_KEY, Authorization: 'Bearer ' + SERVICE_KEY } : { apikey: SERVICE_KEY }),
  'Content-Type': 'application/json'
});

async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SUPABASE_URL}${path}`, { ...init, headers: { ...headers(), ...(init.headers ?? {}) } });
  if (!r.ok) throw new Error(`${path.split('?')[0]} ${r.status} ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

type Msg = { id: string; case_id: string; sender_id: string; body: string; created_at: string };
type Case = { id: string; reference: string; client_id: string; assigned_to: string | null; vehicle_plate: string };
type Person = { id: string; email: string; name: string };

async function person(id: string): Promise<Person | null> {
  const u = await rest(`/auth/v1/admin/users/${id}`).catch(() => null);
  if (!u?.email) return null;
  const p = await rest(`/rest/v1/profiles?id=eq.${id}&select=full_name`).catch(() => []);
  return { id, email: u.email, name: p?.[0]?.full_name || u.user_metadata?.full_name || '' };
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export function buildEmail(opts: { toStaff: boolean; reference: string; plate: string; senderName: string; body: string; link: string; to: Person }) {
  const text = opts.body.length > 1200 ? opts.body.slice(0, 1200) + '…' : opts.body;
  const subject = opts.toStaff
    ? `Nuevo mensaje del cliente · ${opts.reference}`
    : `La gestoría te ha escrito sobre tu expediente ${opts.reference}`;
  const intro = opts.toStaff
    ? `${opts.senderName || 'El cliente'} ha escrito en el expediente <b>${esc(opts.reference)}</b> (${esc(opts.plate)}):`
    : `Hola${opts.to.name ? ' ' + esc(opts.to.name.split(' ')[0]) : ''}, la gestoría te ha escrito sobre tu expediente <b>${esc(opts.reference)}</b> (${esc(opts.plate)}):`;
  const html = `<!doctype html><html><body style="margin:0;background:#f4f6fa;font-family:Arial,Helvetica,sans-serif;color:#1d2b45">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" style="max-width:560px;background:#fff;border-radius:14px;border:1px solid #e3e8f0" cellpadding="0" cellspacing="0">
<tr><td style="padding:22px 26px 6px;font-size:22px;font-weight:800;color:#112746">Inmo<span style="color:#2468ec">center</span></td></tr>
<tr><td style="padding:8px 26px;font-size:15px;line-height:1.55">${intro}</td></tr>
<tr><td style="padding:6px 26px 4px"><div style="background:#f3f7ff;border-left:4px solid #2468ec;border-radius:8px;padding:14px 16px;font-size:15px;line-height:1.55;white-space:pre-wrap">${esc(text)}</div></td></tr>
<tr><td style="padding:18px 26px 8px"><a href="${opts.link}" style="display:inline-block;background:#2468ec;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:10px">Ver y responder</a></td></tr>
<tr><td style="padding:8px 26px 22px;font-size:12.5px;color:#6b778c;line-height:1.5">Para responder, entra en ${opts.toStaff ? 'el expediente' : 'tu área privada'} con el botón de arriba. Te avisaremos por correo de cada mensaje nuevo.</td></tr>
</table></td></tr></table></body></html>`;
  const plain = `${intro.replace(/<[^>]+>/g, '')}\n\n${text}\n\nVer y responder: ${opts.link}`;
  return { subject, html, text: plain };
}

async function sendMail(to: Person[], mail: { subject: string; html: string; text: string }) {
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': BREVO_API_KEY, 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: MAIL_FROM_NAME, email: MAIL_FROM },
      to: to.map(p => ({ email: p.email, ...(p.name ? { name: p.name } : {}) })),
      ...(MAIL_REPLY_TO ? { replyTo: { email: MAIL_REPLY_TO } } : {}),
      subject: mail.subject,
      htmlContent: mail.html,
      textContent: mail.text
    })
  });
  if (!r.ok) throw new Error('Brevo ' + r.status + ' ' + (await r.text()));
}

export async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') return new Response('Método no permitido', { status: 405 });
  if (!BREVO_API_KEY || !MAIL_FROM) return Response.json({ ok: false, error: 'Faltan BREVO_API_KEY o MAIL_FROM' }, { status: 500 });

  let id = '';
  try { id = String((await req.json()).message_id ?? ''); } catch { /* vacío */ }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ ok: false, error: 'message_id no válido' }, { status: 400 });

  // Reclamar el aviso (una sola vez por mensaje)
  const claimed: Msg[] = await rest(`/rest/v1/case_messages?id=eq.${id}&notified_at=is.null`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ notified_at: new Date().toISOString() })
  });
  const msg = claimed?.[0];
  if (!msg) return Response.json({ ok: true, skipped: 'ya avisado o no existe' });

  const c: Case | undefined = (await rest(`/rest/v1/transfer_cases?id=eq.${msg.case_id}&select=id,reference,client_id,assigned_to,vehicle_plate`))?.[0];
  if (!c) return Response.json({ ok: true, skipped: 'expediente no encontrado' });

  const toStaff = msg.sender_id === c.client_id;
  let recipients: Person[] = [];
  if (!toStaff) {
    const p = await person(c.client_id);
    if (p) recipients = [p];
  } else {
    let ids = c.assigned_to ? [c.assigned_to] : [];
    if (!ids.length) {
      const admins: { user_id: string }[] = await rest(`/rest/v1/user_roles?role=eq.admin&select=user_id`);
      ids = admins.map(a => a.user_id);
    }
    recipients = (await Promise.all(ids.filter(x => x !== msg.sender_id).map(person))).filter((p): p is Person => !!p);
  }
  if (!recipients.length) return Response.json({ ok: true, skipped: 'sin destinatarios' });

  // No inundar: si ya se mandó un correo por un mensaje de esta misma persona hace poco, no se repite
  const since = new Date(Date.now() - QUIET_MINUTES * 60_000).toISOString();
  const recent: Msg[] = await rest(
    `/rest/v1/case_messages?case_id=eq.${c.id}&id=neq.${msg.id}&sender_id=eq.${msg.sender_id}&emailed_at=gte.${encodeURIComponent(since)}&select=id&limit=1`
  );
  if (recent.length) return Response.json({ ok: true, skipped: 'aviso reciente' });

  const sender = toStaff ? await person(msg.sender_id) : null;
  const link = `${SITE_URL}#/expediente/${c.id}`;
  const mail = buildEmail({ toStaff, reference: c.reference, plate: c.vehicle_plate, senderName: sender?.name || sender?.email || '', body: msg.body, link, to: recipients[0] });
  try {
    await sendMail(recipients, mail);
    await rest(`/rest/v1/case_messages?id=eq.${msg.id}`, { method: 'PATCH', body: JSON.stringify({ emailed_at: new Date().toISOString() }) });
  } catch (e) {
    // Si falla el envío, se libera para poder reintentar
    await rest(`/rest/v1/case_messages?id=eq.${msg.id}`, { method: 'PATCH', body: JSON.stringify({ notified_at: null }) }).catch(() => undefined);
    return Response.json({ ok: false, error: String(e) }, { status: 502 });
  }
  return Response.json({ ok: true, sent: recipients.length });
}

if (import.meta.main) Deno.serve(handler);
