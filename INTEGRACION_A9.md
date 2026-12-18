# Inmocenter ↔ A9 Tráfico (GESCO)

## Cómo funciona ahora (modo manual)

En cada expediente (panel de gestión → Abrir) hay un bloque **«Pasar a A9 Tráfico»**:

- **Descargar paquete (.zip)**: incluye `datos_para_A9.csv`, `datos_para_A9.txt` y el último archivo de cada documento. No mete los documentos rechazados o pendientes de sustituir.
- **Ficha campo a campo**: los datos en orden (vehículo → transmitente → adquirente), con un botón «Copiar» en cada uno para pegarlos en A9.
- **Marcar como pasado a A9**: guarda cuándo se dio de alta en A9 y, si quieres, el número de expediente de A9. En la lista del panel aparece la columna «A9: Sí/No».

## Lo que hay que activar en Supabase (una vez)

Ejecuta `supabase/migrations/202612160001_fase2b_equipo_a9.sql` en **Supabase → SQL Editor → New query → Run**.
Añade: la pestaña **Equipo** (dar acceso a empleados), la **asignación de expedientes** y el **registro de envíos a A9**.

## Cuando GESCO responda

### Si A9 permite importar un archivo (Excel / CSV / XML)
1. Pide a GESCO la plantilla o el formato exacto.
2. En `src/a9.ts`, cambia `A9_FILE_COLUMNS`: el nombre de cada columna (`header`) y su orden.
   Si piden XML en vez de CSV, solo hay que cambiar la función `buildCsv`.
3. En `src/a9.ts`, pon `A9_MODE = 'file'`.

### Si A9 tiene API
1. Pide a GESCO la documentación técnica y unas credenciales de pruebas para la gestoría.
2. Completa la función `sendToA9()` de `supabase/functions/a9-send/index.ts`.
3. Guarda las credenciales como secretos de Supabase (nunca en GitHub ni en `.env.local`):
   `supabase secrets set A9_API_URL=... A9_API_KEY=...`
4. Despliega: `supabase functions deploy a9-send`
5. En `src/a9.ts`, pon `A9_MODE = 'api'`. Aparecerá el botón **«Enviar a A9»**
   (solo con todos los documentos obligatorios aceptados).

### Si no hay ninguna integración
Se queda el modo manual, que ya ahorra casi todo el trabajo de buscar y teclear datos.

## Qué NO hacer
No automatizar la web de A9 con el usuario o el certificado de la gestoría (robots, macros, extensiones).
Probablemente incumple las condiciones de A9 y la responsabilidad ante la DGT es del gestor colegiado.

## Preguntas para GESCO (hola@gaa9.com · 93 122 14 95)
- ¿A9 Tráfico tiene API o servicio web para crear expedientes de transferencia desde una aplicación externa?
- ¿Permite importar expedientes desde un archivo (CSV, Excel, XML)? ¿Hay plantilla?
- ¿Se pueden adjuntar documentos (PDF/JPG) por esa vía?
- ¿Se puede consultar el estado del trámite?
- ¿Hay entorno de pruebas, coste adicional o condiciones para la gestoría?
- ¿A9 Expedientes puede conectarse con un portal de clientes propio?
