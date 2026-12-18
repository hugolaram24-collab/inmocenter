/**
 * ITP ESTIMADO por comunidad autónoma del COMPRADOR (vehículos usados entre particulares).
 *
 * ⚠ Es una estimación orientativa: la gestoría confirma siempre el importe final.
 * Los tipos cambian con las leyes de presupuestos de cada comunidad: revísalos
 * cada enero. Recopilados en diciembre de 2026 a partir de guías que enlazan la
 * normativa autonómica (y que no coinciden del todo entre sí): CONFIRMA CON LA GESTORÍA
 * sobre todo las cuotas fijas de coches antiguos y las reglas de Navarra y Cantabria.
 */
export type ItpInput = {
  region: string;
  tipo: string;             // Turismo, Motocicleta, Ciclomotor, Furgoneta, Autocaravana…
  years: number;            // años de uso
  cc: number | null;        // cilindrada
  over15cvf: boolean | null;
  fuel: string | null;      // G, D, Elc, PHEV, GyE…
  newPrice: number | null;  // precio medio de la tabla (vehículo nuevo)
  base: number;             // mayor entre precio declarado y valor fiscal
};

export type ItpResult = { amount: number; rule: string; uncertain?: boolean };

const pct = (base: number, rate: number, rule: string): ItpResult => ({ amount: Math.round(base * rate) / 100, rule });
const fixed = (amount: number, rule: string): ItpResult => ({ amount, rule });

const byCc = (cc: number | null, steps: [number, number][]) => {
  if (cc == null) return null;
  for (const [upTo, fee] of steps) if (cc <= upTo) return fee;
  return null; // por encima del último tramo → tipo general
};

const isCar = (tipo: string) => /turismo|furgoneta|todo/i.test(tipo) || tipo === '';
const isMoped = (tipo: string) => /ciclomotor/i.test(tipo);
const label = (fuel: string | null) =>
  fuel === 'Elc' ? 'CERO' : fuel && /GyE|DyE|SyE|PHEV|S$/.test(fuel) ? 'ECO' : null;

export function estimateItp(i: ItpInput): ItpResult | null {
  const { base, years, cc } = i;
  const car = isCar(i.tipo);
  const lbl = label(i.fuel);
  switch (i.region) {
    case 'Andalucía':
      if (lbl === 'CERO') return pct(base, 1, '1 % (vehículo eléctrico, etiqueta CERO)');
      if (i.over15cvf) return pct(base, 8, '8 % (más de 15 caballos fiscales)');
      return pct(base, 4, '4 % (tipo general)');
    case 'Aragón': {
      const f = car && years > 10 ? byCc(cc, [[1000, 0], [1500, 20], [2000, 30]]) : null;
      return f !== null ? fixed(f, `cuota fija de ${f} € (más de 10 años, ${cc} c.c.)`) : pct(base, 4, '4 % (tipo general)');
    }
    case 'Asturias':
      return i.over15cvf ? pct(base, 8, '8 % (más de 15 caballos fiscales)') : pct(base, 4, '4 % (tipo general)');
    case 'Illes Balears':
      if (isMoped(i.tipo)) return fixed(0, '0 % (ciclomotor)');
      if (lbl === 'CERO') return pct(base, 0, '0 % (etiqueta CERO)');
      if (lbl === 'ECO') return pct(base, 2, '2 % (etiqueta ECO)');
      if (i.over15cvf) return pct(base, 8, '8 % (más de 15 caballos fiscales)');
      return pct(base, 4, '4 % (tipo general)');
    case 'Canarias': {
      const f = car && years > 10 ? byCc(cc, [[1000, 40], [1500, 70], [2000, 115]]) : null;
      return f !== null ? fixed(f, `cuota fija de ${f} € (más de 10 años, ${cc} c.c.)`) : pct(base, 5.5, '5,5 % (tipo general)');
    }
    case 'Cantabria': {
      const general = pct(base, 6, '6 % (tipo general)');
      const f = car && years > 10 ? byCc(cc, [[999, 45], [1499, 60], [1999, 90]]) : null;
      if (f === null) return general;
      return general.amount >= f ? general : { ...fixed(f, `cuota mínima de ${f} € (más de 10 años)`), uncertain: true };
    }
    case 'Castilla-La Mancha':
      return pct(base, 6, '6 % (tipo general)');
    case 'Castilla y León':
      return i.over15cvf ? pct(base, 8, '8 % (más de 15 caballos fiscales)') : pct(base, 5, '5 % (tipo general)');
    case 'Cataluña':
      if (lbl === 'CERO') return pct(base, 0, '0 % (etiqueta CERO)');
      if (car && years >= 10 && (i.newPrice ?? 0) < 40000) return fixed(0, 'cuota cero (10 años o más)');
      return pct(base, 5, '5 % (tipo general)');
    case 'Comunitat Valenciana': {
      if (base >= 20000 || (years <= 5 && (cc ?? 0) > 2000)) return pct(base, 8, '8 % (valor de 20.000 € o más, o hasta 5 años y más de 2.000 c.c.)');
      if (car && years > 12) { const f = (cc ?? 0) <= 1500 ? 40 : (cc ?? 0) <= 2000 ? 60 : 140; return fixed(f, `cuota fija de ${f} € (más de 12 años)`); }
      if (car && years > 5) { const f = (cc ?? 0) <= 1500 ? 120 : (cc ?? 0) <= 2000 ? 180 : 280; return fixed(f, `cuota fija de ${f} € (entre 5 y 12 años)`); }
      return pct(base, 6, '6 % (tipo general)');
    }
    case 'Extremadura':
      return pct(base, 6, '6 % (tipo general)');
    case 'Galicia': {
      if (lbl === 'CERO') return pct(base, 0, '0 % (etiqueta CERO)');
      const f = car && years >= 15 ? byCc(cc, [[1199, 22], [1599, 38]]) : null;
      return f !== null ? fixed(f, `cuota fija de ${f} € (15 años o más)`) : pct(base, 3, '3 % (tipo general)');
    }
    case 'Comunidad de Madrid':
    case 'La Rioja':
    case 'País Vasco':
      return pct(base, 4, '4 % (tipo general)');
    case 'Región de Murcia': {
      if (car && years > 12) { const c = cc ?? 0; const f = c <= 1000 ? 0 : c <= 1500 ? 30 : c <= 2000 ? 50 : 75; return fixed(f, `cuota fija de ${f} € (más de 12 años)`); }
      return pct(base, 4, '4 % (tipo general)');
    }
    case 'Navarra':
      if (isMoped(i.tipo)) return fixed(0, 'exento (ciclomotor)');
      if (years >= 10 && base < 40000) return { ...fixed(0, 'exento (10 años o más y valor inferior a 40.000 €)'), uncertain: true };
      return pct(base, 4, '4 % (tipo general)');
    case 'Ceuta':
    case 'Melilla':
      return { ...pct(base, 2, '2 % (4 % con bonificación del 50 % para residentes)'), uncertain: true };
    default:
      return null;
  }
}
