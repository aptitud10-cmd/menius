'use client';

import { useRef, useState, useEffect, useId } from 'react';
import { MapPin } from 'lucide-react';
import {
  extractUnit,
  MAP_ATTRIBUTION,
  parseFirstResult,
  parseSuggestions,
  permanentUrl,
  staticMapUrl,
  suggestUrl,
  type GeocodeSuggestion,
} from '@/lib/geo/mapbox-geocode';

const MAPBOX_TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? '';
/** Alto del mapa de confirmación (px); el ancho es el de la caja. */
const MAP_H = 150;

export interface PlaceResult {
  address: string;
  lat: number | null;
  lng: number | null;
  /** Apartamento que el cliente escribió en la caja (Mapbox lo descarta). */
  unit?: string | null;
}

interface AddressAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  onPlaceSelect?: (place: PlaceResult) => void;
  onBlur?: () => void;
  label?: string;
  placeholder?: string;
  dark?: boolean;
  required?: boolean;
  error?: boolean;
  /** Limita las sugerencias a ~30 km del restaurante (sin esto salían otras ciudades/países). */
  near?: { lat: number; lng: number } | null;
  /** ISO 3166-1 alfa-2 (p. ej. 'us', 'co'): restringe a ese país. */
  country?: string | null;
  /** Idioma de los nombres de calles y ciudades ('es', 'en'). */
  language?: string | null;
  /** Texto alternativo del mapa de confirmación ("Mapa con tu dirección"). */
  mapLabel?: string;
  /** id del mensaje de error, para que el lector de pantalla lo lea con el campo. */
  describedBy?: string;
  /**
   * Avisa que el buscador respondió. El checkout exige elegir de la lista solo
   * si funciona: si Mapbox no responde (bloqueado, red) deja pasar la dirección
   * escrita, para no dejar a nadie sin delivery.
   */
  onSearchWorks?: () => void;
}

/**
 * Buscador de direcciones con Mapbox (antes Google Places: ver
 * src/lib/geo/mapbox-geocode.ts por qué y qué reglas de Mapbox respeta).
 *
 * Las sugerencias se dibujan AQUÍ, debajo del campo (no en una capa colgada del
 * <body>): dentro de una hoja fija y con el teclado de iOS desplazando la
 * pantalla, una lista flotante quedaba fuera de vista y sin elegir no se
 * confirma la dirección (delivery trabado).
 *
 * Al elegir: una búsqueda permanente da la ubicación que se guarda, y debajo
 * del campo aparece el mapa de Mapbox con el punto para que el cliente confirme.
 */
export function AddressAutocomplete({
  value,
  onChange,
  onPlaceSelect,
  onBlur,
  label,
  placeholder = 'Buscar dirección...',
  dark = true,
  required,
  error = false,
  near,
  country,
  language,
  mapLabel,
  describedBy,
  onSearchWorks,
}: AddressAutocompleteProps) {
  const [localValue, setLocalValue] = useState(value);
  const [items, setItems] = useState<GeocodeSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  // Punto de la dirección elegida (para el mapa de confirmación). Se borra al
  // seguir escribiendo: el mapa nunca muestra otra dirección que la del campo.
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(null);
  // Ancho real de la caja al elegir: el mapa se pide de ese tamaño exacto. Si la
  // imagen se recorta para llenar la caja, se pierde el logo de Mapbox (obligatorio).
  const [mapW, setMapW] = useState(360);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const reqRef = useRef(0);
  const listId = useId();
  // La etiqueta visible queda unida al campo (antes era un <label> suelto: el
  // lector de pantalla anunciaba un cuadro de texto sin nombre).
  const inputId = useId();
  const area = { near, country, language };

  useEffect(() => {
    setLocalValue(value);
  }, [value]);

  // Pedir sugerencias con un respiro de 220 ms; solo vale la última respuesta.
  useEffect(() => {
    const q = localValue.trim();
    if (!open || !MAPBOX_TOKEN || q.length < 3) {
      if (q.length < 3) setItems([]);
      return;
    }
    const id = ++reqRef.current;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(suggestUrl(q, MAPBOX_TOKEN, area), { signal: ctrl.signal });
        const json: unknown = res.ok ? await res.json() : null;
        if (res.ok) onSearchWorks?.();
        if (id !== reqRef.current) return;
        setItems(parseSuggestions(json));
        setActive(-1);
      } catch {
        if (id === reqRef.current) setItems([]);
      }
    }, 220);
    return () => { clearTimeout(t); ctrl.abort(); };
  // near/country/language son del restaurante (no cambian durante la sesión).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localValue, open]);

  const pick = (s: GeocodeSuggestion) => {
    // Invalida respuestas de sugerencias en vuelo (no deben reabrir la lista).
    const id = ++reqRef.current;
    const unit = extractUnit(localValue);
    setOpen(false);
    setItems([]);
    setLocalValue(s.full);
    // Bajar el teclado: deja a la vista el botón para confirmar.
    inputRef.current?.blur();
    // onChange va recién con las coordenadas: llamarlo antes las borraba en el
    // padre y el aviso "elige de la lista" parpadeaba mientras volvía Mapbox.
    const done = (address: string, lat: number | null, lng: number | null) => {
      if (id !== reqRef.current) return; // el cliente siguió escribiendo
      setLocalValue(address);
      if (boxRef.current?.clientWidth) setMapW(Math.round(boxRef.current.clientWidth));
      setPoint(lat != null && lng != null ? { lat, lng } : null);
      onChange(address);
      onPlaceSelect?.({ address, lat, lng, unit });
    };
    // La sugerencia es temporal (no se puede guardar): la ubicación que se
    // guarda sale de UNA búsqueda permanente de la dirección elegida. Si falla,
    // un reintento; sin coordenadas el checkout pide volver a elegir.
    const load = async (attempt: number): Promise<void> => {
      try {
        const res = await fetch(permanentUrl(s.full, MAPBOX_TOKEN, area));
        const hit = res.ok ? parseFirstResult(await res.json()) : null;
        if (hit) { done(hit.address || s.full, hit.lat, hit.lng); return; }
      } catch {
        // red caída: se reintenta abajo
      }
      if (attempt < 1) return load(attempt + 1);
      done(s.full, null, null);
    };
    void load(0);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || items.length === 0) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (i + 1) % items.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (i <= 0 ? items.length - 1 : i - 1)); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(items[active]); }
    else if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); }
  };

  const baseInputClass = dark
    ? 'w-full px-3.5 py-2.5 rounded-xl border border-white/8 text-base bg-white/4 text-white placeholder-gray-500 focus:outline-hidden focus:ring-2 focus:ring-purple-500/30'
    : 'w-full pl-11 pr-4 py-3.5 rounded-2xl border-2 border-gray-200 text-base text-gray-900 placeholder-gray-400 focus:outline-hidden focus:border-gray-900 transition-colors bg-white';
  const inputClass = error ? `${baseInputClass} border-red-400 focus:border-red-400 focus:ring-red-400` : baseInputClass;

  const labelClass = dark
    ? 'block text-xs font-medium text-gray-400 mb-1'
    : 'block text-sm font-semibold text-gray-900 mb-2';

  const showList = open && items.length > 0;

  return (
    <div ref={boxRef}>
      {label && (
        <label htmlFor={inputId} className={labelClass}>
          {label}
          {required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
      )}
      <div className="relative">
        {!dark && (
          <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-gray-400 pointer-events-none" />
        )}
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
          aria-required={required || undefined}
          aria-invalid={error || undefined}
          aria-describedby={describedBy}
          value={localValue}
          onChange={(e) => { ++reqRef.current; setPoint(null); setLocalValue(e.target.value); onChange(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => { setTimeout(() => setOpen(false), 150); onBlur?.(); }}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          className={inputClass}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
        />
      </div>
      {showList && (
        <ul
          id={listId}
          role="listbox"
          className={dark
            ? 'mt-1.5 rounded-xl border border-white/8 bg-[#111] overflow-hidden'
            : 'mt-2 rounded-2xl bg-white shadow-[inset_0_0_0_1px_rgba(17,17,20,.1)] overflow-hidden'}
        >
          {items.map((s, i) => (
            <li
              key={s.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              // preventDefault en pointerdown/mousedown: el input no pierde el
              // foco antes del click (si no, el primer toque solo bajaba el
              // teclado y la lista se cerraba). Elegir en click y no en
              // pointerdown: arrastrar para desplazar no debe elegir.
              onPointerDown={(e) => e.preventDefault()}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(s)}
              className={`flex items-start gap-3 px-3.5 py-3 cursor-pointer ${dark ? 'text-white' : 'text-[#111114]'} ${i > 0 ? (dark ? 'border-t border-white/6' : 'border-t border-black/[0.07]') : ''} ${i === active ? (dark ? 'bg-white/6' : 'bg-[#f5f5f8]') : ''} ${dark ? 'active:bg-white/6' : 'active:bg-[#f5f5f8]'}`}
            >
              <MapPin className={`w-4 h-4 mt-0.5 shrink-0 ${dark ? 'text-gray-500' : 'text-[#6b6b74]'}`} aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-[15px] font-medium leading-snug truncate">{s.main}</span>
                {s.secondary && <span className={`block text-[13px] leading-snug truncate ${dark ? 'text-gray-400' : 'text-[#6b6b74]'}`}>{s.secondary}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {point && !showList && MAPBOX_TOKEN && (
        <figure className="mt-2.5 m-0">
          {/* eslint-disable-next-line @next/next/no-img-element -- imagen de Mapbox, no pasa por next/image */}
          <img
            src={staticMapUrl(point, MAPBOX_TOKEN, { dark, width: mapW, height: MAP_H })}
            alt={mapLabel ? `${mapLabel}: ${localValue}` : localValue}
            width={mapW}
            height={MAP_H}
            className={`block w-full h-auto bg-[#eceae4] ${dark ? 'rounded-xl border border-white/8' : 'rounded-2xl'}`}
            decoding="async"
          />
          <figcaption className={`mt-1 text-right text-[11px] leading-tight ${dark ? 'text-gray-500' : 'text-[#6b6b74]'}`}>
            {MAP_ATTRIBUTION.map((a, i) => (
              <a key={a.href} href={a.href} target="_blank" rel="noopener noreferrer" className={`hover:underline ${i > 0 ? 'ml-2' : ''}`}>{a.label}</a>
            ))}
          </figcaption>
        </figure>
      )}
    </div>
  );
}
