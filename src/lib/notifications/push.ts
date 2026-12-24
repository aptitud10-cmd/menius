import webpush from 'web-push';
import { createAdminClient } from '@/lib/supabase/admin';
import { createLogger } from '@/lib/logger';
import { shortOrderNumber } from '@/lib/orders/short-number';

const logger = createLogger('push-notifications');

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY ?? '';
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY ?? '';
const VAPID_EMAIL = process.env.VAPID_EMAIL ?? 'mailto:hola@menius.app';

if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(VAPID_EMAIL, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  icon?: string;
  badge?: string;
  /**
   * strong = el cliente tiene que moverse (listo, en la puerta, te espera):
   * sonido fuerte + aviso urgente (atraviesa Concentración en iPhone).
   * door = "Estoy afuera": timbre de 28 s (tope de Apple: 30 s) + botón "Ya voy".
   */
  level?: 'soft' | 'strong' | 'door';
}

/**
 * Sonidos de la app de clientes ("Burbuja moderna", elegidos por Pedro 12-24).
 * Los archivos viajan DENTRO de la app (menius-mobile-app/assets/sounds). Un
 * build viejo sin el archivo toca el sonido normal del iPhone. En Android el
 * sonido es del canal: cada nivel tiene el suyo, creado por la app.
 */
const APP_SOUND = { soft: 'burbuja_suave.wav', strong: 'burbuja_fuerte.wav', door: 'burbuja_puerta.wav' } as const;

/** Categoría de iOS con el botón "Ya voy" (la registra la app con este id). */
export const APP_DOOR_CATEGORY = 'at-door';

export async function sendPushToOrder(orderId: string, payload: PushPayload): Promise<void> {
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return;

  try {
    const adminDb = createAdminClient();
    // Prod schema stores the subscription flattened (endpoint + keys columns),
    // NOT as a single `subscription` json column — selecting the old shape was
    // a 42703 on every send and web push never worked.
    const { data: subs, error } = await adminDb
      .from('push_subscriptions')
      .select('endpoint, keys_p256dh, keys_auth')
      .eq('order_id', orderId);

    if (error) {
      logger.error('sendPushToOrder query failed', { orderId, error: error.message });
      return;
    }
    if (!subs?.length) return;

    const message = JSON.stringify(payload);

    await Promise.allSettled(
      subs.map(async ({ endpoint, keys_p256dh, keys_auth }) => {
        try {
          // Con tope: sin timeout, un endpoint colgado retenía la tarea entera.
          await webpush.sendNotification(
            { endpoint, keys: { p256dh: keys_p256dh, auth: keys_auth } },
            message,
            { timeout: 6000 },
          );
        } catch (err) {
          const statusCode = (err as { statusCode?: number })?.statusCode;
          if (statusCode === 410 || statusCode === 404) {
            // Subscription expired — clean up
            void adminDb.from('push_subscriptions').delete().eq('endpoint', endpoint);
          }
        }
      })
    );
  } catch (err) {
    logger.error('sendPushToOrder failed', { orderId, err });
  }
}

/**
 * Aviso a la app MENIUS de clientes (servicio de push de Expo) para UN pedido.
 *
 * La app se suscribe al pedido con la llave del cliente (/api/app/order-push),
 * igual que el web push. Antes se emparejaba por teléfono (app_devices.phone),
 * que la app escribe sin verificar: cualquiera podía registrar el número de otro
 * y recibir sus avisos, que llevan el enlace con la llave del seguimiento.
 *
 * Nunca lanza: los errores quedan en el log.
 */
export async function sendExpoPushToOrder(orderId: string, payload: PushPayload): Promise<void> {
  try {
    const adminDb = createAdminClient();
    const { data: rows, error } = await adminDb
      .from('app_order_push')
      .select('id, expo_push_token')
      .eq('order_id', orderId);
    if (error) {
      logger.error('sendExpoPushToOrder query failed', { orderId, error: error.message });
      return;
    }
    if (!rows?.length) return;

    // Un pedido tiene pocos teléfonos: entra en un solo pedido a Expo (límite 100).
    const level = payload.level ?? 'soft';
    const messages = rows.slice(0, 100).map((r) => ({
      to: r.expo_push_token,
      title: payload.title,
      body: payload.body,
      // La app abre este enlace (el seguimiento con la llave) al tocar el aviso.
      // kind 'door': tocarlo (o "Ya voy") le avisa al repartidor que el cliente viene.
      data: { url: payload.url ?? '', orderId, ...(level === 'door' ? { kind: 'door' } : {}) },
      sound: APP_SOUND[level],
      priority: 'high' as const,
      channelId: level === 'soft' ? APP_ORDER_CHANNEL : level === 'door' ? APP_DOOR_CHANNEL : APP_ALERT_CHANNEL,
      // Sin el permiso "Time Sensitive" en la app, iOS lo trata como normal.
      interruptionLevel: level === 'soft' ? ('active' as const) : ('time-sensitive' as const),
      ...(level === 'door' ? { categoryId: APP_DOOR_CATEGORY } : {}),
    }));

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;

    const startedAt = Date.now();
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers,
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      logger.error('Expo push send failed', { orderId, status: res.status });
      return;
    }

    type ExpoTicket = { status: 'ok' | 'error'; details?: { error?: string } };
    const json = (await res.json()) as { data?: ExpoTicket[] };
    const tickets = Array.isArray(json.data) ? json.data : [];
    // Hora exacta de envío en los logs de Vercel: para medir demoras (12-24).
    logger.info('expo push sent', {
      orderId,
      title: payload.title,
      ms: Date.now() - startedAt,
      tickets: tickets.map((t) => (t.status === 'ok' ? 'ok' : t.details?.error ?? 'error')),
    });
    // Expo responde en el mismo orden que los mensajes.
    const dead = tickets
      .map((t, i) => (t.status === 'error' && t.details?.error === 'DeviceNotRegistered' ? rows[i]?.id : null))
      .filter((id): id is string => !!id);
    if (dead.length) {
      const { error: delErr } = await adminDb.from('app_order_push').delete().in('id', dead);
      if (delErr) logger.warn('app_order_push cleanup failed', { orderId, error: delErr.message });
    }
  } catch (err) {
    logger.error('sendExpoPushToOrder failed', { orderId, error: err instanceof Error ? err.message : String(err) });
  }
}

/**
 * Canales de Android: los crea la app con estos mismos ids (lib/push.ts de
 * menius-mobile-app). Un canal que no existe en el teléfono NO muestra el aviso,
 * y su sonido no se puede cambiar después de creado: para otro sonido, id nuevo.
 */
export const APP_ORDER_CHANNEL = 'order-updates';
export const APP_ALERT_CHANNEL = 'order-alerts';
/** Repartidor en la puerta: timbre de 28 s (burbuja_puerta.wav). */
export const APP_DOOR_CHANNEL = 'order-door';

/**
 * Texto del aviso de cada estado — estilo "Directo" (Pedro 12-24): el número
 * corto (#010, el mismo del mostrador) va en el TÍTULO porque es lo único que
 * iOS/Android muestran en negrita; un emoji fijo por estado; cada título se
 * entiende solo (el iPhone puede resumir varios avisos en una frase).
 */
export function getStatusPushPayload(
  status: string,
  orderNumber: string,
  restaurantName: string,
  trackingUrl: string,
  locale: string,
  orderType?: string,
  /** Minutos para estar listo, contados DESDE AHORA (solo al aceptar). */
  etaMinutes?: number | null,
): PushPayload {
  const en = locale === 'en';
  const n = `#${shortOrderNumber(orderNumber, orderNumber)}`;
  const r = restaurantName;
  const order = en ? `Order ${n}` : `Pedido ${n}`;
  const enjoy = en ? `Enjoy your meal! — ${r}` : `¡Buen provecho! — ${r}`;
  const eta = etaMinutes != null && Number.isFinite(etaMinutes) && etaMinutes > 0 ? Math.round(etaMinutes) : null;

  const ready = (() => {
    if (orderType === 'pickup') return {
      title: en ? `🔔 ${order} is ready for pickup` : `🔔 ${order} listo para recoger`,
      body: en ? `Show this number at the ${r} counter` : `Muestra este número en el mostrador de ${r}`,
    };
    if (orderType === 'delivery') return {
      title: en ? `🔔 ${order} is ready` : `🔔 ${order} listo`,
      body: en ? `Your driver will pick it up at ${r} shortly` : `El repartidor lo recoge en ${r} en un momento`,
    };
    return {
      title: en ? `🔔 ${order} is ready` : `🔔 ${order} listo`,
      body: en ? `${r} is bringing it to your table` : `${r} ya te lo lleva a la mesa`,
    };
  })();

  const delivered = (() => {
    if (orderType === 'pickup') return { title: en ? `🥡 ${order} picked up` : `🥡 ${order} recogido`, body: enjoy };
    if (orderType === 'dine_in') return { title: en ? `🍽️ ${order} served` : `🍽️ ${order} servido`, body: enjoy };
    return { title: en ? `📦 ${order} delivered` : `📦 ${order} entregado`, body: enjoy };
  })();

  const statusMessages: Record<string, { title: string; body: string; level?: 'strong' | 'door' }> = {
    confirmed: {
      title: en ? `✅ ${order} confirmed` : `✅ ${order} confirmado`,
      body: en ? `${r} got your order` : `${r} recibió tu pedido`,
    },
    preparing: {
      title: en ? `👨‍🍳 ${order} is being prepared` : `👨‍🍳 ${order} en preparación`,
      body: eta
        ? (en ? `${r} accepted your order · ready in about ${eta} min` : `${r} aceptó tu pedido · listo en unos ${eta} min`)
        : (en ? `${r} accepted your order and is preparing it` : `${r} aceptó tu pedido y ya lo está preparando`),
    },
    ready: { ...ready, level: 'strong' },
    // Cron order-timeouts: pickup listo hace 20 min y el cliente no llegó.
    pickup_reminder: {
      title: en ? `🥡 ${order} is waiting for you` : `🥡 ${order} te espera`,
      body: en ? `It's ready at the ${r} counter` : `Está listo en el mostrador de ${r}`,
      level: 'strong',
    },
    out_for_delivery: {
      title: en ? `🛵 ${order} is on its way` : `🛵 ${order} en camino`,
      // Sin "en vivo" ni hora: también sale con "Salió" del mostrador, sin GPS.
      body: en ? `It left ${r} and is heading to you` : `Salió de ${r} y va hacia ti`,
    },
    at_door: {
      title: en ? `🚪 ${order} is at your door` : `🚪 ${order} en tu puerta`,
      body: en ? `Your driver is outside now` : `Tu repartidor está afuera`,
      level: 'door',
    },
    // Timbre repetido mientras el repartidor sigue afuera y el cliente no respondió.
    at_door_again: {
      title: en ? `🚪 ${order} is still at your door` : `🚪 ${order} sigue en tu puerta`,
      body: en ? `Your driver is waiting outside` : `Tu repartidor te está esperando afuera`,
      level: 'door',
    },
    delivered,
    cancelled: {
      title: en ? `❌ ${order} cancelled` : `❌ ${order} cancelado`,
      body: en ? `${r} cancelled your order. Tap for details` : `${r} canceló tu pedido. Toca para ver los detalles`,
    },
  };

  const msg = statusMessages[status] ?? {
    title: en ? `${order} updated` : `${order} actualizado`,
    body: en ? `Tap to see your order` : `Toca para ver tu pedido`,
  };

  return {
    title: msg.title,
    body: msg.body,
    level: msg.level ?? 'soft',
    url: trackingUrl,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
  };
}
