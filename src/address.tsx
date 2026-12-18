/**
 * Dirección con autocompletado a partir del callejero oficial CartoCiudad
 * (Instituto Geográfico Nacional). Servicio público y gratuito, sin clave.
 * Se consulta solo desde el navegador del cliente mientras escribe la calle.
 * Si el servicio no responde, el campo funciona como un texto normal.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';

export type AddressCandidate = {
  type: string;
  address: string;
  tip_via?: string;
  postalCode?: string;
  muni?: string;
  muniCode?: string;
  province?: string;
  provinceCode?: string;
  portalNumber?: number | null;
  poblacion?: string;
};

const API = 'https://www.cartociudad.es/geocoder/api/geocoder/candidates';
const USEFUL = new Set(['callejero', 'portal']);

const SMALL = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'en', 'a']);
const titleCase = (s: string) =>
  s
    .toLowerCase()
    .split(' ')
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ')
    .replace(/\b(Ii|Iii|Iv|Vi|Vii|Viii|Ix|Xi|Xii)\b/g, m => m.toUpperCase());

/**
 * «CALLE PERDIZ (DE LA) 31, Urbanización los Olivos (Toledo)»
 *   → { street: «Calle de la Perdiz», number: «31», place: «Urbanización los Olivos (Toledo)» }
 */
export function formatCandidate(c: AddressCandidate) {
  const [main, ...rest] = c.address.split(',');
  let txt = main.trim();
  let number = '';
  if (c.portalNumber != null) {
    const m = new RegExp(`\\s+${c.portalNumber}\\S*$`).exec(txt);
    if (m) { number = m[0].trim(); txt = txt.slice(0, m.index); }
  }
  const part = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(txt); // «PERDIZ (DE LA)» → «DE LA PERDIZ»
  if (part) {
    const tipo = c.tip_via && part[1].startsWith(c.tip_via + ' ') ? c.tip_via : '';
    const name = tipo ? part[1].slice(tipo.length + 1) : part[1];
    txt = [tipo, part[2], name].filter(Boolean).join(' ');
  }
  return { street: titleCase(txt), number, place: rest.join(',').trim() };
}

/** Busca primero por código postal, luego por municipio y, si no hay nada, en toda España. */
export async function searchAddress(q: string, filters: { cp?: string; municipio?: string }, signal?: AbortSignal) {
  const tries: string[] = [];
  if (filters.cp && /^\d{5}$/.test(filters.cp)) tries.push('cod_postal_filter=' + filters.cp);
  if (filters.municipio) tries.push('municipio_filter=' + encodeURIComponent(filters.municipio.split('/')[0].trim()));
  tries.push('');
  for (const f of tries) {
    const url = `${API}?limit=8&q=${encodeURIComponent(q)}${f ? '&' + f : ''}`;
    const r = await fetch(url, { signal });
    if (!r.ok) throw new Error('callejero ' + r.status);
    const list = ((await r.json()) as AddressCandidate[]).filter(c => USEFUL.has(c.type));
    if (list.length) return list;
  }
  return [];
}

type Props = {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  onPick: (c: AddressCandidate) => void;
  cp?: string;
  municipio?: string;
  error?: string;
  name?: string;
  inputRef?: (el: HTMLInputElement | null) => void;
};

export function AddressField({ label, value, onChange, onBlur, onPick, cp, municipio, error, name, inputRef }: Props) {
  const [results, setResults] = useState<AddressCandidate[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [status, setStatus] = useState<'idle' | 'loading' | 'down'>('idle');
  const [hint, setHint] = useState('');
  const typed = useRef(false);
  const listId = useId();
  const el = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const q = value.trim();
    if (!typed.current || q.length < 3 || status === 'down') { setResults([]); return; }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setStatus('loading');
      try {
        const r = await searchAddress(q, { cp, municipio }, ctrl.signal);
        setResults(r);
        setActive(0);
        setStatus('idle');
      } catch (e) {
        if ((e as Error).name !== 'AbortError') { setStatus('down'); setResults([]); }
      }
    }, 300);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [value, cp, municipio]);

  function choose(c: AddressCandidate) {
    const f = formatCandidate(c);
    const v = f.number ? `${f.street}, ${f.number}, ` : `${f.street}, `;
    typed.current = false;
    onChange(v);
    onPick(c);
    setOpen(false);
    setResults([]);
    setHint(f.number ? 'Añade el piso y la letra si tienes (por ejemplo 2º A).' : 'Añade el número, y el piso si tienes (por ejemplo 31, 2º A).');
    setTimeout(() => { const i = el.current; if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } }, 0);
  }

  const showList = open && results.length > 0;
  return (
    <label className="field combo">
      <span>{label}</span>
      <div className="combo-box">
        <input
          ref={i => { el.current = i; inputRef?.(i); }}
          name={name}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="street-address"
          placeholder="Empieza a escribir: calle, avenida…"
          value={value}
          onFocus={() => setOpen(true)}
          onChange={e => { typed.current = true; setHint(''); onChange(e.target.value); setOpen(true); }}
          onBlur={() => setTimeout(() => { setOpen(false); onBlur?.(); }, 120)}
          onKeyDown={e => {
            if (!showList) return;
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(a + 1, results.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(a - 1, 0)); }
            else if (e.key === 'Enter') { e.preventDefault(); choose(results[active]); }
            else if (e.key === 'Escape') setOpen(false);
          }}
        />
        <MapPin className="combo-arrow" size={18} aria-hidden />
        {showList && (
          <ul className="combo-list" role="listbox" id={listId}>
            {results.map((c, i) => {
              const f = formatCandidate(c);
              return (
                <li
                  key={c.address + i}
                  role="option"
                  aria-selected={i === active}
                  className={'addr-option' + (i === active ? ' active' : '')}
                  onMouseDown={e => { e.preventDefault(); choose(c); }}
                  onMouseEnter={() => setActive(i)}
                >
                  <b>{f.street}{f.number && ', ' + f.number}</b>
                  <small>{[c.postalCode?.split(' ')[0], f.place || c.muni].filter(Boolean).join(' · ')}</small>
                </li>
              );
            })}
            <li className="combo-empty">¿No sale tu calle? Escríbela completa y sigue.</li>
          </ul>
        )}
      </div>
      {error ? (
        <small className="error">{error}</small>
      ) : hint ? (
        <small className="field-hint">{hint}</small>
      ) : status === 'loading' ? (
        <small className="field-hint">Buscando…</small>
      ) : status === 'down' ? (
        <small className="field-hint">Escribe la dirección completa (calle, número y piso).</small>
      ) : (
        <small className="field-hint">Elige tu calle de la lista y rellenamos el código postal, la provincia y el municipio.</small>
      )}
    </label>
  );
}
