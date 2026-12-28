import * as api from './backend';
import { InstallButton } from './install';
import { Auth, MyCases, Admin, CaseDetail, NewPassword, MyAccount, AccountLinks, LoginHint, LoginModal, useAuthState } from './Portal';
import { saveDraft, loadDraft, clearDraft, saveDraftFiles, loadDraftFiles } from './draft';
import { BudgetPreview } from './Payments';
import { useState, useEffect, useRef, useMemo } from 'react';
import { Link, Routes, Route, useSearchParams, useLocation } from 'react-router-dom';
import { SERVICES, ServicesPage, TutorialPage, PrivacyPage, CookiesPage, LegalNoticePage, ContactButtons } from './Info';
import { COMPANY } from './company';
import {
  ArrowRight,
  ArrowLeft,
  CarFront,
  ShieldCheck,
  FileCheck2,
  Clock3,
  Menu,
  X,
  CheckCircle2,
  ChevronDown,
  Headphones,
  ClipboardList,
  LockKeyhole,
  Gauge,
} from 'lucide-react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { transferSchema, cleanPlate, type TransferForm } from './validation';
import { Combobox, DateField } from './fields';
import { PhotoOrFile, prepareFile } from './upload';
import { loadProvinces, loadMunicipalities, lookupPostalCode, placeByIne, type Province, type Municipality } from './places';
import { AddressField, type AddressCandidate } from './address';
import { VersionPicker, ValuationCard, type Estimate } from './VehicleFields';
import { loadVehicleIndex, brandNames, loadBrand, modelNames, fiscalValue, bracketPrice, findVersions, approxFromVersions, yearsOfUse, isCaravan, isMotorbike, type VersionRow, type VehicleIndex } from './vehicles';
import { estimateItp } from './itp';
import { ValuatorPage, VALUATION_KEY } from './Valuator';
import { SignDocuments } from './SignDocuments';
import { SIGN_VERSION, type SignedPdf } from './signatures';
import { parseDate } from './validation';
type FormData = TransferForm;
const empty: Partial<FormData> = {
  compradorTipo: 'particular',
  vendedorTipo: 'particular',
  privacidad: false,
  exactitud: false,
};
const steps = ['Vehículo', 'Comprador', 'Vendedor', 'Presupuesto', 'Revisión', 'Confirmación'];
const fields: Record<number, (keyof FormData)[]> = {
  0: ['matricula', 'tipo', 'marca', 'modelo', 'fecha', 'provincia', 'precio'],
  1: [
    'compradorNombre',
    'compradorApellidos',
    'compradorDni',
    'compradorTelefono',
    'compradorEmail',
    'compradorDireccion',
    'compradorCp',
    'compradorMunicipio',
    'compradorProvincia',
    'compradorTipo',
  ],
  2: [
    'vendedorNombre',
    'vendedorApellidos',
    'vendedorDni',
    'vendedorTelefono',
    'vendedorEmail',
    'vendedorDireccion',
    'vendedorCp',
    'vendedorMunicipio',
    'vendedorProvincia',
    'vendedorTipo',
  ],
  4: ['privacidad', 'exactitud'],
};
function Header() {
  const [open, setOpen] = useState(false);
  return (
    <header className="header">
      <div className="shell nav">
        <Link to="/" className="brand">
          <span className="brandmark">
            <CarFront size={23} />
          </span>
          <b className="brandname">Inmo<span>center</span></b>
        </Link>
        <nav className={open ? 'links open' : 'links'}>
          <Link onClick={() => setOpen(false)} to="/transferencia">
            Transferir vehículo
          </Link>
          <Link onClick={() => setOpen(false)} to="/valora-tu-coche">
            Valora tu coche
          </Link>
          <Link className="nav-optional" onClick={() => setOpen(false)} to="/servicios">
            Servicios
          </Link>
          <Link onClick={() => setOpen(false)} to="/como-funciona">
            Cómo funciona
          </Link>
          <Link className="nav-optional" onClick={() => setOpen(false)} to="/documentacion">
            Documentación
          </Link>
          <AccountLinks onClick={() => setOpen(false)} />
          <Link className="nav-optional" onClick={() => setOpen(false)} to="/?ir=faq">
            Preguntas frecuentes
          </Link>
          <Link onClick={() => setOpen(false)} to="/?ir=contacto">
            Contacto
          </Link>
        </nav>
        <Link className="btn navcta" to="/transferencia">
          Iniciar transferencia <ArrowRight size={17} />
        </Link>
        <button className="hamb" aria-label="Abrir menú" onClick={() => setOpen(!open)}>
          {open ? <X /> : <Menu />}
        </button>
      </div>
    </header>
  );
}
function Home() {
  const [faq, setFaq] = useState<number | null>(0);
  const [params] = useSearchParams();
  const goTo = params.get('ir');
  useEffect(() => {
    if (goTo) setTimeout(() => document.getElementById(goTo)?.scrollIntoView({ behavior: 'smooth' }), 50);
    else window.scrollTo(0, 0);
  }, [goTo]);
  const qs = [
    [
      '¿Qué necesito para transferir un vehículo?',
      'El DNI o NIE del comprador y del vendedor, la ficha técnica y el permiso de circulación. Si hace falta algo más para tu caso (por ejemplo, el contrato o documentación de empresa), te lo pedimos desde tu expediente.',
    ],
    [
      '¿Cuánto cuesta una transferencia?',
      'Nuestros honorarios, la tasa de la DGT y el Impuesto de Transmisiones (ITP), que depende de la comunidad autónoma y del valor fiscal del vehículo. Ves el presupuesto antes de enviar la solicitud y el importe final te lo confirmamos al revisar tu caso.',
    ],
    [
      '¿Quién debe realizar el trámite?',
      'Lo hacemos nosotros: la gestoría presenta el cambio de titularidad ante la DGT en tu nombre. Tú solo rellenas la solicitud, subes los documentos y pagas online.',
    ],
    [
      '¿Cuánto tarda el cambio de titularidad?',
      'Depende de que la documentación esté completa y de los plazos de la administración. En tu área privada ves en todo momento en qué estado está tu trámite.',
    ],
    [
      '¿Quién paga el ITP?',
      'Normalmente el comprador, en la comunidad autónoma donde vive. Nosotros lo calculamos, lo incluimos en el importe final y lo liquidamos por ti.',
    ],
    [
      '¿Puedo solicitar el trámite desde el móvil?',
      'Sí. Puedes hacer todo desde el móvil, incluso hacer las fotos de los documentos directamente con la cámara.',
    ],
  ];
  return (
    <>
      <section className="hero">
        <div className="shell hero-grid">
          <div>
            <div className="eyebrow">
              <span className="dot" /> GESTORÍA DIGITAL DE VEHÍCULOS
            </div>
            <h1>
              Tu vehículo.
              <br />
              Tus trámites.
              <br />
              <em>Mucho más fácil.</em>
            </h1>
            <p>
              Prepara tu cambio de titularidad desde cualquier lugar, con un proceso guiado y diseñado para
              simplificar cada paso.
            </p>
            <div className="actions">
              <Link className="btn big" to="/transferencia">
                Iniciar transferencia <ArrowRight size={19} />
              </Link>
              <Link className="btn ghost big" to="/valora-tu-coche">
                <Gauge size={19} /> Valora tu coche gratis
              </Link>
            </div>
            <div className="trust">
              <span>
                <ShieldCheck size={18} /> Proceso guiado
              </span>
              <span>
                <FileCheck2 size={18} /> Datos organizados
              </span>
              <span>
                <Clock3 size={18} /> Desde cualquier lugar
              </span>
            </div>
          </div>
          <div className="hero-art">
            <div className="orb one" />
            <div className="orb two" />
            <div className="dashboard">
              <div className="dash-top">
                <span className="tiny-dot" /> Inmocenter / Nuevo expediente <span className="tag">ONLINE</span>
              </div>
              <div className="dash-title">Transferencia de vehículo</div>
              <div className="dash-sub">Todo en un mismo lugar</div>
              <div className="car-panel">
                <CarFront size={94} strokeWidth={1.1} />
                <div>
                  <small>TRÁMITE DIGITAL</small>
                  <strong>Cambio de titularidad</strong>
                  <span>Proceso paso a paso</span>
                </div>
              </div>
              <div className="progressline">
                <span />
              </div>
              <div className="dash-rows">
                <div>
                  <CheckCircle2 /> Datos del vehículo <b>01</b>
                </div>
                <div>
                  <CheckCircle2 /> Comprador y vendedor <b>02</b>
                </div>
                <div>
                  <ClipboardList /> Revisión final <b>03</b>
                </div>
              </div>
            </div>
            <div className="float-card">
              <ShieldCheck size={23} />{' '}
              <span>
                Diseñado para
                <br />
                <b>gestionar con claridad</b>
              </span>
            </div>
          </div>
        </div>
      </section>
      <section className="section" id="como">
        <div className="shell">
          <div className="section-head">
            <span className="kicker">SENCILLO, DE PRINCIPIO A FIN</span>
            <h2>Así funciona</h2>
            <p>Cuatro pasos para preparar tu solicitud sin complicaciones.</p>
            <Link className="service-link center" to="/como-funciona">
              Ver el tutorial paso a paso con fotos <ArrowRight size={16} />
            </Link>
          </div>
          <div className="four">
            {[
              ['01', 'Datos del vehículo', 'Introduce matrícula y características.'],
              ['02', 'Comprador y vendedor', 'Completa los datos de ambas partes.'],
              ['03', 'Revisa la información', 'Comprueba los datos antes de continuar.'],
              ['04', 'Nosotros lo tramitamos', 'Revisamos tu expediente, pagas online y presentamos el cambio ante la DGT.'],
            ].map((s) => (
              <div className="step-card" key={s[0]}>
                <div className="number">{s[0]}</div>
                <h3>{s[1]}</h3>
                <p>{s[2]}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
      <section className="section muted" id="servicios">
        <div className="shell">
          <div className="section-head">
            <span className="kicker">SOLUCIONES PARA TU VEHÍCULO</span>
            <h2>Todo lo que necesitas</h2>
            <p>Una plataforma pensada para centralizar los trámites de tráfico.</p>
          </div>
          <div className="services">
            {SERVICES.map((sv) => (
              <div className="service" key={sv.title}>
                <div className="service-icon">
                  <sv.icon />
                </div>
                <div className="service-status">{sv.online ? '100 % ONLINE' : 'CONSÚLTANOS'}</div>
                <h3>{sv.title}</h3>
                <p>{sv.text}</p>
                {sv.online ? (
                  <Link to="/transferencia" className="service-link">
                    Empezar <ArrowRight size={16} />
                  </Link>
                ) : (
                  <Link to="/servicios" className="service-link">
                    Más información <ArrowRight size={16} />
                  </Link>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>
      <section className="section">
        <div className="shell split">
          <div>
            <span className="kicker">UNA EXPERIENCIA MÁS CLARA</span>
            <h2>
              Menos papeleo.
              <br />
              Más tranquilidad.
            </h2>
            <p>Un proceso organizado para que sepas qué información necesitas y qué queda por completar.</p>
          </div>
          <div className="benefits">
            {[
              [ShieldCheck, 'Información organizada'],
              [Headphones, 'Preparado para atención profesional'],
              [Clock3, 'Acceso desde móvil u ordenador'],
              [LockKeyhole, 'Diseño pensado para proteger los datos'],
            ].map(([Icon, t]) => (
              <div key={t as string}>
                <Icon size={22} />
                <span>{t as string}</span>
                <CheckCircle2 size={17} />
              </div>
            ))}
          </div>
        </div>
      </section>
      <section className="section muted" id="faq">
        <div className="shell faq-layout">
          <div>
            <span className="kicker">RESOLVEMOS TUS DUDAS</span>
            <h2>Preguntas frecuentes</h2>
            <p>Información general para empezar con buen pie.</p>
          </div>
          <div>
            {qs.map(([q, a], i) => (
              <div className="faq" key={q}>
                <button onClick={() => setFaq(faq === i ? null : i)} aria-expanded={faq === i}>
                  {q}
                  <ChevronDown className={faq === i ? 'rotate' : ''} />
                </button>
                {faq === i && <p>{a}</p>}
              </div>
            ))}
          </div>
        </div>
      </section>
      <section className="cta-section" id="contacto">
        <div className="shell cta">
          <div>
            <span className="kicker">¿LISTO PARA EMPEZAR?</span>
            <h2>Tu próxima gestión empieza aquí.</h2>
            <p>Empieza tu transferencia ahora o escríbenos si tienes dudas.</p>
            <ContactButtons />
          </div>
          <Link className="btn light" to="/transferencia">
            Iniciar transferencia <ArrowRight size={18} />
          </Link>
        </div>
      </section>
    </>
  );
}
type DocKey =
  | 'buyer'
  | 'seller'
  | 'permit'
  | 'itv'
  | 'contract'
  | 'invoice'
  | 'tax'
  | 'fee'
  | 'power'
  | 'company'
  | 'extra';
type CaseData = {
  operation: string;
  seller: string;
  buyer: string;
  region: string;
  contract: string;
  vehicleDocs: string;
  charges: string;
  special: string;
};
const defaultCase: CaseData = {
  operation: 'Compraventa',
  seller: 'Particular',
  buyer: 'Particular',
  region: '',
  contract: 'Sí',
  vehicleDocs: 'Todos',
  charges: 'No',
  special: 'Ninguna',
};
const documentInfo: { id: DocKey; name: string; purpose: string; source: string; prepare: string }[] = [
  {
    id: 'buyer',
    name: 'Identificación del comprador',
    purpose: 'Permite identificar al nuevo titular. El NIE por sí solo no siempre acredita identidad.',
    source: 'DNI u otro documento admitido según la situación del interesado.',
    prepare: 'Fotografía legible de las caras necesarias, sin reflejos ni cortes.',
  },
  {
    id: 'seller',
    name: 'Identificación del vendedor',
    purpose: 'Permite identificar a quien transmite el vehículo.',
    source: 'Documento identificativo del titular o acreditación de la empresa o representante.',
    prepare: 'Comprueba coincidencia de datos y legibilidad.',
  },
  {
    id: 'permit',
    name: 'Permiso de circulación',
    purpose: 'Contiene datos administrativos del vehículo y titularidad.',
    source: 'Documentación del vehículo; si falta, consulta opciones de duplicado.',
    prepare: 'Comprueba matrícula, páginas y nitidez.',
  },
  {
    id: 'itv',
    name: 'Ficha técnica / tarjeta ITV',
    purpose: 'Contiene datos técnicos e información de inspección.',
    source: 'Documentación física o electrónica del vehículo.',
    prepare: 'Comprueba matrícula, bastidor y legibilidad.',
  },
  {
    id: 'contract',
    name: 'Contrato, factura o título de transmisión',
    purpose: 'Acredita la transmisión y sus condiciones.',
    source: 'Contrato firmado entre las partes, factura u otro título adecuado.',
    prepare: 'Comprueba partes, matrícula, precio, fecha y firmas cuando correspondan.',
  },
  {
    id: 'invoice',
    name: 'Factura de compraventa',
    purpose: 'Justificante de una operación facturada.',
    source: 'Emisor de la factura.',
    prepare: 'Adjunta una copia legible.',
  },
  {
    id: 'fee',
    name: 'Justificante de tasas',
    purpose: 'Acredita tasas cuando corresponda.',
    source: 'Administración competente.',
    prepare: 'Adjunta el justificante.',
  },
  {
    id: 'company',
    name: 'Documentación de empresa',
    purpose: 'Datos de representación de personas jurídicas.',
    source: 'Empresa o representante.',
    prepare: 'Consulta los documentos aplicables.',
  },
  {
    id: 'tax',
    name: 'Justificante tributario (ITP)',
    purpose: 'En determinadas operaciones puede ser necesaria una liquidación tributaria.',
    source: 'Administración tributaria autonómica competente.',
    prepare: 'Comprueba el régimen aplicable; no todas las operaciones tributan igual.',
  },
  {
    id: 'power',
    name: 'Autorización de representación',
    purpose: 'Acredita la representación de la gestoría cuando corresponda.',
    source: 'Mecanismo de representación admitido para el procedimiento.',
    prepare: 'Consulta con la gestoría quién debe autorizar y cómo.',
  },
  {
    id: 'extra',
    name: 'Documentación especial',
    purpose: 'Puede ser necesaria en herencias, donaciones, empresas, cargas o subastas.',
    source: 'Depende del caso y de la revisión profesional.',
    prepare: 'Consulta a la gestoría antes de iniciar la tramitación.',
  },
];
const caseQuestions: { key: keyof CaseData; label: string; options: string[] }[] = [
  { key: 'operation', label: 'Tipo de operación', options: ['Compraventa', 'Donación', 'Herencia', 'Otra'] },
  {
    key: 'seller',
    label: 'Quién transmite el vehículo',
    options: ['Particular', 'Empresa', 'Otra situación'],
  },
  { key: 'buyer', label: 'Quién adquiere el vehículo', options: ['Particular', 'Empresa'] },
  {
    key: 'region',
    label: 'Residencia fiscal del comprador (comunidad autónoma)',
    options: [
      '',
      'Andalucía',
      'Aragón',
      'Asturias',
      'Illes Balears',
      'Canarias',
      'Cantabria',
      'Castilla-La Mancha',
      'Castilla y León',
      'Cataluña',
      'Comunitat Valenciana',
      'Extremadura',
      'Galicia',
      'Comunidad de Madrid',
      'Región de Murcia',
      'Navarra',
      'País Vasco',
      'La Rioja',
      'Ceuta',
      'Melilla',
    ],
  },
  { key: 'contract', label: '¿Tienes documento de transmisión?', options: ['Sí', 'No', 'No lo sé'] },
  {
    key: 'vehicleDocs',
    label: '¿Tienes documentación del vehículo?',
    options: ['Todos', 'Falta permiso', 'Falta ficha técnica', 'Faltan varios'],
  },
  {
    key: 'charges',
    label: '¿Hay cargas o limitaciones conocidas?',
    options: ['No', 'Reserva de dominio', 'Embargo u otras', 'No lo sé'],
  },
  {
    key: 'special',
    label: 'Circunstancias especiales',
    options: [
      'Ninguna',
      'Titular fallecido',
      'Representación',
      'Documentación extranjera',
      'Subasta',
      'Otra',
    ],
  },
];
function rulesFor(c: CaseData) {
  const special =
    c.operation !== 'Compraventa' ||
    c.seller !== 'Particular' ||
    c.buyer !== 'Particular' ||
    c.charges !== 'No' ||
    c.special !== 'Ninguna' ||
    c.contract !== 'Sí' ||
    c.vehicleDocs !== 'Todos';
  const required: DocKey[] = ['buyer', 'seller', 'itv', 'permit'];
  const suggested: DocKey[] = ['contract', 'invoice', 'tax', 'fee', 'power', 'company', 'extra'];
  return { required, suggested, special };
}
function Guide() {
  return (
    <main className="shell legal">
      <h1>Guía de documentación</h1>
      <p>
        Qué necesitas para transferir un vehículo, dónde conseguirlo y cómo prepararlo. Los requisitos
        concretos los confirmará la gestoría.
      </p>
      <div className="doc-grid">
        {documentInfo.map((d) => (
          <details className="doc-card" key={d.id}>
            <summary>
              <FileCheck2 size={20} />
              <b>{d.name}</b>
              <ChevronDown size={17} />
            </summary>
            <p>
              <b>¿Para qué sirve?</b> {d.purpose}
            </p>
            <p>
              <b>¿Dónde conseguirlo?</b> {d.source}
            </p>
            <p>
              <b>¿Cómo prepararlo?</b> {d.prepare}
            </p>
            <div className="doc-illustration">ILUSTRACIÓN ORIENTATIVA · {d.name}</div>
          </details>
        ))}
      </div>
      <h2>Cómo fotografiar tus documentos</h2>
      <div className="tip-grid">
        {[
          'Buena iluminación y superficie plana',
          'Todos los bordes visibles',
          'Sin reflejos ni filtros',
          'Texto nítido y completo',
        ].map((x) => (
          <div key={x}>✓ {x}</div>
        ))}
      </div>
      <p className="notice">
        Guía orientativa, pendiente de revisión profesional. Fuentes oficiales:{' '}
        <a href="https://sede.dgt.gob.es/" target="_blank" rel="noreferrer">
          DGT
        </a>{' '}
        y{' '}
        <a href="https://sede.agenciatributaria.gob.es/" target="_blank" rel="noreferrer">
          Agencia Tributaria
        </a>
        .
      </p>
      <Link className="btn" to="/transferencia">
        Empezar transferencia <ArrowRight size={17} />
      </Link>
    </main>
  );
}
function Transfer() {
  const [step, setStep] = useState(0);
  const [requirements, setRequirements] = useState<api.Requirement[]>(api.defaultRequirements);
  const [sending, setSending] = useState(false);
  const [reference, setReference] = useState('');
  useEffect(() => {
    if (api.configured)
      api
        .requirements()
        .then(setRequirements)
        .catch(() => {});
  }, []);
  const [caseData, setCaseData] = useState<CaseData>(defaultCase);
  const [files, setFiles] = useState<Partial<Record<DocKey, File>>>({});
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<{ url: string; file: File } | null>(null);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url);
    },
    [preview],
  );
  const {
    register,
    trigger,
    getValues,
    setValue,
    watch,
    control,
    formState: { errors },
    reset,
  } = useForm<FormData>({
    resolver: zodResolver(transferSchema),
    defaultValues: empty as FormData,
    mode: 'onTouched',
  });
  // ─── Borrador: no perder lo rellenado ───────────────────────────
  const [showLogin, setShowLogin] = useState(false);
  const [signedDocs, setSignedDocs] = useState<SignedPdf | null>(null);
  const { session: authSession } = useAuthState();
  const [restoredAt, setRestoredAt] = useState<number | null>(null);
  const [welcome] = useState(() => api.takeAuthMessage());
  const restored = useRef(false);
  useEffect(() => {
    const d = loadDraft<FormData, CaseData>();
    let fromValuation: Partial<FormData> | null = null;
    try { fromValuation = JSON.parse(sessionStorage.getItem(VALUATION_KEY) || 'null'); sessionStorage.removeItem(VALUATION_KEY); } catch { /* nada */ }
    if (fromValuation) {
      // Viene de «Valora tu coche»: rellenamos el vehículo (lo demás del borrador se mantiene)
      reset({ ...(empty as FormData), ...(d?.values ?? {}), ...fromValuation });
      if (d) setCaseData(d.caseData);
    } else if (d) {
      reset({ ...(empty as FormData), ...d.values });
      setCaseData(d.caseData);
      setStep(Math.min(d.step, 7));
      setRestoredAt(d.savedAt);
      loadDraftFiles()
        .then((f) => setFiles(f as Partial<Record<DocKey, File>>))
        .catch(() => undefined);
    }
    restored.current = true;
  }, []);
  const saveTimer = useRef<number>();
  const persist = () => {
    if (!restored.current || step >= 8) return;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      const values = getValues();
      const touched = step > 0 || Object.entries(values).some(([k, v]) => typeof v === 'string' && v && !k.endsWith('Tipo'));
      if (touched) saveDraft<FormData, CaseData>({ values, caseData, step });
    }, 400);
  };
  useEffect(() => {
    const sub = watch(() => persist());
    return () => sub.unsubscribe();
  }, [watch, step, caseData]);
  useEffect(persist, [step, caseData]);
  useEffect(() => {
    if (restored.current && step < 8) saveDraftFiles(files as Record<string, File>).catch(() => undefined);
  }, [files]);
  function startOver() {
    clearDraft();
    restart();
    setRestoredAt(null);
  }

  const [provinces, setProvinces] = useState<Province[]>([]);
  const [munis, setMunis] = useState<Record<string, Municipality[]>>({});
  const [placesError, setPlacesError] = useState('');
  useEffect(() => {
    if (step < 1 || step > 3 || (provinces.length && Object.keys(munis).length)) return;
    Promise.all([loadProvinces(), loadMunicipalities()])
      .then(([p, m]) => { setProvinces(p); setMunis(m); })
      .catch(() => setPlacesError('No se ha podido cargar la lista de provincias y municipios. Puedes escribirlos a mano.'));
  }, [step]);
  const provinceNames = provinces.map((p) => p.name);
  const municipalitiesOf = (provName: string) => {
    const prov = provinces.find((p) => p.name === provName);
    return prov ? (munis[prov.code] ?? []).map((m) => m[0]) : [];
  };
  const [cpHint, setCpHint] = useState<Record<string, string>>({});
  async function onPostalCode(p: 'comprador' | 'vendedor', cp: string) {
    if (!/^\d{5}$/.test(cp)) return;
    const r = await lookupPostalCode(cp).catch(() => null);
    if (!r?.province) {
      setCpHint((h) => ({ ...h, [p]: 'No encontramos ese código postal. Revisa que sea correcto.' }));
      return;
    }
    setValue(`${p}Provincia`, r.province.name, { shouldValidate: true });
    if (r.municipalities.length === 1) {
      setValue(`${p}Municipio`, r.municipalities[0], { shouldValidate: true });
      setCpHint((h) => ({ ...h, [p]: '' }));
    } else {
      const current = getValues(`${p}Municipio`);
      if (!r.municipalities.includes(current)) setValue(`${p}Municipio`, '');
      setCpHint((h) => ({
        ...h,
        [p]: r.municipalities.length
          ? 'Ese código postal corresponde a varios municipios: ' + r.municipalities.slice(0, 6).join(', ') + (r.municipalities.length > 6 ? '…' : '') + '. Elige el tuyo.'
          : '',
      }));
    }
  }
  async function onAddressPick(p: 'comprador' | 'vendedor', c: AddressCandidate) {
    const cps = (c.postalCode ?? '').split(/\s+/).filter(Boolean);
    const current = getValues(`${p}Cp`);
    if (cps.length && !cps.includes(current)) setValue(`${p}Cp`, cps[0], { shouldValidate: true });
    if (c.muniCode) {
      const r = await placeByIne(c.muniCode).catch(() => null);
      if (r?.province) setValue(`${p}Provincia`, r.province.name, { shouldValidate: true });
      if (r?.municipality) setValue(`${p}Municipio`, r.municipality, { shouldValidate: true });
    }
    setCpHint((h) => ({ ...h, [p]: cps.length > 1 ? 'Esa calle tiene varios códigos postales (' + cps.join(', ') + '). Comprueba el tuyo.' : '' }));
  }
  // ─── Base de datos de vehículos y valoración ─────────────────────
  const tipoV = watch('tipo') ?? '';
  const marcaV = watch('marca') ?? '';
  const modeloV = watch('modelo') ?? '';
  const fechaV = watch('fecha') ?? '';
  const ccV = watch('cilindrada') ?? '';
  const precioV = Number(watch('precio')) || 0;
  const versionV = watch('version') ?? '';
  const [vIndex, setVIndex] = useState<VehicleIndex | null>(null);
  const [brands, setBrands] = useState<string[]>([]);
  const [brandRows, setBrandRows] = useState<VersionRow[]>([]);
  const [rowsLoading, setRowsLoading] = useState(false);
  const [picked, setPicked] = useState<VersionRow | null>(null);
  useEffect(() => { loadVehicleIndex().then(setVIndex).catch(() => undefined); }, []);
  useEffect(() => { brandNames(tipoV).then(setBrands).catch(() => setBrands([])); }, [tipoV]);
  useEffect(() => {
    if (isMotorbike(tipoV) || !marcaV) { setBrandRows([]); return; }
    let alive = true;
    setRowsLoading(true);
    loadBrand(marcaV, tipoV)
      .then(r => { if (alive) setBrandRows(r); })
      .catch(() => alive && setBrandRows([]))
      .finally(() => alive && setRowsLoading(false));
    return () => { alive = false; };
  }, [marcaV, tipoV]);
  // recuperar la versión elegida (borrador) cuando cargan las filas
  useEffect(() => {
    if (!versionV) { setPicked(null); return; }
    const r = brandRows.find(x => x[0] === versionV);
    if (r) setPicked(r);
  }, [brandRows, versionV]);
  const models = useMemo(() => modelNames(brandRows), [brandRows]);
  const firstReg = parseDate(fechaV);
  function pickVersion(r: VersionRow | null) {
    setPicked(r);
    setValue('version', r ? r[0] : '');
    if (r?.[3]) setValue('cilindrada', String(r[3]), { shouldValidate: true });
  }
  const estimate: Estimate = useMemo(() => {
    const missing: string[] = [];
    if (!firstReg) missing.push('la fecha de primera matriculación');
    let valuation = null;
    let newPrice: number | null = null;
    let cc: number | null = Number(ccV) || null;
    let over15: boolean | null = null;
    let fuel: string | null = null;
    if (vIndex && firstReg) {
      if (isMotorbike(tipoV)) {
        if (!cc) missing.push('la cilindrada (las motos se valoran por cilindrada)');
        else {
          const table = /quad/i.test(tipoV) ? vIndex.motos.quads_cc : vIndex.motos.combustion_cc;
          newPrice = bracketPrice(table, cc);
        }
      } else if (picked) {
        newPrice = picked[7];
        cc = picked[3] ?? cc;
        over15 = picked[8] === null ? null : picked[8] === 1;
        fuel = picked[4];
      } else if (!marcaV || !modeloV.trim()) {
        missing.push('la marca y el modelo');
      } else {
        // Sin versión: media de las versiones de ese modelo vendidas ese año
        const { list } = findVersions(brandRows, modeloV, '', firstReg.getFullYear());
        const a = approxFromVersions(list);
        if (a) {
          newPrice = a.price;
          cc = a.cc;
          over15 = a.over15;
          fuel = a.fuel;
        } else if (brandRows.length) missing.push('un modelo que esté en la lista');
        else missing.push('una marca de la lista');
        if (a) {
          const table = isCaravan(tipoV) ? vIndex.depreciacion.vivienda : vIndex.depreciacion.general;
          const v = fiscalValue(a.price, firstReg, table, 'Orden HAC/1501/2025 (precios medios 2026)');
          valuation = { ...v, approx: { n: a.n, min: Math.round((a.min * v.pct) / 100), max: Math.round((a.max * v.pct) / 100) } };
        }
      }
      if (newPrice && !valuation) {
        const table = isCaravan(tipoV) ? vIndex.depreciacion.vivienda : vIndex.depreciacion.general;
        valuation = fiscalValue(newPrice, firstReg, table, 'Orden HAC/1501/2025 (precios medios 2026)');
      }
    }
    const base = Math.max(precioV, valuation?.value ?? 0);
    const itp = caseData.region && valuation
      ? estimateItp({
          region: caseData.region,
          tipo: tipoV,
          years: yearsOfUse(firstReg!),
          cc,
          over15cvf: over15,
          fuel,
          newPrice,
          base,
        })
      : null;
    return { valuation, price: precioV, base, itp, region: caseData.region, missing };
  }, [vIndex, tipoV, picked, ccV, fechaV, precioV, caseData.region, marcaV, modeloV, brandRows]);
  useEffect(() => {
    setValue('valorFiscal', estimate.valuation ? String(estimate.valuation.value) : '');
    setValue('itpEstimado', estimate.itp ? `${estimate.itp.amount} (${estimate.itp.rule})` : '');
  }, [estimate]);
  const errorOf = (name: keyof FormData) => (errors[name]?.message ? String(errors[name]?.message) : undefined);
  const rules = rulesFor(caseData);
  rules.required = requirements
    .filter((r) => r.active && r.required && (r.operation === 'all' || r.operation === caseData.operation))
    .map((r) => r.code as DocKey);
  const relevant = requirements
    .filter((r) => r.active && (r.operation === 'all' || r.operation === caseData.operation))
    .map((r) => r.code as DocKey);
  const missing = rules.required.filter((id) => !files[id]);
  const steps2 = [
    'Tu caso',
    'Vehículo',
    'Comprador',
    'Vendedor',
    'Presupuesto',
    'Documentación',
    'Archivos',
    'Revisión',
    'Confirmación',
  ];
  const field = (name: keyof FormData, label: string, type = 'text', placeholder = '') => (
    <label className="field" key={name}>
      <span>{label}</span>
      <input
        type={type}
        placeholder={placeholder}
        {...register(name, { valueAsNumber: type === 'number' })}
      />
      {errors[name] && (
        <small className="error">{String(errors[name]?.message || 'Revisa este campo')}</small>
      )}
    </label>
  );
  const party = (p: 'comprador' | 'vendedor') => (
    <div className="field-grid">
      {field(`${p}Nombre`, 'Nombre')}
      {field(`${p}Apellidos`, 'Apellidos')}
      {field(`${p}Dni`, 'DNI/NIE')}
      {field(`${p}Telefono`, 'Teléfono', 'tel')}
      {field(`${p}Email`, 'Correo electrónico', 'email')}
      <Controller
        control={control}
        name={`${p}Direccion`}
        render={({ field: f }) => (
          <AddressField
            label="Dirección (calle, número, piso)"
            name={f.name}
            inputRef={f.ref}
            value={f.value ?? ''}
            onChange={f.onChange}
            onBlur={f.onBlur}
            cp={watch(`${p}Cp`)}
            municipio={watch(`${p}Municipio`)}
            onPick={(c) => onAddressPick(p, c)}
            error={errorOf(`${p}Direccion`)}
          />
        )}
      />
      <label className="field">
        <span>Código postal</span>
        <input
          inputMode="numeric"
          maxLength={5}
          placeholder="45001"
          {...register(`${p}Cp`, { onChange: (e) => onPostalCode(p, e.target.value.trim()) })}
        />
        {errors[`${p}Cp`] ? (
          <small className="error">{String(errors[`${p}Cp`]?.message)}</small>
        ) : cpHint[p] ? (
          <small className="field-hint">{cpHint[p]}</small>
        ) : (
          <small className="field-hint">Al escribirlo rellenamos la provincia y el municipio.</small>
        )}
      </label>
      <Controller
        control={control}
        name={`${p}Provincia`}
        render={({ field: f }) => (
          <Combobox
            label="Provincia"
            name={f.name}
            inputRef={f.ref}
            value={f.value ?? ''}
            onChange={(v) => {
              if (v !== f.value) setValue(`${p}Municipio`, '');
              f.onChange(v);
            }}
            onBlur={f.onBlur}
            options={provinceNames}
            loading={!provinces.length && !placesError}
            placeholder="Escribe para buscar…"
            strict={!placesError}
            error={errorOf(`${p}Provincia`)}
          />
        )}
      />
      <Controller
        control={control}
        name={`${p}Municipio`}
        render={({ field: f }) => (
          <Combobox
            label="Municipio"
            name={f.name}
            inputRef={f.ref}
            value={f.value ?? ''}
            onChange={f.onChange}
            onBlur={f.onBlur}
            options={municipalitiesOf(watch(`${p}Provincia`))}
            disabled={!watch(`${p}Provincia`) && !placesError}
            placeholder={watch(`${p}Provincia`) || placesError ? 'Escribe para buscar…' : 'Elige antes la provincia'}
            error={errorOf(`${p}Municipio`)}
          />
        )}
      />
      <label className="field">
        <span>Tipo de persona</span>
        <select {...register(`${p}Tipo`)}>
          <option value="particular">Particular</option>
          <option value="empresa">Empresa (requiere revisión)</option>
        </select>
      </label>
    </div>
  );
  async function attach(id: DocKey, raw?: File) {
    if (!raw) return;
    const { file, error } = await prepareFile(raw);
    if (error || !file) {
      setMessage(error ?? 'No se ha podido usar ese archivo.');
      return;
    }
    setFiles((old) => ({ ...old, [id]: file }));
    setMessage('');
  }
  async function next() {
    if (step === 7) {
      if (!api.configured) {
        setMessage('Ahora mismo no se pueden enviar solicitudes. Inténtalo más tarde o contacta con la gestoría.');
        return;
      }
      if (!api.getSession()) {
        setShowLogin(true);
        return;
      }
      if (missing.length) {
        setMessage('Faltan documentos obligatorios. Vuelve al paso «Archivos» para añadirlos.');
        return;
      }
      if (!signedDocs) {
        setMessage('Antes de enviar, firma la protección de datos y el mandato (más arriba).');
        document.querySelector('.sign-box')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      setSending(true);
      try {
        await api.refreshSession();
        const id = await api.createCase({ form: getValues(), context: caseData });
        for (const code of relevant) {
          const file = files[code];
          if (file) await api.uploadDocument(id, code, file);
        }
        await api.saveSignature(id, signedDocs, SIGN_VERSION);
        const ref = await api.submitCase(id);
        setReference(ref);
        setSignedDocs(null);
        clearDraft();
        setRestoredAt(null);
        setStep(8);
        setMessage('');
        window.scrollTo(0, 0);
      } catch (e) {
        setMessage(
          api.friendlyError(e) +
            ' Si el problema continúa, mira en «Mis transferencias» si la solicitud se ha creado antes de volver a intentarlo.',
        );
      } finally {
        setSending(false);
      }
      return;
    }
    if (step === 0 && !caseData.region) {
      setMessage('Elige la comunidad autónoma donde vive el comprador.');
      return;
    }
    if (step === 6 && missing.length) {
      setMessage('Faltan documentos obligatorios: ' + missing.map((id) => documentInfo.find((d) => d.id === id)?.name).join(', ') + '.');
      return;
    }
    const validation: { [key: number]: number } = { 1: 0, 2: 1, 3: 2, 7: 4 };
    if (await trigger(fields[validation[step]] || [])) {
      setStep((x) => x + 1);
      setMessage('');
      window.scrollTo(0, 0);
    }
  }
  function restart() {
    clearDraft();
    reset(empty as FormData);
    setStep(0);
    setCaseData(defaultCase);
    setFiles({});
    setPreview(null);
    setReference('');
    setMessage('');
  }
  const v = getValues();
  return (
    <main className="form-page">
      <div className="shell">
        <div className="form-intro">
          <div className="eyebrow">SOLICITUD DIGITAL</div>
          <h1>Transferencia de vehículo</h1>
          <p>Prepara tu solicitud paso a paso. Al final la enviarás de forma segura a la gestoría.</p>
          <LoginHint />
          <Link to="/documentacion" className="service-link">
            Consultar guía de documentos <ArrowRight size={16} />
          </Link>
        </div>
        <div className="wizard">
          <div className="wizard-mobile" aria-live="polite">
            <div>
              <b>
                Paso {step + 1} de {steps2.length}
              </b>{' '}
              · {steps2[step]}
            </div>
            <div className="wizard-bar">
              <i style={{ width: ((step + 1) / steps2.length) * 100 + '%' }} />
            </div>
          </div>
          <div className="wizard-progress">
            {steps2.map((x, i) => (
              <div key={x} className={'wizard-step ' + (i === step ? 'active ' : i < step ? 'done' : '')}>
                <span>{i < step ? '✓' : i + 1}</span>
                <small>{x}</small>
              </div>
            ))}
          </div>
          <div className="wizard-body">
            {welcome && step < 8 && <p className="success-msg">{welcome}</p>}
            {restoredAt && step < 8 && (
              <div className="draft-banner">
                <span>
                  Hemos recuperado la solicitud que dejaste a medias el{' '}
                  {new Date(restoredAt).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}.
                </span>
                <button type="button" className="portal-link" onClick={startOver}>
                  Empezar de cero
                </button>
              </div>
            )}
            {step === 0 && (
              <>
                <h2>Cuéntanos tu caso</h2>
                <p className="hint">
                  Tus respuestas orientan la lista documental. La gestoría deberá confirmar los requisitos.
                </p>
                <div className="field-grid">
                  {caseQuestions.map((q) => (
                    <label className="field" key={q.key}>
                      <span>{q.label}</span>
                      <select
                        value={caseData[q.key]}
                        onChange={(e) => setCaseData((c) => ({ ...c, [q.key]: e.target.value }))}
                      >
                        {q.options.map((x) => (
                          <option key={x} value={x}>
                            {x || 'Seleccionar'}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </>
            )}
            {step === 1 && (
              <>
                <h2>Datos del vehículo</h2>
                <div className="field-grid">
                  <label className="field">
                    <span>Matrícula</span>
                    <input
                      placeholder="1234BCD"
                      style={{ textTransform: 'uppercase' }}
                      autoCapitalize="characters"
                      {...register('matricula', { setValueAs: (v: string) => cleanPlate(v ?? '') })}
                    />
                    {errors.matricula && <small className="error">{String(errors.matricula.message)}</small>}
                  </label>
                  <label className="field">
                    <span>Tipo de vehículo</span>
                    <select {...register('tipo')}>
                      <option value="">Seleccionar</option>
                      <option>Turismo</option>
                      <option>Todoterreno / SUV</option>
                      <option>Furgoneta</option>
                      <option>Motocicleta</option>
                      <option>Ciclomotor</option>
                      <option>Quad</option>
                      <option>Autocaravana</option>
                      <option>Otro</option>
                    </select>
                    {errors.tipo && <small className="error">{String(errors.tipo.message)}</small>}
                  </label>
                  <Controller
                    control={control}
                    name="marca"
                    render={({ field: f }) => (
                      <Combobox
                        label="Marca"
                        name={f.name}
                        inputRef={f.ref}
                        value={f.value ?? ''}
                        onChange={(val) => { if (val !== f.value) pickVersion(null); f.onChange(val); }}
                        onBlur={f.onBlur}
                        options={isMotorbike(tipoV) ? [] : brands}
                        placeholder="Escribe para buscar…"
                        hint={isMotorbike(tipoV) ? undefined : 'Si tu marca no sale, escríbela igualmente.'}
                        error={errorOf('marca')}
                      />
                    )}
                  />
                  <Controller
                    control={control}
                    name="modelo"
                    render={({ field: f }) => (
                      <Combobox
                        label="Modelo"
                        name={f.name}
                        inputRef={f.ref}
                        value={f.value ?? ''}
                        onChange={(val) => { if (val !== f.value) pickVersion(null); f.onChange(val); }}
                        onBlur={f.onBlur}
                        options={models}
                        loading={rowsLoading}
                        placeholder={models.length ? 'Escribe para buscar…' : 'Por ejemplo, Ibiza'}
                        error={errorOf('modelo')}
                      />
                    )}
                  />
                  <Controller
                    control={control}
                    name="fecha"
                    render={({ field: f }) => (
                      <DateField
                        label="Fecha de primera matriculación"
                        name={f.name}
                        inputRef={f.ref}
                        value={f.value ?? ''}
                        onChange={f.onChange}
                        onBlur={f.onBlur}
                        max={new Date().toISOString().slice(0, 10)}
                        error={errorOf('fecha')}
                      />
                    )}
                  />
                  {!isMotorbike(tipoV) && (
                    <div className="field-wide">
                      <VersionPicker
                        rows={brandRows}
                        loading={rowsLoading}
                        modelo={modeloV}
                        year={firstReg?.getFullYear()}
                        selected={picked}
                        onPick={pickVersion}
                      />
                    </div>
                  )}
                  {isMotorbike(tipoV) && (
                    <label className="field">
                      <span>Cilindrada (c.c.) — opcional</span>
                      <input inputMode="numeric" placeholder={isMotorbike(tipoV) ? '125' : '1598'} {...register('cilindrada')} />
                      {errors.cilindrada ? (
                        <small className="error">{String(errors.cilindrada.message)}</small>
                      ) : (
                        <small className="field-hint">Para calcular el valor de la moto. Está en la ficha técnica (apartado P.1).</small>
                      )}
                    </label>
                  )}
                  <Controller
                    control={control}
                    name="provincia"
                    render={({ field: f }) => (
                      <Combobox
                        label="Provincia del trámite"
                        name={f.name}
                        inputRef={f.ref}
                        value={f.value ?? ''}
                        onChange={f.onChange}
                        onBlur={f.onBlur}
                        options={provinceNames}
                        loading={!provinces.length && !placesError}
                        placeholder="Escribe para buscar…"
                        strict={!placesError}
                        error={errorOf('provincia')}
                      />
                    )}
                  />
                  {field('precio', 'Precio de compraventa (€)', 'number', '6500')}
                  {placesError && <p className="notice">{placesError}</p>}
                </div>
              </>
            )}
            {step === 2 && (
              <>
                <h2>Datos del comprador</h2>
                {party('comprador')}
              </>
            )}
            {step === 3 && (
              <>
                <h2>Datos del vendedor</h2>
                {party('vendedor')}
              </>
            )}
            {step === 4 && (
              <>
                <h2>Presupuesto orientativo</h2>
                <ValuationCard e={estimate} />
                <BudgetPreview tipo={getValues('tipo')} itp={estimate.itp?.amount ?? null} />
              </>
            )}
            {step === 5 && (
              <>
                <h2>Documentación para tu caso</h2>
                <p className="hint">
                  Abre cada tarjeta para saber para qué sirve el documento, dónde conseguirlo y cómo
                  prepararlo.
                </p>
                {rules.special && (
                  <div className="notice">
                    Tu caso requiere revisión profesional: pueden existir documentos adicionales.
                  </div>
                )}
                <div className="doc-grid">
                  {relevant.map((id) => {
                    const d = documentInfo.find((x) => x.id === id)!;
                    return (
                      <details key={id} className="doc-card">
                        <summary>
                          <FileCheck2 size={20} />
                          <b>{d.name}</b>
                          <span className="doc-tag">
                            {rules.required.includes(id) ? 'Obligatorio' : 'Opcional'}
                          </span>
                        </summary>
                        <p>
                          <b>Para qué:</b> {d.purpose}
                        </p>
                        <p>
                          <b>Dónde:</b> {d.source}
                        </p>
                        <p>
                          <b>Preparación:</b> {d.prepare}
                        </p>
                      </details>
                    );
                  })}
                </div>
                <Link to="/documentacion" target="_blank" className="service-link">
                  Ver guía completa <ArrowRight size={16} />
                </Link>
              </>
            )}
            {step === 6 && (
              <>
                <h2>Sube tus documentos</h2>
                <p className="hint">
                  Haz una foto con el móvil o sube un archivo (foto o PDF, máximo 10 MB). Coloca el documento
                  sobre una mesa con buena luz y que se vean los cuatro bordes.
                </p>
                <div className="upload-progress">
                  <b>
                    {rules.required.length - missing.length} de {rules.required.length} documentos requeridos
                  </b>
                  <div className="progress-track">
                    <div
                      style={{
                        width: `${(100 * (rules.required.length - missing.length)) / rules.required.length}%`,
                      }}
                    />
                  </div>
                </div>
                <div className="upload-grid">
                  {relevant.map((id) => {
                    const d = documentInfo.find((x) => x.id === id)!;
                    const f = files[id];
                    return (
                      <div
                        key={id}
                        className="upload-card"
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          attach(id, e.dataTransfer.files[0]);
                        }}
                      >
                        <b>{d.name}</b>
                        <p>{d.prepare}</p>
                        <span className="doc-tag">
                          {rules.required.includes(id) ? 'Obligatorio' : 'Opcional'}
                        </span>
                        <PhotoOrFile label={d.name} onFile={(file) => attach(id, file)} />
                        {f ? (
                          <div className="selected-file">
                            <CheckCircle2 size={17} />
                            <span>
                              {f.name} ({(f.size / 1024 / 1024).toFixed(2)} MB)
                            </span>
                            <button
                              type="button"
                              onClick={() => setPreview({ url: URL.createObjectURL(f), file: f })}
                            >
                              Ver
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setFiles((old) => {
                                  const copy = { ...old };
                                  delete copy[id];
                                  return copy;
                                })
                              }
                            >
                              Quitar
                            </button>
                          </div>
                        ) : (
                          <small>Pendiente</small>
                        )}
                      </div>
                    );
                  })}
                </div>
                {missing.length > 0 && (
                  <p className="error">
                    Pendientes: {missing.map((id) => documentInfo.find((d) => d.id === id)?.name).join(', ')}
                  </p>
                )}
              </>
            )}
            {step === 7 && (
              <>
                <h2>Revisa tu solicitud</h2>
                <div className="summary">
                  <h3>Operación</h3>
                  <p>
                    {caseData.operation} · {caseData.region}
                    {rules.special ? ' · Revisión profesional necesaria' : ''}
                  </p>
                  <h3>Vehículo</h3>
                  <p>
                    {v.marca} {v.modelo} · {v.matricula} · {v.precio} €
                  </p>
                  <h3>Comprador</h3>
                  <p>
                    {v.compradorNombre} {v.compradorApellidos} · {v.compradorEmail}
                  </p>
                  <h3>Vendedor</h3>
                  <p>
                    {v.vendedorNombre} {v.vendedorApellidos} · {v.vendedorEmail}
                  </p>
                  <h3>Documentos</h3>
                  {relevant.map((id) => (
                    <p key={id}>
                      {files[id] ? '✓' : '○'} {documentInfo.find((d) => d.id === id)?.name}:{' '}
                      {files[id]?.name || 'Pendiente o a revisar'}
                    </p>
                  ))}
                  <h3>Presupuesto</h3>
                  <BudgetPreview tipo={v.tipo} itp={estimate.itp?.amount ?? null} />
                </div>
                <label className="check">
                  <input type="checkbox" {...register('privacidad')} /> He leído la{' '}
                  <Link to="/privacidad" target="_blank">
                    información de privacidad
                  </Link>
                  .
                </label>
                {errors.privacidad && <small className="error">{errors.privacidad.message}</small>}
                <label className="check">
                  <input type="checkbox" {...register('exactitud')} /> Confirmo que los datos son correctos.
                </label>
                {errors.exactitud && <small className="error">{errors.exactitud.message}</small>}
                {authSession ? (
                  <SignDocuments
                    context={{
                      plate: v.matricula,
                      brand: v.marca,
                      model: v.modelo,
                      operation: caseData.operation,
                      buyerName: `${v.compradorNombre ?? ''} ${v.compradorApellidos ?? ''}`.trim(),
                      sellerName: `${v.vendedorNombre ?? ''} ${v.vendedorApellidos ?? ''}`.trim(),
                    }}
                    buyer={{ name: `${v.compradorNombre ?? ''} ${v.compradorApellidos ?? ''}`.trim(), dni: v.compradorDni ?? '' }}
                    seller={{ name: `${v.vendedorNombre ?? ''} ${v.vendedorApellidos ?? ''}`.trim(), dni: v.vendedorDni ?? '' }}
                    email={authSession.user?.email ?? ''}
                    signed={signedDocs}
                    onSigned={(pdf) => {
                      setSignedDocs(pdf);
                      setMessage('');
                    }}
                  />
                ) : (
                  <div className="sign-box">
                    <h3>Firma de documentos</h3>
                    <p className="field-hint">
                      Para enviar la solicitud tendrás que firmar la protección de datos y el mandato a la gestoría. Primero
                      entra en tu cuenta o créala: no perderás nada de lo que has rellenado.
                    </p>
                    <button type="button" className="btn" onClick={() => setShowLogin(true)}>
                      Entrar o crear cuenta para firmar
                    </button>
                  </div>
                )}
              </>
            )}
            {step === 8 && (
              <div className="success">
                <CheckCircle2 size={68} />
                <h2>Solicitud recibida</h2>
                <p>
                  {'Expediente ' +
                    reference +
                    ' guardado correctamente. Esto no significa que se haya presentado ante la DGT.'}
                </p>
                <button className="btn" onClick={restart}>
                  Empezar de nuevo <ArrowRight size={17} />
                </button>
              </div>
            )}
            {message && (
              <p role="alert" className="error">
                {message}
              </p>
            )}
            <div className="wizard-actions">
              {step > 0 && step < 8 && (
                <button
                  className="btn ghost"
                  onClick={() => {
                    setStep((x) => x - 1);
                    setMessage('');
                  }}
                >
                  <ArrowLeft size={17} /> Anterior
                </button>
              )}
              {step < 8 && (
                <button className="btn" disabled={sending} onClick={next}>
                  {step === 7 ? (sending ? 'Enviando...' : 'Enviar solicitud') : 'Continuar'}{' '}
                  <ArrowRight size={17} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      {showLogin && (
        <LoginModal
          onClose={() => setShowLogin(false)}
          onLoggedIn={() => {
            setShowLogin(false);
            setMessage('Sesión iniciada. Pulsa «Enviar solicitud» para terminar.');
          }}
        />
      )}
      {preview && (
        <div className="preview-backdrop" role="dialog" aria-modal="true">
          <div className="preview-panel">
            <div>
              <b>{preview.file.name}</b>
              <button aria-label="Cerrar" onClick={() => setPreview(null)}>
                <X />
              </button>
            </div>
            {preview.file.type === 'application/pdf' ? (
              <iframe title="Vista previa PDF" src={preview.url} />
            ) : (
              <img alt="Vista previa" src={preview.url} />
            )}
          </div>
        </div>
      )}
    </main>
  );
}
function Footer() {
  return (
    <footer className="footer">
      <div className="shell footer-inner">
        <div>
          <Link to="/" className="brand">
            <b className="brandname">Inmo<span>center</span></b>
          </Link>
          <p>
            Gestoría digital de vehículos: transferencias y trámites de tráfico online. No somos una web oficial de la
            DGT.
          </p>
          {COMPANY.email && <p>{COMPANY.email}</p>}
          {COMPANY.phone && <p>{COMPANY.phone}</p>}
        </div>
        <div>
          <h4>Plataforma</h4>
          <Link to="/transferencia">Transferencia de vehículos</Link>
          <Link to="/servicios">Servicios</Link>
          <Link to="/como-funciona">Cómo funciona</Link>
          <Link to="/?ir=faq">Preguntas frecuentes</Link>
          <InstallButton className="footer-install" />
        </div>
        <div>
          <h4>Información legal</h4>
          <Link to="/aviso-legal">Aviso legal</Link>
          <Link to="/privacidad">Privacidad</Link>
          <Link to="/cookies">Cookies</Link>
        </div>
      </div>
      <div className="shell footer-bottom">
        © {new Date().getFullYear()} {COMPANY.legalName || 'Inmocenter'} · Todos los derechos reservados.
      </div>
    </footer>
  );
}
function ScrollTop() {
  const loc = useLocation();
  useEffect(() => {
    if (!loc.search.includes('ir=')) window.scrollTo(0, 0);
  }, [loc.pathname]);
  return null;
}
export default function App() {
  return (
    <>
      <ScrollTop />
      <Header />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/transferencia" element={<Transfer />} />
        <Route path="/valora-tu-coche" element={<ValuatorPage />} />
        <Route path="/documentacion" element={<Guide />} />
        <Route path="/servicios" element={<ServicesPage />} />
        <Route path="/como-funciona" element={<TutorialPage />} />
        <Route path="/privacidad" element={<PrivacyPage />} />
        <Route path="/aviso-legal" element={<LegalNoticePage />} />
        <Route path="/cookies" element={<CookiesPage />} />
        <Route path="/acceso" element={<Auth />} />
        <Route path="/mis-transferencias" element={<MyCases />} />
        <Route path="/expediente/:id" element={<CaseDetail />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/nueva-contrasena" element={<NewPassword />} />
        <Route path="/mi-cuenta" element={<MyAccount />} />
      </Routes>
      <Footer />
    </>
  );
}
