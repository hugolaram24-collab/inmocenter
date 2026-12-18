// =====================================================================
// INMOCENTER — Función de servidor "a9-send" (Supabase Edge Function)
//
// ESTADO: PREPARADA, NO ACTIVA. Responde 501 hasta que GESCO facilite
// la documentación de su API de A9 Tráfico y las credenciales de la gestoría.
//
// Por qué en el servidor: las credenciales de A9 son de la gestoría y no
// pueden estar en el código de la web (cualquiera podría verlas).
//
// Cuando GESCO responda:
//  1. Guardar las credenciales como secretos (nunca en GitHub):
//       supabase secrets set A9_API_URL=... A9_API_KEY=...
//  2. Completar la función sendToA9() de abajo según su documentación.
//  3. Desplegar:  supabase functions deploy a9-send
//  4. En src/a9.ts cambiar A9_MODE a 'api'.
// =====================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { message: 'Método no permitido' });

  // Cliente con el token del usuario: así se aplican sus permisos (RLS).
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }
  });

  const { case_id } = await req.json().catch(() => ({}));
  if (typeof case_id !== 'string') return json(400, { message: 'Falta case_id' });

  // Solo administradores o el empleado asignado pueden enviar el expediente.
  const { data: canManage, error: permError } = await supabase.rpc('can_manage_case', { p_case: case_id });
  if (permError || canManage !== true) return json(403, { message: 'Forbidden' });

  const { data: c, error } = await supabase.from('transfer_cases').select('*').eq('id', case_id).single();
  if (error || !c) return json(404, { message: 'Expediente no encontrado' });
  if (!['documents_complete', 'pending_payment', 'processing'].includes(c.status)) {
    return json(409, { message: 'El expediente debe tener la documentación completa antes de enviarlo a A9.' });
  }

  const apiUrl = Deno.env.get('A9_API_URL');
  const apiKey = Deno.env.get('A9_API_KEY');
  if (!apiUrl || !apiKey) {
    return json(501, { message: 'La conexión automática con A9 todavía no está configurada.' });
  }

  try {
    const result = await sendToA9(apiUrl, apiKey, c);
    // Registrar el envío (la función SQL comprueba de nuevo los permisos).
    await supabase.rpc('mark_case_a9', { p_case_id: case_id, p_mode: 'api', p_external_ref: result.external_ref });
    return json(200, result);
  } catch (e) {
    return json(502, { message: 'A9 rechazó el envío: ' + (e as Error).message });
  }
});

// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function sendToA9(apiUrl: string, apiKey: string, c: Record<string, unknown>): Promise<{ external_ref?: string; message?: string }> {
  // TODO cuando GESCO envíe su documentación:
  //  - Transformar c.form_data al formato que pida A9 (mismos campos que A9_FILE_COLUMNS en src/a9.ts).
  //  - Adjuntar los documentos si su API lo permite (descargarlos de Storage con el cliente de arriba).
  //  - Devolver el identificador del expediente en A9 como external_ref.
  throw new Error('Integración pendiente de la documentación de GESCO');
}
