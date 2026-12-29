
/**
 * INMOCENTER - FASE 2
 * Conexión con Supabase mediante su API HTTP.
 *
 * Utilizar únicamente la Publishable Key.
 * Nunca incluir claves secretas o service_role.
 */

const url = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
const key = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const configured = Boolean(url && key);

// ========================================
// AUTENTICACIÓN
// ========================================

export type Session = {
  access_token: string;
  refresh_token: string;
  expires_at?: number;
  user: {
    id: string;
    email?: string;
  };
};

const STORAGE = 'inmocenter.session';

const REMEMBER = 'inmocenter.recordar';
/** Sesión en localStorage si eligió «Mantener la sesión iniciada»; si no, se borra al cerrar el navegador. */
const store = (): Storage => {
  try { return localStorage.getItem(REMEMBER) === '1' ? localStorage : sessionStorage; } catch { return sessionStorage; }
};
export function setRemember(on: boolean) {
  try {
    if (on) localStorage.setItem(REMEMBER, '1'); else { localStorage.removeItem(REMEMBER); localStorage.removeItem(STORAGE); }
  } catch { /* sin almacenamiento */ }
}
export const rememberChosen = () => { try { return localStorage.getItem(REMEMBER) === '1'; } catch { return false; } };

export function getSession(): Session | null {
  try {
    return JSON.parse(store().getItem(STORAGE) || sessionStorage.getItem(STORAGE) || 'null');
  } catch {
    return null;
  }
}

const ROLE_KEY = 'inmocenter.role';

function saveSession(session: Session | null) {
  if (session) {
    store().setItem(STORAGE, JSON.stringify(session));
  } else {
    for (const st of [sessionStorage, localStorage]) { try { st.removeItem(STORAGE); } catch { /* nada */ } }
    sessionStorage.removeItem(ROLE_KEY);
    setRemember(false);
  }
  // Avisa al menú y a otras pantallas de que la sesión ha cambiado.
  window.dispatchEvent(new Event('inmocenter-auth'));
}

/** Dirección de la web (local o GitHub Pages) a la que vuelven los enlaces de los correos. */
export function appUrl(): string {
  return window.location.origin + import.meta.env.BASE_URL;
}

async function request(
  path: string,
  init: RequestInit = {},
  authenticated = true
): Promise<any> {
  if (!configured) {
    throw new Error(
      'Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en .env.local'
    );
  }

  const session = authenticated ? await refreshSession() : null;

  if (authenticated && !session) {
    throw new Error('Inicia sesión');
  }

  const token = authenticated ? session!.access_token : key;

  const response = await fetch(url + path, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${token}`,
      ...(init.body instanceof FormData
        ? {}
        : { 'Content-Type': 'application/json' }),
      ...init.headers
    }
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(
      data?.message ||
      data?.msg ||
      data?.error_description ||
      data?.error ||
      `Error ${response.status}`
    );
  }

  return data;
}

export async function login(email: string, password: string, remember = false) {
  setRemember(remember);
  const session = await request(
    '/auth/v1/token?grant_type=password',
    {
      method: 'POST',
      body: JSON.stringify({ email, password })
    },
    false
  );

  saveSession({
    ...session,
    expires_at: Date.now() + session.expires_in * 1000
  });

  return session;
}

export type SignupData = { fullName: string; phone: string; privacyAccepted: boolean };

/** Devuelve 'logged' si Supabase inicia la sesión directamente (confirmación de
 *  correo desactivada) o 'confirm' si hay que pulsar el enlace del correo. */
export async function signup(email: string, password: string, data?: SignupData): Promise<'logged' | 'confirm'> {
  const res = await request(
    '/auth/v1/signup?redirect_to=' + encodeURIComponent(appUrl()),
    {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        data: data ? { full_name: data.fullName, phone: data.phone, privacy_accepted: data.privacyAccepted ? 'true' : 'false' } : {}
      })
    },
    false
  );
  if (res?.access_token) {
    saveSession({ ...res, expires_at: Date.now() + res.expires_in * 1000 });
    return 'logged';
  }
  return 'confirm';
}

export async function recover(email: string) {
  return request(
    '/auth/v1/recover?redirect_to=' + encodeURIComponent(appUrl()),
    {
      method: 'POST',
      body: JSON.stringify({ email })
    },
    false
  );
}

export async function logout() {
  saveSession(null);
}

export async function refreshSession(): Promise<Session | null> {
  const session = getSession();

  if (!session) return null;

  if (
    !session.expires_at ||
    Date.now() < session.expires_at - 60000
  ) {
    return session;
  }

  try {
    // Esta petición no exige una sesión activa.
    // Por eso no se produce una llamada circular.
    const updated = await request(
      '/auth/v1/token?grant_type=refresh_token',
      {
        method: 'POST',
        body: JSON.stringify({
          refresh_token: session.refresh_token
        })
      },
      false
    );

    const next: Session = {
      ...updated,
      expires_at: Date.now() + updated.expires_in * 1000
    };

    saveSession(next);
    return next;
  } catch {
    saveSession(null);
    return null;
  }
}

// ========================================
// REQUISITOS DOCUMENTALES
// ========================================

export type Requirement = {
  id: string;
  code: string;
  name: string;
  description: string;
  required: boolean;
  active: boolean;
  operation: string;
};

export const defaultRequirements: Requirement[] = [
  ['buyer', 'DNI del comprador', true],
  ['seller', 'DNI del vendedor', true],
  ['itv', 'Ficha técnica / tarjeta ITV', true],
  ['permit', 'Permiso de circulación', true],
  ['contract', 'Contrato de compraventa', false],
  ['invoice', 'Factura de compraventa', false],
  ['tax', 'Justificante ITP', false],
  ['fee', 'Justificante de tasas', false],
  ['power', 'Autorización de representación', false],
  ['company', 'Documentación de empresa', false],
  ['extra', 'Otros documentos', false]
].map(([code, name, required]) => ({
  id: String(code),
  code: String(code),
  name: String(name),
  description: '',
  required: Boolean(required),
  active: true,
  operation: 'all'
}));

export async function requirements(): Promise<Requirement[]> {
  return request(
    '/rest/v1/document_requirements?select=*&active=eq.true&order=name.asc',
    {},
    false
  );
}

export async function allRequirements(): Promise<Requirement[]> {
  return request(
    '/rest/v1/document_requirements?select=*&order=name.asc'
  );
}

export async function setRequired(
  id: string,
  required: boolean
) {
  return request(
    '/rest/v1/document_requirements?id=eq.' +
      encodeURIComponent(id),
    {
      method: 'PATCH',
      headers: {
        Prefer: 'return=representation'
      },
      body: JSON.stringify({ required })
    }
  );
}

// ========================================
// EXPEDIENTES
// ========================================

export type CaseRecord = {
  id: string;
  reference: string;
  status: string;
  created_at: string;
  vehicle_plate: string;
  vehicle_brand: string;
  vehicle_model: string;
  client_id: string;
  operation: string;
  assigned_to?: string | null;
};

export async function myCases(): Promise<CaseRecord[]> {
  return request(
    '/rest/v1/transfer_cases?select=*&order=created_at.desc'
  );
}

export async function allCases(): Promise<CaseRecord[]> {
  // Supabase aplica RLS automáticamente.
  // Los administradores pueden ver todos los expedientes.
  // Los empleados solo los que tienen asignados.
  // Los clientes únicamente los suyos.
  return myCases();
}

export async function createCase(payload: unknown) {
  return request('/rest/v1/rpc/create_transfer_case', {
    method: 'POST',
    headers: {
      Prefer: 'return=representation'
    },
    body: JSON.stringify({ payload })
  });
}

export async function submitCase(id: string): Promise<string> {
  return request('/rest/v1/rpc/submit_transfer_case', {
    method: 'POST',
    body: JSON.stringify({
      p_case_id: id
    })
  });
}

export async function changeStatus(
  id: string,
  status: string
) {
  return request('/rest/v1/rpc/change_case_status', {
    method: 'POST',
    body: JSON.stringify({
      p_case_id: id,
      p_status: status
    })
  });
}

// ========================================
// DOCUMENTOS
// ========================================

export async function uploadDocument(
  caseId: string,
  code: string,
  file: File
) {
  const ext = file.name.split('.').pop()?.toLowerCase();

  if (
    !ext ||
    !['pdf', 'jpg', 'jpeg', 'png'].includes(ext) ||
    file.size > 10 * 1024 * 1024
  ) {
    throw new Error(
      'Formato o tamaño no permitido (máximo 10 MB)'
    );
  }

  const mime =
    ext === 'pdf'
      ? 'application/pdf'
      : ext === 'png'
        ? 'image/png'
        : 'image/jpeg';

  const path =
    `${caseId}/${code}/${crypto.randomUUID()}.${ext}`;

  const session = await refreshSession();

  if (!session) {
    throw new Error('Inicia sesión');
  }

  const response = await fetch(
    `${url}/storage/v1/object/case-documents/${path}`,
    {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': mime,
        'x-upsert': 'false'
      },
      body: file
    }
  );

  if (!response.ok) {
    const error = await response.json().catch(() => null);

    throw new Error(
      error?.message || 'No se pudo guardar el archivo'
    );
  }

  // El SQL comprueba que el archivo existe
  // y pertenece al usuario que lo ha subido.
  return request('/rest/v1/rpc/register_case_document', {
    method: 'POST',
    body: JSON.stringify({
      p_case_id: caseId,
      p_code: code,
      p_storage_path: path,
      p_original_name: file.name
    })
  });
}

export async function caseDocuments(caseId: string) {
  return request(
    '/rest/v1/case_documents?select=*&case_id=eq.' +
      encodeURIComponent(caseId)
  );
}

export async function signedUrl(path: string) {
  const encodedPath = path
    .split('/')
    .map(encodeURIComponent)
    .join('/');

  return request(
    '/storage/v1/object/sign/case-documents/' + encodedPath,
    {
      method: 'POST',
      body: JSON.stringify({
        expiresIn: 60
      })
    }
  );
}

export async function updateDocumentStatus(
  id: string,
  status: string,
  reason: string
) {
  return request('/rest/v1/rpc/review_case_document', {
    method: 'POST',
    body: JSON.stringify({
      p_document_id: id,
      p_status: status,
      p_reason: reason || null
    })
  });
}

// ========================================
// GESTIÓN DE EXPEDIENTES (panel y detalle)
// ========================================

export type Role = 'client' | 'employee' | 'admin';

export async function myRole(): Promise<Role> {
  return request('/rest/v1/rpc/my_role', { method: 'POST', body: '{}' });
}

export type CaseFull = CaseRecord & {
  form_data: Record<string, unknown>;
  case_context: Record<string, unknown>;
  updated_at: string;
};

export async function getCase(id: string): Promise<CaseFull | null> {
  const rows: CaseFull[] = await request(
    '/rest/v1/transfer_cases?select=*&id=eq.' + encodeURIComponent(id)
  );
  return rows[0] ?? null;
}

export type CaseRequirement = {
  id: string;
  case_id: string;
  requirement_code: string;
  requirement_name: string;
  required: boolean;
};

export async function caseRequirements(caseId: string): Promise<CaseRequirement[]> {
  return request(
    '/rest/v1/case_document_requirements?select=*&case_id=eq.' +
      encodeURIComponent(caseId) + '&order=required.desc,requirement_name.asc'
  );
}

export type CaseDocument = {
  id: string;
  case_id: string;
  requirement_code: string;
  storage_path: string;
  original_name: string;
  status: 'received' | 'reviewing' | 'accepted' | 'rejected' | 'replacement_required';
  rejection_reason: string | null;
  uploaded_by: string;
  created_at: string;
};

export type StatusChange = {
  id: number;
  old_status: string | null;
  new_status: string;
  changed_by: string | null;
  changed_at: string;
};

export async function statusHistory(caseId: string): Promise<StatusChange[]> {
  return request(
    '/rest/v1/case_status_history?select=*&case_id=eq.' +
      encodeURIComponent(caseId) + '&order=changed_at.desc'
  );
}

export type CaseEntry = {
  id: string;
  case_id: string;
  body: string;
  created_at: string;
  author_id?: string;
  sender_id?: string;
};

// Notas internas: solo administradores y empleados asignados (RLS).
export async function caseNotes(caseId: string): Promise<CaseEntry[]> {
  return request(
    '/rest/v1/case_notes?select=*&case_id=eq.' +
      encodeURIComponent(caseId) + '&order=created_at.desc'
  );
}

export async function addNote(caseId: string, body: string) {
  const session = await refreshSession();
  if (!session) throw new Error('Inicia sesión');
  return request('/rest/v1/case_notes', {
    method: 'POST',
    body: JSON.stringify({ case_id: caseId, author_id: session.user.id, body })
  });
}

// Mensajes: visibles para el cliente y para la gestoría.
export async function caseMessages(caseId: string): Promise<CaseEntry[]> {
  return request(
    '/rest/v1/case_messages?select=*&case_id=eq.' +
      encodeURIComponent(caseId) + '&order=created_at.asc'
  );
}

export async function sendMessage(caseId: string, body: string) {
  const session = await refreshSession();
  if (!session) throw new Error('Inicia sesión');
  return request('/rest/v1/case_messages', {
    method: 'POST',
    body: JSON.stringify({ case_id: caseId, sender_id: session.user.id, body })
  });
}

// ========================================
// TEXTOS EN ESPAÑOL
// ========================================

export const CASE_STATUS: Record<string, string> = {
  draft: 'Borrador',
  received: 'Solicitud recibida',
  pending_documents: 'Pendiente de documentación',
  reviewing: 'Documentación en revisión',
  documents_complete: 'Documentación completa',
  pending_payment: 'Pendiente de pago',
  processing: 'En tramitación',
  finished: 'Finalizado',
  incident: 'Incidencia',
  cancelled: 'Cancelado'
};

export const DOC_STATUS: Record<string, string> = {
  received: 'Recibido',
  reviewing: 'En revisión',
  accepted: 'Aceptado',
  rejected: 'Rechazado',
  replacement_required: 'Requiere sustitución'
};

// Mensajes de error de la base de datos traducidos para el usuario.
const ERRORS: Record<string, string> = {
  'Invalid TOTP code entered': 'El código no es correcto o ha caducado. Escribe el que aparece ahora en la app.',
  'Invalid rating': 'Elige de 1 a 5 estrellas.',
  'Forbidden': 'No tienes permiso para hacer esto en este expediente.',
  'Reason required': 'Escribe el motivo antes de rechazar o pedir sustitución.',
  'Required documents must be accepted':
    'Para finalizar, todos los documentos obligatorios tienen que estar aceptados.',
  'Invalid current state': 'Este expediente ya no admite cambios de estado (borrador, finalizado o cancelado).',
  'Case closed': 'El expediente está cerrado y no admite más documentos.'
};

Object.assign(ERRORS, {
  'User not found': 'No existe ninguna cuenta con ese correo. Esa persona tiene que registrarse antes en «Acceder».',
  'Cannot change own role': 'No puedes cambiar tu propio rol.',
  'Invalid employee': 'Esa cuenta no es empleado ni administrador.'
});

export function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/Could not find the (function|table)|does not exist/i.test(msg)) {
    return 'Falta ejecutar en Supabase alguno de los SQL nuevos de supabase/migrations (fase 2B o 2C).';
  }
  if (/Failed to fetch|NetworkError|Load failed|network/i.test(msg)) {
    return 'No hay conexión con el servidor. Revisa tu conexión a internet y vuelve a intentarlo.';
  }
  if (/JWT expired|invalid JWT|refresh_token/i.test(msg)) {
    return 'Tu sesión ha caducado. Vuelve a iniciar sesión.';
  }
  if (/Payload too large|exceeded the maximum allowed size/i.test(msg)) {
    return 'El archivo es demasiado grande. Prueba con una foto o un PDF más pequeño (máximo 10 MB).';
  }
  if (/rate limit|too many requests|429/i.test(msg)) {
    return 'Has hecho demasiados intentos seguidos. Espera unos minutos y vuelve a probar.';
  }
  return ERRORS[msg] ?? msg;
}

// ========================================
// EQUIPO, ASIGNACIONES Y A9 (fase 2B)
// ========================================

export type StaffMember = { user_id: string; email: string; role: Role };

export async function listStaff(): Promise<StaffMember[]> {
  return request('/rest/v1/rpc/list_staff', { method: 'POST', body: '{}' });
}

export async function setUserRole(email: string, role: Role) {
  return request('/rest/v1/rpc/set_user_role', {
    method: 'POST',
    body: JSON.stringify({ p_email: email, p_role: role })
  });
}

export async function assignCase(caseId: string, userId: string | null) {
  return request('/rest/v1/rpc/assign_case', {
    method: 'POST',
    body: JSON.stringify({ p_case_id: caseId, p_user: userId })
  });
}

export type A9Export = {
  id: number;
  case_id: string;
  mode: 'manual' | 'file' | 'api';
  external_ref: string | null;
  exported_by: string;
  exported_at: string;
};

export async function a9Exports(caseId?: string): Promise<A9Export[]> {
  return request(
    '/rest/v1/case_a9_exports?select=*&order=exported_at.desc' +
      (caseId ? '&case_id=eq.' + encodeURIComponent(caseId) : '')
  );
}

export async function markCaseA9(caseId: string, mode: A9Export['mode'], externalRef: string) {
  return request('/rest/v1/rpc/mark_case_a9', {
    method: 'POST',
    body: JSON.stringify({ p_case_id: caseId, p_mode: mode, p_external_ref: externalRef || null })
  });
}

/** Llama a una función de servidor de Supabase (Edge Function). */
export async function callFunction(name: string, body: unknown): Promise<any> {
  return request('/functions/v1/' + name, { method: 'POST', body: JSON.stringify(body) });
}


// ========================================
// REGISTRO: vuelta desde los enlaces de correo, contraseña y perfil (fase 2C)
// ========================================

/**
 * Cuando el usuario pulsa el enlace del correo (confirmar cuenta o recuperar
 * contraseña), Supabase vuelve a la web con los datos en la dirección:
 *   .../inmocenter/#access_token=...&refresh_token=...&type=signup
 * Esta función guarda la sesión y devuelve la pantalla a la que hay que ir.
 * Se llama en main.tsx ANTES de arrancar React (por el HashRouter).
 */
export async function handleAuthRedirect(): Promise<string | null> {
  const hash = window.location.hash.replace(/^#\/?/, '');
  if (!hash.includes('access_token=') && !hash.includes('error_description=')) return null;
  const params = new URLSearchParams(hash);

  if (params.get('error_description')) {
    const desc = params.get('error_description') || '';
    const msg = /expired|invalid/i.test(desc)
      ? 'El enlace ha caducado o ya se usó. Vuelve a solicitarlo.'
      : 'No se pudo completar el acceso: ' + desc;
    sessionStorage.setItem('inmocenter.authmsg', msg);
    return '/acceso';
  }

  const access_token = params.get('access_token')!;
  const refresh_token = params.get('refresh_token') || '';
  const expires_in = Number(params.get('expires_in') || 3600);
  const type = params.get('type');
  try {
    const res = await fetch(url + '/auth/v1/user', {
      headers: { apikey: key, Authorization: `Bearer ${access_token}` }
    });
    if (!res.ok) throw new Error();
    const user = await res.json();
    saveSession({ access_token, refresh_token, expires_at: Date.now() + expires_in * 1000, user });
  } catch {
    sessionStorage.setItem('inmocenter.authmsg', 'No se pudo validar el enlace. Inténtalo de nuevo.');
    return '/acceso';
  }
  if (type === 'recovery') return '/nueva-contrasena';
  if (localStorage.getItem('inmocenter.borrador')) {
    sessionStorage.setItem('inmocenter.authmsg', '¡Cuenta confirmada! Revisa tu solicitud y pulsa «Enviar solicitud».');
    return '/transferencia';
  }
  sessionStorage.setItem('inmocenter.authmsg', '¡Cuenta confirmada! Ya puedes solicitar tu transferencia.');
  return '/mis-transferencias';
}

/** Mensaje pendiente de mostrar en la pantalla de acceso (se lee una vez). */
export function takeAuthMessage(): string {
  const m = sessionStorage.getItem('inmocenter.authmsg') || '';
  sessionStorage.removeItem('inmocenter.authmsg');
  return m;
}

export async function updatePassword(password: string) {
  return request('/auth/v1/user', { method: 'PUT', body: JSON.stringify({ password }) });
}

/** Rol del usuario guardado durante la sesión, para pintar el menú sin esperar. */
export function cachedRole(): Role | null {
  return getSession() ? (sessionStorage.getItem(ROLE_KEY) as Role | null) : null;
}

export async function loadRole(): Promise<Role> {
  // Rol real (aunque falte el código de verificación): sirve para el menú.
  const st = await staffStatus().catch(() => null);
  const r = (st?.role as Role) ?? (await myRole());
  sessionStorage.setItem(ROLE_KEY, r);
  window.dispatchEvent(new Event('inmocenter-auth'));
  return r;
}

export type Profile = { id: string; full_name: string | null; phone: string | null; privacy_accepted_at: string | null };

export async function myProfile(): Promise<Profile | null> {
  const s = await refreshSession();
  if (!s) return null;
  const rows: Profile[] = await request('/rest/v1/profiles?select=id,full_name,phone,privacy_accepted_at&id=eq.' + s.user.id);
  return rows[0] ?? null;
}

export async function updateMyProfile(fullName: string, phone: string) {
  return request('/rest/v1/rpc/update_my_profile', {
    method: 'POST',
    body: JSON.stringify({ p_full_name: fullName, p_phone: phone })
  });
}

export type ClientContact = { full_name: string | null; email: string; phone: string | null };

export async function caseClientContact(caseId: string): Promise<ClientContact | null> {
  const rows: ClientContact[] = await request('/rest/v1/rpc/case_client_contact', {
    method: 'POST',
    body: JSON.stringify({ p_case_id: caseId })
  });
  return rows[0] ?? null;
}

Object.assign(ERRORS, {
  'Invalid login credentials': 'Correo o contraseña incorrectos.',
  'Email not confirmed': 'Todavía no has confirmado tu correo. Revisa tu bandeja de entrada (y la de spam).',
  'User already registered': 'Ya existe una cuenta con ese correo. Prueba a entrar o a recuperar la contraseña.',
  'Email address not authorized': 'Supabase no puede enviar correos a esta dirección todavía: falta configurar el servidor de correo (SMTP). Consulta REGISTRO_Y_CORREOS.md.',
  'Invalid phone': 'El teléfono no es válido. Usa solo números, espacios y el prefijo +.',
  'New password should be different from the old password.': 'La nueva contraseña tiene que ser distinta de la anterior.',
  'Login required': 'Inicia sesión para continuar.'
});

// ========================================
// PRECIOS Y PAGOS (fase 2D, Stripe)
// ========================================

export type Pricing = { fee_transfer: number; tax_dgt: number; tax_dgt_moped: number; updated_at: string };

export async function getPricing(): Promise<Pricing | null> {
  const rows: Pricing[] = await request('/rest/v1/pricing?select=fee_transfer,tax_dgt,tax_dgt_moped,updated_at&id=eq.1', {}, false);
  return rows?.[0] ? { ...rows[0], fee_transfer: Number(rows[0].fee_transfer), tax_dgt: Number(rows[0].tax_dgt), tax_dgt_moped: Number(rows[0].tax_dgt_moped) } : null;
}

export async function setPricing(fee: number, tax: number, taxMoped: number) {
  return request('/rest/v1/rpc/set_pricing', {
    method: 'POST',
    body: JSON.stringify({ p_fee: fee, p_tax: tax, p_tax_moped: taxMoped })
  });
}

export type Payment = {
  id: string;
  case_id: string;
  status: 'pending' | 'paid' | 'cancelled';
  fee: number; tax_dgt: number; itp: number; other: number;
  other_label: string | null;
  amount_cents: number;
  note: string | null;
  livemode: boolean | null;
  created_at: string;
  paid_at: string | null;
};

export async function casePayments(caseId: string): Promise<Payment[]> {
  const rows: Payment[] = await request(
    '/rest/v1/case_payments?select=id,case_id,status,fee,tax_dgt,itp,other,other_label,amount_cents,note,livemode,created_at,paid_at&case_id=eq.' +
      encodeURIComponent(caseId) + '&order=created_at.desc'
  );
  return rows.map(p => ({ ...p, fee: Number(p.fee), tax_dgt: Number(p.tax_dgt), itp: Number(p.itp), other: Number(p.other) }));
}

export async function requestPayment(caseId: string, p: { fee: number; tax: number; itp: number; other: number; otherLabel: string; note: string }) {
  return request('/rest/v1/rpc/request_payment', {
    method: 'POST',
    body: JSON.stringify({
      p_case_id: caseId, p_fee: p.fee, p_tax_dgt: p.tax, p_itp: p.itp,
      p_other: p.other, p_other_label: p.otherLabel || null, p_note: p.note || null
    })
  });
}

export async function cancelPayment(paymentId: string) {
  return request('/rest/v1/rpc/cancel_payment', { method: 'POST', body: JSON.stringify({ p_payment_id: paymentId }) });
}

/** Abre la página de pago segura de Stripe para el pago pendiente del expediente. */
export async function startCheckout(caseId: string) {
  const r = await callFunction('create-checkout', { case_id: caseId, return_url: appUrl() });
  if (!r?.url) throw new Error('No se pudo abrir la página de pago.');
  window.location.assign(r.url);
}

// useGrouping 'always': en español el navegador no pone el punto en 4 cifras (2904 → 2.904)
export const euros = (n: number) =>
  n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);

Object.assign(ERRORS, {
  'Invalid amount': 'El importe no es válido (mínimo 0,50 €, máximo 20.000 €, sin cantidades negativas).',
  'Payment not pending': 'Ese pago ya no está pendiente.'
});

// ─── Firmas (protección de datos + mandato) ─────────────────────────
export type CaseSignature = {
  id: string;
  case_id: string;
  signer_name: string;
  signer_dni: string;
  signer_role: string;
  documents: string[];
  text_version: string;
  text_sha256: string;
  file_sha256: string;
  storage_path: string;
  signed_at: string;
  ip: string | null;
  user_agent: string | null;
};

export async function caseSignatures(caseId: string): Promise<CaseSignature[]> {
  return request(`/rest/v1/case_signatures?case_id=eq.${caseId}&select=*&order=signed_at.desc`);
}

/** Sube el PDF firmado al expediente y deja constancia en la base de datos. */
export async function saveSignature(
  caseId: string,
  pdf: { blob: Blob; textSha: string; fileSha: string; signer: { role: string; name: string; dni: string; representing?: string } },
  version: string
) {
  const session = await refreshSession();
  if (!session) throw new Error('Inicia sesión');
  const path = `${caseId}/firmas/${crypto.randomUUID()}.pdf`;
  const r = await fetch(`${url}/storage/v1/object/case-documents/${path}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/pdf', 'x-upsert': 'false' },
    body: pdf.blob
  });
  if (!r.ok) throw new Error('No se ha podido guardar el documento firmado');
  return request('/rest/v1/rpc/record_case_signature', {
    method: 'POST',
    body: JSON.stringify({
      p_case_id: caseId,
      p_storage_path: path,
      p_signer_role: pdf.signer.role,
      p_signer_name: pdf.signer.name,
      p_signer_dni: pdf.signer.dni,
      p_representing: pdf.signer.representing ?? '',
      p_documents: ['rgpd', 'mandato'],
      p_text_version: version,
      p_text_sha256: pdf.textSha,
      p_file_sha256: pdf.fileSha
    })
  });
}

// ─── Panel «Resumen» ────────────────────────────────────────────────
export const dashPayments = (): Promise<{ case_id: string; status: string; amount_cents: number; created_at: string; paid_at: string | null }[]> =>
  request('/rest/v1/case_payments?select=case_id,status,amount_cents,created_at,paid_at');
export const dashHistory = (): Promise<{ case_id: string; new_status: string; changed_at: string }[]> =>
  request('/rest/v1/case_status_history?select=case_id,new_status,changed_at&order=changed_at.asc');
export const dashDocuments = (): Promise<{ case_id: string; status: string; requirement_code: string; created_at: string }[]> =>
  request('/rest/v1/case_documents?select=case_id,status,requirement_code,created_at');
export const dashSignedCases = async (): Promise<string[]> =>
  ((await request('/rest/v1/case_signatures?select=case_id')) as { case_id: string }[]).map(x => x.case_id);

// ─── Facturas ───────────────────────────────────────────────────────
export type Invoice = {
  id: string; case_id: string; payment_id: string; series: string; number: number; full_number: string;
  issued_at: string; client_name: string; client_nif: string; client_address: string;
  fee: number; tax_dgt: number; itp: number; other: number; other_label: string | null; total_cents: number;
};
export const caseInvoices = (caseId: string): Promise<Invoice[]> =>
  request(`/rest/v1/invoices?case_id=eq.${caseId}&select=*&order=issued_at.asc`);
export const allInvoices = (): Promise<Invoice[]> => request('/rest/v1/invoices?select=*&order=issued_at.asc');
export const allPayments = (): Promise<{ id: string; case_id: string; status: string; fee: number; tax_dgt: number; itp: number; other: number; amount_cents: number; paid_at: string | null; livemode: boolean | null }[]> =>
  request('/rest/v1/case_payments?select=id,case_id,status,fee,tax_dgt,itp,other,amount_cents,paid_at,livemode');

// ─── Valoraciones ───────────────────────────────────────────────────
export type Review = { case_id: string; rating: number; comment: string | null; created_at: string };
export const caseReview = async (caseId: string): Promise<Review | null> =>
  ((await request(`/rest/v1/case_reviews?case_id=eq.${caseId}&select=case_id,rating,comment,created_at`)) as Review[])[0] ?? null;
export const allReviews = (): Promise<Review[]> => request('/rest/v1/case_reviews?select=case_id,rating,comment,created_at');
export const submitReview = (caseId: string, rating: number, comment: string) =>
  request('/rest/v1/rpc/submit_case_review', { method: 'POST', body: JSON.stringify({ p_case_id: caseId, p_rating: rating, p_comment: comment }) });

// ─── Verificación en dos pasos (personal de la gestoría) ────────────
export type StaffStatus = { role: string; aal: 'aal1' | 'aal2'; has_mfa: boolean };
export const staffStatus = (): Promise<StaffStatus> => request('/rest/v1/rpc/my_staff_status', { method: 'POST', body: '{}' });
export const needsMfa = (st: StaffStatus | null) => !!st && (st.role === 'admin' || st.role === 'employee') && st.aal !== 'aal2';

type Factor = { id: string; factor_type: string; status: 'verified' | 'unverified'; friendly_name?: string };
export async function mfaFactors(): Promise<Factor[]> {
  const u = await request('/auth/v1/user');
  return (u?.factors ?? []).filter((f: Factor) => f.factor_type === 'totp');
}
export async function mfaEnroll(): Promise<{ id: string; qr: string; secret: string }> {
  // Borra intentos anteriores sin terminar para que no se acumulen
  for (const f of await mfaFactors()) if (f.status === 'unverified') await request(`/auth/v1/factors/${f.id}`, { method: 'DELETE' }).catch(() => undefined);
  const r = await request('/auth/v1/factors', {
    method: 'POST',
    body: JSON.stringify({ factor_type: 'totp', friendly_name: 'Inmocenter ' + new Date().toISOString().slice(0, 16) })
  });
  return { id: r.id, qr: qrDataUrl(r.totp.qr_code), secret: r.totp.secret };
}
/** Supabase da el QR como «data:image/svg+xml;utf-8,<svg…>» sin codificar: los «#»
 *  de los colores cortan la dirección y la imagen sale rota. Lo codificamos bien. */
export function qrDataUrl(raw: string): string {
  if (!raw || /;base64,/.test(raw)) return raw;
  const i = raw.indexOf('<svg');
  if (i < 0) return raw;
  let svg = raw.slice(i);
  try { svg = decodeURIComponent(svg); } catch { /* ya estaba sin codificar */ }
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
/** Comprueba el código de 6 cifras y deja la sesión verificada (aal2). */
export async function mfaVerify(factorId: string, code: string) {
  const ch = await request(`/auth/v1/factors/${factorId}/challenge`, { method: 'POST', body: '{}' });
  const s = await request(`/auth/v1/factors/${factorId}/verify`, {
    method: 'POST',
    body: JSON.stringify({ challenge_id: ch.id, code: code.replace(/\s/g, '') })
  });
  saveSession({ ...s, expires_at: Date.now() + s.expires_in * 1000 });
  await loadRole().catch(() => undefined);
}
