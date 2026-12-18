# Inmocenter — Fase 2 (base técnica)

## Estado real de esta entrega

Se ha ampliado el proyecto de fase 1 con autenticación por API de Supabase, rutas de acceso, Mis transferencias, panel de expedientes, edición de obligatoriedad de documentos para administradores, migración SQL con políticas RLS, y preparación de subida a Storage privado. **Es una base de desarrollo, no una plataforma auditada ni lista para recibir DNIs reales.**

**No implementado o no verificado:** recuperación completa de contraseña mediante URL de retorno, notificaciones por correo de expedientes, revisión documental completa desde la interfaz administrativa, asignación de empleados, validación antivirus, medidas antiabuso, cumplimiento legal, pruebas de integración contra un proyecto Supabase real, ni despliegue en GitHub. La aplicación no conecta con la DGT ni procesa pagos.

## Puesta en marcha (solo con datos ficticios)

1. Crea un proyecto nuevo en Supabase y activa Auth con correo electrónico.
2. Abre **SQL Editor** y ejecuta `supabase/migrations/202611130001_phase2.sql` en un proyecto de prueba vacío. Verifica las políticas y revisa las alertas de seguridad.
3. Copia `.env.example` a `.env.local` y completa `VITE_SUPABASE_URL` y la clave pública `VITE_SUPABASE_ANON_KEY`. **Nunca uses service_role**.
4. En Authentication > URL Configuration, añade la URL real de tu GitHub Pages como URL permitida, incluyendo el fragmento si el flujo de retorno lo requiere.
5. Ejecuta `npm ci` y `npm run dev` para pruebas locales. Ejecuta `npx tsc --noEmit` y `npm run build` antes de publicar.
6. Regístrate con una cuenta de prueba. Por defecto todos los usuarios son clientes.
7. Para nombrar al primer administrador, en el **SQL Editor de Supabase**, una vez verificada tu cuenta, ejecuta manualmente `update public.user_roles set role='admin' where user_id=(select id from auth.users where email='TU_CORREO_DE_ADMINISTRADOR');`. Nunca permitas que el cliente ejecute esta sentencia.
8. Publica el frontend con el flujo `.github/workflows/deploy.yml` ya incluido. GitHub Pages usa `HashRouter` para evitar errores 404 en rutas internas.

## Documentación

Configuración inicial: DNI comprador, DNI vendedor, ficha técnica y permiso de circulación **obligatorios para enviar la solicitud inicial**. Contrato, factura, ITP, tasas, autorización, documentación empresarial y otros: **opcionales**. Los administradores pueden cambiar el campo `required` desde `/admin`; la migración registra el cambio y conserva una copia de los requisitos al crear cada expediente. Esto **no sustituye los documentos exigidos legalmente** para completar una transferencia.

## Seguridad y limitaciones a resolver antes de producción

- Completar una auditoría de las políticas de Storage y de la exposición de datos personales; restringir permisos por empleado asignado si procede.
- Evitar borradores duplicados mediante una clave de idempotencia y habilitar reanudación de subida si falla la conexión.
- Revisar todas las validaciones en servidor, el análisis antimalware y las transiciones de estado.
- Implementar consentimiento informado, plazos de conservación, procedimiento de borrado y documentos legales reales.
- Revisar los flujos de restablecimiento de contraseña, renovación de sesión y expiración de enlaces firmados.
- Añadir pruebas automatizadas de aislamiento entre usuarios, y de cambios de requisitos.
- El panel todavía no permite revisar/rechazar documentos ni gestionar mensajes de forma completa.

No subir documentación de identidad real hasta finalizar estas tareas y comprobar el sistema con pruebas de seguridad.
