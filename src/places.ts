/**
 * Provincias y municipios de España (8.132 municipios, códigos INE y códigos postales).
 * Datos: paquete «spanish-cities-info» (licencia ISC), verificado con el INE.
 * Se descargan solo cuando hacen falta (public/data/*.json).
 */
export type Province = { code: string; name: string; community: string };
/** [nombre, código INE, códigos postales] */
export type Municipality = [string, string, string[]];

const base = import.meta.env.BASE_URL;
let provincesP: Promise<Province[]> | null = null;
let municipalitiesP: Promise<Record<string, Municipality[]>> | null = null;

export const loadProvinces = (): Promise<Province[]> =>
  (provincesP ??= fetch(base + 'data/provincias.json').then(r => {
    if (!r.ok) throw new Error('No se pudo cargar la lista de provincias');
    return r.json();
  }));

export const loadMunicipalities = (): Promise<Record<string, Municipality[]>> =>
  (municipalitiesP ??= fetch(base + 'data/municipios.json').then(r => {
    if (!r.ok) throw new Error('No se pudo cargar la lista de municipios');
    return r.json();
  }));

/** Quita tildes y mayúsculas para buscar «avila» y encontrar «Ávila». */
export const normalize = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export async function provinceByName(name: string) {
  const list = await loadProvinces();
  const n = normalize(name);
  return list.find(p => normalize(p.name) === n || normalize(p.name).split(/[/(]/)[0].trim() === n) ?? null;
}

/** Busca provincia y municipios que corresponden a un código postal. */
export async function lookupPostalCode(cp: string) {
  if (!/^\d{5}$/.test(cp)) return null;
  const [provinces, munis] = await Promise.all([loadProvinces(), loadMunicipalities()]);
  const province = provinces.find(p => p.code === cp.slice(0, 2)) ?? null;
  const matches = province ? (munis[province.code] ?? []).filter(m => m[2].includes(cp)).map(m => m[0]) : [];
  return { province, municipalities: matches };
}

/** Provincia y municipio a partir del código INE del municipio (5 cifras). */
export async function placeByIne(ine: string) {
  const [provinces, munis] = await Promise.all([loadProvinces(), loadMunicipalities()]);
  const province = provinces.find(p => p.code === ine.slice(0, 2)) ?? null;
  const muni = province ? (munis[province.code] ?? []).find(m => m[1] === ine) ?? null : null;
  return { province, municipality: muni ? muni[0] : null };
}
