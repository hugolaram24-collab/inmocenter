/**
 * Selector de versión exacta (tablas de Hacienda) y tarjeta de valoración + ITP estimado.
 */
import { useMemo, useState } from 'react';
import { Search, CheckCircle2, X } from 'lucide-react';
import { findVersions, versionLabel, FUEL, type VersionRow, type Valuation } from './vehicles';
import type { ItpResult } from './itp';
import { euros } from './backend';

type PickerProps = {
  rows: VersionRow[];
  loading: boolean;
  modelo: string;
  year?: number;
  selected: VersionRow | null;
  onPick: (r: VersionRow | null) => void;
};

const MAX = 40;

export function VersionPicker({ rows, loading, modelo, year, selected, onPick }: PickerProps) {
  const [extra, setExtra] = useState('');
  const { list, yearFiltered } = useMemo(
    () => (modelo.trim().length >= 1 ? findVersions(rows, modelo, extra, year) : { list: [], yearFiltered: false }),
    [rows, modelo, extra, year]
  );

  if (selected) {
    return (
      <div className="version-picked">
        <CheckCircle2 size={20} />
        <div>
          <b>{selected[0]}</b>
          <small>{versionLabel(selected)}{selected[3] ? ` · ${selected[3]} c.c.` : ''}</small>
        </div>
        <button type="button" className="portal-link" onClick={() => onPick(null)}>Cambiar</button>
      </div>
    );
  }

  return (
    <div className="version-picker">
      <span className="version-title">Versión exacta <em>(opcional: sin ella calculamos un valor aproximado)</em></span>
      {loading ? (
        <p className="field-hint">Cargando versiones…</p>
      ) : !rows.length ? (
        <p className="field-hint">Elige una marca de la lista para ver sus versiones.</p>
      ) : !modelo.trim() ? (
        <p className="field-hint">Escribe el modelo para ver sus versiones.</p>
      ) : (
        <>
          <div className="version-search">
            <Search size={17} aria-hidden />
            <input
              value={extra}
              onChange={e => setExtra(e.target.value)}
              placeholder="Afina: motor, acabado, cv… (ej.: 1.0 TSI Style 95)"
              aria-label="Afinar la búsqueda de versión"
            />
            {extra && <button type="button" aria-label="Borrar" onClick={() => setExtra('')}><X size={16} /></button>}
          </div>
          <p className="field-hint">
            {list.length
              ? `${list.length} versiones${yearFiltered ? ` vendidas en ${year}` : ''}. Elige la tuya (está en la ficha técnica).`
              : 'No encontramos versiones con ese modelo. Revisa cómo lo has escrito o sigue sin elegir versión.'}
          </p>
          {list.length > 0 && (
            <ul className="version-list" role="listbox" aria-label="Versiones">
              {list.slice(0, MAX).map((r, i) => (
                <li key={r[0] + i} role="option" aria-selected={false}>
                  <button type="button" onClick={() => onPick(r)}>
                    <b>{r[0]}</b>
                    <small>{versionLabel(r)}{r[3] ? ` · ${r[3]} c.c.` : ''}</small>
                  </button>
                </li>
              ))}
              {list.length > MAX && <li className="combo-empty">Hay más: escribe arriba el motor o el acabado para afinar.</li>}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

export type Estimate = {
  valuation: Valuation | null;
  price: number;
  base: number;
  itp: ItpResult | null;
  region: string;
  missing: string[];
};

export function ValuationCard({ e }: { e: Estimate }) {
  const { valuation: v } = e;
  return (
    <div className="valuation">
      <h3>Valoración del vehículo</h3>
      {v ? (
        <>
          <div className="quote">
            <div>
              <span>
                Precio de referencia de Hacienda (nuevo)
                {v.approx && <small>Media de {v.approx.n} versiones de este modelo{' '}de ese año</small>}
              </span>
              <b>{v.approx ? '≈ ' : ''}{euros(v.newPrice)}</b>
            </div>
            <div><span>Por antigüedad ({v.years < 1 ? 'menos de 1 año' : `${Math.floor(v.years)} años`}) se aplica</span><b>{v.pct} %</b></div>
            <div className="total">
              <span>
                Valor {v.approx ? 'estimado' : 'fiscal'} del vehículo
                {v.approx && v.approx.max > v.approx.min && (
                  <small>Según la versión, entre {euros(v.approx.min)} y {euros(v.approx.max)}</small>
                )}
              </span>
              <b>{v.approx ? '≈ ' : ''}{euros(v.value)}</b>
            </div>
          </div>
          <p className="field-hint">
            Es el valor mínimo que usa Hacienda para el impuesto, según la {v.source}. El precio real de mercado puede ser
            distinto (estado, kilómetros, extras).
          </p>
          {v.approx && (
            <p className="field-hint">Si eliges la versión exacta en el paso «Vehículo», el cálculo será más preciso.</p>
          )}
          {e.price > 0 && e.price < v.value && (
            <p className="notice">
              El precio que has puesto ({euros(e.price)}) es menor que el valor fiscal: el ITP se calcula sobre{' '}
              {euros(v.value)}.
            </p>
          )}
        </>
      ) : (
        <p className="field-hint">
          {e.missing.length ? `Para calcular el valor falta: ${e.missing.join(', ')}.` : 'No podemos calcular el valor de este vehículo con las tablas.'}{' '}
          El ITP lo calculamos nosotros al revisar tu solicitud.
        </p>
      )}
      {e.itp && (
        <div className="quote itp">
          <div>
            <span>ITP estimado en {e.region}<small>{e.itp.rule}</small></span>
            <b>{euros(e.itp.amount)}</b>
          </div>
        </div>
      )}
      {e.itp && (
        <p className="field-hint">
          Estimación orientativa{e.itp.uncertain ? ' (puede depender de tu situación)' : ''}. Te confirmamos el importe
          exacto al revisar tu solicitud.
        </p>
      )}
    </div>
  );
}

export const fuelName = (f: string) => FUEL[f] ?? f;
