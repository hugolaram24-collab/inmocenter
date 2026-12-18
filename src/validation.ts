/**
 * INMOCENTER — Validaciones del formulario de transferencia,
 * con mensajes pensados para el cliente (no técnicos).
 */
import { z } from 'zod';

// ─── Comprobaciones españolas ───────────────────────────────────────
const DNI_LETTERS = 'TRWAGMYFPDXBNJZSQVHLCKE';

export const cleanId = (v: string) => v.toUpperCase().replace(/[\s.-]/g, '');

/** DNI (12345678Z) o NIE (X1234567L) con la letra de control correcta. */
export function isValidDniNie(raw: string): boolean {
  const v = cleanId(raw);
  const m = /^([XYZ]?)(\d{7,8})([A-Z])$/.exec(v);
  if (!m) return false;
  const [, prefix, digits, letter] = m;
  if (prefix && digits.length !== 7) return false;
  if (!prefix && digits.length !== 8) return false;
  const num = Number((prefix ? 'XYZ'.indexOf(prefix) : '') + digits);
  return DNI_LETTERS[num % 23] === letter;
}

/** CIF de empresa (B12345678), con su dígito o letra de control. */
export function isValidCif(raw: string): boolean {
  const v = cleanId(raw);
  const m = /^([ABCDEFGHJNPQRSUVW])(\d{7})([0-9A-J])$/.exec(v);
  if (!m) return false;
  const [, letter, digits, control] = m;
  let even = 0, odd = 0;
  for (let i = 0; i < 7; i++) {
    const d = Number(digits[i]);
    if (i % 2 === 0) { const x = d * 2; odd += Math.floor(x / 10) + (x % 10); } else even += d;
  }
  const c = (10 - ((even + odd) % 10)) % 10;
  const letterControl = 'JABCDEFGHI'[c];
  if ('KPQS'.includes(letter) || 'NW'.includes(letter)) return control === letterControl;
  if ('ABEH'.includes(letter)) return control === String(c);
  return control === String(c) || control === letterControl;
}

export const cleanPlate = (v: string) => v.toUpperCase().replace(/[\s-]/g, '');

/** Matrícula actual (1234BCD, sin vocales) o antigua provincial (TO1234AB, M1234ZZ). */
export function isValidPlate(raw: string): boolean {
  const v = cleanPlate(raw);
  if (/^\d{4}[BCDFGHJKLMNPRSTVWXYZ]{3}$/.test(v)) return true;
  if (/^[A-Z]{1,2}\d{4}[A-Z]{1,2}$/.test(v)) return true;
  if (/^[A-Z]{1,2}\d{6}$/.test(v)) return true; // muy antiguas (M123456)
  return false;
}

export const cleanPhone = (v: string) => v.replace(/[\s.()-]/g, '').replace(/^(\+34|0034)/, '');

/** Fecha en formato dd/mm/aaaa → Date (o null si no es válida). */
/**
 * Pasa a dd/mm/aaaa lo que escriba la persona: 4/10/15, 04-10-2015, 04.10.15,
 * 041015 o 04102015. Los años de 2 cifras se completan (15 → 2015, 98 → 1998).
 * Si no lo entiende, devuelve el texto tal cual para que salga el error.
 */
export function normalizeDate(raw: string): string {
  const v = (raw ?? '').trim();
  let m = /^(\d{1,2})[\/\-. ]+(\d{1,2})[\/\-. ]+(\d{2}|\d{4})$/.exec(v);
  if (!m) {
    const digits = v.replace(/\D/g, '');
    if (v && /^[\d\/\-. ]+$/.test(v) && (digits.length === 6 || digits.length === 8)) {
      m = [v, digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)] as unknown as RegExpExecArray;
    }
  }
  if (!m) return v;
  let year = m[3];
  if (year.length === 2) {
    const yy = Number(year);
    const nowYY = new Date().getFullYear() % 100;
    year = String(yy <= nowYY ? 2000 + yy : 1900 + yy);
  }
  return `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${year}`;
}

export function parseDate(raw: string): Date | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(normalizeDate(raw));
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return date;
}

// ─── Mensajes ───────────────────────────────────────────────────────
const req = (what: string) => z.string({ required_error: what }).trim().min(1, what);

const f = {
  nombre: (q: string) => req(`Escribe el nombre ${q}.`).pipe(z.string().min(2, 'El nombre es demasiado corto.')),
  apellidos: (q: string) => req(`Escribe los apellidos ${q}.`).pipe(z.string().min(2, 'Los apellidos son demasiado cortos.')),
  dni: (q: string) => req(`Escribe el DNI, NIE o CIF ${q}.`).refine(
    v => isValidDniNie(v) || isValidCif(v),
    'Revisa el documento: la letra no coincide con los números. Ejemplos válidos: 12345678Z (DNI), X1234567L (NIE) o B12345674 (CIF).'
  ),
  telefono: (q: string) => req(`Escribe un teléfono de contacto ${q}.`).refine(
    v => /^[6789]\d{8}$/.test(cleanPhone(v)),
    'El teléfono debe tener 9 cifras y empezar por 6, 7, 8 o 9 (puedes poner +34 delante).'
  ),
  email: (q: string) => req(`Escribe el correo electrónico ${q}.`).pipe(
    z.string().email('Revisa el correo: debe tener la forma nombre@ejemplo.com.')
  ),
  direccion: (q: string) => req(`Escribe la dirección ${q} (calle, número, piso).`).pipe(
    z.string().min(5, 'Escribe la dirección completa: calle, número y, si hay, piso.')
  ),
  cp: () => req('Escribe el código postal.').refine(
    v => /^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/.test(v.trim()),
    'El código postal debe tener 5 cifras (por ejemplo, 45001).'
  ),
  municipio: () => req('Elige el municipio de la lista.'),
  provincia: () => req('Elige la provincia de la lista.')
};
const C = 'del comprador';
const V = 'del vendedor';

const baseSchema = z.object({
  matricula: req('Escribe la matrícula del vehículo.').refine(
    isValidPlate,
    'La matrícula no tiene un formato válido. Ejemplos: 1234BCD o TO1234AB.'
  ),
  marca: req('Escribe la marca del vehículo (por ejemplo, Seat).'),
  modelo: req('Escribe el modelo del vehículo (por ejemplo, Ibiza).'),
  fecha: req('Escribe la fecha de primera matriculación.').superRefine((v, ctx) => {
    const d = parseDate(v);
    if (!d) {
      ctx.addIssue({ code: 'custom', message: 'No entendemos la fecha. Escríbela como día/mes/año, por ejemplo 15/03/2018 o 15/03/18.' });
      return;
    }
    if (d > new Date()) ctx.addIssue({ code: 'custom', message: 'La fecha no puede ser posterior a hoy.' });
    if (d.getFullYear() < 1900) ctx.addIssue({ code: 'custom', message: 'Revisa el año de la fecha.' });
  }).transform(normalizeDate),
  tipo: req('Elige el tipo de vehículo.'),
  provincia: req('Elige la provincia de la lista.'),
  precio: z.coerce
    .number({ invalid_type_error: 'Escribe el precio de venta en euros, solo con números (por ejemplo 6500).' })
    .positive('Escribe el precio de venta en euros (mayor que 0).')
    .max(5_000_000, 'Revisa el precio: parece demasiado alto.'),
  cilindrada: z.string().optional().refine(v => !v || /^\d{2,5}$/.test(v.trim()), 'Escribe la cilindrada en c.c., solo números (por ejemplo 125).'),
  version: z.string().optional(),
  valorFiscal: z.string().optional(),
  itpEstimado: z.string().optional(),
  compradorNombre: f.nombre(C),
  compradorApellidos: f.apellidos(C),
  compradorDni: f.dni(C),
  compradorTelefono: f.telefono(C),
  compradorEmail: f.email(C),
  compradorDireccion: f.direccion(C),
  compradorCp: f.cp(),
  compradorMunicipio: f.municipio(),
  compradorProvincia: f.provincia(),
  compradorTipo: z.string(),
  vendedorNombre: f.nombre(V),
  vendedorApellidos: f.apellidos(V),
  vendedorDni: f.dni(V),
  vendedorTelefono: f.telefono(V),
  vendedorEmail: f.email(V),
  vendedorDireccion: f.direccion(V),
  vendedorCp: f.cp(),
  vendedorMunicipio: f.municipio(),
  vendedorProvincia: f.provincia(),
  vendedorTipo: z.string(),
  privacidad: z.boolean().refine(v => v, 'Para enviar la solicitud tienes que aceptar la política de privacidad.'),
  exactitud: z.boolean().refine(v => v, 'Confirma que los datos son correctos para poder enviar la solicitud.')
});

export const transferSchema = baseSchema;

export type TransferForm = z.infer<typeof baseSchema>;

/** Mensaje por defecto en español para cualquier validación que no tenga uno propio. */
export const spanishErrorMap: z.ZodErrorMap = (issue, ctx) => {
  if (issue.code === 'invalid_type' && issue.received === 'undefined') return { message: 'Rellena este campo.' };
  if (issue.code === 'too_small') return { message: 'Este dato es demasiado corto.' };
  if (issue.code === 'too_big') return { message: 'Este dato es demasiado largo.' };
  if (issue.code === 'invalid_string' && issue.validation === 'email') return { message: 'Revisa el correo electrónico.' };
  return { message: ctx.defaultError.includes('String') || ctx.defaultError.includes('Expected') ? 'Revisa este campo.' : ctx.defaultError };
};
z.setErrorMap(spanishErrorMap);
