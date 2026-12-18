# Registro de clientes y gestores — configuración

## Cómo funciona

**Clientes**
1. En «Acceder → Soy nuevo» rellenan nombre, teléfono, correo y contraseña y aceptan la privacidad.
2. Supabase les envía un correo de confirmación. Al pulsar el enlace vuelven a la web con la sesión iniciada.
3. Desde «Mi cuenta» pueden cambiar su nombre, su teléfono y su contraseña.
4. Si olvidan la contraseña: «He olvidado mi contraseña» → reciben un enlace → «Nueva contraseña».

Toda cuenta nueva es **cliente**, aunque alguien intente enviar otro rol desde el navegador (lo impide la base de datos).

**Gestores / empleados**
No hay registro público de gestores, a propósito: si lo hubiera, cualquiera podría hacerse pasar por gestor y ver DNIs.
1. El empleado se crea una cuenta normal en «Acceder → Soy nuevo».
2. El administrador entra en **Gestión → Equipo**, escribe su correo y le da el rol «Empleado» o «Administrador».
3. El administrador le asigna expedientes desde la ficha de cada expediente.

## Pasos en Supabase (una vez)

### 1. Ejecutar el SQL
En **SQL Editor → New query**, pega y ejecuta (Run), en este orden, si no lo has hecho:
- `supabase/migrations/202612160001_fase2b_equipo_a9.sql`
- `supabase/migrations/202612160002_fase2c_registro.sql`

### 2. Direcciones a las que vuelven los enlaces del correo
En **Authentication → URL Configuration**:
- **Site URL**: `https://hugolaram24-collab.github.io/inmocenter/`
- **Redirect URLs** (añade las dos):
  - `http://localhost:5173/inmocenter/`
  - `https://hugolaram24-collab.github.io/inmocenter/`

Si falta alguna, el enlace del correo llevará a otra página y no iniciará la sesión.

### 3. Servidor de correo (IMPRESCINDIBLE para clientes reales)
El correo que trae Supabase por defecto **solo envía a los miembros de tu equipo de Supabase** y muy pocos correos por hora.
Un cliente normal no recibirá la confirmación y la web mostrará «Supabase no puede enviar correos a esta dirección».

Solución: conectar un proveedor de correo con plan gratuito (por ejemplo Brevo o Resend):
1. Crea la cuenta en el proveedor y verifica la dirección o el dominio que enviará los correos.
2. Copia los datos SMTP (servidor, puerto, usuario y clave SMTP).
3. En Supabase: **Authentication → Emails → SMTP Settings → Enable custom SMTP** y pégalos.
4. En **Authentication → Emails → Templates** puedes traducir los correos al español.

Mientras tanto, para probar: usa como cliente un correo que sea miembro del equipo de Supabase,
o desactiva temporalmente «Confirm email» en la configuración del proveedor Email (solo para pruebas).

### 4. Probar
1. `npm.cmd run dev` y abre `http://localhost:5173/inmocenter/#/acceso?modo=registro`.
2. Crea una cuenta de prueba, pulsa el enlace del correo y comprueba que entras en «Mis transferencias».
3. Con tu cuenta de administrador, ve a **Gestión → Equipo** y dale el rol de empleado a esa cuenta de prueba.
4. Entra con la cuenta de prueba: ahora verá «Gestión», pero solo los expedientes que le asignes.
