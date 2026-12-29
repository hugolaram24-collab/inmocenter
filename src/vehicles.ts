/**
 * Base de datos de vehículos y valoración fiscal.
 * Datos: Orden HAC/1394/2026 (BOE-A-2026-27418), precios medios de venta 2027.
 * Para actualizar cada año: ver VEHICULOS_E_ITP.md («Actualizar las tablas»).
 * Se generan en public/data/vehiculos/ (un archivo por marca) y se descargan
 * solo cuando el cliente elige la marca.
 *
 * CADA AÑO (finales de diciembre) Hacienda publica una orden nueva: hay que
 * volver a generar estos archivos con las tablas nuevas.
 */
import { normalize } from './places';

/** [modelo-tipo, inicio, fin, c.c., combustible, kW, cv, precio medio €, >15 cv fiscales (1/0/null)] */
/** Orden de Hacienda vigente (se muestra junto al valor fiscal). */
export const ORDER_LABEL = 'Orden HAC/1394/2026 (precios medios 2027)';

export type VersionRow = [string, number | null, number | null, number | null, string, number | null, number | null, number, number | null];

type Bracket = [number | null, number]; // [hasta, €] (null = sin límite)
export type VehicleIndex = {
  fuente: string;
  turismos: [string, string, number][];
  autocaravanas: [string, string, number][];
  motos: { combustion_cc: Bracket[]; quads_cc: Bracket[]; buggys_cc: Bracket[]; electricas_kw: Bracket[] };
  depreciacion: { general: number[]; vivienda: number[] };
};

const base = import.meta.env.BASE_URL + 'data/vehiculos/';
let indexP: Promise<VehicleIndex> | null = null;
const brandCache = new Map<string, Promise<VersionRow[]>>();

export const loadVehicleIndex = (): Promise<VehicleIndex> =>
  (indexP ??= fetch(base + 'index.json').then(r => {
    if (!r.ok) throw new Error('No se pudo cargar la lista de marcas');
    return r.json();
  }));

export const isCaravan = (tipo?: string) => /autocaravana/i.test(tipo || '');
export const isMotorbike = (tipo?: string) => /moto|ciclomotor|quad/i.test(tipo || '');

export async function brandNames(tipo?: string) {
  const idx = await loadVehicleIndex();
  return (isCaravan(tipo) ? idx.autocaravanas : idx.turismos).map(b => b[0]);
}

export async function loadBrand(brand: string, tipo?: string): Promise<VersionRow[]> {
  const idx = await loadVehicleIndex();
  const list = isCaravan(tipo) ? idx.autocaravanas : idx.turismos;
  const entry = list.find(b => normalize(b[0]) === normalize(brand));
  if (!entry) return [];
  const key = entry[1];
  if (!brandCache.has(key)) {
    brandCache.set(key, fetch(base + key).then(r => {
      if (!r.ok) throw new Error('No se pudo cargar la marca');
      return r.json();
    }));
  }
  return brandCache.get(key)!;
}

/* ---------- Modelos (sugerencias) ---------- */
const SKIP_FIRST = new Set(['nvo.', 'nvo', 'nuevo', 'nueva', 'new']);
const TWO_WORDS = new Set(['clase', 'serie', 'grand', 'gran', 'range', 'land', 'model', 'santa', 'grande', 'id.']);

function niceWord(w: string) {
  if (/\d/.test(w) || w.length <= 3) return w.toUpperCase() === w ? w : w;
  return w === w.toUpperCase() ? w.charAt(0) + w.slice(1).toLowerCase() : w;
}

export function baseModel(model: string) {
  const toks = model.split(/\s+/).filter(Boolean);
  while (toks.length > 1 && SKIP_FIRST.has(toks[0].toLowerCase())) toks.shift();
  const n = TWO_WORDS.has(toks[0]?.toLowerCase()) && toks[1] ? 2 : 1;
  return toks.slice(0, n).map(niceWord).join(' ');
}

/** Lista de modelos de una marca, sin repetir, ordenada por número de versiones. */
export function modelNames(rows: VersionRow[]) {
  const counts = new Map<string, { name: string; n: number }>();
  for (const r of rows) {
    const b = baseModel(r[0]);
    const k = normalize(b);
    const cur = counts.get(k);
    if (!cur) counts.set(k, { name: b, n: 1 });
    else {
      cur.n++;
      if (/[áéíóúñë]/i.test(b) && !/[áéíóúñë]/i.test(cur.name)) cur.name = b; // mejor con tildes
    }
  }
  return [...counts.values()].sort((a, b) => b.n - a.n).map(x => x.name);
}

/* ---------- Versiones ---------- */
const IGNORE = new Set(['clase', 'serie', 'nuevo', 'nueva', 'nvo', 'nvo.', 'new']);
const words = (s: string) => normalize(s).split(/[\s/(),+-]+/).filter(w => w && !IGNORE.has(w));

export const FUEL: Record<string, string> = {
  G: 'Gasolina', D: 'Diésel', M: 'Etanol/Bio', S: 'GLP', Elc: 'Eléctrico', H: 'Hidrógeno',
  PHEV: 'Híbrido enchufable', GyE: 'Híbrido gasolina', DyE: 'Híbrido diésel', SyE: 'Híbrido GLP'
};

/**
 * Versiones que encajan con el modelo escrito (y lo que se añada en el buscador)
 * y con el año de primera matriculación. Si por año no sale nada, se relaja.
 */
export function findVersions(rows: VersionRow[], modelo: string, extra: string, year?: number) {
  const m = normalize(modelo);
  // 1) Filas cuyo modelo base coincide exactamente con lo escrito (p. ej. «C» en Mercedes, «Ibiza» en Seat)
  let pool = rows.filter(r => normalize(baseModel(r[0])) === m);
  // 2) Si no, búsqueda por palabras del modelo
  if (!pool.length) pool = rows.filter(r => matches(r, words(modelo)));
  const q = words(extra);
  const match = q.length ? pool.filter(r => matches(r, q)) : pool;
  if (!year) return { list: match, yearFiltered: false };
  const byYear = match.filter(r => (r[1] ?? 0) <= year && year <= (r[2] ?? 9999));
  return byYear.length ? { list: byYear, yearFiltered: true } : { list: match, yearFiltered: false };
}

function matches(r: VersionRow, q: string[]) {
  if (!q.length) return false;
  const name = words(r[0]).concat(words(FUEL[r[4]] ?? r[4]), r[6] ? [r[6] + 'cv', String(r[6])] : []);
  // una letra sola tiene que coincidir entera («c» no debe encontrar «cdi»)
  return q.every(t => name.some(w => (t.length === 1 ? w === t : w.startsWith(t))));
}

export function versionLabel(r: VersionRow) {
  const period = r[1] ? `${r[1]}–${r[2] ?? 'hoy'}` : '';
  return [r[6] ? `${r[6]} cv` : '', FUEL[r[4]] ?? r[4], period].filter(Boolean).join(' · ');
}

/* ---------- Valor fiscal ---------- */
/** Años completos de uso a hoy, como fracción (para «más de N años»). */
export function yearsOfUse(firstReg: Date, at = new Date()) {
  return (at.getTime() - firstReg.getTime()) / (365.25 * 24 * 3600 * 1000);
}

/** Porcentaje del anexo IV: «hasta 1 año» 100, «más de 1 hasta 2» 84… */
export function depreciation(table: number[], years: number) {
  const i = years <= 1 ? 0 : Math.min(Math.ceil(years) - 1, table.length - 1);
  return table[i];
}

export function bracketPrice(br: Bracket[], value: number) {
  for (const [upTo, price] of br) if (upTo === null || value <= upTo) return price;
  return br[br.length - 1][1];
}

export type Valuation = {
  newPrice: number;    // precio medio (primer año) de la tabla
  pct: number;         // porcentaje por años de uso
  years: number;
  value: number;       // valor fiscal = newPrice × pct
  source: string;
  /** Si no se eligió versión: estimación con N versiones del modelo (horquilla min–max ya depreciada). */
  approx?: { n: number; min: number; max: number };
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Valor aproximado cuando el cliente no elige versión: mediana de los precios de
 * las versiones de ese modelo y año (la mediana evita que una versión de lujo
 * dispare la media). También se estiman la cilindrada, el combustible y los cv fiscales.
 */
export function approxFromVersions(list: VersionRow[]) {
  if (!list.length) return null;
  const prices = list.map(r => r[7]);
  const ccs = list.map(r => r[3]).filter((x): x is number => x != null);
  const flags = list.map(r => r[8]).filter((x): x is number => x != null);
  const fuels = new Map<string, number>();
  list.forEach(r => fuels.set(r[4], (fuels.get(r[4]) ?? 0) + 1));
  const [topFuel, topN] = [...fuels.entries()].sort((a, b) => b[1] - a[1])[0];
  return {
    n: list.length,
    price: Math.round(median(prices)),
    min: Math.min(...prices),
    max: Math.max(...prices),
    cc: ccs.length ? Math.round(median(ccs)) : null,
    over15: flags.length ? flags.filter(f => f === 1).length > flags.length / 2 : null,
    fuel: topN / list.length >= 0.8 ? topFuel : null,
  };
}

export function fiscalValue(newPrice: number, firstReg: Date, table: number[], source: string): Valuation {
  const years = yearsOfUse(firstReg);
  const pct = depreciation(table, years);
  return { newPrice, pct, years, value: Math.round((newPrice * pct) / 100), source };
}
