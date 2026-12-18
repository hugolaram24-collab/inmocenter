import { useEffect, useMemo, useState } from 'react';
import * as api from './backend';
import * as a9 from './a9';

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });

const MODE_LABEL: Record<api.A9Export['mode'], string> = {
  manual: 'Datos copiados a mano',
  file: 'Archivo importado en A9',
  api: 'Envío automático'
};

type Props = {
  caseItem: api.CaseFull;
  docs: api.CaseDocument[];
  reqs: api.CaseRequirement[];
  allRequiredAccepted: boolean;
};

/** Panel para pasar un expediente a A9 Tráfico (solo personal de la gestoría). */
export function A9Panel({ caseItem, docs, reqs, allRequiredAccepted }: Props) {
  const sheet = useMemo(() => a9.buildSheet(caseItem), [caseItem]);
  const [exports, setExports] = useState<api.A9Export[]>([]);
  const [exportsError, setExportsError] = useState('');
  const [copied, setCopied] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [externalRef, setExternalRef] = useState('');
  const [open, setOpen] = useState(false);

  async function loadExports() {
    try {
      setExports(await api.a9Exports(caseItem.id));
      setExportsError('');
    } catch (e) {
      setExportsError(api.friendlyError(e));
    }
  }

  useEffect(() => { loadExports(); }, [caseItem.id]);

  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(c => (c === key ? '' : c)), 1500);
    } catch {
      setError('El navegador no ha permitido copiar. Selecciona el texto y usa Ctrl + C.');
    }
  }

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
    } catch (e) {
      setError(api.friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const describe = (r: a9.PackageResult) =>
    (r.skipped.length ? ' No incluye (rechazados o pendientes de sustituir): ' + r.skipped.join(', ') + '.' : '') +
    (r.notMerged.length ? ' Estos PDF están protegidos y no se han podido unir; van sueltos en el ZIP: ' + r.notMerged.join(', ') + '.' : '');

  const downloadPackage = () => act(async () => {
    const r = await a9.buildPackage(caseItem, docs, reqs);
    a9.downloadBlob(r.blob, r.filename);
    setMessage('Descargado ' + r.filename + ': PDF completo, un PDF por documento y la ficha de datos.' + describe(r));
  });

  const downloadCombined = () => act(async () => {
    const r = await a9.buildCombinedPdf(caseItem, docs, reqs);
    a9.downloadBlob(r.blob, r.filename);
    setMessage('Descargado ' + r.filename + ' (ficha + todos los documentos).' + describe(r));
  });

  const downloadCsv = () => {
    a9.downloadBlob(new Blob([a9.buildCsv(caseItem)], { type: 'text/csv;charset=utf-8' }),
      `${caseItem.reference}_datos_A9.csv`);
  };

  const markDone = () => act(async () => {
    await api.markCaseA9(caseItem.id, a9.A9_MODE === 'api' ? 'manual' : a9.A9_MODE, externalRef.trim());
    setExternalRef('');
    await loadExports();
    setMessage('Anotado: el expediente ya está en A9.');
  });

  const sendAuto = () => act(async () => {
    const r = await a9.sendToA9(caseItem.id);
    await loadExports();
    setMessage('Enviado a A9' + (r.external_ref ? ' (nº ' + r.external_ref + ')' : '') + '.');
  });

  const last = exports[0];

  return (
    <section className="a9-panel">
      <div className="case-head">
        <h3>Pasar a A9 Tráfico</h3>
        {last
          ? <span className="badge doc-accepted">En A9 desde {fmtDate(last.exported_at)}{last.external_ref ? ' · nº ' + last.external_ref : ''}</span>
          : <span className="badge doc-missing">Todavía no está en A9</span>}
      </div>

      <p className="muted-small">
        {a9.A9_MODE === 'api'
          ? 'Conexión automática con A9 activada.'
          : 'Descarga la documentación en PDF y adjúntala en A9. Las fotos se convierten a PDF automáticamente. También puedes copiar los datos campo a campo.'}
      </p>

      {!allRequiredAccepted && (
        <p className="notice">Aún hay documentos obligatorios sin aceptar. Revísalos antes de tramitar en A9.</p>
      )}
      {error && <p className="error big-error">{error}</p>}
      {message && <p className="success-msg" role="status">{message}</p>}

      <div className="a9-actions">
        <button className="btn" disabled={busy} onClick={downloadCombined}>
          {busy ? 'Preparando PDF...' : 'Descargar todo en un PDF'}
        </button>
        <button className="btn ghost" disabled={busy} onClick={downloadPackage}>PDF por documento (.zip)</button>
        <button className="btn ghost" disabled={busy} onClick={downloadCsv}>Descargar datos (.csv)</button>
        <button className="btn ghost" onClick={() => copy('all', a9.sheetAsText(caseItem, sheet))}>
          {copied === 'all' ? '¡Copiado!' : 'Copiar todos los datos'}
        </button>
        {a9.A9_MODE === 'api' && (
          <button className="btn btn-ok" disabled={busy || !allRequiredAccepted} onClick={sendAuto}>Enviar a A9</button>
        )}
      </div>

      <button className="portal-link" onClick={() => setOpen(!open)}>
        {open ? 'Ocultar ficha campo a campo' : 'Ver ficha campo a campo (para copiar en A9)'}
      </button>

      {open && (
        <div className="data-grid a9-sheet">
          {sheet.map(s => (
            <div className="portal-case" key={s.title}>
              <b>{s.title}</b>
              <dl>
                {s.rows.map(r => (
                  <div key={r.key}>
                    <dt>{r.label}</dt>
                    <dd>
                      {r.value || <span className="muted-small">—</span>}
                      {r.value && (
                        <button className="copy-btn" title={'Copiar ' + r.label} onClick={() => copy(r.key, r.value)}>
                          {copied === r.key ? '✓' : 'Copiar'}
                        </button>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      )}

      {a9.A9_MODE !== 'api' && (
        <div className="a9-mark">
          <span className="muted-small">Cuando lo hayas dado de alta en A9, anótalo aquí:</span>
          <div className="inline-form">
            <input placeholder="Nº de expediente en A9 (opcional)" maxLength={100}
              value={externalRef} onChange={e => setExternalRef(e.target.value)} />
            <button className="btn btn-ok" disabled={busy || !!exportsError} onClick={markDone}>Marcar como pasado a A9</button>
          </div>
        </div>
      )}

      {exportsError && <p className="notice">{exportsError}</p>}
      {exports.length > 0 && (
        <ul className="timeline">
          {exports.map(x => (
            <li key={x.id}>
              <b>{MODE_LABEL[x.mode]}</b>
              {x.external_ref && <> · nº A9: {x.external_ref}</>}
              <small className="muted-small"> · {fmtDate(x.exported_at)}</small>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
