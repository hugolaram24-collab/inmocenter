/**
 * «Valora tu coche»: herramienta pública, sin registro, para saber de forma
 * orientativa a cuánto se puede vender un vehículo usado.
 *
 * Muestra dos cosas distintas:
 *  1) Valor fiscal (tablas oficiales de Hacienda, Orden HAC/1394/2026, precios 2027): el
 *     mínimo sobre el que se paga el ITP. Es un dato oficial.
 *  2) Precio de venta orientativo: estimación propia a partir del precio de
 *     nuevo de Hacienda, con una curva de depreciación de mercado típica y
 *     ajustes por kilómetros y estado. ⚠ Son reglas aproximadas (ver MARKET),
 *     no datos de anuncios reales: la gestoría puede ajustarlas.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Gauge, Info, Sparkles } from 'lucide-react';
import { Combobox } from './fields';
import { VersionPicker } from './VehicleFields';
import { euros } from './backend';
import { estimateItp } from './itp';
import { loadProvinces, normalize, type Province } from './places';
import {
  approxFromVersions, bracketPrice, brandNames, fiscalValue, findVersions, isMotorbike, loadBrand, loadVehicleIndex,
  modelNames, ORDER_LABEL, yearsOfUse, type VehicleIndex, type VersionRow
} from './vehicles';

/* ─── Reglas del precio orientativo (ajustables) ─────────────────── */
export const MARKET = {
  /**
   * % del precio medio de nuevo (Hacienda) que conserva un coche en venta entre
   * particulares, según años (índice 0 = menos de 1 año). Calibrado en dic. 2026
   * con anuncios reales (p. ej. Seat Ibiza 2018 ≈ 11.000 € de media en
   * concesionario, que suele ir un 10-15 % por encima de particulares).
   * Revisar cada año: el mercado de ocasión en España cambia mucho.
   */
  residual: [88, 81, 75, 71, 67, 64, 61, 58, 55, 52, 49, 46, 43, 40, 37, 34, 31, 28, 25, 22],
  minResidual: 18,
  kmPerYear: 15000,
  /** % por cada 10.000 km de diferencia con lo normal para su edad. */
  kmStep: 2.5,
  kmCap: 20,
  condition: { excelente: 6, bueno: 0, normal: -8, regular: -20 } as Record<string, number>,
  /** Ancho de la horquilla (±%). */
  spread: 10
};

export const CONDITION_LABEL: Record<string, string> = {
  excelente: 'Como nuevo',
  bueno: 'Bueno',
  normal: 'Normal (algún golpe o roce)',
  regular: 'Necesita arreglos'
};

export function marketEstimate(newPrice: number, years: number, km: number | null, condition: string) {
  const i = Math.max(0, Math.floor(years));
  const residual = i < MARKET.residual.length ? MARKET.residual[i] : MARKET.minResidual;
  let adj = MARKET.condition[condition] ?? 0;
  let kmAdj = 0;
  if (km !== null) {
    const expected = Math.max(years, 0.5) * MARKET.kmPerYear;
    kmAdj = Math.max(-MARKET.kmCap, Math.min(MARKET.kmCap / 2, ((expected - km) / 10000) * MARKET.kmStep));
    adj += kmAdj;
  }
  const mid = (newPrice * residual * (100 + adj)) / 10000;
  const round = (n: number) => Math.round(n / 50) * 50;
  return { mid: round(mid), min: round(mid * (1 - MARKET.spread / 100)), max: round(mid * (1 + MARKET.spread / 100)), residual, kmAdj, adj };
}

const eur0 = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 0, useGrouping: 'always' } as unknown as Intl.NumberFormatOptions) + ' €';

const TIPOS = ['Turismo', 'Todoterreno / SUV', 'Furgoneta', 'Motocicleta', 'Ciclomotor', 'Quad'];
const thisYear = new Date().getFullYear();
const YEARS = Array.from({ length: 31 }, (_, i) => String(thisYear - i));
export const VALUATION_KEY = 'inmocenter.valoracion';

export function ValuatorPage() {
  const navigate = useNavigate();
  const [tipo, setTipo] = useState('Turismo');
  const [marca, setMarca] = useState('');
  const [modelo, setModelo] = useState('');
  const [anio, setAnio] = useState('');
  const [cc, setCc] = useState('');
  const [km, setKm] = useState('');
  const [estado, setEstado] = useState('bueno');
  const [provincia, setProvincia] = useState('');
  const [picked, setPicked] = useState<VersionRow | null>(null);

  const [vIndex, setVIndex] = useState<VehicleIndex | null>(null);
  const [brands, setBrands] = useState<string[]>([]);
  const [rows, setRows] = useState<VersionRow[]>([]);
  const [rowsLoading, setRowsLoading] = useState(false);
  const [provinces, setProvinces] = useState<Province[]>([]);
  const moto = isMotorbike(tipo);

  useEffect(() => { loadVehicleIndex().then(setVIndex).catch(() => undefined); loadProvinces().then(setProvinces).catch(() => undefined); }, []);
  useEffect(() => { brandNames(tipo).then(setBrands).catch(() => setBrands([])); }, [tipo]);
  useEffect(() => {
    if (moto || !marca) { setRows([]); return; }
    let alive = true;
    setRowsLoading(true);
    loadBrand(marca, tipo).then(r => alive && setRows(r)).catch(() => alive && setRows([])).finally(() => alive && setRowsLoading(false));
    return () => { alive = false; };
  }, [marca, tipo, moto]);
  const models = useMemo(() => modelNames(rows), [rows]);

  const result = useMemo(() => {
    if (!vIndex || !anio) return null;
    const year = Number(anio);
    const firstReg = new Date(year, 6, 1) > new Date() ? new Date(year, 0, 1) : new Date(year, 6, 1);
    const years = yearsOfUse(firstReg);
    let newPrice: number | null = null, ccN: number | null = Number(cc) || null, over15: boolean | null = null, fuel: string | null = null;
    let approx: { n: number } | null = null;
    if (moto) {
      if (!ccN) return null;
      newPrice = bracketPrice(/quad/i.test(tipo) ? vIndex.motos.quads_cc : vIndex.motos.combustion_cc, ccN);
    } else if (picked) {
      newPrice = picked[7]; ccN = picked[3]; over15 = picked[8] === null ? null : picked[8] === 1; fuel = picked[4];
    } else {
      if (!marca || !modelo.trim()) return null;
      const a = approxFromVersions(findVersions(rows, modelo, '', year).list);
      if (!a) return { notFound: true as const };
      newPrice = a.price; ccN = a.cc; over15 = a.over15; fuel = a.fuel; approx = { n: a.n };
    }
    const fiscal = fiscalValue(newPrice!, firstReg, vIndex.depreciacion.general, ORDER_LABEL);
    const kmN = km.trim() ? Number(km.replace(/\D/g, '')) : null;
    const market = marketEstimate(newPrice!, years, kmN, estado);
    const region = provinces.find(p => normalize(p.name) === normalize(provincia))?.community ?? '';
    const base = Math.max(market.mid, fiscal.value);
    const itp = region ? estimateItp({ region, tipo, years, cc: ccN, over15cvf: over15, fuel, newPrice, base }) : null;
    return { notFound: false as const, newPrice: newPrice!, years, fiscal, market, approx, itp, region, firstReg };
  }, [vIndex, anio, moto, cc, tipo, picked, marca, modelo, rows, km, estado, provincia, provinces]);

  const missing = !anio ? 'el año' : moto ? (!cc ? 'la cilindrada' : '') : !marca ? 'la marca' : !modelo.trim() ? 'el modelo' : '';

  function startTransfer() {
    if (!result || result.notFound) return;
    // Solo datos del vehículo: la fecha exacta y el precio real los pone el cliente
    try {
      sessionStorage.setItem(VALUATION_KEY, JSON.stringify({
        tipo, marca, modelo, version: picked?.[0] ?? '', cilindrada: moto ? cc : picked?.[3] ? String(picked[3]) : ''
      }));
    } catch { /* sin almacenamiento: seguimos igual */ }
    navigate('/transferencia?desde=valoracion');
  }

  return (
    <main className="form-page valuator">
      <div className="shell">
        <div className="form-intro">
          <span className="eyebrow"><span className="dot" /> GRATIS · SIN REGISTRO</span>
          <h1>Valora tu coche</h1>
          <p>Descubre en un minuto a cuánto podrías vender tu coche o moto, cuál es su valor oficial para Hacienda y cuánto pagaría el comprador de impuesto.</p>
        </div>

        <div className="valuator-grid">
          <section className="wizard valuator-form">
            <div className="wizard-body">
              <div className="field-grid">
                <label className="field">
                  <span>Tipo de vehículo</span>
                  <select value={tipo} onChange={e => { setTipo(e.target.value); setPicked(null); setMarca(''); setModelo(''); }}>
                    {TIPOS.map(t => <option key={t}>{t}</option>)}
                  </select>
                </label>
                <label className="field">
                  <span>Año de matriculación</span>
                  <select value={anio} onChange={e => { setAnio(e.target.value); setPicked(null); }}>
                    <option value="">Elige el año</option>
                    {YEARS.map(y => <option key={y}>{y}</option>)}
                    <option value={String(thisYear - 31)}>{thisYear - 31} o antes</option>
                  </select>
                </label>
                {moto ? (
                  <label className="field field-wide">
                    <span>Cilindrada (c.c.)</span>
                    <input inputMode="numeric" placeholder="125" value={cc} onChange={e => setCc(e.target.value.replace(/\D/g, ''))} />
                    <small className="field-hint">Las motos se valoran por cilindrada. Está en la ficha técnica (P.1).</small>
                  </label>
                ) : (
                  <>
                    <Combobox label="Marca" value={marca} onChange={v => { if (v !== marca) { setPicked(null); setModelo(''); } setMarca(v); }}
                      options={brands} placeholder="Escribe para buscar…" />
                    <Combobox label="Modelo" value={modelo} onChange={v => { if (v !== modelo) setPicked(null); setModelo(v); }}
                      options={models} loading={rowsLoading} placeholder={models.length ? 'Escribe para buscar…' : 'Por ejemplo, Ibiza'} />
                    <div className="field-wide">
                      <VersionPicker rows={rows} loading={rowsLoading} modelo={modelo} year={anio ? Number(anio) : undefined} selected={picked} onPick={setPicked} />
                    </div>
                  </>
                )}
                <label className="field">
                  <span>Kilómetros <em className="opt">(opcional)</em></span>
                  <input inputMode="numeric" placeholder="120.000" value={km}
                    onChange={e => { const n = e.target.value.replace(/\D/g, ''); setKm(n ? Number(n).toLocaleString('es-ES') : ''); }} />
                </label>
                <label className="field">
                  <span>Estado</span>
                  <select value={estado} onChange={e => setEstado(e.target.value)}>
                    {Object.entries(CONDITION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </label>
                <div className="field-wide">
                  <Combobox label="Provincia del comprador (opcional, para calcular el impuesto)" value={provincia} onChange={setProvincia}
                    options={provinces.map(p => p.name)} strict placeholder="Escribe para buscar…" />
                </div>
              </div>
            </div>
          </section>

          <aside className="valuator-result" aria-live="polite">
            {!result ? (
              <div className="vr-empty">
                <Gauge size={44} strokeWidth={1.4} />
                <p>Rellena {missing || 'los datos'} y verás aquí la valoración al momento.</p>
              </div>
            ) : result.notFound ? (
              <div className="vr-empty">
                <Info size={40} strokeWidth={1.4} />
                <p>No encontramos ese modelo en las tablas de Hacienda para {anio}. Elige un modelo de la lista o prueba con otro año.</p>
              </div>
            ) : (
              <>
                <span className="vr-label">Precio de venta orientativo · entre particulares</span>
                <div className="vr-price">{eur0(result.market.min)} – {eur0(result.market.max)}</div>
                <p className="vr-sub">Lo más probable: alrededor de <b>{eur0(result.market.mid)}</b></p>

                <div className="quote vr-table">
                  <div><span>Precio medio de nuevo{result.approx && <small>Media de {result.approx.n} versiones de ese año</small>}</span><b>{result.approx ? '≈ ' : ''}{euros(result.newPrice)}</b></div>
                  <div><span>Antigüedad<small>{result.years < 1 ? 'menos de 1 año' : `unos ${Math.floor(result.years)} años`}</small></span><b>conserva ~{result.market.residual} %</b></div>
                  {km.trim() && <div><span>Kilómetros</span><b>{result.market.kmAdj >= 0 ? '+' : ''}{result.market.kmAdj.toFixed(1).replace('.', ',')} %</b></div>}
                  <div><span>Estado: {CONDITION_LABEL[estado].toLowerCase()}</span><b>{(MARKET.condition[estado] ?? 0) >= 0 ? '+' : ''}{MARKET.condition[estado] ?? 0} %</b></div>
                  <div className="total"><span>Valor fiscal (Hacienda)<small>Mínimo sobre el que se paga el impuesto</small></span><b>{euros(result.fiscal.value)}</b></div>
                  {result.itp && (
                    <div><span>Impuesto (ITP) en {result.region}<small>Lo paga el comprador · {result.itp.rule}, sobre {euros(Math.max(result.market.mid, result.fiscal.value))}</small></span><b>{euros(result.itp.amount)}</b></div>
                  )}
                </div>

                <p className="field-hint">
                  <Sparkles size={13} /> Estimación orientativa calculada con el precio oficial de Hacienda, la antigüedad, los kilómetros y el estado.
                  En concesionario suele anunciarse un 10-15 % más caro. El precio real depende también del equipamiento, el historial y la demanda en tu zona.
                </p>

                <div className="vr-cta">
                  <b>¿Ya tienes comprador?</b>
                  <p>Nosotros hacemos la transferencia online: tú subes los documentos desde el móvil y nos encargamos de la DGT.</p>
                  <button className="btn big" onClick={startTransfer}>Hacer la transferencia <ArrowRight size={18} /></button>
                  <Link className="portal-link" to="/como-funciona">Ver cómo funciona</Link>
                </div>
              </>
            )}
          </aside>
        </div>
      </div>
    </main>
  );
}
