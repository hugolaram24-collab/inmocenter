/**
 * Factura en PDF a partir de la fila de la tabla «invoices».
 * Honorarios de la gestoría: con IVA. Tasa de la DGT, ITP y otros pagos a
 * administraciones: suplidos (pagados en nombre del cliente), sin IVA
 * (art. 78.Tres.3.º de la Ley del IVA).
 * ⚠ La gestoría debe confirmar con su asesor el tratamiento de cada concepto.
 */
import { COMPANY, pending } from './company';
import type { Invoice } from './backend';

const money = (n: number) => n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' } as unknown as Intl.NumberFormatOptions) + ' €';
const round2 = (n: number) => Math.round(n * 100) / 100;
const safe = (t: string) =>
  t.replace(/[‘’]/g, "'").replace(/[“”«»]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[^\x20-\x7E\xA0-\xFF€\n]/g, '');

export function invoiceBreakdown(inv: Invoice) {
  const rate = COMPANY.vatRate / 100;
  const fee = Number(inv.fee);
  const base = COMPANY.feesIncludeVat ? round2(fee / (1 + rate)) : fee;
  const vat = COMPANY.feesIncludeVat ? round2(fee - base) : round2(fee * rate);
  const supl = [
    { label: 'Tasa de la DGT', amount: Number(inv.tax_dgt) },
    { label: 'Impuesto de Transmisiones Patrimoniales (ITP)', amount: Number(inv.itp) },
    { label: inv.other_label || 'Otros pagos por cuenta del cliente', amount: Number(inv.other) }
  ].filter(x => x.amount > 0);
  const suplTotal = round2(supl.reduce((a, b) => a + b.amount, 0));
  return { base, vat, feeTotal: round2(base + vat), supl, suplTotal, total: round2(base + vat + suplTotal) };
}

export async function invoicePdf(inv: Invoice, plate: string): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb, degrees } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  doc.setTitle(`${COMPANY.invoiceTitle} ${inv.full_number}`);
  doc.setProducer('Inmocenter');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595.28, 841.89]);
  const W = 595.28, M = 50;
  const dark = rgb(0.07, 0.15, 0.27), grey = rgb(0.4, 0.45, 0.53), blue = rgb(0.14, 0.41, 0.93), line = rgb(0.86, 0.89, 0.93);
  let y = 790;
  const text = (t: string, x: number, yy: number, size = 10, f = font, color = dark) => page.drawText(safe(t), { x, y: yy, size, font: f, color });
  const right = (t: string, xr: number, yy: number, size = 10, f = font, color = dark) => text(t, xr - f.widthOfTextAtSize(safe(t), size), yy, size, f, color);

  text('Inmo', M, y, 20, bold); text('center', M + bold.widthOfTextAtSize('Inmo', 20), y, 20, bold, blue);
  right(COMPANY.invoiceTitle.toUpperCase(), W - M, y + 2, 15, bold);
  right(`Nº ${inv.full_number}`, W - M, y - 16, 10.5, bold);
  right(`Fecha: ${new Date(inv.issued_at).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' })}`, W - M, y - 30, 10);
  y -= 64;

  // Emisor y cliente
  const col2 = 310;
  text('EMISOR', M, y, 8.5, bold, grey); text('CLIENTE', col2, y, 8.5, bold, grey);
  y -= 15;
  const emisor = [pending(COMPANY.legalName, 'razón social'), `NIF: ${pending(COMPANY.cif, 'CIF')}`, pending(COMPANY.address, 'domicilio'), [COMPANY.email, COMPANY.phone].filter(Boolean).join(' · ')].filter(Boolean);
  const cliente = [inv.client_name || '[cliente]', `NIF: ${inv.client_nif || '[DNI/NIE]'}`, inv.client_address || ''].filter(Boolean);
  const wrapTo = (t: string, width: number, size: number) => {
    const out: string[] = []; let cur = '';
    for (const w of safe(t).split(' ')) { const tr = cur ? cur + ' ' + w : w; if (font.widthOfTextAtSize(tr, size) > width && cur) { out.push(cur); cur = w; } else cur = tr; }
    if (cur) out.push(cur); return out;
  };
  const eL = emisor.flatMap(t => wrapTo(t, 240, 10)), cL = cliente.flatMap(t => wrapTo(t, 235, 10));
  for (let i = 0; i < Math.max(eL.length, cL.length); i++) {
    if (eL[i]) text(eL[i], M, y, 10, i === 0 ? bold : font);
    if (cL[i]) text(cL[i], col2, y, 10, i === 0 ? bold : font);
    y -= 14;
  }
  y -= 10;
  text(`Concepto: cambio de titularidad del vehículo ${plate}`, M, y, 10, font, grey);
  y -= 26;

  // Tabla
  const b = invoiceBreakdown(inv);
  const row = (label: string, amount: string, f = font, size = 10) => { text(label, M + 8, y, size, f); right(amount, W - M - 8, y, size, f); y -= 18; };
  const hr = () => { page.drawLine({ start: { x: M, y: y + 10 }, end: { x: W - M, y: y + 10 }, thickness: 0.7, color: line }); y -= 6; };
  page.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 20, color: rgb(0.95, 0.96, 0.98) });
  text('CONCEPTO', M + 8, y, 8.5, bold, grey); right('IMPORTE', W - M - 8, y, 8.5, bold, grey); y -= 24;
  row('Honorarios de gestión de la transferencia', money(b.base));
  row(`IVA (${COMPANY.vatRate} %) sobre honorarios`, money(b.vat));
  hr();
  row('Total honorarios', money(b.feeTotal), bold);
  y -= 6;
  if (b.supl.length) {
    text('SUPLIDOS (pagados en nombre del cliente, no sujetos a IVA)', M + 8, y, 8.5, bold, grey); y -= 18;
    for (const s of b.supl) row(s.label, money(s.amount));
    hr();
    row('Total suplidos', money(b.suplTotal), bold);
  }
  y -= 8;
  page.drawRectangle({ x: M, y: y - 10, width: W - 2 * M, height: 30, color: rgb(0.93, 0.96, 1) });
  text('TOTAL', M + 8, y, 12, bold); right(money(b.total), W - M - 8, y, 13, bold, blue);
  y -= 40;
  text('Pagado con tarjeta a través de la web de Inmocenter.', M, y, 9.5, font, grey); y -= 13;
  text('Los suplidos se incluyen conforme al artículo 78.Tres.3.º de la Ley 37/1992 del IVA.', M, y, 9.5, font, grey);
  if (inv.series.startsWith('PRUEBA')) {
    page.drawText('PRUEBA - SIN VALIDEZ', { x: 120, y: 360, size: 46, font: bold, color: rgb(0.85, 0.2, 0.2), opacity: 0.18, rotate: degrees(30) });
  }
  return new Blob([(await doc.save()) as BlobPart], { type: 'application/pdf' });
}

export async function downloadInvoice(inv: Invoice, plate: string) {
  const blob = await invoicePdf(inv, plate);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${COMPANY.invoiceTitle.replace(/\s+/g, '_')}_${inv.full_number}.pdf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
