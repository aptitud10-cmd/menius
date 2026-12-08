/**
 * Email al cliente cuando el restaurante responde su reseña (la PRIMERA vez;
 * editar la respuesta no vuelve a mandar nada — lo decide /api/tenant/reviews).
 *
 * Mismo diseño que los emails del pedido (emailKit de customer-email). El email
 * del cliente sale del pedido de la reseña (reviews.order_id → orders.customer_email):
 * la tabla reviews no guarda email. Sin pedido o sin email, no se manda nada.
 */
import { emailKit, esc, type CustomerEmailCtx, type BuiltEmail } from './customer-email';
import { loadCustomerEmailOrder, sendCustomerEmail } from './customer-email-data';
import { createLogger } from '@/lib/logger';

const { T, BODY, layout, heading, para, button, firstName } = emailKit;

const logger = createLogger('review-reply-email');

/** Largo máximo de la reseña citada en el email (la completa vive en el menú). */
const QUOTE_MAX = 220;

function shortQuote(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > QUOTE_MAX ? `${t.slice(0, QUOTE_MAX - 1).trimEnd()}…` : t;
}

function stars(rating: number): string {
  const n = Math.max(0, Math.min(5, Math.round(rating)));
  return '★'.repeat(n) + '☆'.repeat(5 - n);
}

export function buildReviewReplyEmail(
  ctx: CustomerEmailCtx,
  review: { rating: number; comment: string; response: string },
): BuiltEmail {
  const en = ctx.locale === 'en';
  const name = firstName(ctx.customerName);
  const rName = ctx.restaurant.name;
  const subject = en ? `${rName} replied to your review` : `${rName} respondió tu reseña`;
  const preheader = shortQuote(review.response).slice(0, 120);
  const quote = shortQuote(review.comment);

  const block = (label: string, body: string) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="soft" style="background:${T.soft};border-radius:14px;padding:12px 14px;">
<div class="sub" style="font-family:${BODY};font-size:11.5px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:${T.sub};">${label}</div>
<div class="ink" style="font-family:${BODY};font-size:14px;line-height:1.5;color:${T.ink};padding-top:4px;white-space:pre-line;">${body}</div>
</td></tr></table>`;

  const blocks = [
    `${heading(name
      ? (en ? `${esc(name)}, ${esc(rName)} replied to your review` : `${esc(name)}, ${esc(rName)} respondió tu reseña`)
      : (en ? `${esc(rName)} replied to your review` : `${esc(rName)} respondió tu reseña`))}<div style="height:6px;line-height:6px;">&nbsp;</div>${para(en ? 'Thanks for taking the time to rate your order.' : 'Gracias por tomarte el tiempo de calificar tu pedido.')}`,
    block(
      en ? 'Your review' : 'Tu reseña',
      `<span style="color:#F5A524;letter-spacing:1px;">${stars(review.rating)}</span>${quote ? `<br>“${esc(quote)}”` : ''}`,
    ),
    block(en ? `Reply from ${esc(rName)}` : `Respuesta de ${esc(rName)}`, esc(review.response.trim())),
    button(ctx.menuUrl, en ? 'View menu' : 'Ver el menú'),
  ];
  return { subject, preheader, html: layout(ctx, { preheader, title: subject, blocks }) };
}

/**
 * Carga el pedido de la reseña y le manda el email al cliente. Nunca lanza:
 * se llama después de guardar la respuesta y no debe romper ese guardado.
 */
export async function sendReviewReplyEmail(params: {
  orderId: string;
  restaurantId: string;
  reviewId: string;
  rating: number;
  comment: string;
  response: string;
}): Promise<void> {
  try {
    const order = await loadCustomerEmailOrder(params.orderId);
    // Mismo pedido de la misma tienda; sin email del cliente o con avisos apagados, nada.
    if (!order || order.restaurantId !== params.restaurantId) return;
    if (!order.customerEmail || !order.notificationsOn) return;
    const email = buildReviewReplyEmail(order.ctx, {
      rating: params.rating,
      comment: params.comment,
      response: params.response,
    });
    const ok = await sendCustomerEmail(order, email, {
      tags: [{ name: 'category', value: 'review_reply' }],
    });
    if (!ok) logger.warn('review reply email not sent', { reviewId: params.reviewId });
  } catch (err: unknown) {
    logger.error('review reply email failed', {
      reviewId: params.reviewId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
