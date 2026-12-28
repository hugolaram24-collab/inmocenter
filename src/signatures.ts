/**
 * INMOCENTER — Documentos que firma el cliente:
 *   1. Información y consentimiento de protección de datos (RGPD).
 *   2. Mandato con representación a la gestoría para el trámite ante la DGT.
 *
 * El cliente firma con el dedo (o el ratón) y se genera un PDF con los dos
 * textos completos, su firma, la fecha y una huella (SHA-256) del texto.
 * El PDF se guarda en el expediente y la base de datos registra cuándo,
 * desde qué IP y con qué navegador se firmó.
 *
 * ⚠ Textos orientativos: la gestoría (o su asesor) debe revisarlos. Si se
 *   cambia una sola palabra, sube la VERSIÓN para saber qué texto firmó cada uno.
 */
import { COMPANY, pending } from './company';

export const SIGN_VERSION = '2026-12-28';

export type SignerRole = 'comprador' | 'vendedor' | 'representante';
export type Signer = { role: SignerRole; name: string; dni: string; representing?: string };
export type SignContext = {
  plate: string;
  brand: string;
  model: string;
  operation: string;
  buyerName: string;
  sellerName: string;
};

const gestoria = () => pending(COMPANY.legalName, 'razón social de la gestoría');
const gestoriaId = () =>
  [COMPANY.cif && `CIF/NIF ${COMPANY.cif}`, COMPANY.address && `domicilio en ${COMPANY.address}`].filter(Boolean).join(', ') ||
  '[pendiente: CIF y domicilio de la gestoría]';

export type SignDoc = { id: 'rgpd' | 'mandato'; title: string; paragraphs: string[] };

export function rgpdDoc(s: Signer): SignDoc {
  const mail = COMPANY.privacyEmail || COMPANY.email || '[pendiente: correo de la gestoría]';
  return {
    id: 'rgpd',
    title: 'Información y consentimiento sobre protección de datos',
    paragraphs: [
      `Responsable del tratamiento: ${gestoria()}, ${gestoriaId()}. Contacto: ${mail}.${COMPANY.dpo ? ` Delegado de protección de datos: ${COMPANY.dpo}.` : ''}`,
      'Finalidad: tramitar la transferencia u otro trámite de tráfico que solicito ante la Dirección General de Tráfico y la administración tributaria, gestionar mi expediente y mis pagos, y comunicarme con la gestoría.',
      'Base jurídica: la ejecución del servicio que solicito (art. 6.1.b del Reglamento (UE) 2016/679, RGPD) y el cumplimiento de obligaciones legales (art. 6.1.c RGPD).',
      'Destinatarios: la Dirección General de Tráfico, la administración tributaria de la comunidad autónoma, las plataformas profesionales de tramitación de los gestores administrativos y los proveedores que prestan servicio a la gestoría (alojamiento de datos en la Unión Europea, pagos y envío de correos), solo en lo necesario.',
      `Conservación: mientras dure el trámite y, después, durante ${COMPANY.documentRetention || '[pendiente: plazo de conservación]'} y los plazos que exija la ley.`,
      `Derechos: puedo ejercer los derechos de acceso, rectificación, supresión, oposición, limitación y portabilidad escribiendo a ${mail}, y reclamar ante la Agencia Española de Protección de Datos (www.aepd.es).`,
      'Datos de terceros: si facilito datos de otra persona (por ejemplo, del vendedor o del comprador), declaro que la he informado y que puedo facilitarlos para esta finalidad.',
      `Declaro que he leído esta información y consiento el tratamiento de mis datos personales y de los documentos que aporto para las finalidades indicadas. Firmado por ${s.name} (DNI/NIE ${s.dni}).`
    ]
  };
}

const roleText = (s: Signer, c: SignContext) =>
  s.role === 'comprador'
    ? 'en calidad de adquirente (comprador)'
    : s.role === 'vendedor'
      ? 'en calidad de transmitente (vendedor)'
      : `en representación de ${s.representing || '[persona o empresa representada]'}`;

export function mandatoDoc(s: Signer, c: SignContext): SignDoc {
  return {
    id: 'mandato',
    title: 'Mandato con representación',
    paragraphs: [
      `${s.name}, con DNI/NIE ${s.dni}, ${roleText(s, c)}, como MANDANTE,`,
      `confiere mandato con representación a ${gestoria()} (${gestoriaId()})${COMPANY.professional ? `, ${COMPANY.professional}` : ''}, como MANDATARIO, para que en su nombre realice ante la Dirección General de Tráfico y, en su caso, ante la administración tributaria competente, el siguiente trámite:`,
      `Trámite: cambio de titularidad (${c.operation || 'transferencia'}) del vehículo con matrícula ${c.plate || '[matrícula]'}, ${[c.brand, c.model].filter(Boolean).join(' ') || '[marca y modelo]'}. Transmitente: ${c.sellerName || '[vendedor]'}. Adquirente: ${c.buyerName || '[comprador]'}.`,
      'El mandato incluye presentar la solicitud y la documentación, liquidar y pagar las tasas e impuestos con los fondos que el mandante entregue para ello, recoger los documentos resultantes y subsanar los defectos del expediente.',
      'El mandante declara que los datos y documentos aportados son ciertos y que el mandato se otorga conforme al artículo 5 de la Ley 39/2015, de 1 de octubre, del Procedimiento Administrativo Común, y a los artículos 1709 y siguientes del Código Civil.',
      'El mandatario acepta el mandato y se compromete a cumplirlo con diligencia y a guardar secreto sobre los datos del mandante.'
    ]
  };
}

export const signerName = (s: Signer) => s.name.trim();

/* ------------------------------------------------------------------ */

const enc = new TextEncoder();
export async function sha256(data: string | Uint8Array) {
  const buf = await crypto.subtle.digest('SHA-256', (typeof data === 'string' ? enc.encode(data) : data) as BufferSource);
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export const docsText = (docs: SignDoc[]) => docs.map(d => `${d.title}\n${d.paragraphs.join('\n')}`).join('\n\n');

/** Helvetica estándar solo admite WinAnsi: se cambian los caracteres que no puede dibujar. */
const safe = (t: string) =>
  t.replace(/[‘’]/g, "'").replace(/[“”«»]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[^\x20-\x7E\xA0-\xFF€\n]/g, '');

export type SignedPdf = { blob: Blob; textSha: string; fileSha: string; signedAtLocal: string; docs: SignDoc[]; signer: Signer };

export async function buildSignedPdf(opts: {
  docs: SignDoc[];
  signer: Signer;
  signaturePng: Uint8Array;
  email: string;
  context: SignContext;
}): Promise<SignedPdf> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  doc.setTitle(`Documentos firmados - ${opts.context.plate}`);
  doc.setAuthor(opts.signer.name);
  doc.setProducer('Inmocenter');
  doc.setCreationDate(new Date());
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const sig = await doc.embedPng(opts.signaturePng);
  const textSha = await sha256(docsText(opts.docs));
  const now = new Date();
  const signedAtLocal = now.toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'medium', timeZone: 'Europe/Madrid' });

  const W = 595.28, H = 841.89, M = 56, maxW = W - 2 * M;
  const grey = rgb(0.38, 0.43, 0.52), dark = rgb(0.07, 0.15, 0.27), blue = rgb(0.14, 0.41, 0.93);

  const wrap = (text: string, f: typeof font, size: number) => {
    const lines: string[] = [];
    for (const para of safe(text).split('\n')) {
      let line = '';
      for (const word of para.split(' ')) {
        const tryLine = line ? line + ' ' + word : word;
        if (f.widthOfTextAtSize(tryLine, size) > maxW && line) { lines.push(line); line = word; }
        else line = tryLine;
      }
      lines.push(line);
    }
    return lines;
  };

  for (const d of opts.docs) {
    let page = doc.addPage([W, H]);
    let y = H - M;
    const header = () => {
      page.drawText('Inmo', { x: M, y, size: 18, font: bold, color: dark });
      page.drawText('center', { x: M + bold.widthOfTextAtSize('Inmo', 18), y, size: 18, font: bold, color: blue });
      page.drawText(safe(`Expediente del vehículo ${opts.context.plate} · Versión del texto ${SIGN_VERSION}`), { x: M, y: y - 16, size: 8.5, font, color: grey });
      y -= 48;
    };
    const ensure = (h: number) => {
      if (y - h < M + 20) { page = doc.addPage([W, H]); y = H - M; header(); }
    };
    header();
    for (const l of wrap(d.title, bold, 15)) { page.drawText(l, { x: M, y, size: 15, font: bold, color: dark }); y -= 20; }
    y -= 6;
    for (const p of d.paragraphs) {
      const lines = wrap(p, font, 10.5);
      ensure(lines.length * 14.5);
      for (const l of lines) { page.drawText(l, { x: M, y, size: 10.5, font, color: dark }); y -= 14.5; }
      y -= 7;
    }
    // Bloque de firma
    ensure(170);
    y -= 8;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: rgb(0.85, 0.87, 0.9) });
    y -= 18;
    page.drawText('Firma del mandante / interesado', { x: M, y, size: 10, font: bold, color: dark });
    y -= 8;
    const k = Math.min(200 / sig.width, 80 / sig.height);
    const sw = sig.width * k, sh = sig.height * k;
    page.drawImage(sig, { x: M, y: y - sh, width: sw, height: sh });
    y -= sh + 14;
    const info = [
      `${opts.signer.name} · DNI/NIE ${opts.signer.dni}`,
      `Firmado electrónicamente el ${signedAtLocal} (hora de Madrid), con la cuenta ${opts.email}.`,
      `Huella del texto firmado (SHA-256): ${textSha}`
    ];
    for (const l of info.flatMap(t => wrap(t, font, 8.5))) { page.drawText(l, { x: M, y, size: 8.5, font, color: grey }); y -= 12; }
  }

  const bytes = await doc.save();
  const fileSha = await sha256(bytes);
  return { blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }), textSha, fileSha, signedAtLocal, docs: opts.docs, signer: opts.signer };
}
