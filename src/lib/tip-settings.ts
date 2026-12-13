/**
 * Configuración de propinas del dueño (restaurants.tip_settings, jsonb).
 *
 * null o claves que faltan = lo de fábrica: propina prendida en los tres
 * canales, delivery 15/18/20 %, pickup y mesa 10/15/20 %, y el aviso sin
 * "100 %". El dueño puede apagarla por canal, cambiar los tres porcentajes y
 * prender "100 %" solo si él paga la comisión de tarjeta de la propina (en NY
 * puede descontarla, 12 NYCRR 146-2.20; si la descuenta, "100 %" es falso).
 *
 * Los porcentajes son la base: tipOptions() los redondea a dólares enteros y
 * mantiene los pisos de cada canal.
 */

export type TipChannel = 'delivery' | 'pickup' | 'dine_in';

export const TIP_CHANNELS: readonly TipChannel[] = ['delivery', 'pickup', 'dine_in'];

export type TipPercents = [number, number, number];

export interface TipChannelSettings {
  enabled: boolean;
  percents: TipPercents;
}

export interface TipSettings {
  delivery: TipChannelSettings;
  pickup: TipChannelSettings;
  dine_in: TipChannelSettings;
  /** El dueño paga la comisión de la propina: el aviso puede decir "100 %". */
  full_to_staff: boolean;
}

/** Límites de cada porcentaje. El primero ≥ 10 % es lo que pide NYC a las apps. */
export const TIP_PERCENT_MIN = 10;
export const TIP_PERCENT_MAX = 30;

export const DEFAULT_TIP_PERCENTS: Record<TipChannel, TipPercents> = {
  delivery: [15, 18, 20],
  pickup: [10, 15, 20],
  dine_in: [10, 15, 20],
};

export const DEFAULT_TIP_SETTINGS: TipSettings = {
  delivery: { enabled: true, percents: [...DEFAULT_TIP_PERCENTS.delivery] },
  pickup: { enabled: true, percents: [...DEFAULT_TIP_PERCENTS.pickup] },
  dine_in: { enabled: true, percents: [...DEFAULT_TIP_PERCENTS.dine_in] },
  full_to_staff: false,
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Tres enteros entre los límites, de menor a mayor; si no, null. */
function cleanPercents(v: unknown): TipPercents | null {
  if (!Array.isArray(v) || v.length !== 3) return null;
  const out: number[] = [];
  for (const p of v) {
    if (typeof p !== 'number' || !Number.isInteger(p)) return null;
    if (p < TIP_PERCENT_MIN || p > TIP_PERCENT_MAX) return null;
    out.push(p);
  }
  if (!(out[0] < out[1] && out[1] < out[2])) return null;
  return out as TipPercents;
}

export function tipChannelOf(orderType: string | null | undefined): TipChannel {
  if (orderType === 'delivery') return 'delivery';
  if (orderType === 'dine_in') return 'dine_in';
  return 'pickup';
}

/**
 * Lo guardado en la columna, completado con lo de fábrica. Tolera basura (una
 * fila editada a mano no rompe el checkout): cada valor inválido vuelve al de
 * fábrica.
 */
export function resolveTipSettings(raw: unknown): TipSettings {
  const src = isRecord(raw) ? raw : {};
  const channel = (c: TipChannel): TipChannelSettings => {
    const s = isRecord(src[c]) ? (src[c] as Record<string, unknown>) : {};
    return {
      enabled: typeof s.enabled === 'boolean' ? s.enabled : true,
      percents: cleanPercents(s.percents) ?? [...DEFAULT_TIP_PERCENTS[c]],
    };
  };
  return {
    delivery: channel('delivery'),
    pickup: channel('pickup'),
    dine_in: channel('dine_in'),
    full_to_staff: src.full_to_staff === true,
  };
}

/**
 * Valida lo que manda el panel. A diferencia de resolveTipSettings no
 * corrige: cualquier valor inválido rechaza todo (el dueño ve el error en vez
 * de guardar otra cosa de la que escribió).
 */
export function parseTipSettingsInput(raw: unknown): TipSettings | null {
  if (!isRecord(raw)) return null;
  const out: Partial<TipSettings> = {};
  for (const c of TIP_CHANNELS) {
    const s = raw[c];
    if (!isRecord(s) || typeof s.enabled !== 'boolean') return null;
    const percents = cleanPercents(s.percents);
    if (!percents) return null;
    out[c] = { enabled: s.enabled, percents };
  }
  if (typeof raw.full_to_staff !== 'boolean') return null;
  out.full_to_staff = raw.full_to_staff;
  return out as TipSettings;
}

/** ¿Este restaurante pide propina en este tipo de pedido? */
export function tipEnabledFor(raw: unknown, orderType: string | null | undefined): boolean {
  return resolveTipSettings(raw)[tipChannelOf(orderType)].enabled;
}
