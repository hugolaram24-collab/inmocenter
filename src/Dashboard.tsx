/**
 * Panel «Resumen» para la gestoría: números del negocio y expedientes que
 * necesitan atención. Lee lo mismo que el resto del panel (con sus permisos:
 * el administrador ve todo; un empleado, sus expedientes asignados).
 */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Clock, FileWarning, PenLine, CreditCard } from 'lucide-react';
import * as api from './backend';

type Pay = { case_id: string; status: string; amount_cents: number; created_at: string; paid_at: string | null };
type Hist = { case_id: string; new_status: string; changed_at: string };
type Doc = { case_id: string; status: string; requirement_code: string; created_at: string };

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DAY = 86400_000;
const ORDER = ['received', 'pending_documents', 'reviewing', 'documents_complete', 'pending_payment', 'processing', 'incident', 'finished', 'cancelled'];

export function Dashboard({ cases }: { cases: api.CaseRecord[] }) {
  const [pays, setPays] = useState<Pay[]>([]);
  const [hist, setHist] = useState<Hist[]>([]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [signed, setSigned] = useState<Set<string>>(new Set());
  const [reviews, setReviews] = useState<api.Review[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.dashPayments().catch(() => []),
      api.dashHistory().catch(() => []),
      api.dashDocuments().catch(() => []),
      api.dashSignedCases().catch(() => []),
      api.allReviews().catch(() => [])
    ]).then(([p, h, d, s, r]) => {
      setPays(p); setHist(h); setDocs(d); setSigned(new Set(s)); setReviews(r);
    }).finally(() => setLoading(false));
  }, [cases]);

  const real = useMemo(() => cases.filter(c => c.status !== 'draft'), [cases]);
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

  const stats = useMemo(() => {
    const active = real.filter(c => !['finished', 'cancelled'].includes(c.status));
    const receivedAt = new Map<string, number>();
    const finishedAt = new Map<string, number>();
    for (const h of hist) {
      const t = Date.parse(h.changed_at);
      if (h.new_status === 'received' && !receivedAt.has(h.case_id)) receivedAt.set(h.case_id, t);
      if (h.new_status === 'finished') finishedAt.set(h.case_id, t);
    }
    const durations = [...finishedAt].filter(([id]) => receivedAt.has(id)).map(([id, t]) => (t - receivedAt.get(id)!) / DAY);
    const paidMonth = pays.filter(p => p.status === 'paid' && p.paid_at && Date.parse(p.paid_at) >= monthStart).reduce((s, p) => s + p.amount_cents, 0) / 100;
    const pendingMoney = pays.filter(p => p.status === 'pending').reduce((s, p) => s + p.amount_cents, 0) / 100;
    const newMonth = real.filter(c => (receivedAt.get(c.id) ?? Date.parse(c.created_at)) >= monthStart).length;
    const doneMonth = [...finishedAt.values()].filter(t => t >= monthStart).length;
    return {
      active: active.length,
      newMonth,
      doneMonth,
      paidMonth,
      pendingMoney,
      avgDays: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null,
      durationsN: durations.length
    };
  }, [real, hist, pays, monthStart]);

  const byStatus = useMemo(
    () => ORDER.map(s => ({ s, label: api.CASE_STATUS[s] ?? s, n: real.filter(c => c.status === s).length })).filter(x => x.n > 0),
    [real]
  );

  const byMonth = useMemo(() => {
    const out: { key: string; label: string; n: number; paid: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      out.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: `${MONTHS[d.getMonth()]}${d.getMonth() === 0 || i === 5 ? ` ${String(d.getFullYear()).slice(2)}` : ''}`, n: 0, paid: 0 });
    }
    const idx = new Map(out.map((m, i) => [m.key, i]));
    for (const c of real) {
      const d = new Date(c.created_at);
      const i = idx.get(`${d.getFullYear()}-${d.getMonth()}`);
      if (i !== undefined) out[i].n++;
    }
    for (const p of pays) if (p.status === 'paid' && p.paid_at) {
      const d = new Date(p.paid_at);
      const i = idx.get(`${d.getFullYear()}-${d.getMonth()}`);
      if (i !== undefined) out[i].paid += p.amount_cents / 100;
    }
    return out;
  }, [real, pays]);

  const attention = useMemo(() => {
    const list: { c: api.CaseRecord; icon: 'incident' | 'review' | 'pay' | 'sign' | 'stale'; text: string }[] = [];
    const lastChange = new Map<string, number>();
    for (const h of hist) lastChange.set(h.case_id, Math.max(lastChange.get(h.case_id) ?? 0, Date.parse(h.changed_at)));
    const toReview = new Map<string, number>();
    for (const d of docs) if (d.status === 'received' || d.status === 'reviewing') toReview.set(d.case_id, (toReview.get(d.case_id) ?? 0) + 1);
    for (const c of real) {
      if (['finished', 'cancelled'].includes(c.status)) continue;
      const since = (Date.now() - (lastChange.get(c.id) ?? Date.parse(c.created_at))) / DAY;
      if (c.status === 'incident') list.push({ c, icon: 'incident', text: 'Tiene una incidencia abierta' });
      else if (toReview.get(c.id) && ['received', 'reviewing', 'pending_documents'].includes(c.status))
        list.push({ c, icon: 'review', text: `${toReview.get(c.id)} documento${toReview.get(c.id)! > 1 ? 's' : ''} por revisar` });
      else if (c.status === 'pending_payment' && since > 7) list.push({ c, icon: 'pay', text: `Pago pendiente desde hace ${Math.floor(since)} días` });
      else if (since > 10) list.push({ c, icon: 'stale', text: `Sin cambios desde hace ${Math.floor(since)} días` });
      if (!signed.has(c.id)) list.push({ c, icon: 'sign', text: 'Sin protección de datos ni mandato firmados' });
    }
    return list;
  }, [real, hist, docs, signed]);

  const maxStatus = Math.max(1, ...byStatus.map(x => x.n));
  const maxMonth = Math.max(1, ...byMonth.map(x => x.n));
  const maxPaid = Math.max(1, ...byMonth.map(x => x.paid));
  const Icon = { incident: AlertTriangle, review: FileWarning, pay: CreditCard, sign: PenLine, stale: Clock };

  return (
    <div className="dash">
      <div className="kpis">
        <div className="kpi"><span>Expedientes en curso</span><b>{stats.active}</b></div>
        <div className="kpi"><span>Solicitudes nuevas este mes</span><b>{stats.newMonth}</b></div>
        <div className="kpi"><span>Terminados este mes</span><b>{stats.doneMonth}</b></div>
        <div className="kpi"><span>Cobrado este mes</span><b>{api.euros(stats.paidMonth)}</b>{stats.pendingMoney > 0 && <small>{api.euros(stats.pendingMoney)} pendientes de pago</small>}</div>
        <div className="kpi">
          <span>Tiempo medio por trámite</span>
          <b>{stats.avgDays === null ? '—' : `${stats.avgDays < 10 ? stats.avgDays.toFixed(1).replace('.', ',') : Math.round(stats.avgDays)} días`}</b>
          <small>{stats.avgDays === null ? 'Aún no hay trámites terminados' : `De solicitud recibida a terminado · ${stats.durationsN} trámites`}</small>
        </div>
        <div className="kpi">
          <span>Valoración de los clientes</span>
          <b>{reviews.length ? `${(reviews.reduce((a, r) => a + r.rating, 0) / reviews.length).toFixed(1).replace('.', ',')} ★` : '—'}</b>
          <small>{reviews.length ? `${reviews.length} valoraci${reviews.length === 1 ? 'ón' : 'ones'} · ${reviews.filter(r => r.rating <= 3).length} con 3 o menos` : 'Se pide al terminar cada trámite'}</small>
        </div>
      </div>

      <div className="dash-grid">
        <section className="dash-panel">
          <h3>Expedientes por estado</h3>
          {loading && !real.length ? <p className="muted-small">Cargando…</p> : !byStatus.length ? <p className="muted-small">Todavía no hay expedientes.</p> : (
            <div className="hbars" role="list">
              {byStatus.map(x => (
                <div className="hbar" role="listitem" key={x.s} title={`${x.label}: ${x.n}`}>
                  <span className="hbar-label">{x.label}</span>
                  <span className="hbar-track"><i style={{ width: `${(x.n / maxStatus) * 100}%` }} /></span>
                  <b>{x.n}</b>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="dash-panel">
          <h3>Solicitudes por mes</h3>
          <div className="vbars" role="list" aria-label="Solicitudes recibidas en los últimos 6 meses">
            {byMonth.map(m => (
              <div className="vbar" role="listitem" key={m.key} title={`${m.label}: ${m.n} solicitudes`}>
                <b>{m.n || ''}</b>
                <span className="vbar-track"><i style={{ height: `${(m.n / maxMonth) * 100}%` }} /></span>
                <small>{m.label}</small>
              </div>
            ))}
          </div>
          <h3 style={{ marginTop: 22 }}>Cobrado por mes</h3>
          <div className="vbars" role="list" aria-label="Importe cobrado en los últimos 6 meses">
            {byMonth.map(m => (
              <div className="vbar" role="listitem" key={m.key} title={`${m.label}: ${api.euros(m.paid)}`}>
                <b>{m.paid ? `${Math.round(m.paid)} €` : ''}</b>
                <span className="vbar-track"><i className="paid" style={{ height: `${(m.paid / maxPaid) * 100}%` }} /></span>
                <small>{m.label}</small>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="dash-panel">
        <h3>Necesitan atención {attention.length > 0 && <span className="pill">{attention.length}</span>}</h3>
        {!attention.length ? (
          <p className="muted-small">Todo al día. No hay expedientes con tareas pendientes.</p>
        ) : (
          <ul className="attention">
            {attention.map((a, i) => {
              const I = Icon[a.icon];
              return (
                <li key={a.c.id + a.icon + i} className={'att-' + a.icon}>
                  <I size={17} aria-hidden />
                  <Link to={`/expediente/${a.c.id}`}><b>{a.c.reference}</b> · {a.c.vehicle_plate}</Link>
                  <span>{a.text}</span>
                  <small>{api.CASE_STATUS[a.c.status]}</small>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
