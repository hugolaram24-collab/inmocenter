# Base de datos de vehículos, valoración e ITP estimado

## De dónde salen los datos
- **Marcas, modelos, versiones y precios**: Orden HAC/1394/2026 (BOE-A-2026-27418), precios medios de venta 2027
  (vigente desde el 1 de enero de 2027). Desde 2027 Hacienda da un precio por motor, sin separar acabados.
  Están en `public/data/vehiculos/`: un archivo por marca (`t-` turismos, `a-` autocaravanas) y `index.json`.
  Ese índice incluye además las motos (por cilindrada) y los porcentajes de depreciación del anexo IV.
- **Valor fiscal** = precio medio de la tabla × porcentaje según los años desde la primera matriculación
  (100 %, 84 %, 67 %, 56 %, 47 %, 39 %, 34 %, 28 %, 24 %, 19 %, 17 %, 13 % y 10 % a partir de 12 años).
- **Base del ITP** = el mayor entre el precio de compraventa y el valor fiscal.
- **Tipos de ITP por comunidad**: `src/itp.ts`. Es una estimación. Revisa con la gestoría sobre todo:
  - las cuotas fijas de coches antiguos (Aragón, Canarias, Cantabria, Galicia, Murcia y Comunitat Valenciana);
  - las exenciones de Cataluña y Navarra;
  - las reglas por etiqueta ECO/CERO, que se deducen del combustible.

## Qué hay que hacer cada año
1. A finales de diciembre Hacienda publica la orden nueva de precios medios en el BOE.
2. Hay que regenerar `public/data/vehiculos/` con las tablas nuevas. Pídeselo a Claude con el enlace del BOE.
   - Las tablas se sacan de la versión HTML del BOE (`https://www.boe.es/diario_boe/txt.php?id=BOE-A-…`)
     a un JSON con `turismos`, `autocaravanas`, `cvf` y `tablas` (motos y depreciación).
   - `herramientas/actualizar_vehiculos.py <json> public/data/vehiculos` genera los archivos.
   - Cambia `ORDER_LABEL` en `src/vehicles.ts` y el texto de este archivo.
3. Revisa los tipos de `src/itp.ts`, porque cambian con las leyes de presupuestos autonómicas.
4. Revisa la curva de precio de venta de «Valora tu coche» (`MARKET` en `src/Valuator.tsx`).

## Direcciones
El autocompletado de calles usa el callejero oficial **CartoCiudad** (IGN), que es gratuito y no necesita clave.
Si no responde, el campo funciona como texto normal.
