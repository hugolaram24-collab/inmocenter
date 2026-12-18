# Pagos con Stripe (modo de prueba)

## Ya está hecho
- SQL `202612160003_fase2d_pagos.sql` ejecutado en Supabase (tarifas y pagos).
- Funciones `create-checkout` y `stripe-webhook` desplegadas en Supabase, con «Verify JWT» desactivado
  (las dos comprueban la seguridad ellas mismas).

## Cómo funciona
1. El cliente ve un presupuesto en el formulario: honorarios + tasa DGT (+ ITP «según tu caso»).
2. El gestor revisa el expediente y en el bloque **Pago** pulsa «Pedir pago al cliente»:
   pone honorarios, tasa, ITP y otros gastos. El expediente pasa a «Pendiente de pago».
3. El cliente ve el desglose y el botón **Pagar**, que abre la página segura de Stripe.
4. Stripe avisa a `stripe-webhook`, que comprueba la firma y el importe y marca el pago como cobrado.
   El expediente pasa solo a «En tramitación».

El importe siempre lo fija el gestor en la base de datos: el navegador no puede cambiarlo.

## Lo que tienes que hacer tú (una vez)

### 1. Crear la cuenta de Stripe de prueba
- Entra en stripe.com y crea una cuenta gratuita. Para el modo de prueba no hace falta poner datos bancarios.
- Asegúrate de estar en **modo de prueba** (entorno de prueba / *sandbox*).

### 2. Clave secreta de prueba → Supabase
- Stripe → **Desarrolladores → Claves de API** → copia la **clave secreta** (empieza por `sk_test_`).
- Supabase → **Edge Functions → Secrets** → **Add new secret**:
  - Nombre: `STRIPE_SECRET_KEY`
  - Valor: la clave `sk_test_...`
- Nunca la pongas en `.env.local`, en el código ni en GitHub.

### 3. Webhook (aviso de pago) → Stripe y Supabase
- Stripe → **Desarrolladores → Webhooks → Añadir destino / endpoint**:
  - URL: `https://dfftkgpvodxlwfasxdsg.supabase.co/functions/v1/stripe-webhook`
  - Eventos: `checkout.session.completed` y `checkout.session.async_payment_succeeded`
- Copia el **secreto de firma** del webhook (empieza por `whsec_`).
- Supabase → **Edge Functions → Secrets**:
  - Nombre: `STRIPE_WEBHOOK_SECRET`
  - Valor: el `whsec_...`

### 4. Tarifas
- En la web: **Gestión → Tarifas** → pon los honorarios de la gestoría (IVA incluido). La tasa DGT ya viene puesta (55,70 €; ciclomotor 27,85 €).

### 5. Probar
1. Como administrador: abre un expediente enviado → **Pago → Pedir pago al cliente**.
2. Entra como el cliente de ese expediente → **Pagar**.
3. En la página de Stripe usa la tarjeta de prueba `4242 4242 4242 4242`, cualquier fecha futura y cualquier CVC.
4. Al volver a la web debe salir «¡Pago recibido!» y el expediente pasa a «En tramitación».

Si no se marca como pagado: Stripe → Webhooks → mira si el aviso dio error, y Supabase → Edge Functions → stripe-webhook → Logs.

### Bizum
Stripe → **Configuración → Métodos de pago** → activa Bizum si aparece para la cuenta. La página de pago lo mostrará sola, sin tocar código.

## Pasar a cobros reales (cuando la gestoría lo decida)
- La gestoría crea **su propia** cuenta de Stripe con su CIF y su cuenta bancaria, y la verifica.
- Se repiten los pasos 2 y 3 con la clave `sk_live_...` y un webhook en modo real.
- No hay que cambiar nada del código. Los pagos de prueba se ven marcados como «prueba».
- Antes de cobrar de verdad: revisar el aviso legal, las condiciones de contratación y la política de devoluciones de la web.
