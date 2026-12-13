/**
 * Email notification service — Resend.
 * Requires: RESEND_API_KEY env var.
 *
 * Design system (2026):
 *  - Max 600px, table-based layout for Outlook compatibility
 *  - Restaurant name as primary brand; MENIUS as "Powered by" in footer
 *  - Neutral white card on #f4f4f5 background
 *  - Status-color accent strips (no flat emoji-only headers)
 *  - Full item details: variant, modifiers, extras, notes
 */

import { createLogger, maskEmail } from "@/lib/logger";
import { captureError } from "@/lib/error-reporting";
import { regionPlanPriceLine, type PriceRegion } from "@/lib/pricing-regions";

const logger = createLogger("email");

// ---------- Types ----------

export interface OrderEmailItem {
  name: string;
  qty: number;
  price: string; // formatted string
  variant?: string;
  modifiers?: string[]; // e.g. ["Sin cebolla", "Extra queso"]
  extras?: string[]; // e.g. ["Papa extra (+$20)"]
  notes?: string;
}

interface EmailMessage {
  to: string;
  from?: string; // overrides default sender
  replyTo?: string; // reply-to address
  subject: string;
  html: string;
  /** Headers extra (p. ej. List-Unsubscribe en los emails de marketing). */
  headers?: Record<string, string>;
  /** Etiquetas de Resend (categoría, restaurante) para filtrar en su panel. */
  tags?: { name: string; value: string }[];
  /**
   * Llave de idempotencia de Resend (header Idempotency-Key, dura 24 h): la
   * misma llave no manda el email dos veces aunque el cron se reintente.
   */
  idempotencyKey?: string;
}

// ---------- HTML escaping ----------

function esc(s: string | null | undefined): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// ---------- Transport ----------

/** Tipo de email para los logs (el tag "category"), nunca el asunto. */
function emailCategory(tags?: { name: string; value: string }[]): string {
  return tags?.find((t) => t.name === "category")?.value ?? "untagged";
}

/** "validation_error: Invalid `to` field" a partir del JSON de Resend, con los emails tapados. */
export function resendErrorSummary(body: string): string {
  let text = body;
  try {
    const j = JSON.parse(body) as { name?: unknown; message?: unknown };
    text = [j.name, j.message].filter((x) => typeof x === "string" && x).join(": ") || body;
  } catch {
    /* no era JSON: se usa el texto, recortado */
  }
  return text
    .replace(/[^\s@<>"',;:()]+@[^\s@<>"',;:()]+/g, (m) => maskEmail(m) ?? "[email]")
    .slice(0, 200);
}

export async function sendEmail({
  to,
  from,
  replyTo,
  subject,
  html,
  headers,
  tags,
  idempotencyKey,
}: EmailMessage): Promise<boolean> {
  const apiKey = (process.env.RESEND_API_KEY ?? "").trim();
  if (!apiKey) {
    logger.error("RESEND_API_KEY not configured — emails will not be sent");
    return false;
  }

  // ADMIN_EMAIL puede ser una lista "a@x.com,b@x.com" (regla 10): cada
  // dirección va como destinatario propio. Antes iba entera como una sola y
  // Resend rechazaba el envío (soporte, registro nuevo, alertas de salud).
  const recipients = String(to ?? "").split(",").map((e) => e.trim()).filter(Boolean);
  if (recipients.length === 0) {
    logger.error("sendEmail without recipient", { category: emailCategory(tags) });
    return false;
  }
  const maskedTo = recipients.map((e) => maskEmail(e)).join(",");
  // Sin el asunto: lleva nombres de clientes y repartidores ("Nuevo pedido — Ana").
  logger.info("Sending email", { category: emailCategory(tags), to: maskedTo });

  try {
    const payload: Record<string, unknown> = {
      from: from ?? "MENIUS <noreply@menius.app>",
      to: recipients,
      subject,
      html,
    };
    if (replyTo) payload.reply_to = [replyTo];
    if (headers && Object.keys(headers).length) payload.headers = headers;
    if (tags?.length) payload.tags = tags;

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey.slice(0, 256) } : {}),
      },
      body: JSON.stringify(payload),
      // Sin tope, un Resend colgado dejaba colgada la función que lo esperaba.
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      // Solo el tipo de error de Resend, sin el cuerpo entero: puede repetir
      // direcciones y datos del email.
      const errBody = await res.text();
      const reason = resendErrorSummary(errBody);
      // 409 con llave de idempotencia = ese email ya salió (o está saliendo) en
      // las últimas 24 h; el reintento traía otro contenido (p. ej. otra nota
      // de la IA). No es un error: no se manda dos veces y no se avisa a Sentry.
      if (idempotencyKey && res.status === 409) {
        logger.info("Email already sent (idempotency key)", { category: emailCategory(tags), reason });
        return true;
      }
      logger.error("Resend HTTP error", {
        status: res.status,
        to: maskedTo,
        reason,
        category: emailCategory(tags),
      });
      captureError(new Error(`Resend HTTP ${res.status}: ${reason}`), {
        context: "sendEmail",
        to: maskedTo,
      });
      return false;
    }
    const body = await res.json().catch(() => ({}));
    logger.info("Email sent", {
      to: maskedTo,
      id: (body as Record<string, unknown>)?.id ?? "unknown",
    });
    return true;
  } catch (err) {
    logger.error("Network error sending email", {
      to: maskedTo,
      error: err instanceof Error ? err.message : String(err),
    });
    captureError(err, { context: "sendEmail", to: maskedTo });
    return false;
  }
}

// ---------- Shared shell ----------

function shell(
  accentColor: string,
  headerContent: string,
  bodyContent: string,
  footerContent: string,
) {
  return `<!DOCTYPE html>
<html lang="und" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title></title>
  <!--[if mso]><style>body,table,td,p,a{font-family:Arial,Helvetica,sans-serif !important;}</style><![endif]-->
  <style>
    @media (prefers-color-scheme: dark) {
      body, .email-bg { background-color:#1a1a2e !important; }
      .email-card { background-color:#16213e !important; }
      .email-text { color:#e2e8f0 !important; }
      .email-muted { color:#94a3b8 !important; }
      .email-footer { border-top-color:#2d3748 !important; }
      .email-divider { background-color:#2d3748 !important; }
      a { color:#a78bfa !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" class="email-bg" style="background-color:#f4f4f5;">
  <tr>
    <td align="center" style="padding:32px 16px 40px;">

      <!-- Wrapper -->
      <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="600" style="max-width:600px;width:100%;">

        <!-- Colour accent bar -->
        <tr>
          <td height="5" style="background-color:${accentColor};border-radius:8px 8px 0 0;font-size:0;line-height:0;">&nbsp;</td>
        </tr>

        <!-- Card -->
        <tr>
          <td class="email-card" style="background-color:#ffffff;border-radius:0 0 16px 16px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.06);">

            <!-- Header -->
            ${headerContent}

            <!-- Body -->
            <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
              <tr><td style="padding:28px 32px 0;">
                ${bodyContent}
              </td></tr>
            </table>

            <!-- Footer inside card -->
            <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
              <tr><td class="email-footer" style="padding:24px 32px 28px;border-top:1px solid #f0f0f0;margin-top:24px;">
                <p style="margin:0;font-size:11px;color:#9ca3af;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;line-height:1.6;">
                  ${footerContent}
                </p>
              </td></tr>
            </table>

          </td>
        </tr>

        <!-- Bottom spacer -->
        <tr><td height="32">&nbsp;</td></tr>

        <!-- Powered by MENIUS -->
        <tr>
          <td align="center">
            <p style="margin:0;font-size:11px;color:#9ca3af;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
              Powered by <a href="https://menius.app" style="color:#7c3aed;text-decoration:none;font-weight:600;">MENIUS</a>
              &nbsp;·&nbsp; Digital menus &amp; orders for restaurants
            </p>
          </td>
        </tr>

      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
}

// ---------- MENIUS brand logo header ----------

function meniusLogoHeader(): string {
  return `
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
    <tr>
      <td align="center" style="padding:28px 32px 20px;border-bottom:1px solid #f0f0f0;">
        <span style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:22px;font-weight:800;color:#7c3aed;letter-spacing:-0.5px;">MENIUS</span>
      </td>
    </tr>
  </table>`;
}

// ---------- Helpers ----------

function itemsTable(items: OrderEmailItem[], currency?: string): string {
  if (!items.length) return "";

  const rows = items
    .map((item) => {
      const subLines: string[] = [];
      if (item.variant)
        subLines.push(
          `<span style="color:#6b7280;">${esc(item.variant)}</span>`,
        );
      if (item.modifiers?.length) {
        subLines.push(
          ...item.modifiers.map(
            (m) => `<span style="color:#6b7280;">· ${esc(m)}</span>`,
          ),
        );
      }
      if (item.extras?.length) {
        subLines.push(
          ...item.extras.map(
            (e) => `<span style="color:#7c3aed;">+ ${esc(e)}</span>`,
          ),
        );
      }
      if (item.notes) {
        subLines.push(`<em style="color:#d97706;">"${esc(item.notes)}"</em>`);
      }

      return `
    <tr>
      <td style="padding:10px 0 10px;border-bottom:1px solid #f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;vertical-align:top;">
        <span style="font-size:14px;font-weight:600;color:#111827;">${esc(String(item.qty))}&times;&nbsp;${esc(item.name)}</span>
        ${subLines.length ? `<br/><span style="font-size:12px;line-height:1.8;">${subLines.join("<br/>")}</span>` : ""}
      </td>
      <td style="padding:10px 0 10px;border-bottom:1px solid #f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;text-align:right;vertical-align:top;white-space:nowrap;">
        <span style="font-size:14px;font-weight:600;color:#111827;">${item.price}</span>
      </td>
    </tr>`;
    })
    .join("");

  return `
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
    ${rows}
  </table>`;
}

function ctaButton(href: string, label: string, color: string): string {
  return `
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" style="margin:28px auto 0;">
    <tr>
      <td align="center" style="border-radius:12px;background-color:${color};">
        <a href="${href}" target="_blank"
          style="display:inline-block;padding:14px 36px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;letter-spacing:-0.01em;">
          ${label}
        </a>
      </td>
    </tr>
  </table>`;
}

function pill(text: string, bg: string, color: string): string {
  return `<span style="display:inline-block;padding:3px 10px;border-radius:999px;background-color:${bg};color:${color};font-size:12px;font-weight:600;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">${text}</span>`;
}

function metaRow(label: string, value: string): string {
  return `
  <tr>
    <td style="padding:7px 0;font-size:13px;color:#6b7280;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;width:120px;vertical-align:top;">${label}</td>
    <td style="padding:7px 0;font-size:13px;color:#111827;font-weight:600;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;vertical-align:top;">${value}</td>
  </tr>`;
}

// ---------- New Order Alert (restaurant owner) ----------

export function buildOwnerNewOrderEmail(params: {
  orderNumber: string;
  restaurantName: string;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  orderType: string;
  deliveryAddress?: string | null;
  total: string;
  items: OrderEmailItem[];
  dashboardUrl: string;
  notes?: string | null;
  tableNumber?: string | null;
  /** ISO time of a scheduled order (null/undefined = as soon as possible). */
  scheduledFor?: string | null;
  locale?: string;
  /** Zona del restaurante: el servidor corre en UTC (12:31 para un pedido de las 07:31 en NY). */
  timezone?: string;
}): string {
  const {
    timezone,
    orderNumber,
    restaurantName,
    customerName,
    customerPhone,
    customerEmail,
    orderType,
    deliveryAddress,
    total,
    items,
    dashboardUrl,
    notes,
    tableNumber,
    scheduledFor,
    locale,
  } = params;
  const en = locale === "en";

  const orderTypeLabels: Record<
    string,
    { en: string; es: string; color: string; bg: string }
  > = {
    dine_in: {
      en: "Dine-in",
      es: "En restaurante",
      color: "#7c3aed",
      bg: "#f3f0ff",
    },
    pickup: {
      en: "Pickup",
      es: "Para recoger",
      color: "#0891b2",
      bg: "#ecfeff",
    },
    delivery: {
      en: "Delivery",
      es: "Delivery",
      color: "#059669",
      bg: "#f0fdf4",
    },
  };
  const ot = orderTypeLabels[orderType] ?? {
    en: orderType,
    es: orderType,
    color: "#6b7280",
    bg: "#f4f4f5",
  };

  let now: string;
  try {
    now = new Date().toLocaleTimeString(en ? "en-US" : "es-MX", {
      hour: "2-digit",
      minute: "2-digit",
      ...(timezone ? { timeZone: timezone } : {}),
    });
  } catch {
    // zona inválida guardada en la DB: hora del servidor antes que romper el email
    now = new Date().toLocaleTimeString(en ? "en-US" : "es-MX", { hour: "2-digit", minute: "2-digit" });
  }

  const header = `
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color:#111827;">
    <tr>
      <td style="padding:24px 32px;">
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
          <tr>
            <td style="vertical-align:middle;">
              <p style="margin:0 0 2px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;color:#9ca3af;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
                ${esc(restaurantName)}
              </p>
              <p style="margin:0;font-size:20px;font-weight:800;color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
                🔔 ${en ? "New order!" : "¡Nuevo pedido!"}
              </p>
            </td>
            <td style="text-align:right;vertical-align:middle;">
              <p style="margin:0;font-size:13px;color:#9ca3af;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">${now}</p>
              <p style="margin:4px 0 0;font-family:monospace;font-size:13px;color:#d1d5db;background:#374151;padding:3px 8px;border-radius:6px;display:inline-block;">#${esc(orderNumber)}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>`;

  const metaRows: string[] = [
    metaRow(en ? "Customer" : "Cliente", esc(customerName)),
  ];
  if (customerPhone)
    metaRows.push(
      metaRow(
        en ? "Phone" : "Teléfono",
        `<a href="tel:${esc(customerPhone)}" style="color:#7c3aed;text-decoration:none;">${esc(customerPhone)}</a>`,
      ),
    );
  if (customerEmail) metaRows.push(metaRow("Email", esc(customerEmail)));
  metaRows.push(
    metaRow(en ? "Type" : "Tipo", pill(en ? ot.en : ot.es, ot.bg, ot.color)),
  );
  if (scheduledFor) {
    let when = scheduledFor;
    try {
      when = new Date(scheduledFor).toLocaleString(en ? "en-US" : "es-MX", {
        weekday: "long", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
        ...(timezone ? { timeZone: timezone } : {}),
      });
    } catch {
      /* invalid zone: raw ISO is still better than nothing */
    }
    metaRows.push(
      metaRow(
        en ? "Scheduled for" : "Programado para",
        `<strong style="color:#b45309;">${esc(when)}</strong>`,
      ),
    );
  }
  if (tableNumber)
    metaRows.push(metaRow(en ? "Table" : "Mesa", esc(tableNumber)));
  if (orderType === "delivery" && deliveryAddress)
    metaRows.push(
      metaRow(
        en ? "Delivery address" : "Dirección de entrega",
        esc(deliveryAddress),
      ),
    );
  if (notes)
    metaRows.push(
      metaRow(
        en ? "Notes" : "Notas",
        `<em style="color:#d97706;">"${esc(notes)}"</em>`,
      ),
    );

  const body = `
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom:24px;">
    ${metaRows.join("")}
  </table>

  <p style="margin:0 0 12px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#9ca3af;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    ${en ? "Items ordered" : "Productos"}
  </p>

  ${itemsTable(items)}

  <!-- Total -->
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-top:4px;border-top:2px solid #f3f4f6;">
    <tr>
      <td style="padding:16px 0 0;font-size:16px;font-weight:700;color:#111827;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">Total</td>
      <td style="padding:16px 0 0;text-align:right;font-size:22px;font-weight:800;color:#059669;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">${total}</td>
    </tr>
  </table>

  ${ctaButton(dashboardUrl, en ? "⚡ Open in dashboard" : "⚡ Abrir en el dashboard", "#111827")}`;

  const footer = `${en ? "Automatic notification from MENIUS for" : "Notificación automática de MENIUS para"} <strong style="color:#111827;">${esc(restaurantName)}</strong>.`;

  return shell("#111827", header, body, footer);
}

// ---------- Welcome (restaurant owner) ----------

export function buildWelcomeEmail(params: {
  ownerName: string;
  restaurantName: string;
  dashboardUrl: string;
  menuUrl: string;
  locale?: string;
}): string {
  const { ownerName, restaurantName, dashboardUrl, menuUrl, locale } = params;
  const en = locale === "en";

  const steps = en
    ? [
        {
          n: "1",
          t: "Complete your menu",
          d: "Add your products, photos, and prices.",
        },
        {
          n: "2",
          t: "Set up your tables",
          d: "Generate QR codes for each table.",
        },
        {
          n: "3",
          t: "Share & go live",
          d: "Share your link and start receiving orders.",
        },
      ]
    : [
        {
          n: "1",
          t: "Completa tu menú",
          d: "Agrega tus productos, fotos y precios.",
        },
        {
          n: "2",
          t: "Configura tus mesas",
          d: "Genera los códigos QR para cada mesa.",
        },
        {
          n: "3",
          t: "Comparte y lanza",
          d: "Comparte tu enlace y empieza a recibir pedidos.",
        },
      ];

  const stepsHtml = steps
    .map(
      (s) => `
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom:12px;">
    <tr>
      <td style="width:32px;vertical-align:top;padding-top:2px;">
        <div style="width:24px;height:24px;border-radius:50%;background-color:#7c3aed;text-align:center;line-height:24px;">
          <span style="color:#fff;font-size:12px;font-weight:700;">${s.n}</span>
        </div>
      </td>
      <td style="padding-left:12px;vertical-align:top;">
        <p style="margin:0 0 2px;font-size:14px;font-weight:700;color:#111827;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">${s.t}</p>
        <p style="margin:0;font-size:13px;color:#6b7280;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">${s.d}</p>
      </td>
    </tr>
  </table>`,
    )
    .join("");

  const header =
    meniusLogoHeader() +
    `
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
    <tr>
      <td style="padding:36px 32px 28px;text-align:center;border-bottom:1px solid #f0f0f0;">
        <p style="margin:0 0 16px;font-size:40px;line-height:1;">🎉</p>
        <p style="margin:0 0 4px;font-size:22px;font-weight:800;color:#111827;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;letter-spacing:-0.02em;">
          ${en ? "Welcome to MENIUS!" : "¡Bienvenido a MENIUS!"}
        </p>
        <p style="margin:4px 0 0;font-size:14px;color:#7c3aed;font-weight:600;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
          ${esc(restaurantName)}
        </p>
      </td>
    </tr>
  </table>`;

  const body = `
  <p style="margin:0 0 24px;font-size:15px;color:#374151;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;line-height:1.6;">
    ${
      en
        ? `Hi <strong>${esc(ownerName)}</strong> — your restaurant is now live on MENIUS. You have <strong>14 days of Pro free</strong> — no credit card required. When the trial ends you can subscribe to Pro or keep using the Free plan.`
        : `Hola <strong>${esc(ownerName)}</strong> — tu restaurante ya está activo en MENIUS. Tienes <strong>14 días de Pro gratis</strong>, sin tarjeta de crédito. Al terminar la prueba puedes suscribirte a Pro o seguir con el plan Gratis.`
    }
  </p>

  <!-- Trial badge -->
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom:28px;">
    <tr>
      <td style="background-color:#f3f0ff;border-radius:12px;padding:16px 20px;border-left:4px solid #7c3aed;">
        <p style="margin:0;font-size:14px;font-weight:700;color:#7c3aed;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
          ${en ? "✨ 14-day Pro trial · No credit card" : "✨ Prueba de Pro por 14 días · Sin tarjeta"}
        </p>
        <p style="margin:4px 0 0;font-size:12px;color:#6b7280;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
          ${en ? "Digital menu · Real-time orders · QR codes · Analytics · Email notifications" : "Menú digital · Pedidos en tiempo real · QR codes · Analytics · Notificaciones por email"}
        </p>
      </td>
    </tr>
  </table>

  <p style="margin:0 0 16px;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#9ca3af;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    ${en ? "Get started in 3 steps" : "Empieza en 3 pasos"}
  </p>

  ${stepsHtml}

  ${ctaButton(dashboardUrl, en ? "🚀 Go to my dashboard" : "🚀 Ir a mi dashboard", "#7c3aed")}

  <p style="margin:16px 0 0;text-align:center;font-size:13px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <a href="${menuUrl}" style="color:#7c3aed;text-decoration:none;font-weight:600;">${en ? "Preview my public menu →" : "Ver mi menú público →"}</a>
  </p>`;

  const footer = `${en ? "Questions? Reply to this email and we'll help you." : "¿Tienes dudas? Responde este correo y te ayudamos."}`;

  return shell("#7c3aed", header, body, footer);
}

// ---------- Trial Ending (restaurant owner) ----------

export function buildTrialEndingEmail(params: {
  ownerName: string;
  restaurantName: string;
  daysLeft: number;
  billingUrl: string;
  locale?: string;
  /**
   * Ya se suscribió durante la prueba (tarjeta en Stripe, cobro automático):
   * no se le pide "suscríbete", se le avisa cuándo y cuánto se cobra.
   */
  subscribed?: { chargeDateLabel: string; amountLabel: string };
  /** Región de precio del restaurante (regionForCountry(country_code)); sin ella, la de EE. UU. */
  priceRegion?: PriceRegion;
}): string {
  const { ownerName, restaurantName, daysLeft, billingUrl, locale, subscribed, priceRegion } = params;
  const en = locale === "en";
  const planPriceLine = regionPlanPriceLine(priceRegion ?? "us", en ? "en" : "es");
  if (subscribed) return buildTrialEndingSubscribedEmail({ ownerName, restaurantName, billingUrl, en, ...subscribed });

  const urgent = daysLeft <= 1;
  const accentColor = urgent ? "#dc2626" : "#d97706";
  const icon = urgent ? "🚨" : "⏰";
  const titleEn = urgent
    ? "Your trial ends tomorrow"
    : `Your trial ends in ${daysLeft} days`;
  const titleEs = urgent
    ? "Tu prueba termina mañana"
    : `Tu prueba termina en ${daysLeft} días`;

  const header =
    meniusLogoHeader() +
    `
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
    <tr>
      <td style="padding:36px 32px 28px;text-align:center;border-bottom:1px solid #f0f0f0;">
        <p style="margin:0 0 12px;font-size:40px;line-height:1;">${icon}</p>
        <p style="margin:0 0 4px;font-size:20px;font-weight:800;color:${accentColor};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">${en ? titleEn : titleEs}</p>
        <p style="margin:0;font-size:13px;color:#9ca3af;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">${esc(restaurantName)}</p>
      </td>
    </tr>
  </table>`;

  const body = `
  <p style="margin:0 0 24px;font-size:15px;color:#374151;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;line-height:1.6;">
    ${
      en
        ? `Hi <strong>${esc(ownerName)}</strong> — your 14-day Pro trial is ending. Subscribe to Pro to keep pickup, delivery, online payments, analytics and more. You keep your remaining trial days.`
        : `Hola <strong>${esc(ownerName)}</strong> — tu prueba de 14 días de Pro está por terminar. Suscríbete a Pro para conservar pickup, delivery, pagos online, analytics y más. Mantienes los días de prueba que te quedan.`
    }
  </p>

  <!-- Warning box -->
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom:24px;">
    <tr>
      <td style="background-color:#fef3c7;border-radius:12px;padding:16px 20px;border-left:4px solid #d97706;">
        <p style="margin:0;font-size:13px;color:#92400e;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;line-height:1.6;">
          ${
            en
              ? "If you don't subscribe, your account moves to the Free plan: your menu stays online, but only with up to 15 products, dine-in orders paid in cash, and no pickup, delivery, online payments or analytics."
              : "Si no te suscribes, tu cuenta pasa al plan Gratis: tu menú sigue en línea, pero con hasta 15 productos, solo pedidos en mesa pagados en efectivo y sin pickup, delivery, pagos online ni analytics."
          }
        </p>
      </td>
    </tr>
  </table>

  ${ctaButton(billingUrl, en ? "⚡ Subscribe to Pro" : "⚡ Suscribirme a Pro", accentColor)}

  <!-- Plan hint -->
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-top:20px;">
    <tr>
      <td style="background-color:#f9fafb;border-radius:12px;padding:16px 20px;text-align:center;">
        <p style="margin:0;font-size:13px;font-weight:700;color:#111827;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
          ${en ? "Pro plan" : "Plan Pro"} · ${planPriceLine}
        </p>
        <p style="margin:4px 0 0;font-size:12px;color:#6b7280;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
          ${en ? "Pickup & delivery · Online payments (0% MENIUS commission) · Analytics · Up to 5 users" : "Pickup y delivery · Pagos online (0% de comisión de MENIUS) · Analytics · Hasta 5 usuarios"}
        </p>
      </td>
    </tr>
  </table>`;

  const footer = `MENIUS &nbsp;·&nbsp; <a href="${billingUrl}" style="color:#7c3aed;text-decoration:none;">${en ? "Manage subscription" : "Gestionar suscripción"}</a>`;

  return shell(accentColor, header, body, footer);
}

/** Variante para quien ya se suscribió: aviso de cobro, sin "suscríbete" ni plan Gratis. */
function buildTrialEndingSubscribedEmail(p: {
  ownerName: string;
  restaurantName: string;
  billingUrl: string;
  en: boolean;
  chargeDateLabel: string;
  amountLabel: string;
}): string {
  const { ownerName, restaurantName, billingUrl, en, chargeDateLabel, amountLabel } = p;
  const accentColor = "#7c3aed";
  const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const header =
    meniusLogoHeader() +
    `
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
    <tr>
      <td style="padding:36px 32px 28px;text-align:center;border-bottom:1px solid #f0f0f0;">
        <p style="margin:0 0 4px;font-size:20px;font-weight:800;color:#111827;font-family:${font};">${en ? `Your trial ends on ${esc(chargeDateLabel)}` : `Tu prueba termina el ${esc(chargeDateLabel)}`}</p>
        <p style="margin:0;font-size:13px;color:#9ca3af;font-family:${font};">${esc(restaurantName)}</p>
      </td>
    </tr>
  </table>`;

  const body = `
  <p style="margin:0 0 20px;font-size:15px;color:#374151;font-family:${font};line-height:1.6;">
    ${
      en
        ? `Hi <strong>${esc(ownerName)}</strong> — you're already subscribed to Pro. On <strong>${esc(chargeDateLabel)}</strong> we'll charge <strong>${esc(amountLabel)}</strong> to the card you added. You don't need to do anything.`
        : `Hola <strong>${esc(ownerName)}</strong> — ya estás suscrito a Pro. El <strong>${esc(chargeDateLabel)}</strong> cobramos <strong>${esc(amountLabel)}</strong> a la tarjeta que registraste. No tienes que hacer nada.`
    }
  </p>
  <p style="margin:0 0 24px;font-size:13px;color:#6b7280;font-family:${font};line-height:1.6;">
    ${
      en
        ? "If you'd rather not continue, cancel before that date from Billing and you won't be charged."
        : "Si prefieres no seguir, cancela antes de esa fecha desde Facturación y no se te cobra."
    }
  </p>

  ${ctaButton(billingUrl, en ? "View my subscription" : "Ver mi suscripción", accentColor)}
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"><tr><td style="height:16px;line-height:16px;font-size:0;">&nbsp;</td></tr></table>`;

  const footer = `MENIUS &nbsp;·&nbsp; <a href="${billingUrl}" style="color:#7c3aed;text-decoration:none;">${en ? "Manage subscription" : "Gestionar suscripción"}</a>`;

  return shell(accentColor, header, body, footer);
}

// ---------- Suscripción: alta y cancelación (dueño) ----------

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function titleBlock(title: string, restaurantName: string): string {
  return (
    meniusLogoHeader() +
    `
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
    <tr>
      <td style="padding:36px 32px 28px;text-align:center;border-bottom:1px solid #f0f0f0;">
        <p style="margin:0 0 4px;font-size:20px;font-weight:800;color:#111827;font-family:${FONT};">${title}</p>
        <p style="margin:0;font-size:13px;color:#9ca3af;font-family:${FONT};">${esc(restaurantName)}</p>
      </td>
    </tr>
  </table>`
  );
}

function grayBox(html: string): string {
  return `
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom:8px;">
    <tr>
      <td style="background-color:#f9fafb;border-radius:12px;padding:16px 20px;">
        <p style="margin:0;font-size:13px;color:#374151;font-family:${FONT};line-height:1.6;">${html}</p>
      </td>
    </tr>
  </table>`;
}

/**
 * Confirmación de alta a Pro. `trialing`: se suscribió durante la prueba y el
 * primer cobro es al terminarla (dateLabel); si no, ya se cobró y dateLabel es
 * el próximo cobro.
 */
export function buildProActivatedEmail(params: {
  restaurantName: string;
  billingUrl: string;
  locale?: string;
  amountLabel: string;
  dateLabel: string;
  trialing: boolean;
}): string {
  const { restaurantName, billingUrl, locale, amountLabel, dateLabel, trialing } = params;
  const en = locale === "en";
  const accentColor = "#7c3aed";
  const name = `<strong>${esc(restaurantName)}</strong>`;
  const amount = `<strong>${esc(amountLabel)}</strong>`;
  const date = `<strong>${esc(dateLabel)}</strong>`;

  const title = trialing
    ? (en ? "You subscribed to Pro" : "Te suscribiste a Pro")
    : (en ? "You're on Pro" : "Ya eres Pro");

  const lead = trialing
    ? (en
      ? `Hi ${name} — your subscription to Pro is confirmed. Your trial continues until ${date}; that day we'll charge ${amount} to the card you added.`
      : `Hola ${name} — tu suscripción a Pro quedó confirmada. Tu prueba sigue hasta el ${date}; ese día cobramos ${amount} a la tarjeta que registraste.`)
    : (en
      ? `Hi ${name} — your Pro plan is active. We charged ${amount} to your card. Your next charge is on ${date}.`
      : `Hola ${name} — tu plan Pro está activo. Cobramos ${amount} a tu tarjeta. Tu próximo cobro es el ${date}.`);

  const fine = trialing
    ? (en
      ? "If you cancel before that date from Billing, you won't be charged."
      : "Si cancelas antes de esa fecha desde Facturación, no se te cobra.")
    : (en
      ? "You can see your invoices or cancel any time from Billing."
      : "Puedes ver tus facturas o cancelar cuando quieras desde Facturación.");

  const body = `
  <p style="margin:0 0 20px;font-size:15px;color:#374151;font-family:${FONT};line-height:1.6;">${lead}</p>
  ${grayBox(
    `<strong style="color:#111827;">${en ? "Included in Pro" : "Incluido en Pro"}</strong><br />` +
      (en
        ? "Pickup &amp; delivery · Online payments (0% MENIUS commission) · Analytics · Up to 5 users"
        : "Pickup y delivery · Pagos online (0% de comisión de MENIUS) · Analytics · Hasta 5 usuarios"),
  )}
  <p style="margin:16px 0 0;font-size:13px;color:#6b7280;font-family:${FONT};line-height:1.6;">${fine}</p>

  ${ctaButton(billingUrl, en ? "View my subscription" : "Ver mi suscripción", accentColor)}
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"><tr><td style="height:16px;line-height:16px;font-size:0;">&nbsp;</td></tr></table>`;

  const footer = `${en ? "Questions? Reply to this email and we'll help you." : "¿Tienes dudas? Responde este correo y te ayudamos."}`;

  return shell(accentColor, titleBlock(title, restaurantName), body, footer);
}

/**
 * Cancelación. `scheduled`: canceló y sigue con Pro hasta untilLabel.
 * `ended`: la suscripción ya terminó y la cuenta está en el plan Gratis.
 */
export function buildSubscriptionCanceledEmail(params: {
  restaurantName: string;
  billingUrl: string;
  locale?: string;
  mode: "scheduled" | "ended";
  untilLabel?: string;
}): string {
  const { restaurantName, billingUrl, locale, mode, untilLabel } = params;
  const en = locale === "en";
  const accentColor = "#7c3aed";
  const name = `<strong>${esc(restaurantName)}</strong>`;
  const scheduled = mode === "scheduled" && !!untilLabel;
  const until = `<strong>${esc(untilLabel)}</strong>`;

  const title = scheduled
    ? (en ? "You canceled your subscription" : "Cancelaste tu suscripción")
    : (en ? "Your Pro subscription ended" : "Tu suscripción a Pro terminó");

  const lead = scheduled
    ? (en
      ? `Hi ${name} — we got your cancellation. You keep Pro until ${until}. After that you won't be charged again and your account moves to the Free plan.`
      : `Hola ${name} — recibimos tu cancelación. Sigues con Pro hasta el ${until}. Después de esa fecha no se te cobra nada más y tu cuenta pasa al plan Gratis.`)
    : (en
      ? `Hi ${name} — your Pro subscription was canceled and you won't be charged again. Your account is now on the Free plan.`
      : `Hola ${name} — tu suscripción a Pro se canceló y no se te cobra nada más. Tu cuenta ahora está en el plan Gratis.`);

  const freeBox = en
    ? "<strong style=\"color:#111827;\">On the Free plan</strong><br />Your menu stays online, with up to 15 products and dine-in orders paid in cash. No pickup, delivery, online payments or analytics. Your products, photos and settings are kept."
    : "<strong style=\"color:#111827;\">En el plan Gratis</strong><br />Tu menú sigue en línea, con hasta 15 productos y pedidos en mesa pagados en efectivo. Sin pickup, delivery, pagos online ni analytics. Tus productos, fotos y configuración se guardan.";

  const fine = scheduled
    ? (en
      ? "Changed your mind? You can keep Pro from Billing before that date."
      : "¿Cambiaste de opinión? Puedes seguir con Pro desde Facturación antes de esa fecha.")
    : (en
      ? "You can come back to Pro any time from Billing."
      : "Puedes volver a Pro cuando quieras desde Facturación.");

  const body = `
  <p style="margin:0 0 20px;font-size:15px;color:#374151;font-family:${FONT};line-height:1.6;">${lead}</p>
  ${grayBox(freeBox)}
  <p style="margin:16px 0 0;font-size:13px;color:#6b7280;font-family:${FONT};line-height:1.6;">${fine}</p>

  ${ctaButton(billingUrl, scheduled ? (en ? "Keep Pro" : "Seguir con Pro") : (en ? "Back to Pro" : "Volver a Pro"), accentColor)}
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"><tr><td style="height:16px;line-height:16px;font-size:0;">&nbsp;</td></tr></table>`;

  const footer = `${en ? "Questions? Reply to this email and we'll help you." : "¿Tienes dudas? Responde este correo y te ayudamos."}`;

  return shell(accentColor, titleBlock(title, restaurantName), body, footer);
}

// ---------- Dunning / Failed Payment (restaurant owner) ----------

/**
 * Dunning sequence sent while a subscription is past_due.
 * stage: 1 = payment failed (day 0), 2 = reminder (day 1),
 *        3 = urgent / last chance (day 4), 4 = downgraded to free (day 7).
 */
export function buildDunningEmail(params: {
  ownerName: string;
  restaurantName: string;
  planName: string; // e.g. "Pro"
  billingUrl: string;
  stage: 1 | 2 | 3 | 4;
  graceDays: number; // total grace window (e.g. 7)
  locale?: string;
}): string {
  const {
    ownerName,
    restaurantName,
    planName,
    billingUrl,
    stage,
    graceDays,
    locale,
  } = params;
  const en = locale === "en";

  // Per-stage copy + accent. Escalates from soft amber to red, then neutral on downgrade.
  const stages: Record<
    number,
    {
      icon: string;
      color: string;
      box: string;
      boxText: string;
      boxBorder: string;
      titleEn: string;
      titleEs: string;
      leadEn: string;
      leadEs: string;
      boxEn: string;
      boxEs: string;
      ctaEn: string;
      ctaEs: string;
    }
  > = {
    1: {
      icon: "⚠️",
      color: "#d97706",
      box: "#fef3c7",
      boxText: "#92400e",
      boxBorder: "#d97706",
      titleEn: "Your payment failed",
      titleEs: "Tu pago no se pudo procesar",
      leadEn: `Hi <strong>${esc(ownerName)}</strong> — we couldn't process the payment for your <strong>${esc(planName)}</strong> plan. This usually means an expired card or insufficient funds.`,
      leadEs: `Hola <strong>${esc(ownerName)}</strong> — no pudimos procesar el pago de tu plan <strong>${esc(planName)}</strong>. Suele ser por una tarjeta vencida o fondos insuficientes.`,
      boxEn: `No rush — we'll keep your plan active and retry automatically. Update your card any time in the next ${graceDays} days to avoid interruption.`,
      boxEs: `Sin apuro — mantenemos tu plan activo y reintentaremos automáticamente. Actualiza tu tarjeta en los próximos ${graceDays} días para evitar interrupciones.`,
      ctaEn: "Update my card",
      ctaEs: "Actualizar mi tarjeta",
    },
    2: {
      icon: "⏰",
      color: "#d97706",
      box: "#fef3c7",
      boxText: "#92400e",
      boxBorder: "#d97706",
      titleEn: "Reminder: update your payment method",
      titleEs: "Recordatorio: actualiza tu método de pago",
      leadEn: `Hi <strong>${esc(ownerName)}</strong> — your <strong>${esc(planName)}</strong> payment is still pending. Your plan is active, but we haven't been able to charge your card yet.`,
      leadEs: `Hola <strong>${esc(ownerName)}</strong> — el pago de tu plan <strong>${esc(planName)}</strong> sigue pendiente. Tu plan está activo, pero aún no pudimos cobrar tu tarjeta.`,
      boxEn: `Update your card to keep ${esc(restaurantName)} on ${esc(planName)} without interruption.`,
      boxEs: `Actualiza tu tarjeta para mantener a ${esc(restaurantName)} en ${esc(planName)} sin interrupciones.`,
      ctaEn: "Update my card",
      ctaEs: "Actualizar mi tarjeta",
    },
    3: {
      icon: "🚨",
      color: "#dc2626",
      box: "#fee2e2",
      boxText: "#991b1b",
      boxBorder: "#dc2626",
      titleEn: "Last chance — your plan will downgrade soon",
      titleEs: "Última oportunidad — tu plan bajará pronto",
      leadEn: `Hi <strong>${esc(ownerName)}</strong> — we still can't process your <strong>${esc(planName)}</strong> payment. To keep your paid features, update your card now.`,
      leadEs: `Hola <strong>${esc(ownerName)}</strong> — todavía no podemos procesar el pago de tu plan <strong>${esc(planName)}</strong>. Para conservar tus funciones de pago, actualiza tu tarjeta ahora.`,
      boxEn: `In a few days ${esc(restaurantName)} will drop to the Free plan — your menu stays online, but you'll lose ${esc(planName)} features (delivery, extra staff, analytics, CRM).`,
      boxEs: `En pocos días ${esc(restaurantName)} pasará al plan Free — tu menú sigue online, pero perderás las funciones de ${esc(planName)} (delivery, staff adicional, analytics, CRM).`,
      ctaEn: "Keep my plan",
      ctaEs: "Conservar mi plan",
    },
    4: {
      icon: "📉",
      color: "#6b7280",
      box: "#f3f4f6",
      boxText: "#374151",
      boxBorder: "#9ca3af",
      titleEn: "Your account moved to the Free plan",
      titleEs: "Tu cuenta pasó al plan Free",
      leadEn: `Hi <strong>${esc(ownerName)}</strong> — since we couldn't process your payment, ${esc(restaurantName)} is now on the <strong>Free plan</strong>. Your menu and orders keep working.`,
      leadEs: `Hola <strong>${esc(ownerName)}</strong> — como no pudimos procesar tu pago, ${esc(restaurantName)} ahora está en el <strong>plan Free</strong>. Tu menú y pedidos siguen funcionando.`,
      boxEn: `Reactivate ${esc(planName)} any time by updating your payment method — your data and settings are exactly where you left them.`,
      boxEs: `Reactiva ${esc(planName)} cuando quieras actualizando tu método de pago — tus datos y configuración están intactos.`,
      ctaEn: `Reactivate ${esc(planName)}`,
      ctaEs: `Reactivar ${esc(planName)}`,
    },
  };

  const s = stages[stage];

  const header =
    meniusLogoHeader() +
    `
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
    <tr>
      <td style="padding:36px 32px 28px;text-align:center;border-bottom:1px solid #f0f0f0;">
        <p style="margin:0 0 12px;font-size:40px;line-height:1;">${s.icon}</p>
        <p style="margin:0 0 4px;font-size:20px;font-weight:800;color:${s.color};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">${en ? s.titleEn : s.titleEs}</p>
        <p style="margin:0;font-size:13px;color:#9ca3af;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">${esc(restaurantName)}</p>
      </td>
    </tr>
  </table>`;

  const body = `
  <p style="margin:0 0 24px;font-size:15px;color:#374151;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;line-height:1.6;">
    ${en ? s.leadEn : s.leadEs}
  </p>

  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom:24px;">
    <tr>
      <td style="background-color:${s.box};border-radius:12px;padding:16px 20px;border-left:4px solid ${s.boxBorder};">
        <p style="margin:0;font-size:13px;color:${s.boxText};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;line-height:1.6;">
          ${en ? s.boxEn : s.boxEs}
        </p>
      </td>
    </tr>
  </table>

  ${ctaButton(billingUrl, en ? s.ctaEn : s.ctaEs, s.color)}`;

  const footer = `MENIUS &nbsp;·&nbsp; <a href="${billingUrl}" style="color:#7c3aed;text-decoration:none;">${en ? "Manage subscription" : "Gestionar suscripción"}</a>`;

  return shell(s.color, header, body, footer);
}

// ---------- Social Post Digest (admin) ----------

export interface SocialPostDigestItem {
  platform: string;
  hook: string;
  caption: string;
  hashtags: string;
  cta: string;
  image_url?: string | null;
  image_idea?: string;
  best_time?: string;
  tip?: string;
}

const PLATFORM_EMOJI: Record<string, string> = {
  instagram: "📸",
  facebook: "👥",
  linkedin: "💼",
  twitter: "🐦",
  tiktok: "🎵",
};
const PLATFORM_COLOR: Record<string, string> = {
  instagram: "#E1306C",
  facebook: "#1877F2",
  linkedin: "#0A66C2",
  twitter: "#1DA1F2",
  tiktok: "#000000",
};

export function buildSocialPostDigestEmail(
  posts: SocialPostDigestItem[],
  date: string,
): string {
  const postsHtml = posts
    .map((p) => {
      const emoji = PLATFORM_EMOJI[p.platform] || "📱";
      const color = PLATFORM_COLOR[p.platform] || "#6b7280";
      const platformName =
        p.platform.charAt(0).toUpperCase() + p.platform.slice(1);
      const captionPreview =
        p.caption.length > 300 ? p.caption.slice(0, 300) + "…" : p.caption;

      return `
    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom:24px;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb;">
      <tr>
        <td style="background-color:${color};padding:14px 20px;">
          <span style="color:#fff;font-size:16px;font-weight:700;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">${emoji} ${platformName}</span>
        </td>
      </tr>
      ${p.image_url ? `<tr><td style="text-align:center;background:#f9fafb;padding:12px;"><img src="${p.image_url}" alt="Post" style="max-width:100%;max-height:360px;border-radius:8px;" /></td></tr>` : ""}
      <tr>
        <td style="background:#fff;padding:20px;">
          <p style="margin:0 0 4px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#059669;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">HOOK</p>
          <p style="margin:0 0 16px;font-size:15px;font-weight:700;color:#111827;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">${p.hook}</p>
          <p style="margin:0 0 4px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#9ca3af;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">CAPTION</p>
          <p style="margin:0 0 16px;font-size:13px;color:#374151;line-height:1.6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;white-space:pre-line;">${captionPreview}</p>
          <p style="margin:0 0 6px;font-size:12px;color:#6366f1;word-break:break-all;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">${p.hashtags}</p>
          ${p.best_time ? `<p style="margin:8px 0 0;font-size:12px;color:#6b7280;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">⏰ <strong>Best time:</strong> ${p.best_time}</p>` : ""}
          ${p.tip ? `<p style="margin:6px 0 0;font-size:12px;color:#059669;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">💡 ${p.tip}</p>` : ""}
        </td>
      </tr>
    </table>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background:#f1f5f9;">
  <tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="600" style="max-width:600px;width:100%;">
      <tr>
        <td style="background:linear-gradient(135deg,#059669,#047857);border-radius:16px;padding:32px 28px;text-align:center;margin-bottom:24px;">
          <p style="margin:0 0 8px;font-size:32px;">📱</p>
          <p style="margin:0 0 4px;font-size:22px;font-weight:800;color:#fff;">Your posts are ready!</p>
          <p style="margin:0;font-size:13px;color:rgba(255,255,255,0.8);">${date} · ${posts.length} posts generated</p>
        </td>
      </tr>
      <tr><td height="20"></td></tr>
      <tr><td>${postsHtml}</td></tr>
      <tr>
        <td align="center" style="padding:8px 0 24px;">
          <a href="https://menius.app/admin/social-generator" style="display:inline-block;padding:14px 40px;background:#059669;color:#fff;border-radius:12px;font-weight:700;font-size:14px;text-decoration:none;">
            View all posts
          </a>
        </td>
      </tr>
      <tr>
        <td align="center">
          <p style="margin:0;font-size:11px;color:#9ca3af;">
            Automated by <a href="https://menius.app" style="color:#059669;text-decoration:none;font-weight:600;">MENIUS AI</a>
          </p>
        </td>
      </tr>
    </table>
  </td></tr>
</table>
</body></html>`;
}

// ---------- Menu Optimizer Weekly Alert (MENIUS → Restaurant Owner) ----------

export interface MenuOptimizerAlertParams {
  to: string;
  restaurantName: string;
  insights: Array<{
    type: string;
    title: string;
    description: string;
    action: string;
  }>;
  dashboardUrl: string;
  locale: string;
}

export function buildMenuOptimizerAlertEmail(
  params: MenuOptimizerAlertParams,
): string {
  const { restaurantName, insights, dashboardUrl, locale } = params;
  const en = locale === "en";

  const header =
    meniusLogoHeader() +
    `
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
    <tr>
      <td style="padding:36px 32px 28px;text-align:center;border-bottom:1px solid #f0f0f0;">
        <p style="margin:0 0 12px;font-size:40px;line-height:1;">📊</p>
        <p style="margin:0 0 4px;font-size:20px;font-weight:800;color:#111827;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;letter-spacing:-0.02em;">
          ${en ? "Your menu has opportunities this week" : "Tu menú tiene oportunidades esta semana"}
        </p>
        <p style="margin:4px 0 0;font-size:13px;color:#7c3aed;font-weight:600;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
          ${esc(restaurantName)}
        </p>
      </td>
    </tr>
  </table>`;

  const insightsHtml = insights
    .map(
      (insight) => `
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom:12px;">
    <tr>
      <td style="background-color:#f9f7ff;border-radius:12px;padding:16px 20px;border-left:4px solid #7c3aed;">
        <p style="margin:0 0 4px;font-size:14px;font-weight:700;color:#111827;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
          ${esc(insight.title)}
        </p>
        <p style="margin:0 0 8px;font-size:13px;color:#6b7280;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;line-height:1.5;">
          ${esc(insight.description)}
        </p>
        <p style="margin:0;font-size:13px;color:#059669;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-weight:600;">
          → ${esc(insight.action)}
        </p>
      </td>
    </tr>
  </table>`,
    )
    .join("");

  const body = `
  <p style="margin:0 0 20px;font-size:15px;color:#374151;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;line-height:1.6;">
    ${
      en
        ? `Our AI analyzed <strong>${esc(restaurantName)}</strong>'s data from the last 30 days and found <strong>${insights.length} high-priority opportunit${insights.length === 1 ? "y" : "ies"}</strong> to grow your revenue:`
        : `Nuestra IA analizó los datos de <strong>${esc(restaurantName)}</strong> de los últimos 30 días y encontró <strong>${insights.length} oportunidad${insights.length === 1 ? "" : "es"} de alta prioridad</strong> para crecer tu revenue:`
    }
  </p>

  ${insightsHtml}

  ${ctaButton(dashboardUrl, en ? "View full analysis" : "Ver análisis completo", "#7c3aed")}`;

  const footer = en
    ? "This alert is sent weekly only when high-priority opportunities are detected. No spam — only insights that matter."
    : "Esta alerta se envía semanalmente solo cuando se detectan oportunidades de alta prioridad. Sin spam — solo insights que importan.";

  return shell("#7c3aed", header, body, footer);
}

// ---------- Counter desconectado (MENIUS → dueño) ----------

/**
 * La tablet del Counter dejó de dar señal con la tienda abierta
 * (cron counter-offline). Uno por corte.
 */
export function buildCounterOfflineEmail(params: {
  restaurantName: string;
  since: string; // hora local ya formateada
  ordersUrl: string;
  locale: string;
}): { subject: string; html: string } {
  const { restaurantName, since, ordersUrl, locale } = params;
  const en = locale === "en";
  const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const p = (html: string) =>
    `<p style="margin:0 0 16px;font-size:15px;color:#374151;font-family:${font};line-height:1.6;">${html}</p>`;
  const checks = en
    ? ["The tablet has Wi-Fi or internet", "The MENIUS Counter app is open", "The tablet is plugged in"]
    : ["La tablet tiene Wi-Fi o internet", "La app MENIUS Counter está abierta", "La tablet está enchufada"];

  const header =
    meniusLogoHeader() +
    `
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
    <tr>
      <td style="padding:32px 32px 24px;text-align:center;border-bottom:1px solid #f0f0f0;">
        <p style="margin:0 0 4px;font-size:20px;font-weight:800;color:#111827;font-family:${font};letter-spacing:-0.02em;">
          ${en ? "Your Counter tablet is offline" : "La tablet del Counter está desconectada"}
        </p>
        <p style="margin:4px 0 0;font-size:13px;color:#b91c1c;font-weight:600;font-family:${font};">
          ${esc(restaurantName)}
        </p>
      </td>
    </tr>
  </table>`;

  const body =
    p(
      en
        ? `The Counter at <strong>${esc(restaurantName)}</strong> stopped connecting at <strong>${esc(since)}</strong>.`
        : `El Counter de <strong>${esc(restaurantName)}</strong> dejó de conectarse a las <strong>${esc(since)}</strong>.`,
    ) +
    p(
      en
        ? "Orders are still coming in, but they won't ring at the restaurant. Orders that aren't accepted within 15 minutes are cancelled automatically."
        : "Los pedidos siguen entrando, pero en el local no suenan. Un pedido que no se acepta en 15 minutos se cancela solo.",
    ) +
    p(en ? "<strong>Check that:</strong>" : "<strong>Revisa que:</strong>") +
    `<ul style="margin:0 0 8px;padding-left:20px;font-size:15px;color:#374151;font-family:${font};line-height:1.7;">${checks
      .map((c) => `<li>${c}</li>`)
      .join("")}</ul>` +
    p(en ? "Meanwhile, you can accept orders from your phone:" : "Mientras tanto, puedes aceptar los pedidos desde el teléfono:") +
    ctaButton(ordersUrl, en ? "Open orders" : "Ver pedidos", "#b91c1c") +
    `<div style="height:28px;line-height:28px;font-size:0;">&nbsp;</div>`;

  const footer = en
    ? "We send this once per outage, only while your store is open."
    : "Te lo mandamos una vez por corte y solo con la tienda abierta.";

  return {
    subject: en ? `Your Counter tablet is offline · ${restaurantName}` : `La tablet del Counter está desconectada · ${restaurantName}`,
    html: shell("#b91c1c", header, body, footer),
  };
}

/**
 * Pausa automática (cron order-timeouts, 2026-12-12): un pedido se canceló
 * porque nadie lo aceptó en 15 min, y la tienda dejó de recibir pedidos hasta
 * que alguien la reanude en el Counter (como "Store paused" de Uber Eats).
 */
export function buildAutoPausedEmail(params: {
  restaurantName: string;
  orderNumber: string;
  at: string; // hora local ya formateada
  counterUrl: string;
  locale: string;
}): { subject: string; html: string } {
  const { restaurantName, orderNumber, at, counterUrl, locale } = params;
  const en = locale === "en";
  const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const p = (html: string) =>
    `<p style="margin:0 0 16px;font-size:15px;color:#374151;font-family:${font};line-height:1.6;">${html}</p>`;

  const header =
    meniusLogoHeader() +
    `
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
    <tr>
      <td style="padding:32px 32px 24px;text-align:center;border-bottom:1px solid #f0f0f0;">
        <p style="margin:0 0 4px;font-size:20px;font-weight:800;color:#111827;font-family:${font};letter-spacing:-0.02em;">
          ${en ? "We paused your orders" : "Pausamos tus pedidos"}
        </p>
        <p style="margin:4px 0 0;font-size:13px;color:#b45309;font-weight:600;font-family:${font};">
          ${esc(restaurantName)}
        </p>
      </td>
    </tr>
  </table>`;

  const body =
    p(
      en
        ? `Order <strong>#${esc(orderNumber)}</strong> wasn't accepted within 15 minutes, so it was cancelled at <strong>${esc(at)}</strong> and the customer was notified.`
        : `El pedido <strong>#${esc(orderNumber)}</strong> no se aceptó en 15 minutos: se canceló a las <strong>${esc(at)}</strong> y se le avisó al cliente.`,
    ) +
    p(
      en
        ? "So no other customer waits for nothing, your store stopped taking orders. It stays paused until someone taps <strong>Resume orders</strong> on the Counter (24 hours at most)."
        : "Para que otro cliente no espere en vano, tu tienda dejó de recibir pedidos. Sigue en pausa hasta que alguien toque <strong>Reanudar pedidos</strong> en el Counter (24 horas como máximo).",
    ) +
    ctaButton(counterUrl, en ? "Open the Counter" : "Abrir el Counter", "#b45309") +
    `<div style="height:28px;line-height:28px;font-size:0;">&nbsp;</div>`;

  const footer = en
    ? "We send this each time an unaccepted order pauses your store."
    : "Te lo mandamos cada vez que un pedido sin aceptar pausa tu tienda.";

  return {
    subject: en ? `Orders paused: an order wasn't accepted · ${restaurantName}` : `Pedidos en pausa: un pedido no se aceptó · ${restaurantName}`,
    html: shell("#b45309", header, body, footer),
  };
}
