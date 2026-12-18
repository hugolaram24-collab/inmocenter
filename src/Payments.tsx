import { useEffect, useState } from 'react';
import * as api from './backend';

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });

const PAY_STATUS: Record<api.Payment['status'], string> = {
  pending: 'Pendiente de pago',
  paid: 'Pagado',
  cancelled: 'Anulado'
};

const isMoped = (tipo?: string) => /ciclomotor/i.test(tipo || '');

/* ============================================================
   PRESUPUESTO del formulario de transferencia (antes de enviar)
   ============================================================ */
export function BudgetPreview({ tipo, itp }: { tipo?: string; itp?: number | null }) {
  const [p, setP] = useState<api.Pricing | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => { api.getPricing().then(setP).catch(() => setError(true)); }, []);

  if (error || !api.configured) {
    return <div className="notice">No se han podido cargar las tarifas. La gestoría te enviará el presupuesto al revisar tu solicitud.</div>;
  }
  if (!p) return <p>Cargando tarifas...</p>;

  const tax = isMoped(tipo) ? p.tax_dgt_moped : p.tax_dgt;
  const known = p.fee_transfer + tax;
  const hasItp = typeof itp === 'number';
  return (
    <>
      <div className="quote">
        <div><span>Honorarios de gestoría</span><b>{p.fee_transfer > 0 ? api.euros(p.fee_transfer) : 'Te lo confirmamos'}</b></div>
        <div><span>Tasa DGT ({isMoped(tipo) ? 'tasa 1.2, ciclomotor' : 'tasa 1.5'})</span><b>{api.euros(tax)}</b></div>
        <div><span>Impuesto de Transmisiones (ITP){hasItp ? ' estimado' : ''}</span><b>{hasItp ? api.euros(itp!) : 'Según tu caso'}</b></div>
        <div className="total">
          <span>{hasItp ? 'Total estimado' : 'Total sin ITP'}</span>
          <b>{p.fee_transfer > 0 ? api.euros(known + (hasItp ? itp! : 0)) : '—'}</b>
        </div>
      </div>
      <div className="notice">
        {hasItp
          ? 'Es un presupuesto orientativo. Al revisar tu solicitud te confirmamos el importe final para que lo pagues online. No tienes que pagar nada ahora.'
          : 'El ITP depende de la comunidad autónoma y del valor fiscal del vehículo. La gestoría lo calcula al revisar tu solicitud y te enviará el importe final para que lo pagues online. No tienes que pagar nada ahora.'}
      </div>
    </>
  );
}

/* ============================================================
   PANEL DE PAGO dentro del expediente (cliente y gestoría)
   ============================================================ */
type Props = { caseItem: api.CaseFull; isStaff: boolean; onChanged: () => void; returnStatus: string | null };

export function PaymentPanel({ caseItem, isStaff, onChanged, returnStatus }: Props) {
  const [payments, setPayments] = useState<api.Payment[]>([]);
  const [pricing, setPricing] = useState<api.Pricing | null>(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [waiting, setWaiting] = useState(returnStatus === 'ok');
  const [form, setForm] = useState({ fee: '', tax: '', itp: '', other: '', otherLabel: '', note: '' });

  async function load() {
    try {
      const list = await api.casePayments(caseItem.id);
      setPayments(list);
      setLoadError('');
      return list;
    } catch (e) {
      setLoadError(api.friendlyError(e));
      return [];
    }
  }

  useEffect(() => {
    load();
    if (isStaff) api.getPricing().then(setPricing).catch(() => undefined);
  }, [caseItem.id]);

  // Al volver de Stripe, el aviso del pago puede tardar unos segundos: comprobamos varias veces.
  useEffect(() => {
    if (returnStatus === 'cancelado') setMessage('Has salido de la página de pago sin pagar. Puedes intentarlo de nuevo cuando quieras.');
    if (returnStatus !== 'ok') return;
    let tries = 0;
    const timer = setInterval(async () => {
      tries++;
      const list = await load();
      if (list.some(p => p.status === 'paid' && p.paid_at && Date.now() - new Date(p.paid_at).getTime() < 15 * 60000)) {
        clearInterval(timer);
        setWaiting(false);
        setMessage('¡Pago recibido! La gestoría ya puede tramitar tu transferencia.');
        onChanged();
      } else if (tries >= 10) {
        clearInterval(timer);
        setWaiting(false);
        setMessage('Stripe ha aceptado tu pago y lo estamos registrando. Si en unos minutos no aparece como «Pagado», escribe a la gestoría por mensajes.');
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [returnStatus]);

  function openForm() {
    const tipo = String(caseItem.form_data?.tipo ?? '');
    const last = payments[0];
    setForm({
      fee: String(last?.fee ?? pricing?.fee_transfer ?? ''),
      tax: String(last?.tax_dgt ?? (isMoped(tipo) ? pricing?.tax_dgt_moped : pricing?.tax_dgt) ?? '55.70'),
      itp: last ? String(last.itp) : '',
      other: last?.other ? String(last.other) : '',
      otherLabel: last?.other_label ?? '',
      note: ''
    });
    setShowForm(true);
  }

  const num = (s: string) => Number(String(s).replace(',', '.')) || 0;
  const total = num(form.fee) + num(form.tax) + num(form.itp) + num(form.other);

  async function act(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
      await load();
      setMessage(ok);
      onChanged();
    } catch (e) {
      setError(api.friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function pay() {
    setBusy(true);
    setError('');
    try {
      await api.startCheckout(caseItem.id); // redirige a Stripe
    } catch (e) {
      setError(api.friendlyError(e));
      setBusy(false);
    }
  }

  const pending = payments.find(p => p.status === 'pending');
  const paid = payments.filter(p => p.status === 'paid');
  const closed = ['draft', 'finished', 'cancelled'].includes(caseItem.status);

  if (loadError) {
    return isStaff ? <section className="pay-panel"><h3>Pago</h3><p className="notice">{loadError}</p></section> : null;
  }
  if (!isStaff && !pending && !paid.length && !waiting) return null;

  return (
    <section className="pay-panel">
      <div className="case-head">
        <h3>Pago</h3>
        {pending ? <span className="badge badge-pending_payment">Pendiente: {api.euros(pending.amount_cents / 100)}</span>
          : paid.length ? <span className="badge doc-accepted">Pagado</span>
          : <span className="badge doc-missing">Sin solicitar</span>}
      </div>

      {error && <p className="error big-error">{error}</p>}
      {message && <p className="success-msg" role="status">{message}</p>}
      {waiting && <p className="notice">Confirmando tu pago con Stripe...</p>}

      {pending && (
        <div className="portal-case">
          <Breakdown p={pending} />
          {pending.note && <p className="muted-small">Nota de la gestoría: {pending.note}</p>}
          {!isStaff && !waiting && (
            <>
              <button className="btn btn-pay" disabled={busy} onClick={pay}>
                {busy ? 'Abriendo pago seguro...' : 'Pagar ' + api.euros(pending.amount_cents / 100)}
              </button>
              <p className="muted-small">Pago seguro con Stripe: tarjeta y otros métodos disponibles. Inmocenter no ve ni guarda los datos de tu tarjeta.</p>
            </>
          )}
          {isStaff && (
            <p className="muted-small">
              Esperando a que el cliente pague. Cuando lo haga, el expediente pasará solo a «En tramitación».{' '}
              <button className="portal-link" disabled={busy}
                onClick={() => act(() => api.cancelPayment(pending.id), 'Solicitud de pago anulada.')}>Anular este pago</button>
            </p>
          )}
        </div>
      )}

      {isStaff && !closed && !showForm && (
        <button className="btn ghost" onClick={openForm}>{pending ? 'Cambiar importe' : paid.length ? 'Pedir otro pago' : 'Pedir pago al cliente'}</button>
      )}

      {isStaff && showForm && (
        <form className="pay-form" onSubmit={e => {
          e.preventDefault();
          act(() => api.requestPayment(caseItem.id, {
            fee: num(form.fee), tax: num(form.tax), itp: num(form.itp), other: num(form.other),
            otherLabel: form.otherLabel, note: form.note
          }).then(() => setShowForm(false)), 'Pago solicitado. El cliente verá el botón «Pagar» en su expediente.');
        }}>
          <div className="pay-grid">
            <label className="field"><span>Honorarios (€)</span><input inputMode="decimal" required value={form.fee} onChange={e => setForm({ ...form, fee: e.target.value })} /></label>
            <label className="field"><span>Tasa DGT (€)</span><input inputMode="decimal" required value={form.tax} onChange={e => setForm({ ...form, tax: e.target.value })} /></label>
            <label className="field"><span>ITP (€)</span><input inputMode="decimal" placeholder="0 si no aplica" value={form.itp} onChange={e => setForm({ ...form, itp: e.target.value })} /></label>
            <label className="field"><span>Otros (€)</span><input inputMode="decimal" value={form.other} onChange={e => setForm({ ...form, other: e.target.value })} /></label>
            <label className="field"><span>Concepto de «Otros»</span><input maxLength={80} placeholder="Ej.: informe DGT" value={form.otherLabel} onChange={e => setForm({ ...form, otherLabel: e.target.value })} /></label>
          </div>
          <label className="field"><span>Nota para el cliente (opcional)</span>
            <input maxLength={500} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} /></label>
          <p><b>Total: {api.euros(total)}</b></p>
          {pending && <p className="muted-small">Al guardar, el pago pendiente actual se anula y se sustituye por este.</p>}
          <div className="review-actions">
            <button className="btn" disabled={busy}>{busy ? 'Guardando...' : 'Pedir pago de ' + api.euros(total)}</button>
            <button type="button" className="btn ghost" onClick={() => setShowForm(false)}>Cancelar</button>
          </div>
        </form>
      )}

      {paid.map(p => (
        <div className="portal-case" key={p.id}>
          <div className="case-head">
            <b>Pagado el {fmtDate(p.paid_at!)}</b>
            <span className="badge doc-accepted">{api.euros(p.amount_cents / 100)}{p.livemode === false ? ' · prueba' : ''}</span>
          </div>
          <Breakdown p={p} />
        </div>
      ))}

      {isStaff && payments.some(p => p.status === 'cancelled') && (
        <details className="muted-small">
          <summary>Pagos anulados</summary>
          {payments.filter(p => p.status === 'cancelled').map(p => (
            <p key={p.id}>{fmtDate(p.created_at)} · {api.euros(p.amount_cents / 100)} · {PAY_STATUS[p.status]}</p>
          ))}
        </details>
      )}
    </section>
  );
}

function Breakdown({ p }: { p: api.Payment }) {
  const rows: [string, number][] = [
    ['Honorarios de gestoría', p.fee],
    ['Tasa DGT', p.tax_dgt],
    ['ITP', p.itp],
    [p.other_label || 'Otros', p.other]
  ];
  return (
    <dl className="pay-breakdown">
      {rows.filter(([, v]) => v > 0).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{api.euros(v)}</dd></div>)}
      <div className="pay-total"><dt>Total</dt><dd>{api.euros(p.amount_cents / 100)}</dd></div>
    </dl>
  );
}

/* ============================================================
   TARIFAS (pestaña del panel de administración)
   ============================================================ */
export function PricingAdmin() {
  const [form, setForm] = useState({ fee: '', tax: '', moped: '' });
  const [updated, setUpdated] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.getPricing().then(p => {
      if (!p) return;
      setForm({ fee: String(p.fee_transfer), tax: String(p.tax_dgt), moped: String(p.tax_dgt_moped) });
      setUpdated(p.updated_at);
    }).catch(e => setMessage(api.friendlyError(e)));
  }, []);

  const num = (s: string) => Number(String(s).replace(',', '.'));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      await api.setPricing(num(form.fee), num(form.tax), num(form.moped));
      setMessage('Tarifas guardadas. Se aplican a los nuevos presupuestos.');
      setUpdated(new Date().toISOString());
    } catch (e) {
      setMessage(api.friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h2>Tarifas</h2>
      <p>Lo que ve el cliente en el presupuesto del formulario. El importe final de cada expediente (con el ITP) lo pones tú al pedirle el pago.</p>
      <form className="pay-form" onSubmit={save}>
        <div className="pay-grid">
          <label className="field"><span>Honorarios por transferencia (€, IVA incluido)</span>
            <input inputMode="decimal" required value={form.fee} onChange={e => setForm({ ...form, fee: e.target.value })} /></label>
          <label className="field"><span>Tasa DGT 1.5 (€)</span>
            <input inputMode="decimal" required value={form.tax} onChange={e => setForm({ ...form, tax: e.target.value })} /></label>
          <label className="field"><span>Tasa DGT 1.2 ciclomotor (€)</span>
            <input inputMode="decimal" required value={form.moped} onChange={e => setForm({ ...form, moped: e.target.value })} /></label>
        </div>
        <button className="btn" disabled={busy}>{busy ? 'Guardando...' : 'Guardar tarifas'}</button>
      </form>
      {message && <p className="notice">{message}</p>}
      {updated && <p className="muted-small">Última modificación: {fmtDate(updated)}. Revisa las tasas de la DGT cada año en sede.dgt.gob.es.</p>}
    </>
  );
}
