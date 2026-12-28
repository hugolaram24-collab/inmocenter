/**
 * Exportar expedientes y cobros a un archivo que abre Excel (CSV con «;»,
 * decimales con coma y acentos bien puestos).
 */
import * as api from './backend';

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const num = (n: number | null | undefined) => (n === null || n === undefined ? '' : Number(n).toFixed(2).replace('.', ','));
const date = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' }) : '');
const full = (f: Record<string, unknown>, p: string) => `${f[p + 'Nombre'] ?? ''} ${f[p + 'Apellidos'] ?? ''}`.trim();

export async function exportCases(cases: api.CaseRecord[], from: string, to: string) {
  const [pays, invs] = await Promise.all([api.allPayments().catch(() => []), api.allInvoices().catch(() => [])]);
  const t0 = from ? new Date(from + 'T00:00:00').getTime() : -Infinity;
  const t1 = to ? new Date(to + 'T23:59:59').getTime() : Infinity;
  const rows = cases.filter(c => c.status !== 'draft').filter(c => { const t = Date.parse(c.created_at); return t >= t0 && t <= t1; });
  const head = ['Referencia', 'Fecha solicitud', 'Estado', 'Operación', 'Matrícula', 'Marca', 'Modelo', 'Comprador', 'DNI comprador', 'Vendedor', 'DNI vendedor',
    'Precio declarado', 'Valor fiscal', 'Honorarios', 'Tasa DGT', 'ITP', 'Otros', 'Total cobrado', 'Fecha de cobro', 'Nº factura'];
  const lines = [head.map(cell).join(';')];
  for (const c of rows) {
    const f = ((c as unknown as { form_data?: Record<string, unknown> }).form_data ?? {}) as Record<string, unknown>;
    const paid = pays.filter(p => p.case_id === c.id && p.status === 'paid');
    const p = paid[paid.length - 1];
    const inv = invs.filter(i => i.case_id === c.id).map(i => i.full_number).join(', ');
    lines.push([
      c.reference, date(c.created_at), api.CASE_STATUS[c.status] ?? c.status, c.operation, c.vehicle_plate, c.vehicle_brand, c.vehicle_model,
      full(f, 'comprador'), f.compradorDni ?? '', full(f, 'vendedor'), f.vendedorDni ?? '',
      num(f.precio ? Number(f.precio) : null), num(f.valorFiscal ? Number(f.valorFiscal) : null),
      num(p?.fee), num(p?.tax_dgt), num(p?.itp), num(p?.other), num(p ? p.amount_cents / 100 : null), date(p?.paid_at), inv
    ].map(cell).join(';'));
  }
  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `Inmocenter_expedientes_${from || 'inicio'}_a_${to || new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return rows.length;
}
