import 'server-only';
import { PKPass } from 'passkit-generator';
// libphonenumber-js y no react-phone-number-input: este corre en el servidor (sin React.Component).
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { mix } from '@/lib/color-contrast';
import { supabaseLoader } from '@/lib/image-loader';
import { normalizeBrandColor, TRACKER_NEUTRAL } from '@/lib/tracker-brand';
import { walletConfig } from './config';
import { passContent, type WalletOrder } from './pass-content';

// Columnas verificadas contra supabase/schema.sql (regla 11 del CLAUDE.md).
const ORDER_SELECT = `
  id, order_number, status, order_type, total, payment_method, payment_status,
  customer_name, customer_locale, created_at, updated_at, prepared_at, estimated_ready_minutes, eta_offset_seconds,
  driver_name, driver_picked_up_at, delivery_lat, delivery_lng, customer_token, restaurant_id,
  order_items(qty, line_total, unit_price, product:product_id(name, image_url, hide_image))
`;
const RESTAURANT_SELECT = 'name, slug, timezone, currency, phone, address, latitude, longitude, logo_url, brand_color';

export interface WalletOrderRow {
  id: string;
  order_number: string | null;
  customer_token: string | null;
  restaurant_id: string;
  status: string;
  order_type: string | null;
}

/** Carga el pedido para el pase (o null si no existe). */
export async function loadWalletOrder(db: SupabaseClient, orderId: string) {
  const { data, error } = await db.from('orders').select(ORDER_SELECT).eq('id', orderId).maybeSingle();
  if (error || !data) return null;
  return data as unknown as WalletOrderRow & Record<string, unknown>;
}

const toRgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

async function fetchImage(url: string | null | undefined): Promise<Buffer | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000), cache: 'no-store' });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

/** PNG cuadrado de `pt` puntos en @1x/@2x/@3x, con esquinas redondeadas (radio en fracción del lado). */
async function pngSet(src: Buffer, name: string, pt: number, radius: number): Promise<Record<string, Buffer>> {
  const sharp = (await import('sharp')).default;
  const out: Record<string, Buffer> = {};
  for (const scale of [1, 2, 3]) {
    const px = pt * scale;
    const r = Math.round(px * radius);
    const mask = Buffer.from(`<svg width="${px}" height="${px}"><rect width="${px}" height="${px}" rx="${r}" ry="${r}"/></svg>`);
    const png = await sharp(src)
      .resize(px, px, { fit: 'cover' })
      .composite([{ input: mask, blend: 'dest-in' }])
      .png()
      .toBuffer();
    out[scale === 1 ? `${name}.png` : `${name}@${scale}x.png`] = png;
  }
  return out;
}

/** Arma el .pkpass firmado del pedido. Devuelve null si Wallet no está configurado. */
export async function buildOrderPass(db: SupabaseClient, order: WalletOrderRow & Record<string, unknown>): Promise<Buffer | null> {
  const cfg = walletConfig();
  if (!cfg || !order.customer_token) return null;

  const { data: r } = await db.from('restaurants').select(RESTAURANT_SELECT).eq('id', order.restaurant_id).maybeSingle();
  if (!r) return null;

  type RawItem = { qty: number; line_total: number | null; unit_price: number | null; product: { name: string | null; image_url: string | null; hide_image: boolean | null } | null };
  const rawItems = ((order.order_items ?? []) as RawItem[]);
  const items = rawItems.map((it) => ({
    name: it.product?.name ?? '',
    qty: Number(it.qty) || 1,
    total: Number(it.line_total ?? it.unit_price) || 0,
    img: it.product && !it.product.hide_image ? it.product.image_url : null,
  }));
  const parsed = r.phone ? parsePhoneNumberFromString(r.phone) : undefined;
  const phone = r.phone ? (parsed?.formatNational() || parsed?.formatInternational() || r.phone) : '';
  const c = passContent({ ...(order as unknown as WalletOrder), items }, r, Date.now(), phone);

  const appUrl = cfg.webServiceURL.replace(/\/api\/wallet$/, '');
  const trackUrl = `${appUrl}/${r.slug}/orden/${order.order_number}?t=${order.customer_token}`;
  const brand = normalizeBrandColor(r.brand_color) ?? TRACKER_NEUTRAL;
  const label = mix(brand, '#FFFFFF', 0.6);

  // Fotos: logo del restaurante (ícono del aviso + logo de la tarjeta) y el
  // plato principal (el de mayor importe con foto).
  const main = [...items].filter((i) => i.img).sort((a, b) => b.total - a.total)[0];
  const [logoBuf, dishBuf] = await Promise.all([
    fetchImage(r.logo_url ? supabaseLoader({ src: r.logo_url, width: 256 }) : `${appUrl}/icons/icon-192.svg`),
    fetchImage(main?.img ? supabaseLoader({ src: main.img, width: 384 }) : null),
  ]);
  const fallbackLogo = logoBuf ?? (await fetchImage(`${appUrl}/icons/icon-192.svg`));
  const files: Record<string, Buffer> = {};
  if (fallbackLogo) {
    Object.assign(files, await pngSet(fallbackLogo, 'icon', 29, 0.22), await pngSet(fallbackLogo, 'logo', 32, 0.5));
  }
  if (dishBuf) Object.assign(files, await pngSet(dishBuf, 'thumbnail', 90, 0.12));
  if (!files['icon.png']) return null; // Apple exige icon.png

  const passJson = {
    formatVersion: 1,
    passTypeIdentifier: cfg.passTypeId,
    teamIdentifier: cfg.teamId,
    serialNumber: order.id,
    organizationName: r.name,
    description: c.en ? `${r.name} order #${c.shortNum}` : `Pedido #${c.shortNum} de ${r.name}`,
    logoText: r.name,
    backgroundColor: toRgb('#1A1917'),
    foregroundColor: toRgb('#FFFFFF'),
    labelColor: toRgb(label),
    webServiceURL: cfg.webServiceURL,
    authenticationToken: order.customer_token,
    sharingProhibited: true,
    voided: c.voided,
    expirationDate: c.expiresAt.toISOString(),
    generic: {
      headerFields: [{ key: 'order', label: c.en ? 'ORDER' : 'PEDIDO', value: `#${c.shortNum}` }],
      primaryFields: [{ key: 'customer', label: c.forLabel, value: c.customer }],
      secondaryFields: [
        { key: 'status', label: c.statusLabel, value: c.statusText },
        { key: 'time', label: c.timeLabel, value: c.timeText },
      ],
      auxiliaryFields: [
        { key: 'items', label: c.itemsLabel, value: c.itemsText },
        { key: 'pay', label: c.payLabel, value: c.payText },
        { key: 'updated', label: c.updatedLabel, value: c.updatedText, textAlignment: 'PKTextAlignmentRight' },
      ],
      backFields: [
        // El aviso de la pantalla de bloqueo: Apple lo muestra cuando este valor cambia.
        { key: 'news', label: c.en ? 'Latest' : 'Último aviso', value: c.message, changeMessage: '%@' },
        ...(r.address ? [{ key: 'address', label: order.order_type === 'delivery' ? (c.en ? 'Restaurant' : 'Restaurante') : (c.en ? 'Pick up at' : 'Recoger en'), value: r.address, dataDetectorTypes: ['PKDataDetectorTypeAddress'] }] : []),
        ...(phone ? [{ key: 'phone', label: c.en ? 'Phone' : 'Teléfono', value: phone, dataDetectorTypes: ['PKDataDetectorTypePhoneNumber'] }] : []),
        { key: 'track', label: c.en ? 'Live tracking' : 'Seguimiento en vivo', value: trackUrl, attributedValue: `<a href="${trackUrl}">${c.en ? 'Open live tracking' : 'Abrir el seguimiento'}</a>` },
      ],
    },
  };

  const pass = new PKPass(
    { ...files, 'pass.json': Buffer.from(JSON.stringify(passJson)) },
    { wwdr: cfg.wwdr, signerCert: cfg.signerCert, signerKey: cfg.signerKey },
  );
  return pass.getAsBuffer();
}
