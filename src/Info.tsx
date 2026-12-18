/**
 * Páginas informativas: servicios, tutorial «Cómo funciona», privacidad,
 * cookies y aviso legal. Los datos de la gestoría salen de company.ts.
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CarFront, FileText, FileX2, Search, BadgeCheck, MapPinned, Mail, Phone, MessageCircle } from 'lucide-react';
import * as api from './backend';
import { COMPANY, pending, contactEmail } from './company';

const P = ({ v, label }: { v: string; label: string }) =>
  v ? <>{v}</> : <mark className="pending">{pending(v, label)}</mark>;

/* ============================================================
   CONTACTO (se muestra solo lo que esté configurado)
   ============================================================ */
export function ContactButtons() {
  const wa = COMPANY.whatsapp.replace(/\D/g, '');
  if (!COMPANY.email && !COMPANY.phone && !wa) return null;
  return (
    <div className="contact-buttons">
      {wa && (
        <a className="btn" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer">
          <MessageCircle size={17} /> WhatsApp
        </a>
      )}
      {COMPANY.phone && (
        <a className="btn ghost" href={`tel:${COMPANY.phone.replace(/\s/g, '')}`}>
          <Phone size={17} /> {COMPANY.phone}
        </a>
      )}
      {COMPANY.email && (
        <a className="btn ghost" href={`mailto:${COMPANY.email}`}>
          <Mail size={17} /> {COMPANY.email}
        </a>
      )}
    </div>
  );
}

/* ============================================================
   SERVICIOS — edita esta lista con los que ofrezca la gestoría
   ============================================================ */
type Service = { icon: typeof CarFront; title: string; text: string; includes: string[]; online: boolean };

export const SERVICES: Service[] = [
  {
    icon: CarFront,
    title: 'Transferencia de vehículos',
    text: 'Cambio de titularidad de coches y motos de segunda mano, de principio a fin y sin desplazarte.',
    includes: ['Revisión de la documentación', 'Cálculo y pago del ITP', 'Tasa de la DGT', 'Nuevo permiso de circulación'],
    online: true
  },
  {
    icon: FileText,
    title: 'Notificación de venta',
    text: 'Comunica a Tráfico que has vendido tu vehículo para dejar de ser responsable de él.',
    includes: ['Gestión ante la DGT', 'Justificante para el vendedor'],
    online: false
  },
  {
    icon: BadgeCheck,
    title: 'Duplicados',
    text: 'Duplicado del permiso de circulación o de la ficha técnica por pérdida, robo o deterioro.',
    includes: ['Solicitud ante la DGT', 'Envío del documento'],
    online: false
  },
  {
    icon: Search,
    title: 'Informe del vehículo',
    text: 'Antes de comprar: titularidad, cargas, embargos, ITV y kilometraje registrados.',
    includes: ['Informe oficial de la DGT', 'Revisión de cargas'],
    online: false
  },
  {
    icon: FileX2,
    title: 'Bajas de vehículos',
    text: 'Baja temporal o definitiva del vehículo.',
    includes: ['Gestión ante la DGT', 'Asesoramiento sobre el tipo de baja'],
    online: false
  },
  {
    icon: MapPinned,
    title: 'Otros trámites de tráfico',
    text: 'Cambio de domicilio, matriculaciones y otros trámites. Pregúntanos por tu caso.',
    includes: ['Asesoramiento personalizado'],
    online: false
  }
];

export function ServicesPage() {
  const [pricing, setPricing] = useState<api.Pricing | null>(null);
  useEffect(() => { if (api.configured) api.getPricing().then(setPricing).catch(() => undefined); }, []);
  const from = pricing && pricing.fee_transfer > 0 ? pricing.fee_transfer + pricing.tax_dgt : null;
  return (
    <main className="shell legal info-page">
      <span className="kicker">SERVICIOS</span>
      <h1>Trámites de tráfico, sin colas</h1>
      <p>La transferencia de vehículos la puedes hacer entera desde aquí. Para el resto de trámites, contacta con nosotros y te decimos qué necesitas.</p>
      <div className="services info-services">
        {SERVICES.map(s => (
          <article className="service" key={s.title}>
            <div className="service-icon"><s.icon /></div>
            <div className="service-status">{s.online ? '100 % ONLINE' : 'CONSÚLTANOS'}</div>
            <h3>{s.title}</h3>
            <p>{s.text}</p>
            <ul className="service-includes">{s.includes.map(i => <li key={i}>{i}</li>)}</ul>
            {s.online ? (
              <>
                {from !== null && <p className="service-price">Desde {api.euros(from)} + ITP</p>}
                <Link to="/transferencia" className="service-link">Empezar ahora <ArrowRight size={16} /></Link>
              </>
            ) : (
              <span className="disabled-link">Contacta con nosotros</span>
            )}
          </article>
        ))}
      </div>
      {(COMPANY.email || COMPANY.phone || COMPANY.whatsapp) && (
        <>
          <h2>¿Hablamos?</h2>
          {COMPANY.hours && <p>Horario: {COMPANY.hours}</p>}
          <ContactButtons />
        </>
      )}
    </main>
  );
}

/* ============================================================
   TUTORIAL «CÓMO FUNCIONA» (con capturas en public/tutorial)
   ============================================================ */
const TUTORIAL = [
  { img: 'paso-1.jpg', title: 'Cuéntanos tu caso', text: 'Elige el tipo de operación y la comunidad donde vive el comprador. Así sabemos qué documentos vas a necesitar.' },
  { img: 'paso-2.jpg', title: 'Datos del vehículo', text: 'Elige la marca y el modelo de la lista y, si quieres, la versión exacta que pone en la ficha técnica: así calculamos el valor del coche y el impuesto.' },
  { img: 'paso-3.jpg', title: 'Comprador y vendedor', text: 'Empieza a escribir la calle y elígela de la lista: rellenamos el código postal, la provincia y el municipio por ti. Comprobamos que el DNI sea correcto.' },
  { img: 'paso-4.jpg', title: 'Valoración y presupuesto', text: 'Te enseñamos el valor fiscal del coche según Hacienda, el impuesto (ITP) estimado en tu comunidad y el total. Ahora no pagas nada.' },
  { img: 'paso-5.jpg', title: 'Haz fotos de los documentos', text: 'Desde el móvil, pulsa «Hacer foto» en cada documento: DNI de comprador y vendedor, ficha técnica y permiso de circulación.' },
  { img: 'paso-6.jpg', title: 'Revisa y envía', text: 'Comprueba los datos y envía. Si no tienes cuenta, la creas en un momento sin perder nada de lo que has rellenado.' },
  { img: 'paso-7.jpg', title: 'Sigue tu trámite', text: 'En «Mis transferencias» ves el estado, los documentos revisados y los mensajes de la gestoría. Si falta algo, te lo pedimos ahí.' },
  { img: 'paso-8.jpg', title: 'Paga online y listo', text: 'Cuando la documentación está bien, te enviamos el importe final. Pagas con tarjeta desde tu expediente y nosotros tramitamos el cambio de titular.' }
];

export function TutorialPage() {
  const [i, setI] = useState(0);
  const touch = useRef<number | null>(null);
  const step = TUTORIAL[i];
  const go = (n: number) => setI(Math.max(0, Math.min(TUTORIAL.length - 1, n)));
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') go(i + 1); if (e.key === 'ArrowLeft') go(i - 1); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [i]);
  return (
    <main className="shell legal info-page">
      <span className="kicker">CÓMO FUNCIONA</span>
      <h1>Tu transferencia en 8 pasos</h1>
      <p>Así es el proceso desde el móvil. Puedes pasar las fotos con las flechas o deslizando el dedo.</p>
      <div className="tutorial"
        onTouchStart={e => { touch.current = e.touches[0].clientX; }}
        onTouchEnd={e => {
          if (touch.current === null) return;
          const dx = e.changedTouches[0].clientX - touch.current;
          if (Math.abs(dx) > 50) go(i + (dx < 0 ? 1 : -1));
          touch.current = null;
        }}>
        <div className="tutorial-phone">
          <img src={import.meta.env.BASE_URL + 'tutorial/' + step.img} alt={'Paso ' + (i + 1) + ': ' + step.title} />
        </div>
        <div className="tutorial-text">
          <div className="number">{String(i + 1).padStart(2, '0')}</div>
          <h2>{step.title}</h2>
          <p>{step.text}</p>
          <div className="tutorial-nav">
            <button className="btn ghost" disabled={i === 0} onClick={() => go(i - 1)}><ArrowLeft size={17} /> Anterior</button>
            {i < TUTORIAL.length - 1
              ? <button className="btn" onClick={() => go(i + 1)}>Siguiente <ArrowRight size={17} /></button>
              : <Link className="btn" to="/transferencia">Empezar mi transferencia <ArrowRight size={17} /></Link>}
          </div>
          <div className="tutorial-dots" role="tablist">
            {TUTORIAL.map((t, n) => (
              <button key={t.img} role="tab" aria-selected={n === i} aria-label={'Paso ' + (n + 1)} className={n === i ? 'on' : ''} onClick={() => go(n)} />
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}

/* ============================================================
   TEXTOS LEGALES — orientativos: deben revisarlos la gestoría o su asesor
   ============================================================ */
function LegalNote() {
  return (
    <p className="notice">
      Texto orientativo preparado para la web. Antes de publicarla, la gestoría debe completar los datos marcados
      como pendientes y conviene que lo revise su asesor en protección de datos.
    </p>
  );
}

export function PrivacyPage() {
  const mail = contactEmail();
  return (
    <main className="shell legal legal-text">
      <h1>Política de privacidad</h1>
      <LegalNote />
      <h2>1. ¿Quién trata tus datos?</h2>
      <p>
        Responsable: <P v={COMPANY.legalName} label="razón social" /> · CIF/NIF: <P v={COMPANY.cif} label="CIF" /> ·
        Domicilio: <P v={COMPANY.address} label="domicilio" /> · Correo: <P v={mail} label="correo de contacto" />
        {COMPANY.dpo && <> · Delegado de protección de datos: {COMPANY.dpo}</>}.
      </p>
      <h2>2. ¿Qué datos tratamos?</h2>
      <p>
        Los que nos das al crear tu cuenta (nombre, correo y teléfono) y al solicitar un trámite: datos del vehículo,
        datos identificativos y de contacto del comprador y del vendedor, y los documentos que subes (DNI/NIE, ficha
        técnica, permiso de circulación y otros). También los datos del pago (importe y fecha); los datos de tu tarjeta
        los trata directamente el proveedor de pagos y nosotros no los vemos.
      </p>
      <p>
        Si nos facilitas datos de otra persona (por ejemplo, del vendedor), debes haberle informado y contar con su
        permiso para hacerlo.
      </p>
      <h2>3. ¿Para qué los usamos y con qué base legal?</h2>
      <ul>
        <li><b>Tramitar tu transferencia o el trámite que solicites</b> ante la DGT y las administraciones tributarias: es necesario para prestarte el servicio que pides (art. 6.1.b RGPD).</li>
        <li><b>Gestionar tu cuenta</b>, tus expedientes y los mensajes con la gestoría: misma base.</li>
        <li><b>Cobrar el servicio</b> y cumplir obligaciones contables y fiscales (art. 6.1.c RGPD).</li>
        <li><b>Comunicarte los cambios en tu expediente</b>, por correo o en tu área privada: forma parte del servicio.</li>
      </ul>
      <p>No usamos tus datos para publicidad ni para tomar decisiones automatizadas sobre ti.</p>
      <h2>4. ¿A quién se comunican?</h2>
      <p>
        A la Dirección General de Tráfico, a la administración tributaria de tu comunidad autónoma y a las plataformas
        profesionales de tramitación de los gestores administrativos, solo en lo necesario para el trámite. También los
        tratan, por cuenta nuestra, los proveedores que nos dan servicio: alojamiento de la base de datos y los
        documentos (Supabase, con servidores en la Unión Europea), pagos (Stripe) y envío de correos. Mientras escribes una dirección, el texto de la calle se consulta en el callejero oficial CartoCiudad (Instituto Geográfico Nacional) para ofrecerte sugerencias; no se envía tu nombre ni otros datos. Algunos de estos
        proveedores son empresas de fuera de la UE; en ese caso las transferencias se amparan en las garantías previstas
        en el RGPD, como las cláusulas contractuales tipo de la Comisión Europea.
      </p>
      <h2>5. ¿Cuánto tiempo los guardamos?</h2>
      <p>
        Mientras tengas la cuenta abierta y, una vez terminado cada trámite, durante{' '}
        <P v={COMPANY.documentRetention} label="plazo de conservación de documentos" />. Después, solo lo que exijan las
        leyes (por ejemplo, la documentación contable y fiscal, durante los plazos legales), bloqueado y sin otro uso.
      </p>
      <h2>6. Tus derechos</h2>
      <p>
        Puedes pedir acceso a tus datos, su rectificación o supresión, oponerte a su tratamiento, limitarlo y solicitar su
        portabilidad escribiendo a <P v={mail} label="correo para derechos" />. Si crees que no hemos atendido bien tu
        solicitud, puedes reclamar ante la Agencia Española de Protección de Datos (
        <a href="https://www.aepd.es" target="_blank" rel="noreferrer">www.aepd.es</a>).
      </p>
      <h2>7. Seguridad</h2>
      <p>
        Los documentos se guardan en un almacenamiento privado: solo los ves tú y el personal autorizado de la gestoría,
        mediante enlaces temporales que caducan en un minuto. Los cambios que hace el personal en tu expediente quedan registrados.
      </p>
      <p>Última actualización: {new Date().getFullYear()}.</p>
    </main>
  );
}

export function CookiesPage() {
  return (
    <main className="shell legal legal-text">
      <h1>Política de cookies</h1>
      <LegalNote />
      <p>
        Esta web <b>no usa cookies de publicidad ni de analítica</b>, ni de terceros. Solo guarda en tu navegador la
        información técnica imprescindible para que funcione. Por eso no te pedimos que aceptes cookies.
      </p>
      <table className="cookie-table">
        <thead><tr><th>Nombre</th><th>Para qué sirve</th><th>Duración</th></tr></thead>
        <tbody>
          <tr><td>inmocenter.session</td><td>Mantener tu sesión iniciada.</td><td>Hasta que cierras la pestaña o sales.</td></tr>
          <tr><td>inmocenter.role</td><td>Recordar si eres cliente o personal de la gestoría para mostrar el menú adecuado.</td><td>Hasta que cierras la pestaña o sales.</td></tr>
          <tr><td>inmocenter.borrador (y archivos del borrador)</td><td>Guardar en tu dispositivo la solicitud que dejas a medias, para no perderla.</td><td>Se borra al enviarla, al pulsar «Empezar de cero» o a los 7 días.</td></tr>
          <tr><td>inmocenter.authmsg</td><td>Mostrar un aviso después de confirmar tu cuenta.</td><td>Se borra al mostrarlo.</td></tr>
        </tbody>
      </table>
      <p>
        Cuando pagas, se abre la página segura de Stripe, que tiene su propia{' '}
        <a href="https://stripe.com/es/legal/cookies-policy" target="_blank" rel="noreferrer">política de cookies</a>.
      </p>
      <p>Puedes borrar estos datos en cualquier momento desde la configuración de tu navegador.</p>
    </main>
  );
}

export function LegalNoticePage() {
  return (
    <main className="shell legal legal-text">
      <h1>Aviso legal</h1>
      <LegalNote />
      <h2>Titular de la web</h2>
      <p>
        <P v={COMPANY.legalName} label="razón social" /> · CIF/NIF: <P v={COMPANY.cif} label="CIF" /> · Domicilio:{' '}
        <P v={COMPANY.address} label="domicilio" /> · Correo: <P v={COMPANY.email} label="correo" /> · Teléfono:{' '}
        <P v={COMPANY.phone} label="teléfono" />.
        {COMPANY.registry && <> {COMPANY.registry}.</>}
      </p>
      <p>Datos profesionales: <P v={COMPANY.professional} label="colegiación profesional" />.</p>
      <h2>Objeto</h2>
      <p>
        Esta web permite solicitar online la tramitación de transferencias de vehículos y otros trámites de tráfico ante
        la Dirección General de Tráfico y las administraciones competentes, a través de la gestoría. No es una web oficial
        de la DGT. Enviar una solicitud no supone que el trámite esté ya presentado: la gestoría lo revisa y lo tramita.
      </p>
      <h2>Uso de la web</h2>
      <p>
        Te comprometes a usarla de forma lícita y a aportar datos y documentos veraces. La gestoría puede rechazar
        solicitudes incompletas o incorrectas e informarte de lo que falte.
      </p>
      <h2>Propiedad intelectual</h2>
      <p>Los textos, el diseño y el código de la web pertenecen a su titular o se usan con licencia. No se pueden copiar con fines comerciales sin permiso.</p>
      <h2>Responsabilidad</h2>
      <p>
        Los presupuestos que muestra la web son orientativos hasta que la gestoría revisa el caso. Los plazos de resolución
        dependen de las administraciones.
      </p>
      <h2>Legislación aplicable</h2>
      <p>Legislación española. Ver también la <Link to="/privacidad">política de privacidad</Link> y la <Link to="/cookies">política de cookies</Link>.</p>
    </main>
  );
}
