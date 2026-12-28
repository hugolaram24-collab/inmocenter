/**
 * DATOS DE LA GESTORÍA — rellena aquí y se actualizan solos el aviso legal,
 * la privacidad, las cookies, el pie de página y los botones de contacto.
 * Lo que esté vacío aparece en las páginas legales marcado como «pendiente».
 */
export const COMPANY = {
  brand: 'Inmocenter',
  legalName: '', // Razón social (ej.: «Gestoría Ejemplo, S.L.» o nombre y apellidos si es autónomo)
  cif: '', // CIF o NIF
  address: '', // Domicilio completo
  email: '', // Correo de contacto
  phone: '', // Teléfono (ej.: 925 000 000)
  whatsapp: '', // Solo números con prefijo, ej.: 34600000000 (vacío = sin botón de WhatsApp)
  privacyEmail: '', // Correo para ejercer derechos RGPD (si está vacío se usa «email»)
  dpo: '', // Delegado de protección de datos, si lo tienen
  professional: '', // Ej.: «Gestor administrativo colegiado nº 000 del Colegio de Gestores Administrativos de Madrid»
  registry: '', // Inscripción en el Registro Mercantil, si es sociedad
  hours: '', // Horario de atención, ej.: «Lunes a viernes de 9:00 a 14:00»
  documentRetention: '', // Cuánto se guardan los documentos tras terminar el trámite, ej.: «6 años»
  googleReviewUrl: '', // Enlace para dejar una reseña en Google (Perfil de Empresa > Pedir reseñas)

  // ── Facturas ─────────────────────────────────────────────────────
  vatRate: 21, // IVA de los honorarios (%)
  feesIncludeVat: true, // true: los honorarios de Tarifas ya llevan el IVA incluido
  invoiceTitle: 'Factura' // Pon 'Justificante de pago' si la gestoría factura con otro programa
};

export const pending = (value: string, label: string) => value || `[pendiente: ${label}]`;
export const isPending = (value: string) => !value;
export const contactEmail = () => COMPANY.privacyEmail || COMPANY.email;
