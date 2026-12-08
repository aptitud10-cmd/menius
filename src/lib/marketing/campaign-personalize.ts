import { escapeHtml } from '@/lib/sanitize';

/**
 * Variables que el panel de campañas anuncia al dueño (EmailCampaigns.tsx).
 * Se reemplazan en el asunto Y en el cuerpo: antes {restaurante} solo se
 * reemplazaba en el asunto y en el cuerpo llegaba literal al cliente.
 */
export interface CampaignPersonalization {
  customerName: string;
  restaurantName: string;
  totalOrders: number;
  /** Ya formateado con símbolo de moneda (formatPrice): la plantilla NO lleva "$". */
  totalSpent: string;
}

// Una sola pasada: si el nombre de un cliente contiene "{restaurante}" no se
// vuelve a reemplazar (no hay inyección de variables entre valores).
// El "$" opcional delante captura "${total_gastado}" (plantillas viejas, texto
// de la IA): el monto ya trae su símbolo y quedaba "$$45.00".
const PLACEHOLDER = /(\$?)\{(nombre|restaurante|total_ordenes|total_gastado)\}/g;

function render(prefix: string, key: string, p: CampaignPersonalization, escape: (v: string) => string): string {
  const value = escape(valueFor(key, p));
  return key === 'total_gastado' ? value : prefix + value;
}

function valueFor(key: string, p: CampaignPersonalization): string {
  switch (key) {
    case 'nombre': return p.customerName;
    case 'restaurante': return p.restaurantName;
    case 'total_ordenes': return String(p.totalOrders);
    case 'total_gastado': return p.totalSpent;
    default: return '';
  }
}

/** Texto plano (asunto del email). */
export function personalizeCampaignText(text: string, p: CampaignPersonalization): string {
  // Función como reemplazo: un "$&" o "$1" en un nombre no se interpreta.
  return text.replace(PLACEHOLDER, (_m, prefix: string, key: string) => render(prefix, key, p, (v) => v));
}

/** HTML ya armado (cuerpo): los valores se escapan antes de insertarse. */
export function personalizeCampaignHtml(html: string, p: CampaignPersonalization): string {
  return html.replace(PLACEHOLDER, (_m, prefix: string, key: string) => render(prefix, key, p, escapeHtml));
}
