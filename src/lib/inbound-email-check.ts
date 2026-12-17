/**
 * ¿Este correo entrante parece una estafa (phishing)?
 *
 * El correo de menius.app y scuart.com llega a Resend y el webhook lo reenvía
 * al Gmail de Pedro desde soporte@menius.app. Gmail ve un remitente propio y de
 * confianza, así que su filtro de spam ya no puede juzgar el original: las
 * estafas caen en la bandeja como cualquier otro correo. Este chequeo hace esa
 * parte antes de reenviar, con lo que dicen las cabeceras del original.
 *
 * Señales fuertes (una alcanza): dice venir de nuestro dominio y no lo prueba,
 * falla la verificación del remitente, se hace pasar por una marca desde otro
 * dominio, o trae un adjunto que se ejecuta/abre como página.
 * Señales medias (hacen falta dos): las respuestas irían a otro dominio, o el
 * dominio usa una terminación barata típica de campañas de estafa.
 */

const OWN_DOMAINS = ['menius.app', 'scuart.com'];

// Terminaciones que casi solo usan dominios desechables de spam/phishing.
const CHEAP_TLDS = new Set([
  'cfd', 'sbs', 'space', 'website', 'top', 'xyz', 'icu', 'click', 'buzz',
  'rest', 'monster', 'cyou', 'quest', 'bond', 'lat', 'cam',
]);

// Marcas que las estafas imitan en el nombre visible del remitente. La clave es
// lo que se busca en el nombre; el valor, lo que debe aparecer en el dominio real.
const BRANDS: Record<string, string> = {
  dhl: 'dhl', fedex: 'fedex', ups: 'ups', usps: 'usps', paypal: 'paypal',
  microsoft: 'microsoft', outlook: 'microsoft',
  apple: 'apple', icloud: 'apple', google: 'google', gmail: 'google',
  amazon: 'amazon', intuit: 'intuit', quickbooks: 'intuit', docusign: 'docusign',
  stripe: 'stripe', chase: 'chase', 'wells fargo': 'wellsfargo', zelle: 'zelle',
  netflix: 'netflix', instagram: 'instagram', facebook: 'facebook', meta: 'meta',
};

const DANGEROUS_ATTACHMENT = /\.(html?|shtml|svg|exe|scr|js|vbs|bat|cmd|msi|iso|img|lnk|hta|jar)$/i;

export type InboundEmail = {
  /** Cabecera From tal cual: "Nombre <dir@dominio>" o "dir@dominio". */
  from: string;
  /** Reply-To del original (vacío si no tiene). */
  replyTo: string[];
  /** Cabeceras del original; las claves pueden venir en cualquier mayúscula. */
  headers: Record<string, unknown>;
  attachmentNames: string[];
};

export type Suspicion = { suspicious: boolean; reasons: string[] };

export function addressOf(v: string): string {
  const m = v.match(/<([^>]+)>/);
  return (m ? m[1] : v).trim().toLowerCase();
}

function displayNameOf(v: string): string {
  const i = v.indexOf('<');
  return (i > 0 ? v.slice(0, i) : '').replace(/["']/g, '').trim().toLowerCase();
}

export function domainOf(address: string): string {
  const at = address.lastIndexOf('@');
  return at >= 0 ? address.slice(at + 1).toLowerCase() : '';
}

/** Dominio "registrable" aproximado: los dos últimos tramos (mail.x.com → x.com). */
function baseDomain(domain: string): string {
  return domain.split('.').slice(-2).join('.');
}

function header(headers: Record<string, unknown>, name: string): string {
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() !== name) continue;
    if (Array.isArray(v)) return v.map(String).join(' ');
    return typeof v === 'string' ? v : '';
  }
  return '';
}

/** spf/dkim/dmarc de "Authentication-Results" ('' si no figura). */
function authResult(authResults: string, kind: 'spf' | 'dkim' | 'dmarc'): string {
  const m = authResults.toLowerCase().match(new RegExp(`\\b${kind}=([a-z]+)`));
  return m ? m[1] : '';
}

export function checkInboundEmail(mail: InboundEmail): Suspicion {
  const strong: string[] = [];
  const medium: string[] = [];

  const fromAddress = addressOf(mail.from);
  const fromDomain = domainOf(fromAddress);
  const fromBase = baseDomain(fromDomain);
  const name = displayNameOf(mail.from);

  const auth = header(mail.headers, 'authentication-results');
  const dmarc = authResult(auth, 'dmarc');
  const spf = authResult(auth, 'spf');
  const dkim = authResult(auth, 'dkim');

  const isOwn = OWN_DOMAINS.some((d) => fromDomain === d || fromDomain.endsWith(`.${d}`));
  if (isOwn && dmarc !== 'pass') {
    strong.push(`Dice venir de ${fromAddress}, pero no salió de nuestro servidor: alguien se hace pasar por tu dominio.`);
  } else if (dmarc === 'fail' || (spf === 'fail' && dkim === 'fail')) {
    strong.push(`El remitente ${fromDomain} no pasó la verificación: el correo no es de quien dice ser.`);
  }

  for (const [brand, mustContain] of Object.entries(BRANDS)) {
    const inName = new RegExp(`\\b${brand}\\b`).test(name);
    if (inName && !fromDomain.includes(mustContain)) {
      strong.push(`Se presenta como "${brand.toUpperCase()}" pero lo manda ${fromDomain}, que no es de esa empresa.`);
      break;
    }
  }
  if (!isOwn && OWN_DOMAINS.some((d) => name.includes(d))) {
    strong.push(`El nombre del remitente menciona tu dominio, pero lo manda ${fromDomain}.`);
  }

  const risky = mail.attachmentNames.filter((n) => DANGEROUS_ATTACHMENT.test(n));
  if (risky.length > 0) {
    strong.push(`Trae un adjunto peligroso (${risky.join(', ')}). No lo abras.`);
  }

  const replyDomains = [...new Set(mail.replyTo.map((r) => domainOf(addressOf(r))).filter(Boolean))];
  const foreignReply = replyDomains.filter((d) => baseDomain(d) !== fromBase);
  if (fromDomain && foreignReply.length > 0) {
    medium.push(`Si respondes, la respuesta va a otra dirección (${foreignReply.join(', ')}), no a ${fromDomain}.`);
  }

  const tld = fromDomain.split('.').pop() ?? '';
  if (CHEAP_TLDS.has(tld)) {
    medium.push(`El dominio ${fromDomain} usa una terminación (.${tld}) muy común en estafas.`);
  }

  const suspicious = strong.length > 0 || medium.length >= 2;
  return { suspicious, reasons: suspicious ? [...strong, ...medium] : [] };
}

/**
 * Desactiva los links de un HTML sospechoso: el texto queda visible pero ya no
 * lleva a ningún lado (un toque sin querer en el celular no abre la trampa).
 */
export function disableLinks(html: string): string {
  return html.replace(
    /\bhref\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi,
    'href="#" title="Link desactivado por MENIUS: posible estafa"',
  );
}
