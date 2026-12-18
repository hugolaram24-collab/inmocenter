import { normalizeDate } from './validation';
/**
 * Campos del formulario: desplegable con búsqueda (combobox) y fecha que se
 * puede escribir. Pensados para móvil y teclado.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronDown } from 'lucide-react';
import { normalize } from './places';

/* ============================================================
   DESPLEGABLE CON BÚSQUEDA
   ============================================================ */
type ComboProps = {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  options: string[];
  loading?: boolean;
  placeholder?: string;
  error?: string;
  hint?: string;
  disabled?: boolean;
  /** Si es true, al salir del campo solo se acepta un valor de la lista. */
  strict?: boolean;
  name?: string;
  inputRef?: (el: HTMLInputElement | null) => void;
};

const MAX_SHOWN = 80;

export function Combobox(props: ComboProps) {
  const { label, value, onChange, onBlur, options, loading, placeholder, error, hint, disabled, strict, name, inputRef } = props;
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => setText(value), [value]);

  const filtered = useMemo(() => {
    const q = normalize(text);
    if (!q || options.includes(text)) return options;
    const starts: string[] = [];
    const contains: string[] = [];
    for (const o of options) {
      const n = normalize(o);
      if (n.startsWith(q) || n.split(/[\s/(-]+/).some(w => w.startsWith(q))) starts.push(o);
      else if (n.includes(q)) contains.push(o);
    }
    return [...starts, ...contains];
  }, [text, options]);

  const shown = filtered.slice(0, MAX_SHOWN);

  function choose(v: string) {
    setText(v);
    onChange(v);
    setOpen(false);
  }

  function commitOnBlur() {
    setOpen(false);
    const exact = options.find(o => normalize(o) === normalize(text));
    if (exact) choose(exact);
    else if (strict && filtered.length === 1 && text.trim()) choose(filtered[0]);
    else if (strict) { setText(''); onChange(''); }
    else onChange(text.trim());
    onBlur?.();
  }

  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  return (
    <label className="field combo">
      <span>{label}</span>
      <div className="combo-box">
        <input
          ref={inputRef}
          name={name}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && shown[active] ? `${listId}-${active}` : undefined}
          autoComplete="off"
          disabled={disabled}
          placeholder={loading ? 'Cargando…' : placeholder}
          value={text}
          onFocus={() => { setOpen(true); setActive(0); }}
          onChange={e => { setText(e.target.value); setOpen(true); setActive(0); }}
          onBlur={() => setTimeout(commitOnBlur, 120)}
          onKeyDown={e => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive(a => Math.min(a + 1, shown.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(a - 1, 0)); }
            else if (e.key === 'Enter' && open && shown[active]) { e.preventDefault(); choose(shown[active]); }
            else if (e.key === 'Escape') setOpen(false);
          }}
        />
        <ChevronDown className="combo-arrow" size={18} aria-hidden />
        {open && !disabled && (shown.length > 0 || loading || strict) && (
          <ul className="combo-list" role="listbox" id={listId} ref={listRef}>
            {shown.map((o, i) => (
              <li
                key={o}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className={i === active ? 'active' : ''}
                onMouseDown={e => { e.preventDefault(); choose(o); }}
                onMouseEnter={() => setActive(i)}
              >
                {o}
              </li>
            ))}
            {!shown.length && <li className="combo-empty">{loading ? 'Cargando…' : 'No hay resultados. Revisa lo que has escrito.'}</li>}
            {filtered.length > MAX_SHOWN && <li className="combo-empty">Sigue escribiendo para ver más…</li>}
          </ul>
        )}
      </div>
      {error ? <small className="error">{error}</small> : hint ? <small className="field-hint">{hint}</small> : null}
    </label>
  );
}

/* ============================================================
   FECHA QUE SE PUEDE ESCRIBIR (dd/mm/aaaa) + calendario opcional
   ============================================================ */
type DateProps = {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  error?: string;
  name?: string;
  inputRef?: (el: HTMLInputElement | null) => void;
  max?: string; // aaaa-mm-dd
};

/** Pone las barras solas mientras se escribe: 15032018 → 15/03/2018 */
export function maskDate(raw: string): string {
  // Pone las barras solas, pero respeta las que escriba la persona (4/10/15) y guiones o puntos.
  const s = raw.replace(/[^\d/\-. ]/g, '').replace(/[-. ]/g, '/');
  const parts: string[] = [];
  let cur = '';
  for (const ch of s) {
    if (ch === '/') { if (cur) { parts.push(cur); cur = ''; } continue; }
    if (parts.length < 2 && cur.length === 2) { parts.push(cur); cur = ''; }
    if (parts.length >= 2 && cur.length >= 4) continue;
    cur += ch;
  }
  if (cur) parts.push(cur);
  let res = parts.slice(0, 3).join('/');
  if (s.endsWith('/') && !cur && parts.length > 0 && parts.length < 3) res += '/';
  return res;
}

const isoToEs = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : '');
const esToIso = (es: string) => (/^\d{2}\/\d{2}\/\d{4}$/.test(es) ? es.split('/').reverse().join('-') : '');

export function DateField({ label, value, onChange, onBlur, error, name, inputRef, max }: DateProps) {
  const picker = useRef<HTMLInputElement>(null);
  const display = /^\d{4}-\d{2}-\d{2}$/.test(value) ? isoToEs(value) : value; // compatibilidad con datos antiguos
  return (
    <label className="field">
      <span>{label}</span>
      <div className="date-box">
        <input
          ref={inputRef}
          name={name}
          inputMode="numeric"
          placeholder="dd/mm/aaaa"
          autoComplete="off"
          maxLength={10}
          value={display}
          onChange={e => onChange(maskDate(e.target.value))}
          onBlur={() => {
            const n = normalizeDate(display);
            if (n !== display) onChange(n);
            onBlur?.();
          }}
        />
        <button
          type="button"
          className="date-btn"
          aria-label="Abrir calendario"
          onClick={() => {
            const el = picker.current;
            if (!el) return;
            el.value = esToIso(display);
            try { el.showPicker(); } catch { el.focus(); el.click(); }
          }}
        >
          <CalendarDays size={18} />
        </button>
        <input
          ref={picker}
          type="date"
          tabIndex={-1}
          aria-hidden
          className="date-native"
          max={max}
          onChange={e => { onChange(isoToEs(e.target.value)); onBlur?.(); }}
        />
      </div>
      {error ? <small className="error">{error}</small> : <small className="field-hint">Por ejemplo 15/03/2018 o 15/03/18. Las barras se ponen solas.</small>}
    </label>
  );
}
