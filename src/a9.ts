/**
 * INMOCENTER — Conexión con A9 Tráfico (GESCO)
 *
 * Este archivo concentra TODO lo relacionado con A9, para que cuando GESCO
 * responda solo haya que tocar aquí (y la función de servidor a9-send).
 *
 *  - Modo 'manual' (actual): el gestor copia los datos ordenados y descarga
 *    un paquete .zip con los documentos y un CSV.
 *  - Modo 'file': si A9 permite importar un archivo, se ajusta A9_FILE_COLUMNS
 *    al formato que indique GESCO y el CSV sale listo para importar.
 *  - Modo 'api': si GESCO da una API, el envío se hace desde el servidor
 *    (supabase/functions/a9-send) para no exponer credenciales en la web.
 */
import * as api from './backend';

// ─── CONFIGURACIÓN ──────────────────────────────────────────────────
export type A9Mode = 'manual' | 'file' | 'api';

/** Cambiar a 'file' o 'api' cuando GESCO confirme qué permite A9. */
export const A9_MODE: A9Mode = 'manual';

/**
 * Columnas del archivo de exportación. Cuando GESCO envíe su plantilla de
 * importación, cambia "header" por el nombre exacto de cada columna y el
 * orden de esta lista. "key" es el campo de Inmocenter.
 */
export const A9_FILE_COLUMNS: { header: string; key: string }[] = [
  { header: 'MATRICULA', key: 'matricula' },
  { header: 'MARCA', key: 'marca' },
  { header: 'MODELO', key: 'modelo' },
  { header: 'TIPO_VEHICULO', key: 'tipo' },
  { header: 'FECHA_OPERACION', key: 'fecha' },
  { header: 'PRECIO', key: 'precio' },
  { header: 'PROVINCIA', key: 'provincia' },
  { header: 'TRANSMITENTE_TIPO', key: 'vendedorTipo' },
  { header: 'TRANSMITENTE_NIF', key: 'vendedorDni' },
  { header: 'TRANSMITENTE_NOMBRE', key: 'vendedorNombre' },
  { header: 'TRANSMITENTE_APELLIDOS', key: 'vendedorApellidos' },
  { header: 'TRANSMITENTE_DOMICILIO', key: 'vendedorDireccion' },
  { header: 'TRANSMITENTE_CP', key: 'vendedorCp' },
  { header: 'TRANSMITENTE_MUNICIPIO', key: 'vendedorMunicipio' },
  { header: 'TRANSMITENTE_PROVINCIA', key: 'vendedorProvincia' },
  { header: 'TRANSMITENTE_TELEFONO', key: 'vendedorTelefono' },
  { header: 'TRANSMITENTE_EMAIL', key: 'vendedorEmail' },
  { header: 'ADQUIRENTE_TIPO', key: 'compradorTipo' },
  { header: 'ADQUIRENTE_NIF', key: 'compradorDni' },
  { header: 'ADQUIRENTE_NOMBRE', key: 'compradorNombre' },
  { header: 'ADQUIRENTE_APELLIDOS', key: 'compradorApellidos' },
  { header: 'ADQUIRENTE_DOMICILIO', key: 'compradorDireccion' },
  { header: 'ADQUIRENTE_CP', key: 'compradorCp' },
  { header: 'ADQUIRENTE_MUNICIPIO', key: 'compradorMunicipio' },
  { header: 'ADQUIRENTE_PROVINCIA', key: 'compradorProvincia' },
  { header: 'ADQUIRENTE_TELEFONO', key: 'compradorTelefono' },
  { header: 'ADQUIRENTE_EMAIL', key: 'compradorEmail' }
];

// ─── FICHA ORDENADA PARA A9 ─────────────────────────────────────────
export type SheetRow = { key: string; label: string; value: string };
export type SheetSection = { title: string; rows: SheetRow[] };

const PARTY_FIELDS: [string, string][] = [
  ['Tipo', 'Tipo de persona'], ['Dni', 'NIF / DNI / NIE'], ['Nombre', 'Nombre'],
  ['Apellidos', 'Apellidos'], ['Direccion', 'Domicilio'], ['Cp', 'Código postal'],
  ['Municipio', 'Municipio'], ['Provincia', 'Provincia'], ['Telefono', 'Teléfono'],
  ['Email', 'Correo electrónico']
];

/** Datos del expediente en el orden habitual de una transferencia:
 *  vehículo → transmitente (vendedor) → adquirente (comprador). */
export function buildSheet(c: api.CaseFull): SheetSection[] {
  const f = c.form_data ?? {};
  const val = (k: string) => {
    const v = f[k];
    return v === undefined || v === null ? '' : String(v).trim();
  };
  const party = (p: 'vendedor' | 'comprador') =>
    PARTY_FIELDS.map(([k, label]) => ({ key: p + k, label, value: val(p + k) }));
  return [
    {
      title: 'Vehículo',
      rows: [
        { key: 'matricula', label: 'Matrícula', value: val('matricula') || c.vehicle_plate },
        { key: 'marca', label: 'Marca', value: val('marca') || c.vehicle_brand },
        { key: 'modelo', label: 'Modelo', value: val('modelo') || c.vehicle_model },
        { key: 'tipo', label: 'Tipo de vehículo', value: val('tipo') },
        { key: 'fecha', label: 'Fecha de la operación', value: val('fecha') },
        { key: 'precio', label: 'Precio (€)', value: val('precio') },
        { key: 'provincia', label: 'Provincia', value: val('provincia') }
      ]
    },
    { title: 'Transmitente (vendedor)', rows: party('vendedor') },
    { title: 'Adquirente (comprador)', rows: party('comprador') }
  ];
}

export function sheetAsText(c: api.CaseFull, sections: SheetSection[]): string {
  const lines = [`Expediente Inmocenter ${c.reference} · ${c.operation}`, ''];
  for (const s of sections) {
    lines.push(s.title.toUpperCase());
    for (const r of s.rows) if (r.value) lines.push(`${r.label}: ${r.value}`);
    lines.push('');
  }
  return lines.join('\n');
}

// ─── CSV (Excel en español usa ";") ─────────────────────────────────
export function buildCsv(c: api.CaseFull): string {
  const f = { ...c.form_data, matricula: c.form_data?.matricula ?? c.vehicle_plate };
  const esc = (v: unknown) => {
    const s = v === undefined || v === null ? '' : String(v);
    return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const header = ['REFERENCIA_INMOCENTER', ...A9_FILE_COLUMNS.map(c => c.header)].join(';');
  const row = [c.reference, ...A9_FILE_COLUMNS.map(col => (f as Record<string, unknown>)[col.key])].map(esc).join(';');
  return '﻿' + header + '\r\n' + row + '\r\n';
}

// ─── ZIP sin librerías externas (formato "store", sin compresión) ───
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function makeZip(files: { name: string; data: Uint8Array }[]): Blob {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

  for (const file of files) {
    const name = enc.encode(file.name);
    const crc = crc32(file.data);
    const size = file.data.length;

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // nombres en UTF-8
    local.setUint16(8, 0, true);
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, size, true);
    local.setUint32(22, size, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    parts.push(new Uint8Array(local.buffer), name, file.data);

    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, 0, true);
    cen.setUint16(12, dosTime, true);
    cen.setUint16(14, dosDate, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, size, true);
    cen.setUint32(24, size, true);
    cen.setUint16(28, name.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), name);

    offset += 30 + name.length + size;
  }

  const centralSize = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  return new Blob([...parts, ...central, new Uint8Array(end.buffer)] as BlobPart[], { type: 'application/zip' });
}

const safeName = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_');

// ─── PAQUETE PARA A9 (todo en PDF) ──────────────────────────────────
async function downloadDoc(d: api.CaseDocument): Promise<Uint8Array> {
  const signed = await api.signedUrl(d.storage_path);
  const res = await fetch(import.meta.env.VITE_SUPABASE_URL + '/storage/v1' + signed.signedURL);
  if (!res.ok) throw new Error('No se pudo descargar ' + d.original_name);
  return new Uint8Array(await res.arrayBuffer());
}

export type PackageResult = { blob: Blob; filename: string; skipped: string[]; notMerged: string[] };

/** ZIP con: ficha en PDF, un PDF por documento, un PDF con todo junto y el CSV de datos. */
export async function buildPackage(
  c: api.CaseFull,
  docs: api.CaseDocument[],
  reqs: api.CaseRequirement[]
): Promise<PackageResult> {
  const { buildPdfDocumentation } = await import('./a9pdf');
  const r = await buildPdfDocumentation(c, buildSheet(c), docs, reqs, downloadDoc);
  const enc = new TextEncoder();
  const files = [
    { name: r.combined.name, data: r.combined.data },
    { name: 'documentos/' + r.sheet.name, data: r.sheet.data },
    ...r.docs.map(d => ({ name: 'documentos/' + d.name, data: d.data })),
    { name: 'datos_para_A9.csv', data: enc.encode(buildCsv(c)) }
  ];
  return {
    blob: makeZip(files),
    filename: `${c.reference}_${safeName(c.vehicle_plate)}_A9.zip`,
    skipped: r.skipped,
    notMerged: r.notMerged
  };
}

/** Un único PDF con la ficha y todos los documentos, listo para adjuntar en A9. */
export async function buildCombinedPdf(
  c: api.CaseFull,
  docs: api.CaseDocument[],
  reqs: api.CaseRequirement[]
): Promise<PackageResult> {
  const { buildPdfDocumentation } = await import('./a9pdf');
  const r = await buildPdfDocumentation(c, buildSheet(c), docs, reqs, downloadDoc);
  return {
    blob: new Blob([r.combined.data as BlobPart], { type: 'application/pdf' }),
    filename: r.combined.name,
    skipped: r.skipped,
    notMerged: r.notMerged
  };
}

export function downloadBlob(blob: Blob, filename: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ─── ENVÍO AUTOMÁTICO (solo cuando A9_MODE = 'api') ─────────────────
/** Llama a la función de servidor a9-send. Las credenciales de A9 viven en el
 *  servidor (secretos de Supabase), nunca en el navegador. */
export async function sendToA9(caseId: string): Promise<{ external_ref?: string; message?: string }> {
  return api.callFunction('a9-send', { case_id: caseId });
}
