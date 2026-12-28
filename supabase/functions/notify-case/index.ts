// =====================================================================
// INMOCENTER — Función "notify-case" (Supabase Edge Function)
// Avisos por correo del expediente:
//   { event: "status",   history_id }  → cambio de estado
//   { event: "document", document_id } → documento rechazado / a sustituir
//   { event: "reminders" }             → recordatorios diarios y petición de valoración (pg_cron)
// La llama la base de datos. Cada aviso se registra en case_notifications
// y no se repite. Desplegar con "Verify JWT" OFF.
// Secretos: BREVO_API_KEY, MAIL_FROM, MAIL_FROM_NAME (opc.), SITE_URL (opc.)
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
const SITE_URL = (Deno.env.get('SITE_URL') || 'https://hugolaram24-collab.github.io/inmocenter/').replace(/\/?$/, '/');

/** Recordatorios: días sin actividad del cliente, días entre recordatorios y máximo por expediente. */
export const REMINDER_AFTER_DAYS = 3;
export const REMINDER_EVERY_DAYS = 3;
export const REMINDER_MAX = 3;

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

type Case = { id: string; reference: string; client_id: string; assigned_to: string | null; vehicle_plate: string; status: string; updated_at: string };
type Person = { id: string; email: string; name: string };
const CASE_FIELDS = 'id,reference,client_id,assigned_to,vehicle_plate,status,updated_at';

async function getCase(id: string): Promise<Case | undefined> {
  return (await rest(`/rest/v1/transfer_cases?id=eq.${id}&select=${CASE_FIELDS}`))?.[0];
}
async function person(id: string): Promise<Person | null> {
  const u = await rest(`/auth/v1/admin/users/${id}`).catch(() => null);
  if (!u?.email) return null;
  const p = await rest(`/rest/v1/profiles?id=eq.${id}&select=full_name`).catch(() => []);
  return { id, email: u.email, name: p?.[0]?.full_name || u.user_metadata?.full_name || '' };
}
async function staffFor(c: Case): Promise<Person[]> {
  let ids = c.assigned_to ? [c.assigned_to] : [];
  if (!ids.length) ids = ((await rest(`/rest/v1/user_roles?role=eq.admin&select=user_id`)) as { user_id: string }[]).map(a => a.user_id);
  return (await Promise.all(ids.map(person))).filter((p): p is Person => !!p);
}

/** Registra el aviso; devuelve false si ya se había enviado (no repetir). */
async function claim(caseId: string, kind: string, ref: string): Promise<number | null> {
  const rows = await rest(`/rest/v1/case_notifications?on_conflict=case_id,kind,ref`, {
    method: 'POST',
    headers: { Prefer: 'return=representation,resolution=ignore-duplicates' },
    body: JSON.stringify({ case_id: caseId, kind, ref })
  });
  return rows?.[0]?.id ?? null;
}
async function release(id: number) {
  await rest(`/rest/v1/case_notifications?id=eq.${id}`, { method: 'DELETE' }).catch(() => undefined);
}
async function markSent(id: number, to: Person[]) {
  await rest(`/rest/v1/case_notifications?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ recipients: to.map(p => p.email).join(', ') }) }).catch(() => undefined);
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const euros = (n: number) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });

export type Mail = { subject: string; title: string; html: string; button: string; link: string };

export function renderMail(m: Mail, firstName: string) {
  const hello = firstName ? `Hola ${esc(firstName)},` : 'Hola,';
  const html = `<!doctype html><html><body style="margin:0;background:#f4f6fa;font-family:Arial,Helvetica,sans-serif;color:#1d2b45">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" style="max-width:560px;background:#fff;border-radius:14px;border:1px solid #e3e8f0" cellpadding="0" cellspacing="0">
<tr><td style="padding:22px 26px 6px;font-size:22px;font-weight:800;color:#112746">Inmo<span style="color:#2468ec">center</span></td></tr>
<tr><td style="padding:8px 26px 0;font-size:19px;font-weight:700">${esc(m.title)}</td></tr>
<tr><td style="padding:10px 26px;font-size:15px;line-height:1.55">${hello}<br><br>${m.html}</td></tr>
<tr><td style="padding:14px 26px 8px"><a href="${m.link}" style="display:inline-block;background:#2468ec;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:10px">${esc(m.button)}</a></td></tr>
<tr><td style="padding:8px 26px 22px;font-size:12.5px;color:#6b778c;line-height:1.5">Este es un aviso automático de Inmocenter sobre tu expediente. Puedes escribir a la gestoría desde el propio expediente.</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${hello}\n\n${m.html.replace(/<br\s*\/?>/g, '\n').replace(/<li>/g, '\n- ').replace(/<[^>]+>/g, '')}\n\n${m.button}: ${m.link}`;
  return { html, text };
}

async function sendMail(to: Person[], m: Mail) {
  for (const p of to) {
    const { html, text } = renderMail(m, p.name.split(' ')[0] ?? '');
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': BREVO_API_KEY, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: MAIL_FROM_NAME, email: MAIL_FROM },
        to: [{ email: p.email, ...(p.name ? { name: p.name } : {}) }],
        subject: m.subject,
        htmlContent: html,
        textContent: text
      })
    });
    if (!r.ok) throw new Error('Brevo ' + r.status + ' ' + (await r.text()));
  }
}

const caseLink = (c: Case) => `${SITE_URL}#/expediente/${c.id}`;

async function pendingDocsList(caseId: string) {
  const [docs, reqs] = await Promise.all([
    rest(`/rest/v1/case_documents?case_id=eq.${caseId}&select=requirement_code,status,rejection_reason,created_at&order=created_at.desc`),
    rest(`/rest/v1/case_document_requirements?case_id=eq.${caseId}&select=requirement_code,requirement_name,required`)
  ]) as [{ requirement_code: string; status: string; rejection_reason: string | null }[], { requirement_code: string; requirement_name: string; required: boolean }[]];
  const latest = new Map<string, (typeof docs)[number]>();
  for (const d of docs) if (!latest.has(d.requirement_code)) latest.set(d.requirement_code, d);
  const items: string[] = [];
  for (const r of reqs) {
    const d = latest.get(r.requirement_code);
    if (!d && r.required) items.push(`<li><b>${esc(r.requirement_name)}</b>: falta subirlo</li>`);
    else if (d && (d.status === 'rejected' || d.status === 'replacement_required'))
      items.push(`<li><b>${esc(r.requirement_name)}</b>: ${d.status === 'rejected' ? 'rechazado' : 'hay que sustituirlo'}${d.rejection_reason ? ` (${esc(d.rejection_reason)})` : ''}</li>`);
  }
  return items;
}

/* ---------------- Mensajes por estado ---------------- */
export async function statusMail(c: Case, status: string): Promise<Mail | null> {
  const ref = `<b>${esc(c.reference)}</b> (${esc(c.vehicle_plate)})`;
  const base = { link: caseLink(c), button: 'Ver mi expediente' };
  switch (status) {
    case 'received':
      return { ...base, subject: `Hemos recibido tu solicitud ${c.reference}`, title: 'Solicitud recibida',
        html: `Hemos recibido tu solicitud de transferencia ${ref}. La gestoría va a revisar tus datos y documentos y te avisaremos por correo de cada novedad.` };
    case 'pending_documents': {
      const items = await pendingDocsList(c.id);
      return { ...base, subject: `Necesitamos documentación para tu expediente ${c.reference}`, title: 'Falta documentación', button: 'Subir documentos',
        html: `Para seguir con tu transferencia ${ref} necesitamos que revises tu documentación:${items.length ? `<ul>${items.join('')}</ul>` : '<br><br>'}Puedes subirla desde tu expediente, también haciendo una foto con el móvil.` };
    }
    case 'documents_complete':
      return { ...base, subject: `Documentación completa · ${c.reference}`, title: 'Documentación completa',
        html: `Tu documentación para el expediente ${ref} está completa. El siguiente paso es el pago: te avisaremos en cuanto esté listo el importe final.` };
    case 'pending_payment': {
      const pay = (await rest(`/rest/v1/case_payments?case_id=eq.${c.id}&status=eq.pending&select=amount_cents&order=created_at.desc&limit=1`))?.[0];
      return { ...base, subject: `Ya puedes pagar tu transferencia ${c.reference}`, title: 'Pago pendiente', button: 'Pagar ahora',
        html: `El importe final de tu transferencia ${ref} ya está listo${pay ? `: <b>${euros(pay.amount_cents / 100)}</b>` : ''}. Puedes pagarlo con tarjeta desde tu expediente. En cuanto se reciba el pago empezamos el trámite con la DGT.` };
    }
    case 'processing':
      return { ...base, subject: `Estamos tramitando tu transferencia ${c.reference}`, title: 'En tramitación',
        html: `Hemos recibido todo lo necesario y ya estamos tramitando el cambio de titularidad de ${ref} ante la DGT. Te avisaremos cuando esté terminado.` };
    case 'finished':
      return { ...base, subject: `¡Transferencia terminada! · ${c.reference}`, title: 'Transferencia terminada',
        html: `El cambio de titularidad de ${ref} ya está hecho. En tu expediente tienes toda la información. Gracias por confiar en nosotros.` };
    case 'incident':
      return { ...base, subject: `Hay una incidencia en tu expediente ${c.reference}`, title: 'Incidencia en el expediente', button: 'Ver mensajes',
        html: `Ha surgido una incidencia con tu expediente ${ref}. Entra en tu expediente para ver los mensajes de la gestoría y lo que necesitamos.` };
    case 'cancelled':
      return { ...base, subject: `Expediente cancelado · ${c.reference}`, title: 'Expediente cancelado',
        html: `Tu expediente ${ref} ha sido cancelado. Si crees que es un error o tienes dudas, escríbenos desde el expediente.` };
    default:
      return null; // "reviewing" y otros: sin correo
  }
}

async function onStatus(historyId: string) {
  const h = (await rest(`/rest/v1/case_status_history?id=eq.${encodeURIComponent(historyId)}&select=id,case_id,old_status,new_status,changed_by`))?.[0];
  if (!h) return { skipped: 'cambio no encontrado' };
  const c = await getCase(h.case_id);
  if (!c) return { skipped: 'expediente no encontrado' };
  const byClient = h.changed_by === c.client_id;
  const jobs: { who: 'client' | 'staff'; mail: Mail }[] = [];
  if (h.new_status === 'received') {
    const m = await statusMail(c, 'received');
    if (m) jobs.push({ who: 'client', mail: m });
    const client = await person(c.client_id);
    jobs.push({ who: 'staff', mail: { subject: `Nueva solicitud ${c.reference} · ${c.vehicle_plate}`, title: 'Nueva solicitud de transferencia', button: 'Abrir expediente', link: caseLink(c),
      html: `${esc(client?.name || client?.email || 'Un cliente')} ha enviado la solicitud <b>${esc(c.reference)}</b> para el vehículo <b>${esc(c.vehicle_plate)}</b>. Ya puedes revisar sus datos y documentos.` } });
  } else if (!byClient) {
    const m = await statusMail(c, h.new_status);
    if (m) jobs.push({ who: 'client', mail: m });
  }
  if (!jobs.length) return { skipped: 'estado sin aviso' };
  const id = await claim(c.id, 'status', String(h.id));
  if (!id) return { skipped: 'ya avisado' };
  const sentTo: Person[] = [];
  try {
    for (const j of jobs) {
      const to = j.who === 'client' ? [await person(c.client_id)].filter((p): p is Person => !!p) : await staffFor(c);
      if (to.length) { await sendMail(to, j.mail); sentTo.push(...to); }
    }
  } catch (e) {
    if (!sentTo.length) await release(id);
    throw e;
  }
  await markSent(id, sentTo);
  return { sent: sentTo.length };
}

async function onDocument(documentId: string) {
  const d = (await rest(`/rest/v1/case_documents?id=eq.${documentId}&select=id,case_id,requirement_code,status,rejection_reason`))?.[0];
  if (!d || !['rejected', 'replacement_required'].includes(d.status)) return { skipped: 'documento sin aviso' };
  const c = await getCase(d.case_id);
  if (!c || ['finished', 'cancelled'].includes(c.status)) return { skipped: 'expediente cerrado' };
  const req = (await rest(`/rest/v1/case_document_requirements?case_id=eq.${c.id}&requirement_code=eq.${encodeURIComponent(d.requirement_code)}&select=requirement_name`))?.[0];
  const name = req?.requirement_name || d.requirement_code;
  const id = await claim(c.id, 'document', `${d.id}:${d.status}`);
  if (!id) return { skipped: 'ya avisado' };
  const client = await person(c.client_id);
  if (!client) { await release(id); return { skipped: 'sin correo' }; }
  const mail: Mail = {
    subject: `Revisa un documento de tu expediente ${c.reference}`,
    title: d.status === 'rejected' ? 'Documento rechazado' : 'Hay que sustituir un documento',
    button: 'Subir el documento',
    link: caseLink(c),
    html: `Hemos revisado tu documento <b>${esc(name)}</b> del expediente <b>${esc(c.reference)}</b> y ${d.status === 'rejected' ? 'no lo podemos aceptar' : 'necesitamos que lo sustituyas'}.${d.rejection_reason ? `<br><br>Motivo: <i>${esc(d.rejection_reason)}</i>` : ''}<br><br>Sube uno nuevo desde tu expediente; desde el móvil puedes hacerle una foto directamente.`
  };
  try { await sendMail([client], mail); } catch (e) { await release(id); throw e; }
  await markSent(id, [client]);
  return { sent: 1 };
}

/* ---------------- Recordatorios ---------------- */
async function lastClientActivity(c: Case): Promise<number> {
  const [doc, msg] = await Promise.all([
    rest(`/rest/v1/case_documents?case_id=eq.${c.id}&uploaded_by=eq.${c.client_id}&select=created_at&order=created_at.desc&limit=1`),
    rest(`/rest/v1/case_messages?case_id=eq.${c.id}&sender_id=eq.${c.client_id}&select=created_at&order=created_at.desc&limit=1`)
  ]);
  return Math.max(Date.parse(c.updated_at), doc?.[0] ? Date.parse(doc[0].created_at) : 0, msg?.[0] ? Date.parse(msg[0].created_at) : 0);
}

export function reminderMail(c: Case, kind: 'documents' | 'payment', items: string[], n: number): Mail {
  const ref = `<b>${esc(c.reference)}</b> (${esc(c.vehicle_plate)})`;
  return kind === 'payment'
    ? { subject: `Recordatorio: pago pendiente de tu transferencia ${c.reference}`, title: 'Tienes un pago pendiente', button: 'Pagar ahora', link: caseLink(c),
        html: `Te recordamos que el pago de tu transferencia ${ref} sigue pendiente. En cuanto lo hagas, empezamos el trámite con la DGT.` }
    : { subject: `Recordatorio: falta documentación de tu expediente ${c.reference}`, title: 'Seguimos esperando tu documentación', button: 'Subir documentos', link: caseLink(c),
        html: `Para poder seguir con tu transferencia ${ref} todavía necesitamos:${items.length ? `<ul>${items.join('')}</ul>` : '<br><br>'}${n >= REMINDER_MAX ? 'Este es el último recordatorio automático. ' : ''}Si tienes cualquier duda, escríbenos desde el expediente.` };
}

async function onReminders(now = Date.now()) {
  const cases: Case[] = await rest(`/rest/v1/transfer_cases?status=in.(pending_documents,pending_payment,reviewing,received)&select=${CASE_FIELDS}`);
  const out: string[] = [];
  const today = new Date(now).toISOString().slice(0, 10);
  for (const c of cases) {
    try {
      let kind: 'documents' | 'payment' | null = null;
      let items: string[] = [];
      if (c.status === 'pending_payment') kind = 'payment';
      else {
        items = await pendingDocsList(c.id);
        if (c.status === 'pending_documents' || items.some(i => !i.includes('falta subirlo'))) kind = items.length || c.status === 'pending_documents' ? 'documents' : null;
      }
      if (!kind) continue;
      if (now - (await lastClientActivity(c)) < REMINDER_AFTER_DAYS * 86400_000) continue;
      const prev: { sent_at: string }[] = await rest(`/rest/v1/case_notifications?case_id=eq.${c.id}&kind=eq.reminder&select=sent_at&order=sent_at.desc`);
      if (prev.length >= REMINDER_MAX) continue;
      if (prev[0] && now - Date.parse(prev[0].sent_at) < REMINDER_EVERY_DAYS * 86400_000) continue;
      const id = await claim(c.id, 'reminder', today);
      if (!id) continue;
      const client = await person(c.client_id);
      if (!client) { await release(id); continue; }
      try { await sendMail([client], reminderMail(c, kind, items, prev.length + 1)); } catch (e) { await release(id); throw e; }
      await markSent(id, [client]);
      out.push(c.reference);
    } catch (e) {
      console.error('recordatorio', c.reference, e);
    }
  }
  return { reminders: out, reviews: await onReviews(now) };
}

/* ---------------- Petición de valoración (1 día después de terminar) ---------------- */
export function reviewMail(c: Case): Mail {
  return {
    subject: `¿Qué tal ha ido tu transferencia ${c.reference}?`,
    title: '¿Nos das tu opinión?',
    button: 'Valorar en 10 segundos',
    link: caseLink(c),
    html: `Tu transferencia <b>${esc(c.reference)}</b> (${esc(c.vehicle_plate)}) ya está terminada. ¡Gracias por confiar en nosotros!<br><br>¿Nos dices qué tal ha ido? Solo tienes que elegir de 1 a 5 estrellas en tu expediente. Nos ayuda mucho a mejorar.`
  };
}

async function onReviews(now = Date.now()) {
  const out: string[] = [];
  const since = new Date(now - 30 * 86400_000).toISOString();
  const until = new Date(now - 86400_000).toISOString();
  const done: { case_id: string }[] = await rest(
    `/rest/v1/case_status_history?new_status=eq.finished&changed_at=gte.${since}&changed_at=lte.${until}&select=case_id`
  );
  for (const caseId of new Set(done.map(d => d.case_id))) {
    try {
      const c = await getCase(caseId);
      if (!c || c.status !== 'finished') continue;
      const rv = await rest(`/rest/v1/case_reviews?case_id=eq.${caseId}&select=case_id`);
      if (rv.length) continue;
      const id = await claim(caseId, 'review', 'ask');
      if (!id) continue;
      const client = await person(c.client_id);
      if (!client) { await release(id); continue; }
      try { await sendMail([client], reviewMail(c)); } catch (e) { await release(id); throw e; }
      await markSent(id, [client]);
      out.push(c.reference);
    } catch (e) {
      console.error('valoración', caseId, e);
    }
  }
  return out;
}

export async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') return new Response('Método no permitido', { status: 405 });
  if (!BREVO_API_KEY || !MAIL_FROM) return Response.json({ ok: false, error: 'Faltan BREVO_API_KEY o MAIL_FROM' }, { status: 500 });
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* vacío */ }
  try {
    if (body.event === 'status' && /^\d+$/.test(String(body.history_id))) return Response.json({ ok: true, ...(await onStatus(String(body.history_id))) });
    if (body.event === 'document' && /^[0-9a-f-]{36}$/i.test(String(body.document_id))) return Response.json({ ok: true, ...(await onDocument(String(body.document_id))) });
    if (body.event === 'reminders') return Response.json({ ok: true, ...(await onReminders()) });
    return Response.json({ ok: false, error: 'evento no válido' }, { status: 400 });
  } catch (e) {
    return Response.json({ ok: false, error: String(e) }, { status: 502 });
  }
}

Deno.serve(handler);
