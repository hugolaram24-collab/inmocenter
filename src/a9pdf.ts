/**
 * INMOCENTER — Documentación en PDF para adjuntar en A9 Tráfico.
 *
 *  - Cada documento del cliente sale como un PDF propio:
 *      · si ya es PDF, se deja tal cual;
 *      · si es una foto (JPG/PNG), se gira según la cámara, se reduce y se
 *        coloca en una página A4.
 *  - Se crea una ficha en PDF con los datos del expediente.
 *  - Se crea un PDF con todo junto (ficha + documentos).
 *
 * pdf-lib se carga solo cuando se usa, para no hacer más pesada la web.
 */
import type * as api from './backend';
import type { SheetSection } from './a9';

type PdfLib = typeof import('pdf-lib');
let lib: Promise<PdfLib> | null = null;
const pdfLib = () => (lib ??= import('pdf-lib'));

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 36;
const MAX_PX = 2200; // tamaño máximo de la foto (lado largo), suficiente para leer un DNI

/** Foto → JPEG con la orientación correcta (EXIF) y tamaño razonable. */
async function normalizeImage(bytes: Uint8Array, mime: string): Promise<{ jpg: Uint8Array; w: number; h: number }> {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: mime }), { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_PX / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff'; // fondo blanco para PNG con transparencia
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob: Blob = await new Promise((res, rej) =>
    canvas.toBlob(b => (b ? res(b) : rej(new Error('No se pudo convertir la imagen'))), 'image/jpeg', 0.85));
  return { jpg: new Uint8Array(await blob.arrayBuffer()), w, h };
}

/** Coloca una imagen centrada en una página A4 (vertical u horizontal según la foto). */
async function imageToPdf(bytes: Uint8Array, mime: string, title: string): Promise<Uint8Array> {
  const { PDFDocument } = await pdfLib();
  const { jpg, w, h } = await normalizeImage(bytes, mime);
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setCreator('Inmocenter');
  const img = await doc.embedJpg(jpg);
  const [pw, ph] = w > h ? [A4[1], A4[0]] : A4;
  const page = doc.addPage([pw, ph]);
  const s = Math.min((pw - 2 * MARGIN) / w, (ph - 2 * MARGIN) / h);
  page.drawImage(img, { x: (pw - w * s) / 2, y: (ph - h * s) / 2, width: w * s, height: h * s });
  return doc.save();
}

/** Las fuentes estándar de PDF solo tienen caracteres «occidentales» (WinAnsi). */
const winAnsi = (s: string) =>
  s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x20-\x7E\u00A0-\u00FF€–—…•·]/g, '?');

/** Ficha con los datos del expediente, ordenada como una transferencia. */
async function sheetPdf(c: api.CaseFull, sections: SheetSection[], docsList: string[]): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await pdfLib();
  const doc = await PDFDocument.create();
  doc.setTitle(`Ficha ${c.reference}`);
  doc.setCreator('Inmocenter');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const dark = rgb(0.09, 0.16, 0.27);
  const grey = rgb(0.42, 0.48, 0.56);
  const line = rgb(0.86, 0.9, 0.95);

  let page = doc.addPage(A4);
  let y = A4[1] - 50;
  const newPageIfNeeded = (needed: number) => {
    if (y - needed < 50) { page = doc.addPage(A4); y = A4[1] - 50; }
  };
  const text = (t: string, x: number, size: number, f = font, color = dark) =>
    page.drawText(winAnsi(t), { x, y, size, font: f, color });

  text('INMOCENTER · Ficha del expediente', 50, 18, bold);
  y -= 22;
  text(`${c.reference}  ·  ${c.operation}  ·  ${new Date().toLocaleDateString('es-ES')}`, 50, 10, font, grey);
  y -= 30;

  for (const s of sections) {
    newPageIfNeeded(40);
    text(s.title.toUpperCase(), 50, 11, bold);
    y -= 6;
    page.drawLine({ start: { x: 50, y }, end: { x: A4[0] - 50, y }, thickness: 1, color: line });
    y -= 16;
    for (const r of s.rows) {
      newPageIfNeeded(18);
      text(r.label, 60, 10, font, grey);
      // Valor ajustado al ancho disponible
      let v = winAnsi(r.value || '—');
      while (bold.widthOfTextAtSize(v, 10) > 300 && v.length > 4) v = v.slice(0, -2);
      if (v !== winAnsi(r.value || '—')) v = v.slice(0, -1) + '…';
      text(v, 245, 10, bold);
      y -= 16;
    }
    y -= 12;
  }

  newPageIfNeeded(30 + docsList.length * 16);
  text('DOCUMENTOS INCLUIDOS', 50, 11, bold);
  y -= 6;
  page.drawLine({ start: { x: 50, y }, end: { x: A4[0] - 50, y }, thickness: 1, color: line });
  y -= 16;
  for (const d of docsList.length ? docsList : ['Ninguno']) {
    newPageIfNeeded(18);
    text('• ' + d, 60, 10);
    y -= 16;
  }

  const pages = doc.getPages();
  pages.forEach((p, i) =>
    p.drawText(winAnsi(`Generado por Inmocenter · ${c.reference} · página ${i + 1} de ${pages.length}`),
      { x: 50, y: 28, size: 8, font, color: grey }));
  return doc.save();
}

/** Une varios PDF en uno. Si alguno está protegido y no se puede leer, se avisa. */
async function mergePdfs(parts: { name: string; data: Uint8Array }[], title: string) {
  const { PDFDocument } = await pdfLib();
  const out = await PDFDocument.create();
  out.setTitle(title);
  out.setCreator('Inmocenter');
  const failed: string[] = [];
  for (const p of parts) {
    try {
      const src = await PDFDocument.load(p.data, { ignoreEncryption: false });
      const pages = await out.copyPages(src, src.getPageIndices());
      pages.forEach(pg => out.addPage(pg));
    } catch {
      failed.push(p.name);
    }
  }
  return { data: await out.save(), failed };
}

export type PdfDocResult = {
  sheet: { name: string; data: Uint8Array };
  docs: { name: string; data: Uint8Array }[];
  combined: { name: string; data: Uint8Array };
  skipped: string[]; // rechazados o pendientes de sustituir
  notMerged: string[]; // PDF protegidos que no se pudieron unir (van sueltos)
};

const safeName = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_');

/**
 * Prepara toda la documentación del expediente en PDF.
 * @param download  función que descarga un archivo del almacenamiento privado
 */
export async function buildPdfDocumentation(
  c: api.CaseFull,
  sections: SheetSection[],
  docs: api.CaseDocument[],
  reqs: api.CaseRequirement[],
  download: (d: api.CaseDocument) => Promise<Uint8Array>
): Promise<PdfDocResult> {
  const latest = new Map<string, api.CaseDocument>();
  [...docs].sort((a, b) => b.created_at.localeCompare(a.created_at))
    .forEach(d => { if (!latest.has(d.requirement_code)) latest.set(d.requirement_code, d); });

  const out: { name: string; data: Uint8Array }[] = [];
  const labels: string[] = [];
  const skipped: string[] = [];
  let i = 1;
  for (const r of reqs) {
    const d = latest.get(r.requirement_code);
    if (!d) continue;
    if (d.status === 'rejected' || d.status === 'replacement_required') { skipped.push(r.requirement_name); continue; }
    const bytes = await download(d);
    const ext = (d.original_name.split('.').pop() || '').toLowerCase();
    const name = `${String(i++).padStart(2, '0')}_${safeName(r.requirement_name)}.pdf`;
    const data = ext === 'pdf'
      ? bytes
      : await imageToPdf(bytes, ext === 'png' ? 'image/png' : 'image/jpeg', r.requirement_name);
    out.push({ name, data });
    labels.push(r.requirement_name);
  }

  const sheet = { name: '00_Ficha_datos.pdf', data: await sheetPdf(c, sections, labels) };
  const merged = await mergePdfs([sheet, ...out], `Expediente ${c.reference}`);
  return {
    sheet,
    docs: out,
    combined: { name: `${safeName(c.reference)}_${safeName(c.vehicle_plate)}_completo.pdf`, data: merged.data },
    skipped,
    notMerged: merged.failed
  };
}
