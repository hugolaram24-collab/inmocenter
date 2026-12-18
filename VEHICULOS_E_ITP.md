# Base de datos de vehículos, valoración e ITP estimado

## De dónde salen los datos
- **Marcas, modelos, versiones y precios**: Orden HAC/1501/2025 (BOE-A-2025-26357), precios medios de venta 2026.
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
3. Revisa los tipos de `src/itp.ts`, porque cambian con las leyes de presupuestos autonómicas.

## Direcciones
El autocompletado de calles usa el callejero oficial **CartoCiudad** (IGN), que es gratuito y no necesita clave.
Si no responde, el campo funciona como texto normal.
