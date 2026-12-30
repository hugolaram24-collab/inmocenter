import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import * as api from './backend';
import { A9Panel } from './A9Panel';
import { PaymentPanel, PricingAdmin } from './Payments';
import { SignDocuments } from './SignDocuments';
import { Dashboard } from './Dashboard';
import { downloadInvoice } from './invoice';
import { exportCases } from './exportCsv';
import { COMPANY } from './company';
import { SIGN_VERSION, type SignedPdf } from './signatures';
import { Download, ShieldCheck } from 'lucide-react';
import { InstallButton } from './install';
import { PhotoOrFile, prepareFile } from './upload';

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });

const statusLabel = (s: string) => api.CASE_STATUS[s] ?? s;

function StatusBadge({ status }: { status: string }) {
  return <span className={'badge badge-' + status}>{statusLabel(status)}</span>;
}

function DocBadge({ status }: { status: string }) {
  return <span className={'badge doc-' + status}>{api.DOC_STATUS[status] ?? status}</span>;
}

/* ============================================================
   SESIÓN (para el menú y avisos)
   ============================================================ */
export function useAuthState() {
  const [session, setSession] = useState(api.getSession());
  const [role, setRole] = useState(api.cachedRole());
  useEffect(() => {
    const sync = () => { setSession(api.getSession()); setRole(api.cachedRole()); };
    window.addEventListener('inmocenter-auth', sync);
    if (api.getSession() && !api.cachedRole()) api.loadRole().catch(() => undefined);
    return () => window.removeEventListener('inmocenter-auth', sync);
  }, []);
  return { session, role, isStaff: role === 'admin' || role === 'employee' };
}

/** Enlaces del menú que dependen de si hay sesión y del rol. */
export function AccountLinks({ onClick }: { onClick: () => void }) {
  const { session, isStaff } = useAuthState();
  const navigate = useNavigate();
  if (!session) return <Link onClick={onClick} to="/acceso">Acceder</Link>;
  return (
    <>
      <Link onClick={onClick} to="/mis-transferencias">Mis transferencias</Link>
      {isStaff && <Link onClick={onClick} to="/admin">Gestión</Link>}
      <Link onClick={onClick} to="/mi-cuenta">Mi cuenta</Link>
      <a href="#/" onClick={e => { e.preventDefault(); onClick(); api.logout(); navigate('/'); }}>Salir</a>
    </>
  );
}

/** Aviso al empezar una transferencia si no hay sesión iniciada. */
export function LoginHint() {
  const { session } = useAuthState();
  if (session) return null;
  return (
    <p className="notice">
      Al final te pediremos entrar o crear una cuenta para enviar la solicitud. Lo que rellenes se guarda en este dispositivo, así que no perderás nada.
    </p>
  );
}

/* ============================================================
   ACCESO: entrar, crear cuenta y recuperar contraseña
   ============================================================ */
type Mode = 'login' | 'signup' | 'recover';

type AuthFormProps = {
  compact?: boolean;
  initialMode?: Mode;
  next?: string;
  /** Si se indica, al entrar no se cambia de página: se avisa al formulario que lo abrió. */
  onLoggedIn?: () => void;
  /** Muestra el aviso de que la solicitud a medias queda guardada. */
  savedNote?: boolean;
};

/** Página «Acceder». */
export function Auth() {
  const [params] = useSearchParams();
  return (
    <main className="shell legal">
      <AuthForm initialMode={params.get('modo') === 'registro' ? 'signup' : 'login'} next={params.get('next') || ''} />
    </main>
  );
}

/** Ventana pequeña para entrar o registrarse sin salir del formulario. */
export function LoginModal({ onClose, onLoggedIn }: { onClose: () => void; onLoggedIn: () => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Entrar o crear cuenta" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="modal-panel">
        <button className="modal-close" aria-label="Cerrar" onClick={onClose}>×</button>
        <p className="modal-lead">Para enviar tu solicitud necesitas una cuenta. <b>No perderás nada de lo que has rellenado.</b></p>
        <AuthForm compact savedNote onLoggedIn={onLoggedIn} />
      </div>
    </div>
  );
}

/** Formulario de entrar, crear cuenta o recuperar contraseña. */
export function AuthForm({ compact, initialMode = 'login', next = '', onLoggedIn, savedNote }: AuthFormProps) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState<boolean>(true);
  const [password2, setPassword2] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [privacy, setPrivacy] = useState(false);
  const [message, setMessage] = useState(compact ? '' : api.takeAuthMessage());
  const [error, setError] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  function switchMode(m: Mode) {
    setMode(m);
    setError('');
    setMessage('');
    setSentTo('');
  }

  async function goAfterLogin() {
    const role = await api.loadRole().catch(() => 'client' as api.Role);
    if (onLoggedIn) return onLoggedIn();
    navigate(next || (role === 'client' ? '/mis-transferencias' : '/admin'));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    if (mode === 'signup') {
      if (password !== password2) return setError('Las contraseñas no coinciden.');
      if (!privacy) return setError('Tienes que aceptar la política de privacidad.');
      if (phone && !/^[0-9 +()-]{6,20}$/.test(phone.trim())) return setError('El teléfono no es válido.');
    }
    setBusy(true);
    try {
      if (mode === 'login') {
        await api.login(email.trim(), password, remember);
        await goAfterLogin();
      } else if (mode === 'signup') {
        const r = await api.signup(email.trim(), password, { fullName: fullName.trim(), phone: phone.trim(), privacyAccepted: privacy });
        if (r === 'logged') await goAfterLogin();
        else setSentTo(email.trim());
      } else {
        await api.recover(email.trim());
        setMessage('Si existe una cuenta con ese correo, te llegará un enlace para crear una contraseña nueva.');
      }
    } catch (e) {
      setError(api.friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const title = mode === 'login' ? 'Acceder' : mode === 'signup' ? 'Crear cuenta' : 'Recuperar contraseña';

  return (
    <div className={compact ? 'auth-compact' : ''}>
      {compact ? <h2>{title}</h2> : <h1>{title}</h1>}
      {!api.configured && <p className="notice">El acceso real requiere configurar Supabase. Consulta el README.</p>}
      {mode !== 'recover' && (
        <div className="portal-tabs">
          <button className={mode === 'login' ? 'tab-on' : ''} onClick={() => switchMode('login')}>Ya tengo cuenta</button>
          <button className={mode === 'signup' ? 'tab-on' : ''} onClick={() => switchMode('signup')}>Soy nuevo</button>
        </div>
      )}
      {message && <p className="success-msg" role="status">{message}</p>}

      {sentTo ? (
        <div className="portal-case">
          <h3>Revisa tu correo</h3>
          <p>Te hemos enviado un enlace a <b>{sentTo}</b>. Púlsalo para activar tu cuenta y volverás aquí con la sesión iniciada.</p>
          {savedNote && <p><b>Tu solicitud queda guardada en este dispositivo.</b> Al pulsar el enlace del correo (en este mismo móvil u ordenador) volverás a ella para enviarla.</p>}
          <p className="muted-small">Si no lo ves en unos minutos, mira en la carpeta de spam.</p>
        </div>
      ) : (
        <form onSubmit={submit} className="portal-form">
          {mode === 'signup' && (
            <>
              <label className="field"><span>Nombre y apellidos</span>
                <input required maxLength={120} autoComplete="name" value={fullName} onChange={e => setFullName(e.target.value)} /></label>
              <label className="field"><span>Teléfono</span>
                <input type="tel" maxLength={20} autoComplete="tel" placeholder="600 000 000" value={phone} onChange={e => setPhone(e.target.value)} /></label>
            </>
          )}
          <label className="field"><span>Correo electrónico</span>
            <input type="email" name="email" id="login-email" required autoComplete={mode === 'signup' ? 'email' : 'username'}
              autoCapitalize="none" spellCheck={false} value={email} onChange={e => setEmail(e.target.value)} /></label>
          {mode !== 'recover' && (
            <label className="field"><span>Contraseña{mode === 'signup' ? ' (mínimo 8 caracteres)' : ''}</span>
              <input type="password" name="password" id="login-password" minLength={8} required autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password} onChange={e => setPassword(e.target.value)} /></label>
          )}
          {mode === 'login' && (
            <label className="check-line">
              <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />
              <span>Mantener la sesión iniciada en este dispositivo <small className="muted-small">(no lo marques en un ordenador compartido)</small></span>
            </label>
          )}
          {mode === 'signup' && (
            <>
              <label className="field"><span>Repite la contraseña</span>
                <input type="password" name="password2" minLength={8} required autoComplete="new-password" value={password2} onChange={e => setPassword2(e.target.value)} /></label>
              <label className="check-line">
                <input type="checkbox" checked={privacy} onChange={e => setPrivacy(e.target.checked)} />
                <span>He leído y acepto la <Link to="/privacidad" target="_blank">política de privacidad</Link>.</span>
              </label>
            </>
          )}
          {error && <p className="error big-error">{error}</p>}
          <button className="btn" disabled={busy || !api.configured}>
            {busy ? 'Procesando...' : mode === 'login' ? 'Entrar' : mode === 'signup' ? 'Crear cuenta' : 'Enviar enlace'}
          </button>
        </form>
      )}

      <p>
        {mode === 'recover'
          ? <button className="portal-link" onClick={() => switchMode('login')}>Volver a entrar</button>
          : <button className="portal-link" onClick={() => switchMode('recover')}>He olvidado mi contraseña</button>}
      </p>
      {!compact && (
        <p className="muted-small staff-hint">
          ¿Trabajas en la gestoría? Crea tu cuenta aquí como cualquier usuario y pide al administrador que te dé acceso desde Gestión → Equipo.
        </p>
      )}
    </div>
  );
}

/* ============================================================
   NUEVA CONTRASEÑA (al volver del enlace de recuperación)
   ============================================================ */
export function NewPassword() {
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const session = api.getSession();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== password2) return setError('Las contraseñas no coinciden.');
    setBusy(true);
    setError('');
    try {
      await api.updatePassword(password);
      setDone(true);
    } catch (e) {
      setError(api.friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell legal">
      <h1>Nueva contraseña</h1>
      {!session ? (
        <p className="notice">El enlace no es válido o ha caducado. <Link to="/acceso">Vuelve a pedirlo</Link>.</p>
      ) : done ? (
        <p className="success-msg">Contraseña cambiada. <Link to="/mis-transferencias">Ir a mis transferencias</Link></p>
      ) : (
        <form onSubmit={submit} className="portal-form">
          <label className="field"><span>Nueva contraseña (mínimo 8 caracteres)</span>
            <input type="password" minLength={8} required autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} /></label>
          <label className="field"><span>Repítela</span>
            <input type="password" minLength={8} required autoComplete="new-password" value={password2} onChange={e => setPassword2(e.target.value)} /></label>
          {error && <p className="error big-error">{error}</p>}
          <button className="btn" disabled={busy}>{busy ? 'Guardando...' : 'Guardar contraseña'}</button>
        </form>
      )}
    </main>
  );
}

/* ============================================================
   MI CUENTA
   ============================================================ */
export function MyAccount() {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { session, role } = useAuthState();
  const navigate = useNavigate();

  useEffect(() => {
    api.myProfile()
      .then(p => { if (p) { setFullName(p.full_name ?? ''); setPhone(p.phone ?? ''); } setLoaded(true); })
      .catch(e => { setError(api.friendlyError(e)); setLoaded(true); });
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api.updateMyProfile(fullName, phone);
      setMessage('Datos guardados.');
    } catch (e) {
      setError(api.friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  if (!session) {
    return <main className="shell legal"><h1>Mi cuenta</h1><p className="notice">Inicia sesión para ver tu cuenta. <Link to="/acceso">Acceder</Link></p></main>;
  }

  return (
    <main className="shell legal">
      <h1>Mi cuenta</h1>
      <p>{session.user.email} · {role === 'admin' ? 'Administrador' : role === 'employee' ? 'Empleado de la gestoría' : 'Cliente'}</p>
      {loaded && (
        <form onSubmit={save} className="portal-form">
          <label className="field"><span>Nombre y apellidos</span>
            <input maxLength={120} value={fullName} onChange={e => setFullName(e.target.value)} /></label>
          <label className="field"><span>Teléfono de contacto</span>
            <input type="tel" maxLength={20} value={phone} onChange={e => setPhone(e.target.value)} /></label>
          {message && <p className="success-msg">{message}</p>}
          {error && <p className="error big-error">{error}</p>}
          <button className="btn" disabled={busy}>{busy ? 'Guardando...' : 'Guardar'}</button>
        </form>
      )}
      <p className="muted-small">La gestoría usa estos datos solo para contactarte sobre tus trámites.</p>
      <p>
        <button className="portal-link" onClick={async () => {
          try { await api.recover(session.user.email || ''); setMessage('Te hemos enviado un enlace para cambiar la contraseña.'); }
          catch (e) { setError(api.friendlyError(e)); }
        }}>Cambiar contraseña</button>{' · '}
        <button className="portal-link" onClick={() => { api.logout(); navigate('/'); }}>Cerrar sesión</button>
      </p>
    </main>
  );
}

/* ============================================================
   MIS TRANSFERENCIAS (cliente)
   ============================================================ */
export function MyCases() {
  const [cases, setCases] = useState<api.CaseRecord[]>([]);
  const [welcome] = useState(api.takeAuthMessage());
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.refreshSession()
      .then(s => {
        if (!s) throw new Error('Inicia sesión para consultar tus expedientes');
        return api.myCases();
      })
      .then(setCases)
      .catch(e => setError(api.friendlyError(e)))
      .finally(() => setLoading(false));
  }, []);

  return (
    <main className="shell legal">
      <div className="title-row"><h1>Mis transferencias</h1><InstallButton className="btn ghost" /></div>
      <p>Consulta tus solicitudes y su estado. Solo se muestran expedientes a los que tienes acceso.</p>
      {welcome && <p className="success-msg">{welcome}</p>}
      {loading && <p>Cargando...</p>}
      {error && <p className="error">{error} · <Link to="/acceso">Acceder</Link></p>}
      {cases.map(c => (
        <article className="portal-case" key={c.id}>
          <div className="case-head">
            <h3>{c.reference} · {c.vehicle_plate}</h3>
            <StatusBadge status={c.status} />
          </div>
          <p>{c.vehicle_brand} {c.vehicle_model} · {c.operation} · {fmtDate(c.created_at)}</p>
          <Link to={'/expediente/' + c.id}>Ver expediente</Link>
        </article>
      ))}
      {!loading && !error && !cases.length && (
        <p>Aún no tienes expedientes. <Link to="/transferencia">Iniciar solicitud</Link></p>
      )}
    </main>
  );
}

/* ============================================================
   DETALLE DEL EXPEDIENTE (cliente y gestoría)
   ============================================================ */
const FORM_GROUPS: { title: string; fields: [string, string][] }[] = [
  {
    title: 'Vehículo',
    fields: [['matricula', 'Matrícula'], ['marca', 'Marca'], ['modelo', 'Modelo'], ['tipo', 'Tipo'],
      ['fecha', 'Fecha de la operación'], ['provincia', 'Provincia'], ['precio', 'Precio']]
  },
  ...(['comprador', 'vendedor'] as const).map(p => ({
    title: p === 'comprador' ? 'Comprador' : 'Vendedor',
    fields: [['Nombre', 'Nombre'], ['Apellidos', 'Apellidos'], ['Dni', 'DNI/NIE'], ['Telefono', 'Teléfono'],
      ['Email', 'Correo'], ['Direccion', 'Dirección'], ['Cp', 'C.P.'], ['Municipio', 'Municipio'],
      ['Provincia', 'Provincia'], ['Tipo', 'Tipo de persona']].map(([k, l]) => [p + k, l] as [string, string])
  }))
];

const MANAGE_STATUSES = ['received', 'pending_documents', 'reviewing', 'documents_complete',
  'pending_payment', 'processing', 'finished', 'incident', 'cancelled'];

export function CaseDetail() {
  return <StaffGate><CaseDetailInner /></StaffGate>;
}

function CaseDetailInner() {
  const { id } = useParams();
  const [search] = useSearchParams();
  const payReturn = search.get('pago');
  const [role, setRole] = useState<api.Role>('client');
  const [caseItem, setCaseItem] = useState<api.CaseFull | null>(null);
  const [reqs, setReqs] = useState<api.CaseRequirement[]>([]);
  const [docs, setDocs] = useState<api.CaseDocument[]>([]);
  const [history, setHistory] = useState<api.StatusChange[]>([]);
  const [notes, setNotes] = useState<api.CaseEntry[]>([]);
  const [messages, setMessages] = useState<api.CaseEntry[]>([]);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [noteText, setNoteText] = useState('');
  const [msgText, setMsgText] = useState('');
  const [showOld, setShowOld] = useState(false);
  const [staff, setStaff] = useState<api.StaffMember[]>([]);
  const [contact, setContact] = useState<api.ClientContact | null>(null);
  const [signatures, setSignatures] = useState<api.CaseSignature[]>([]);
  const [signedNow, setSignedNow] = useState<SignedPdf | null>(null);
  const [invoices, setInvoices] = useState<api.Invoice[]>([]);
  const [clientReview, setClientReview] = useState<api.Review | null>(null);

  const isStaff = role === 'admin' || role === 'employee';

  async function load() {
    if (!id) return;
    try {
      const s = await api.refreshSession();
      if (!s) throw new Error('Inicia sesión para ver el expediente');
      const [r, c] = await Promise.all([api.myRole(), api.getCase(id)]);
      if (!c) throw new Error('Expediente no encontrado o sin permisos');
      setRole(r);
      setCaseItem(c);
      const staff = r === 'admin' || r === 'employee';
      const [rq, d, h, m, n] = await Promise.all([
        api.caseRequirements(id),
        api.caseDocuments(id) as Promise<api.CaseDocument[]>,
        api.statusHistory(id),
        api.caseMessages(id),
        staff ? api.caseNotes(id) : Promise.resolve([])
      ]);
      setReqs(rq);
      setDocs(d);
      setHistory(h);
      setMessages(m);
      setNotes(n);
      setSignatures(await api.caseSignatures(id).catch(() => []));
      setInvoices(await api.caseInvoices(id).catch(() => []));
      setClientReview(await api.caseReview(id).catch(() => null));
      if (r === 'admin') setStaff(await api.listStaff().catch(() => []));
      if (staff) setContact(await api.caseClientContact(id).catch(() => null));
      setError('');
    } catch (e) {
      setError(api.friendlyError(e));
    }
  }

  useEffect(() => { load(); }, [id]);

  async function run(action: () => Promise<unknown>, ok: string) {
    setBusy(true);
    setInfo('');
    setError('');
    try {
      await action();
      await load();
      setInfo(ok);
    } catch (e) {
      setError(api.friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function view(path: string) {
    try {
      const r = await api.signedUrl(path);
      window.open(import.meta.env.VITE_SUPABASE_URL + '/storage/v1' + r.signedURL, '_blank', 'noopener,noreferrer');
    } catch (e) {
      setError(api.friendlyError(e));
    }
  }

  function review(doc: api.CaseDocument, status: api.CaseDocument['status']) {
    const reason = reasons[doc.id] ?? '';
    run(() => api.updateDocumentStatus(doc.id, status, reason),
      `Documento marcado como «${api.DOC_STATUS[status]}».`);
  }

  async function replace(code: string, raw?: File) {
    if (!raw || !id) return;
    const { file, error } = await prepareFile(raw);
    if (error || !file) { setError(error ?? 'No se ha podido usar ese archivo.'); return; }
    run(() => api.uploadDocument(id, code, file), 'Documento enviado. La gestoría lo revisará.');
  }

  // Documento más reciente por requisito + resumen de progreso.
  const docsByCode = useMemo(() => {
    const map: Record<string, api.CaseDocument[]> = {};
    [...docs].sort((a, b) => b.created_at.localeCompare(a.created_at))
      .forEach(d => (map[d.requirement_code] ??= []).push(d));
    return map;
  }, [docs]);

  const required = reqs.filter(r => r.required);
  const accepted = required.filter(r => docsByCode[r.requirement_code]?.[0]?.status === 'accepted').length;
  const closed = caseItem ? ['finished', 'cancelled'].includes(caseItem.status) : true;
  const form = caseItem?.form_data ?? {};

  return (
    <main className="shell legal case-detail">
      <p><Link to={isStaff ? '/admin' : '/mis-transferencias'}>← Volver</Link></p>
      <h1>Expediente</h1>
      {error && <p className="error big-error">{error}</p>}
      {info && <p className="success-msg" role="status">{info}</p>}

      {caseItem && (
        <>
          <section className="portal-case">
            <div className="case-head">
              <h2>{caseItem.reference}</h2>
              <StatusBadge status={caseItem.status} />
            </div>
            <p>{caseItem.vehicle_plate} · {caseItem.vehicle_brand} {caseItem.vehicle_model} · {caseItem.operation}</p>
            <p className="muted-small">Creado: {fmtDate(caseItem.created_at)} · Última actualización: {fmtDate(caseItem.updated_at)}</p>
            <div className="progress-docs">
              <div style={{ width: required.length ? (accepted / required.length) * 100 + '%' : '0%' }} />
            </div>
            <p className="muted-small">Documentos obligatorios aceptados: {accepted} de {required.length}</p>

            {isStaff && !['draft', 'finished', 'cancelled'].includes(caseItem.status) && (
              <label className="field status-field">
                <span>Cambiar estado del expediente</span>
                <select value={caseItem.status} disabled={busy}
                  onChange={e => run(() => api.changeStatus(caseItem.id, e.target.value),
                    'Estado actualizado a «' + statusLabel(e.target.value) + '».')}>
                  {MANAGE_STATUSES.map(s => <option key={s} value={s}>{statusLabel(s)}</option>)}
                </select>
              </label>
            )}
            {role === 'admin' && (
              <label className="field status-field">
                <span>Empleado asignado</span>
                <select value={caseItem.assigned_to ?? ''} disabled={busy}
                  onChange={e => run(() => api.assignCase(caseItem.id, e.target.value || null),
                    e.target.value ? 'Expediente asignado.' : 'Asignación quitada.')}>
                  <option value="">Sin asignar</option>
                  {staff.map(m => <option key={m.user_id} value={m.user_id}>{m.email}{m.role === 'admin' ? ' (admin)' : ''}</option>)}
                </select>
              </label>
            )}
            {isStaff && caseItem.status === 'draft' && (
              <p className="notice">Este expediente es un borrador: el cliente todavía no lo ha enviado, así que no se puede cambiar su estado.</p>
            )}
          </section>

          {caseItem.status !== 'draft' && (
            <PaymentPanel caseItem={caseItem} isStaff={isStaff} onChanged={load} returnStatus={payReturn} />
          )}

          {isStaff && (
            <section>
              <h3>Datos de la solicitud</h3>
              <div className="data-grid">
                {contact && (
                  <div className="portal-case">
                    <b>Cliente (cuenta)</b>
                    <dl>
                      <div><dt>Nombre</dt><dd>{contact.full_name || '—'}</dd></div>
                      <div><dt>Correo</dt><dd><a href={'mailto:' + contact.email}>{contact.email}</a></dd></div>
                      <div><dt>Teléfono</dt><dd>{contact.phone ? <a href={'tel:' + contact.phone.replace(/\s/g, '')}>{contact.phone}</a> : '—'}</dd></div>
                    </dl>
                  </div>
                )}
                {FORM_GROUPS.map(g => (
                  <div className="portal-case" key={g.title}>
                    <b>{g.title}</b>
                    <dl>
                      {g.fields.filter(([k]) => form[k] !== undefined && form[k] !== '').map(([k, l]) => (
                        <div key={k}><dt>{l}</dt><dd>{String(form[k])}</dd></div>
                      ))}
                    </dl>
                  </div>
                ))}
              </div>
            </section>
          )}

          {caseItem.status === 'finished' && (isStaff ? (
            clientReview && (
              <section>
                <h3>Valoración del cliente</h3>
                <p className="stars-static" aria-label={`${clientReview.rating} de 5 estrellas`}>{'★'.repeat(clientReview.rating)}<span>{'★'.repeat(5 - clientReview.rating)}</span></p>
                {clientReview.comment && <p className="muted-small">«{clientReview.comment}»</p>}
              </section>
            )
          ) : (
            <ReviewCard caseId={caseItem.id} review={clientReview} onSaved={setClientReview} />
          ))}

          {invoices.length > 0 && (
            <section>
              <h3>Facturas</h3>
              {invoices.map(inv => (
                <div className="portal-case doc-row" key={inv.id}>
                  <div className="case-head">
                    <span>
                      <b>{COMPANY.invoiceTitle} {inv.full_number}</b> · {new Date(inv.issued_at).toLocaleDateString('es-ES')} · {api.euros(inv.total_cents / 100)}
                      {inv.series.startsWith('PRUEBA') && <small className="muted-small"> (pago de prueba)</small>}
                    </span>
                    <button className="portal-link" onClick={() => downloadInvoice(inv, caseItem.vehicle_plate).catch(e => setError(api.friendlyError(e)))}>
                      Descargar PDF
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}

          <section>
            <h3>Protección de datos y mandato</h3>
            {signatures.length ? (
              signatures.map(sg => (
                <div className="portal-case doc-row" key={sg.id}>
                  <div className="case-head">
                    <span>
                      <b>Firmado por {sg.signer_name}</b> ({sg.signer_role}, DNI/NIE {sg.signer_dni})
                      <small className="muted-small" style={{ display: 'block' }}>
                        {new Date(sg.signed_at).toLocaleString('es-ES')} · Texto versión {sg.text_version}
                        {isStaff && sg.ip ? ` · IP ${sg.ip}` : ''}
                      </small>
                    </span>
                    <button className="portal-link" onClick={() => view(sg.storage_path)}>Ver PDF firmado</button>
                  </div>
                </div>
              ))
            ) : isStaff ? (
              <p className="notice">El cliente todavía no ha firmado la protección de datos ni el mandato.</p>
            ) : ['finished', 'cancelled'].includes(caseItem.status) ? (
              <p className="muted-small">No hay documentos firmados en este expediente.</p>
            ) : (
              <SignDocuments
                context={{
                  plate: caseItem.vehicle_plate,
                  brand: caseItem.vehicle_brand,
                  model: caseItem.vehicle_model,
                  operation: caseItem.operation,
                  buyerName: [form.compradorNombre, form.compradorApellidos].filter(Boolean).join(' '),
                  sellerName: [form.vendedorNombre, form.vendedorApellidos].filter(Boolean).join(' ')
                }}
                buyer={{ name: [form.compradorNombre, form.compradorApellidos].filter(Boolean).join(' '), dni: String(form.compradorDni ?? '') }}
                seller={{ name: [form.vendedorNombre, form.vendedorApellidos].filter(Boolean).join(' '), dni: String(form.vendedorDni ?? '') }}
                email={api.getSession()?.user?.email ?? ''}
                signed={signedNow}
                onSigned={pdf => {
                  setSignedNow(pdf);
                  if (pdf) run(() => api.saveSignature(caseItem.id, pdf, SIGN_VERSION).then(() => setSignedNow(null)), 'Documentos firmados y guardados en tu expediente.');
                }}
              />
            )}
          </section>

          <section>
            <h3>Documentación</h3>
            {reqs.map(r => {
              const list = docsByCode[r.requirement_code] ?? [];
              const last = list[0];
              const needsNew = !last || last.status === 'rejected' || last.status === 'replacement_required';
              return (
                <div className="portal-case doc-row" key={r.id}>
                  <div className="case-head">
                    <span>
                      <b>{r.requirement_name}</b>{' '}
                      <small className="muted-small">{r.required ? 'Obligatorio' : 'Opcional'}</small>
                    </span>
                    {last ? <DocBadge status={last.status} /> : <span className="badge doc-missing">Sin aportar</span>}
                  </div>

                  {last && (
                    <p>
                      {last.original_name} · {fmtDate(last.created_at)}{' '}
                      <button className="portal-link" onClick={() => view(last.storage_path)}>Ver archivo</button>
                    </p>
                  )}
                  {last?.rejection_reason && <p className="reason">Motivo: {last.rejection_reason}</p>}

                  {isStaff && last && !closed && (
                    <div className="review-box">
                      <input placeholder="Motivo (obligatorio para rechazar o pedir sustitución)"
                        value={reasons[last.id] ?? ''}
                        onChange={e => setReasons({ ...reasons, [last.id]: e.target.value })} />
                      <div className="review-actions">
                        <button className="btn btn-ok" disabled={busy || last.status === 'accepted'} onClick={() => review(last, 'accepted')}>Aceptar</button>
                        <button className="btn ghost" disabled={busy} onClick={() => review(last, 'replacement_required')}>Pedir sustitución</button>
                        <button className="btn btn-ko" disabled={busy} onClick={() => review(last, 'rejected')}>Rechazar</button>
                      </div>
                    </div>
                  )}

                  {!closed && caseItem.status !== 'draft' && needsNew && (
                    <div className="upload-inline">
                      <span>{last ? 'Sube una versión nueva' : 'Aporta este documento'} (foto o PDF, máx. 10 MB)</span>
                      <PhotoOrFile compact label={r.requirement_name} disabled={busy} onFile={file => replace(r.requirement_code, file)} />
                    </div>
                  )}

                  {showOld && list.slice(1).map(d => (
                    <p className="muted-small" key={d.id}>
                      Versión anterior: {d.original_name} · {api.DOC_STATUS[d.status]} · {fmtDate(d.created_at)}{' '}
                      <button className="portal-link" onClick={() => view(d.storage_path)}>Ver</button>
                    </p>
                  ))}
                </div>
              );
            })}
            {docs.length > Object.keys(docsByCode).length && (
              <button className="portal-link" onClick={() => setShowOld(!showOld)}>
                {showOld ? 'Ocultar versiones anteriores' : 'Mostrar versiones anteriores'}
              </button>
            )}
          </section>

          {isStaff && caseItem.status !== 'draft' && (
            <A9Panel caseItem={caseItem} docs={docs} reqs={reqs}
              allRequiredAccepted={required.length > 0 && accepted === required.length} />
          )}

          <section>
            <h3>Mensajes con {isStaff ? 'el cliente' : 'la gestoría'}</h3>
            <p className="muted-small">
              {isStaff
                ? 'El cliente recibe un aviso por correo con cada mensaje que le escribas.'
                : 'Te avisaremos por correo cuando la gestoría te escriba. Lo que escribas aquí le llega a la gestoría también por correo.'}
            </p>
            {!messages.length && <p className="muted-small">Todavía no hay mensajes.</p>}
            <div className="messages">
              {messages.map(m => {
                const fromClient = m.sender_id === caseItem.client_id;
                const mine = isStaff ? !fromClient : fromClient;
                return (
                  <div key={m.id} className={'msg ' + (mine ? 'msg-mine' : '')}>
                    <small>{fromClient ? 'Cliente' : 'Gestoría'} · {fmtDate(m.created_at)}</small>
                    <p>{m.body}</p>
                  </div>
                );
              })}
            </div>
            <form className="inline-form" onSubmit={e => {
              e.preventDefault();
              const body = msgText.trim();
              if (body) run(() => api.sendMessage(caseItem.id, body).then(() => setMsgText('')), isStaff ? 'Mensaje enviado. El cliente recibirá un aviso por correo.' : 'Mensaje enviado. La gestoría recibirá un aviso por correo.');
            }}>
              <textarea rows={2} maxLength={2000} placeholder="Escribe un mensaje..." value={msgText} onChange={e => setMsgText(e.target.value)} />
              <button className="btn" disabled={busy || !msgText.trim()}>Enviar</button>
            </form>
          </section>

          {isStaff && (
            <section>
              <h3>Notas internas <small className="muted-small">(el cliente no las ve)</small></h3>
              <form className="inline-form" onSubmit={e => {
                e.preventDefault();
                const body = noteText.trim();
                if (body) run(() => api.addNote(caseItem.id, body).then(() => setNoteText('')), 'Nota guardada.');
              }}>
                <textarea rows={2} maxLength={2000} placeholder="Ej.: llamado al vendedor, falta firma del contrato..." value={noteText} onChange={e => setNoteText(e.target.value)} />
                <button className="btn" disabled={busy || !noteText.trim()}>Guardar nota</button>
              </form>
              {notes.map(n => (
                <div className="portal-case note" key={n.id}>
                  <small className="muted-small">{fmtDate(n.created_at)}</small>
                  <p>{n.body}</p>
                </div>
              ))}
            </section>
          )}

          <section>
            <h3>Historial de estados</h3>
            <ul className="timeline">
              {history.map(h => (
                <li key={h.id}>
                  <b>{statusLabel(h.new_status)}</b>
                  {h.old_status && <> (antes: {statusLabel(h.old_status)})</>}
                  <small className="muted-small"> · {fmtDate(h.changed_at)} · {h.changed_by === caseItem.client_id ? 'Cliente' : 'Gestoría'}</small>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </main>
  );
}

/* ============================================================
   PANEL DE GESTIÓN
   ============================================================ */
const DASH_GROUPS: { label: string; statuses: string[] }[] = [
  { label: 'Nuevos', statuses: ['received'] },
  { label: 'Pendientes de documentación', statuses: ['pending_documents'] },
  { label: 'En revisión', statuses: ['reviewing', 'documents_complete'] },
  { label: 'En tramitación', statuses: ['pending_payment', 'processing'] },
  { label: 'Incidencias', statuses: ['incident'] },
  { label: 'Finalizados', statuses: ['finished'] }
];

export function Admin() {
  return <StaffGate><AdminInner /></StaffGate>;
}

function AdminInner() {
  const [role, setRole] = useState<api.Role | ''>('');
  const [tab, setTab] = useState<'summary' | 'cases' | 'documents' | 'team' | 'pricing'>('summary');
  const [staff, setStaff] = useState<api.StaffMember[]>([]);
  const [inA9, setInA9] = useState<Set<string>>(new Set());
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<api.Role>('employee');
  const [items, setItems] = useState<api.Requirement[]>([]);
  const [cases, setCases] = useState<api.CaseRecord[]>([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<string>('active');
  const today = new Date();
  const [expFrom, setExpFrom] = useState(new Date(today.getFullYear(), today.getMonth(), 1).toLocaleDateString('sv-SE'));
  const [expTo, setExpTo] = useState(today.toLocaleDateString('sv-SE'));
  const [expMsg, setExpMsg] = useState('');

  async function load() {
    try {
      const s = await api.refreshSession();
      if (!s) throw new Error('Inicia sesión');
      const r = await api.myRole();
      if (r !== 'admin' && r !== 'employee') throw new Error('Acceso restringido al personal de la gestoría');
      setRole(r);
      if (r !== 'admin') setTab(t => (t === 'summary' ? 'cases' : t)); // El resumen es solo para administradores
      const [req, cs] = await Promise.all([api.allRequirements(), api.allCases()]);
      setItems(req);
      setCases(cs);
      if (r === 'admin') setStaff(await api.listStaff().catch(() => []));
      api.a9Exports().then(x => setInA9(new Set(x.map(e => e.case_id)))).catch(() => undefined);
    } catch (e) {
      setMessage(api.friendlyError(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function toggle(r: api.Requirement) {
    try {
      await api.setRequired(r.id, !r.required);
      setItems(await api.allRequirements());
      setMessage('Configuración actualizada. Las solicitudes anteriores mantienen sus requisitos.');
    } catch (e) {
      setMessage(api.friendlyError(e));
    }
  }

  async function changeRole(email: string, role: api.Role) {
    try {
      await api.setUserRole(email, role);
      setStaff(await api.listStaff());
      setNewEmail('');
      setMessage(role === 'client' ? 'Se ha quitado el acceso al panel a ' + email + '.' : email + ' ahora es ' + (role === 'admin' ? 'administrador.' : 'empleado.'));
    } catch (e) {
      setMessage(api.friendlyError(e));
    }
  }

  const staffEmail = (id?: string | null) => staff.find(m => m.user_id === id)?.email ?? (id ? 'Asignado' : '—');

  const visible = cases.filter(c => {
    const q = search.trim().toLowerCase();
    const matches = !q || [c.reference, c.vehicle_plate, c.vehicle_brand, c.vehicle_model]
      .some(v => (v || '').toLowerCase().includes(q));
    const inFilter =
      filter === 'all' ? true :
      filter === 'active' ? !['draft', 'finished', 'cancelled'].includes(c.status) :
      c.status === filter;
    return matches && inFilter;
  });

  return (
    <main className="shell legal">
      <h1>Panel de gestión</h1>
      {loading && <p>Comprobando permisos...</p>}
      {message && <p role="status" className="notice">{message}</p>}
      {role && (
        <>
          <p>Perfil autorizado: {role === 'admin' ? 'Administrador' : 'Empleado'}</p>
          <div className="portal-tabs">
            {role === 'admin' && (
              <button className={tab === 'summary' ? 'tab-on' : ''} onClick={() => setTab('summary')}>Resumen</button>
            )}
            <button className={tab === 'cases' ? 'tab-on' : ''} onClick={() => setTab('cases')}>Expedientes</button>
            {role === 'admin' && (
              <button className={tab === 'documents' ? 'tab-on' : ''} onClick={() => setTab('documents')}>Configuración de documentos</button>
            )}
            {role === 'admin' && (
              <button className={tab === 'team' ? 'tab-on' : ''} onClick={() => setTab('team')}>Equipo</button>
            )}
            {role === 'admin' && (
              <button className={tab === 'pricing' ? 'tab-on' : ''} onClick={() => setTab('pricing')}>Tarifas</button>
            )}
          </div>

          {tab === 'summary' && role === 'admin' ? (
            <Dashboard cases={cases} />
          ) : tab === 'cases' ? (
            <>
              <div className="dash-cards">
                {DASH_GROUPS.map(g => (
                  <button key={g.label} className="dash-card"
                    onClick={() => setFilter(g.statuses.length === 1 ? g.statuses[0] : 'active')}>
                    <b>{cases.filter(c => g.statuses.includes(c.status)).length}</b>
                    <span>{g.label}</span>
                  </button>
                ))}
              </div>

              <div className="filters">
                <input placeholder="Buscar por referencia, matrícula, marca o modelo" value={search} onChange={e => setSearch(e.target.value)} />
                <select value={filter} onChange={e => setFilter(e.target.value)}>
                  <option value="active">Activos</option>
                  <option value="all">Todos</option>
                  {Object.entries(api.CASE_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>

              {role === 'admin' && <details className="export-box">
                <summary><Download size={16} /> Exportar a Excel</summary>
                <div className="export-row">
                  <label className="field"><span>Desde</span><input type="date" value={expFrom} onChange={e => setExpFrom(e.target.value)} /></label>
                  <label className="field"><span>Hasta</span><input type="date" value={expTo} onChange={e => setExpTo(e.target.value)} /></label>
                  <button className="btn" onClick={async () => {
                    setExpMsg('');
                    try { const n = await exportCases(cases, expFrom, expTo); setExpMsg(n ? `Descargado: ${n} expedientes.` : 'No hay expedientes en esas fechas.'); }
                    catch (e) { setExpMsg(api.friendlyError(e)); }
                  }}><Download size={16} /> Descargar</button>
                </div>
                <p className="muted-small">Incluye datos del vehículo, comprador y vendedor, importes cobrados y número de factura. Se abre con Excel o Google Sheets.{expMsg && <b> {expMsg}</b>}</p>
              </details>}

              <p className="muted-small">Mostrando {visible.length} de {cases.length} expedientes</p>
              <div className="table-wrap">
                <table className="cases-table">
                  <thead>
                    <tr><th>Referencia</th><th>Fecha</th><th>Matrícula</th><th>Vehículo</th><th>Operación</th><th>Estado</th>{role === 'admin' && <th>Asignado</th>}<th>A9</th><th /></tr>
                  </thead>
                  <tbody>
                    {visible.map(c => (
                      <tr key={c.id}>
                        <td>{c.reference}</td>
                        <td>{fmtDate(c.created_at)}</td>
                        <td>{c.vehicle_plate}</td>
                        <td>{c.vehicle_brand} {c.vehicle_model}</td>
                        <td>{c.operation}</td>
                        <td><StatusBadge status={c.status} /></td>
                        {role === 'admin' && <td>{staffEmail(c.assigned_to)}</td>}
                        <td>{inA9.has(c.id) ? <span className="badge doc-accepted">Sí</span> : <span className="muted-small">No</span>}</td>
                        <td><Link to={'/expediente/' + c.id}>Abrir</Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!visible.length && <p>No hay expedientes con estos filtros.</p>}
            </>
          ) : tab === 'pricing' ? (
            <PricingAdmin />
          ) : tab === 'team' ? (
            <>
              <h2>Equipo de la gestoría</h2>
              <p>Para dar acceso a un empleado, primero tiene que crearse una cuenta en «Acceder». Después escribe aquí su correo.</p>
              <form className="inline-form" onSubmit={e => { e.preventDefault(); if (newEmail.trim()) changeRole(newEmail.trim(), newRole); }}>
                <input type="email" required placeholder="correo@ejemplo.com" value={newEmail} onChange={e => setNewEmail(e.target.value)} />
                <select value={newRole} onChange={e => setNewRole(e.target.value as api.Role)}>
                  <option value="employee">Empleado</option>
                  <option value="admin">Administrador</option>
                </select>
                <button className="btn">Dar acceso</button>
              </form>
              <p className="muted-small">Los empleados solo ven los expedientes que les asignes. Los administradores ven todos.</p>
              {staff.map(m => (
                <div className="portal-case portal-requirement" key={m.user_id}>
                  <span><b>{m.email}</b> <small>{m.role === 'admin' ? 'Administrador' : 'Empleado'}</small></span>
                  {m.user_id === api.getSession()?.user.id ? <small className="muted-small">Tu cuenta</small> : <span className="review-actions">
                    {m.role === 'employee'
                      ? <button className="btn ghost" onClick={() => changeRole(m.email, 'admin')}>Hacer administrador</button>
                      : <button className="btn ghost" onClick={() => changeRole(m.email, 'employee')}>Pasar a empleado</button>}
                    <button className="btn btn-ko" onClick={() => changeRole(m.email, 'client')}>Quitar acceso</button>
                  </span>}
                </div>
              ))}
            </>
          ) : (
            <>
              <h2>Documentación requerida</h2>
              <p>Los cambios se aplican a nuevas solicitudes. La gestoría puede solicitar otros documentos para completar el trámite.</p>
              {items.map(r => (
                <label className="portal-case portal-requirement" key={r.id}>
                  <span><b>{r.name}</b> <small>{r.required ? 'Obligatorio' : 'Opcional'}</small></span>
                  <input type="checkbox" checked={r.required} onChange={() => toggle(r)} />
                </label>
              ))}
            </>
          )}
        </>
      )}
    </main>
  );
}

/* ============================================================
   VALORACIÓN DEL CLIENTE (al terminar el trámite)
   ============================================================ */
function ReviewCard({ caseId, review, onSaved }: { caseId: string; review: api.Review | null; onSaved: (r: api.Review) => void }) {
  const [rating, setRating] = useState(review?.rating ?? 0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState(review?.comment ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState(!review);
  const google = COMPANY.googleReviewUrl;

  if (review && !edit) {
    return (
      <section className="review-card done">
        <h3>¡Gracias por tu valoración!</h3>
        <p className="stars-static" aria-label={`${review.rating} de 5 estrellas`}>{'★'.repeat(review.rating)}<span>{'★'.repeat(5 - review.rating)}</span></p>
        {review.rating >= 4 && google && (
          <p>
            ¿Nos ayudas con una reseña en Google? A otras personas les sirve mucho.{' '}
            <a className="btn" href={google} target="_blank" rel="noreferrer">Dejar reseña en Google</a>
          </p>
        )}
        <button className="portal-link" onClick={() => setEdit(true)}>Cambiar mi valoración</button>
      </section>
    );
  }
  return (
    <section className="review-card" id="valorar">
      <h3>¿Qué tal ha ido tu transferencia?</h3>
      <p className="muted-small">Tu opinión nos ayuda a mejorar. Solo la ve la gestoría.</p>
      <div className="stars" role="radiogroup" aria-label="Valoración" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map(n => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} estrella${n > 1 ? 's' : ''}`}
            className={(hover || rating) >= n ? 'on' : ''} onMouseEnter={() => setHover(n)} onClick={() => setRating(n)}>★</button>
        ))}
      </div>
      <textarea placeholder="Cuéntanos qué te ha parecido (opcional)" maxLength={1000} value={comment} onChange={e => setComment(e.target.value)} />
      {err && <p className="error">{err}</p>}
      <button className="btn" disabled={busy || !rating} onClick={async () => {
        setBusy(true); setErr('');
        try {
          await api.submitReview(caseId, rating, comment);
          onSaved({ case_id: caseId, rating, comment: comment.trim() || null, created_at: new Date().toISOString() });
          setEdit(false);
        } catch (e) { setErr(api.friendlyError(e)); } finally { setBusy(false); }
      }}>Enviar valoración</button>
    </section>
  );
}

/* ============================================================
   VERIFICACIÓN EN DOS PASOS (solo personal de la gestoría)
   Los clientes pasan directamente. El personal debe escribir el
   código de su app de autenticación antes de ver datos de clientes.
   ============================================================ */
function StaffGate({ children }: { children: React.ReactNode }) {
  const [st, setSt] = useState<api.StaffStatus | null | 'loading'>('loading');
  const [factorId, setFactorId] = useState('');
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        if (!(await api.refreshSession())) return setSt(null);
        const s = await api.staffStatus();
        setSt(s);
        if (api.needsMfa(s) && s.has_mfa) {
          const f = (await api.mfaFactors()).find(x => x.status === 'verified');
          if (f) setFactorId(f.id);
        }
      } catch { setSt(null); }
    })();
  }, []);

  if (st === 'loading') return <main className="page"><p>Cargando…</p></main>;
  if (!api.needsMfa(st)) return <>{children}</>;
  const status = st as api.StaffStatus;

  async function verify() {
    setBusy(true); setErr('');
    try {
      await api.mfaVerify(enroll?.id ?? factorId, code);
      setSt({ ...status, aal: 'aal2', has_mfa: true });
    } catch (e) { setErr(api.friendlyError(e)); } finally { setBusy(false); }
  }
  const codeInput = (
    <form className="mfa-code" onSubmit={e => { e.preventDefault(); if (code.replace(/\D/g, '').length === 6) verify(); }}>
      <label className="field"><span>Código de 6 cifras</span>
        <input inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus value={code}
          onChange={e => setCode(e.target.value.replace(/[^\d ]/g, ''))} placeholder="123456" />
      </label>
      {err && <p className="error">{err}</p>}
      <button className="btn" disabled={busy || code.replace(/\D/g, '').length !== 6}>Verificar</button>
    </form>
  );

  return (
    <main className="page narrow">
      <section className="card mfa-card">
        <h1><ShieldCheck size={26} /> Verificación en dos pasos</h1>
        {status.has_mfa && !enroll ? (
          <>
            <p>Abre tu app de autenticación (Google Authenticator, Microsoft Authenticator…) y escribe el código de <b>Inmocenter</b>.</p>
            {codeInput}
            <p className="muted-small">¿Has perdido el móvil? Pide al administrador que te quite la verificación para volver a configurarla.</p>
          </>
        ) : !enroll ? (
          <>
            <p>Para proteger los datos de los clientes, el personal de la gestoría tiene que activar un segundo paso al entrar: además de la contraseña, un código que cambia cada 30 segundos en tu móvil.</p>
            <ol className="mfa-steps">
              <li>Instala en el móvil <b>Google Authenticator</b> o <b>Microsoft Authenticator</b> (gratis).</li>
              <li>Pulsa el botón y escanea el código QR con la app.</li>
              <li>Escribe el código de 6 cifras que te aparece.</li>
            </ol>
            {err && <p className="error">{err}</p>}
            <button className="btn" disabled={busy} onClick={async () => {
              setBusy(true); setErr('');
              try { setEnroll(await api.mfaEnroll()); } catch (e) { setErr(api.friendlyError(e)); } finally { setBusy(false); }
            }}>Configurar ahora</button>
          </>
        ) : (
          <>
            <p>Escanea este código con la app de autenticación:</p>
            <img className="mfa-qr" src={enroll.qr} alt="Código QR para la app de autenticación" />
            <p className="muted-small">¿No puedes escanearlo? Añade la cuenta a mano con esta clave: <code>{enroll.secret}</code></p>
            {codeInput}
          </>
        )}
        <p><Link to="/">← Volver al inicio</Link></p>
      </section>
    </main>
  );
}
