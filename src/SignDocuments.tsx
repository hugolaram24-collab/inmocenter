/**
 * Panel de firma: el cliente lee la protección de datos y el mandato,
 * indica quién firma, firma con el dedo y se genera el PDF firmado.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, PenLine, CheckCircle2, FileText } from 'lucide-react';
import { isValidDniNie } from './validation';
import { rgpdDoc, mandatoDoc, buildSignedPdf, type Signer, type SignerRole, type SignContext, type SignedPdf, type SignDoc } from './signatures';

/* ---------------- Lienzo de firma ---------------- */
export function SignaturePad({ onChange }: { onChange: (empty: boolean) => void }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const strokes = useRef(0);

  useEffect(() => {
    const c = canvas.current!;
    const resize = () => {
      const r = c.getBoundingClientRect();
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      const prev = strokes.current ? c.toDataURL() : null;
      c.width = Math.round(r.width * dpr);
      c.height = Math.round(r.height * dpr);
      const ctx = c.getContext('2d')!;
      ctx.scale(dpr, dpr);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#0f2a5c';
      if (prev) { const img = new Image(); img.onload = () => ctx.drawImage(img, 0, 0, r.width, r.height); img.src = prev; }
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  const pos = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    canvas.current!.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = pos(e);
    const ctx = canvas.current!.getContext('2d')!;
    ctx.beginPath();
    ctx.arc(last.current.x, last.current.y, 1.1, 0, Math.PI * 2);
    ctx.fillStyle = '#0f2a5c';
    ctx.fill();
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current || !last.current) return;
    const p = pos(e);
    const ctx = canvas.current!.getContext('2d')!;
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    strokes.current++;
    onChange(false);
  };
  const clear = () => {
    const c = canvas.current!;
    c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
    strokes.current = 0;
    onChange(true);
  };

  return (
    <div className="sig-pad">
      <canvas
        ref={canvas}
        aria-label="Zona para firmar con el dedo o el ratón"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={up}
      />
      <span className="sig-line">Firma aquí</span>
      <button type="button" className="sig-clear" onClick={clear}><Eraser size={15} /> Borrar</button>
    </div>
  );
}

/** Recorta la firma a su contenido y la devuelve como PNG. */
export async function signaturePng(c: HTMLCanvasElement): Promise<Uint8Array> {
  const ctx = c.getContext('2d')!;
  const { width, height } = c;
  const data = ctx.getImageData(0, 0, width, height).data;
  let minX = width, minY = height, maxX = 0, maxY = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (data[(y * width + x) * 4 + 3] > 10) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  }
  if (maxX < minX) throw new Error('Firma vacía');
  const pad = 12;
  minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad); maxY = Math.min(height - 1, maxY + pad);
  const out = document.createElement('canvas');
  out.width = maxX - minX + 1; out.height = maxY - minY + 1;
  out.getContext('2d')!.drawImage(c, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
  const blob: Blob = await new Promise((res, rej) => out.toBlob(b => (b ? res(b) : rej(new Error('No se pudo leer la firma'))), 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

/* ---------------- Panel completo ---------------- */
type Party = { name: string; dni: string };

export function SignDocuments(props: {
  context: SignContext;
  buyer: Party;
  seller: Party;
  email: string;
  signed: SignedPdf | null;
  onSigned: (s: SignedPdf | null) => void;
  compact?: boolean;
}) {
  const [role, setRole] = useState<SignerRole>('comprador');
  const [name, setName] = useState('');
  const [dni, setDni] = useState('');
  const [representing, setRepresenting] = useState('');
  const [readRgpd, setReadRgpd] = useState(false);
  const [acceptMandato, setAcceptMandato] = useState(false);
  const [empty, setEmpty] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<SignDoc['id'] | null>(null);
  const padWrap = useRef<HTMLDivElement | null>(null);

  // Rellenar con el comprador o el vendedor según quién firma
  useEffect(() => {
    if (role === 'comprador') { setName(props.buyer.name); setDni(props.buyer.dni); }
    else if (role === 'vendedor') { setName(props.seller.name); setDni(props.seller.dni); }
    else { setName(''); setDni(''); }
  }, [role, props.buyer.name, props.buyer.dni, props.seller.name, props.seller.dni]);

  const signer: Signer = { role, name: name.trim(), dni: dni.trim().toUpperCase(), representing: representing.trim() };
  const docs = useMemo(() => [rgpdDoc(signer), mandatoDoc(signer, props.context)], [role, name, dni, representing, props.context]);
  const pdfUrl = useMemo(() => (props.signed ? URL.createObjectURL(props.signed.blob) : ''), [props.signed]);
  useEffect(() => () => { if (pdfUrl) URL.revokeObjectURL(pdfUrl); }, [pdfUrl]);

  if (props.signed) {
    return (
      <div className="sign-box signed">
        <CheckCircle2 size={22} />
        <div>
          <b>Documentos firmados</b>
          <small>
            {props.signed.signer.name} · {props.signed.signedAtLocal}. Se guardarán en tu expediente al enviar.
          </small>
        </div>
        <a className="portal-link" href={pdfUrl} target="_blank" rel="noreferrer">Ver PDF</a>
        <button type="button" className="portal-link" onClick={() => props.onSigned(null)}>Volver a firmar</button>
      </div>
    );
  }

  async function sign() {
    setError('');
    if (!signer.name) return setError('Escribe el nombre y apellidos de quien firma.');
    if (!isValidDniNie(signer.dni)) return setError('El DNI o NIE de quien firma no es correcto.');
    if (role === 'representante' && !signer.representing) return setError('Indica a quién representas (persona o empresa).');
    if (!readRgpd) return setError('Marca que has leído la información de protección de datos.');
    if (!acceptMandato) return setError('Marca que otorgas el mandato a la gestoría.');
    if (empty) return setError('Firma en el recuadro con el dedo o el ratón.');
    setBusy(true);
    try {
      const canvas = padWrap.current!.querySelector('canvas')!;
      const png = await signaturePng(canvas);
      const pdf = await buildSignedPdf({ docs, signer, signaturePng: png, email: props.email, context: props.context });
      props.onSigned(pdf);
    } catch (e) {
      setError(e instanceof Error && e.message === 'Firma vacía' ? 'Firma en el recuadro con el dedo o el ratón.' : 'No se ha podido generar el documento firmado. Inténtalo otra vez.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sign-box">
      <h3><PenLine size={19} /> Firma de documentos</h3>
      <p className="field-hint">
        Para que la gestoría pueda tramitar por ti necesita tu firma en estos dos documentos. Léelos y firma con el dedo
        (o con el ratón en el ordenador).
      </p>

      {docs.map(d => (
        <div className="sign-doc" key={d.id}>
          <button type="button" className="sign-doc-head" onClick={() => setOpen(open === d.id ? null : d.id)} aria-expanded={open === d.id}>
            <FileText size={17} /> {d.title} <span>{open === d.id ? 'Ocultar' : 'Leer'}</span>
          </button>
          {open === d.id && <div className="sign-doc-text">{d.paragraphs.map((p, i) => <p key={i}>{p}</p>)}</div>}
        </div>
      ))}

      <div className="field-grid sign-fields">
        <label className="field">
          <span>Firmo como</span>
          <select value={role} onChange={e => setRole(e.target.value as SignerRole)}>
            <option value="comprador">Comprador</option>
            <option value="vendedor">Vendedor</option>
            <option value="representante">Representante (de una empresa o de otra persona)</option>
          </select>
        </label>
        <label className="field">
          <span>Nombre y apellidos de quien firma</span>
          <input value={name} onChange={e => setName(e.target.value)} autoComplete="name" />
        </label>
        <label className="field">
          <span>DNI / NIE de quien firma</span>
          <input value={dni} onChange={e => setDni(e.target.value)} style={{ textTransform: 'uppercase' }} />
        </label>
        {role === 'representante' && (
          <label className="field">
            <span>Persona o empresa a la que representas (nombre y DNI/CIF)</span>
            <input value={representing} onChange={e => setRepresenting(e.target.value)} />
          </label>
        )}
      </div>

      <label className="check">
        <input type="checkbox" checked={readRgpd} onChange={e => setReadRgpd(e.target.checked)} /> He leído la información de
        protección de datos y consiento el tratamiento de mis datos para este trámite.
      </label>
      <label className="check">
        <input type="checkbox" checked={acceptMandato} onChange={e => setAcceptMandato(e.target.checked)} /> Otorgo el mandato a
        la gestoría para que realice el cambio de titularidad en mi nombre.
      </label>

      <div ref={padWrap}>
        <SignaturePad onChange={(e) => { setEmpty(e); if (!e) setError(''); }} />
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="btn" disabled={busy} onClick={sign}>
        <PenLine size={17} /> {busy ? 'Generando documento…' : 'Firmar documentos'}
      </button>
    </div>
  );
}
