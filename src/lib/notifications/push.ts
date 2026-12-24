import webpush from 'web-push';
import { createAdminClient } from '@/lib/supabase/admin';
import { createLogger } from '@/lib/logger';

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
}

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
    const messages = rows.slice(0, 100).map((r) => ({
      to: r.expo_push_token,
      title: payload.title,
      body: payload.body,
      // La app abre este enlace (el seguimiento con la llave) al tocar el aviso.
      data: { url: payload.url ?? '', orderId },
      sound: 'default' as const,
      priority: 'high' as const,
      channelId: APP_ORDER_CHANNEL,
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

/** Canal de Android para los avisos de pedido: lo crea la app con este mismo id. */
export const APP_ORDER_CHANNEL = 'order-updates';

export function getStatusPushPayload(
  status: string,
  orderNumber: string,
  restaurantName: string,
  trackingUrl: string,
  locale: string,
  orderType?: string,
): PushPayload {
  const en = locale === 'en';

  const readyBody = (() => {
    if (orderType === 'delivery') return en ? `Order #${orderNumber} is ready — driver picking up soon` : `Pedido #${orderNumber} listo — el repartidor lo tomará pronto`;
    if (orderType === 'pickup') return en ? `Order #${orderNumber} is ready for pickup!` : `¡Pedido #${orderNumber} listo para recoger!`;
    return en ? `Order #${orderNumber} is ready — coming to your table` : `Pedido #${orderNumber} listo — ya te lo llevamos`;
  })();

  const statusMessages: Record<string, { title: string; body: string }> = {
    confirmed: {
      title: en ? `✅ Order confirmed!` : `✅ ¡Pedido confirmado!`,
      body: en ? `${restaurantName} confirmed your order #${orderNumber}` : `${restaurantName} confirmó tu pedido #${orderNumber}`,
    },
    preparing: {
      title: en ? `👨‍🍳 Preparing your order` : `👨‍🍳 Preparando tu pedido`,
      body: en ? `${restaurantName} is preparing order #${orderNumber}` : `${restaurantName} está preparando tu pedido #${orderNumber}`,
    },
    ready: {
      title: en ? `🔔 Your order is ready!` : `🔔 ¡Tu pedido está listo!`,
      body: readyBody,
    },
    // Cron order-timeouts: pickup listo hace 20 min y el cliente no llegó.
    pickup_reminder: {
      title: en ? `🥡 Your order is waiting for you` : `🥡 Tu pedido te espera`,
      body: en ? `Order #${orderNumber} has been ready at ${restaurantName} for a while` : `El pedido #${orderNumber} está listo en ${restaurantName} hace un rato`,
    },
    out_for_delivery: {
      title: en ? `🛵 On its way!` : `🛵 ¡Va en camino!`,
      // Sin "en vivo": también sale con "Salió" del mostrador, sin GPS del repartidor.
      body: en ? `Your order #${orderNumber} left the restaurant and is on its way` : `Tu pedido #${orderNumber} salió y viene en camino`,
    },
    at_door: {
      title: en ? `🚪 Your driver is at the door` : `🚪 Tu repartidor está en la puerta`,
      body: en ? `Order #${orderNumber} has arrived!` : `¡Tu pedido #${orderNumber} llegó!`,
    },
    delivered: (() => {
      if (orderType === 'pickup') return {
        title: en ? `🥡 Order picked up!` : `🥡 ¡Pedido recogido!`,
        body: en ? `Order #${orderNumber} picked up. Enjoy!` : `Pedido #${orderNumber} recogido. ¡Buen provecho!`,
      };
      if (orderType === 'dine_in') return {
        title: en ? `🍽️ Order served!` : `🍽️ ¡Pedido servido!`,
        body: en ? `Order #${orderNumber} served. Enjoy your meal!` : `Pedido #${orderNumber} servido. ¡Buen provecho!`,
      };
      return {
        title: en ? `📦 Order delivered!` : `📦 ¡Pedido entregado!`,
        body: en ? `Order #${orderNumber} has been delivered. Enjoy!` : `Pedido #${orderNumber} entregado. ¡Buen provecho!`,
      };
    })(),
    cancelled: {
      title: en ? `❌ Order cancelled` : `❌ Pedido cancelado`,
      body: en ? `Order #${orderNumber} was cancelled` : `Pedido #${orderNumber} fue cancelado`,
    },
  };

  const msg = statusMessages[status] ?? {
    title: en ? `Order update` : `Actualización de pedido`,
    body: en ? `Your order #${orderNumber} status changed` : `Tu pedido #${orderNumber} fue actualizado`,
  };

  return { ...msg, url: trackingUrl, icon: '/icon-192.png', badge: '/icon-192.png' };
}
