'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowLeft, Clock, ShieldCheck } from 'lucide-react';
import { useDashboardLocale } from '@/hooks/use-dashboard-locale';
import { SUPPORT_CONTACT, supportEmail, supportWhatsAppUrl } from '@/lib/support-contact';

// Datos de Stripe verificados en su documentación oficial el 2026-12-10:
// tarifa US 2.9% + 30¢ (stripe.com/pricing), Radar pago desde $0.05 por cobro revisado o $10/mes,
// primer depósito 7–14 días (docs.stripe.com/payouts), descriptor 5–22 caracteres
// (docs.stripe.com/get-started/account/statement-descriptors), reglas CVC/código postal (docs.stripe.com/radar/rules).
// Los nombres de botones de Stripe van en inglés en las dos versiones: así aparecen en sus pantallas.

const B = ({ children }: { children: ReactNode }) => <strong className="font-semibold text-gray-900">{children}</strong>;

interface Row { a: ReactNode; b: ReactNode; c?: ReactNode }

interface Guide {
  back: string;
  title: string;
  intro: string;
  before: { h: string; time: string; p1: ReactNode; p2: ReactNode; have: string; items: ReactNode[]; device: ReactNode };
  steps: { h: string; note: string; items: ReactNode[]; expired: ReactNode };
  offers: { h: string; p: ReactNode; cols: [string, string, string]; rows: Row[]; undo: ReactNode };
  after: {
    h: string; p: ReactNode; cols: [string, string, string]; rows: Row[];
    settingsIntro: ReactNode; settings: ReactNode[]; payouts: ReactNode; disputes: ReactNode; refunds: ReactNode;
  };
  trouble: { h: string; cols: [string, string]; rows: Row[]; privacy: string };
  other: string;
  contact: (wa: string | null, mail: string) => ReactNode;
}

const ES: Guide = {
  back: 'Volver a Configuración',
  title: 'Cómo conectar Stripe',
  intro: 'Con Stripe conectado, tus clientes pagan con tarjeta, Apple Pay o Google Pay al hacer el pedido, y el dinero entra a tu propia cuenta de Stripe.',
  before: {
    h: 'Antes de empezar',
    time: 'Unos 15 minutos, una sola vez',
    p1: <>MENIUS no toca ese dinero: no cobra comisión por pedido y no participa en reembolsos ni disputas.</>,
    p2: <>Stripe cobra su tarifa por cada pago y la descuenta del cobro. En Estados Unidos es <B>2.9% + 30¢</B> por pago con tarjeta nacional; en otros países, la que Stripe te muestre.</>,
    have: 'Ten a mano:',
    items: [
      'Tu celular, para los códigos de verificación.',
      'Una app de autenticación (Google Authenticator, Microsoft Authenticator o 1Password).',
      'El número fiscal del negocio (EIN en Estados Unidos). Si eres persona física sin EIN, tu SSN.',
      'Nombre legal, dirección y teléfono del negocio.',
      'Fecha de nacimiento, dirección y SSN del representante (el dueño o quien firma).',
      'Número de ruta (routing) y de cuenta del banco donde quieres recibir el dinero.',
    ],
    device: <>Hazlo desde una computadora o tu celular, no desde la tablet del local: la tablet no puede cambiar nada de pagos.</>,
  },
  steps: {
    h: 'Paso a paso',
    note: 'Las pantallas de Stripe están en inglés; los botones van con el nombre que tienen allá.',
    items: [
      <>En MENIUS, entra a <B>Configuración → Métodos de pago</B> y busca el recuadro <B>Stripe Connect</B>.</>,
      <>Toca <B>Conectar Stripe</B>. MENIUS te lleva a Stripe.</>,
      <><B>Tu usuario.</B> Stripe crea tu usuario con el correo de tu cuenta de MENIUS. Elige una contraseña nueva.</>,
      <><B>Verificación en dos pasos.</B> Escanea el código QR con tu app de autenticación y escribe el código de 6 dígitos. Guarda los códigos de respaldo que te muestre: sin ellos, si pierdes el celular, recuperar la cuenta tarda días.</>,
      <><B>Tipo de negocio.</B> Elige cómo está registrado: LLC, corporación o persona física (sole proprietor). Debe coincidir con tus papeles fiscales.</>,
      <><B>Datos del negocio.</B> Nombre legal, EIN, dirección, teléfono y sitio web. Como sitio web puedes poner el link de tu menú en MENIUS.</>,
      <><B>Representante.</B> Datos de la persona dueña o que firma: nombre, fecha de nacimiento, dirección y SSN.</>,
      <><B>Cuenta para depósitos (payouts).</B> Busca tu banco o escribe el routing y el número de cuenta. Ahí te llega el dinero de las ventas.</>,
      <><B>Ofertas de Stripe.</B> Stripe puede ofrecerte Radar, Climate y Stripe Tax. La sección siguiente dice qué contestar.</>,
      <><B>Revisión.</B> Stripe muestra un resumen. Revisa que el nombre del negocio y la cuenta del banco estén bien y envíalo (<B>Submit</B> o <B>Agree and submit</B>).</>,
      <>Stripe te devuelve a MENIUS. Recarga <B>Configuración</B> y mira el recuadro de Stripe Connect.</>,
    ],
    expired: <>Si te demoras mucho en una pantalla, Stripe vence el enlace y te regresa a MENIUS. No se pierde nada: toca <B>Continuar en Stripe</B> y sigues donde quedaste.</>,
  },
  offers: {
    h: 'Radar, Climate y Stripe Tax',
    p: <>A Climate y a Stripe Tax hay que decirles que no. En Radar alcanza con el plan que ya viene incluido.</>,
    cols: ['Oferta', 'Qué contestar', 'Por qué'],
    rows: [
      {
        a: 'Radar (protección contra fraude)',
        b: <>El plan incluido (<B>Standard</B>), sin costo extra.</>,
        c: 'Ya revisa cada pago con las reglas de Stripe. Los planes pagos (Lite, Plus, Pro) cobran desde $0.05 por pago revisado o desde $10 al mes.',
      },
      {
        a: 'Climate',
        b: <>No aceptar (<B>No thanks</B> o el botón para saltar).</>,
        c: 'Si aceptas, Stripe aparta un porcentaje de tus ventas para proyectos de carbono. Sale de tu dinero.',
      },
      {
        a: 'Stripe Tax',
        b: <>No aceptar (<B>Not right now</B> o el botón para saltar).</>,
        c: 'MENIUS ya calcula el impuesto de cada pedido con la tasa que pusiste en Configuración. Con Stripe Tax activo, el impuesto se calcularía dos veces y Stripe te cobraría por hacerlo.',
      },
    ],
    undo: <>Si aceptaste alguna por error, se apaga desde tu panel de Stripe: escribe <B>Climate</B> o <B>Tax</B> en el buscador de arriba.</>,
  },
  after: {
    h: 'Después del alta',
    p: <>Cuando el recuadro dice <B>Conectado — Listo para recibir pagos</B>, MENIUS enciende <B>Pago en línea</B> por ti (si tu plan lo incluye) y te avisa por correo. Desde ese momento tus clientes pueden pagar con tarjeta, Apple Pay y Google Pay.</>,
    cols: ['Lo que dice MENIUS', 'Qué significa', 'Qué hacer'],
    rows: [
      { a: 'Conectado — Listo para recibir pagos', b: 'Stripe aprobó la cuenta.', c: 'Revisar que Pago en línea esté activo en Métodos de pago.' },
      { a: 'Stripe está revisando tus datos', b: 'Stripe está verificando lo que enviaste.', c: 'Nada. Suele tardar entre unos minutos y un par de días hábiles.' },
      { a: 'A Stripe le faltan datos tuyos', b: 'Quedó alguna pantalla sin completar.', c: <>Tocar <B>Continuar en Stripe</B> y terminar.</> },
      { a: 'Stripe necesita más datos antes del…', b: 'La cuenta cobra, pero Stripe pide algo más con fecha límite.', c: 'Enviarlo antes de esa fecha; si no, Stripe pausa los cobros con tarjeta.' },
      { a: 'Stripe no aprobó esta cuenta', b: 'Stripe rechazó el alta.', c: 'Escribirnos desde ese mismo recuadro.' },
    ],
    settingsIntro: <>Antes del primer cobro, haz dos ajustes en tu panel de Stripe (botón <B>Abrir mi panel de Stripe</B> en el mismo recuadro):</>,
    settings: [
      <><B>Nombre en el estado de cuenta.</B> En <B>Settings → Business details</B> (o escribe “statement descriptor” en el buscador), revisa el <i>statement descriptor</i>: es lo que tu cliente ve en el resumen de su tarjeta. Pon el nombre que la gente conoce, por ejemplo BUCCANEER DINER: de 5 a 22 caracteres, letras sin acentos, sin &lt; &gt; \ &apos; &quot; *. “No reconozco este cargo” es la causa más común de disputas.</>,
      <><B>Reglas de fraude.</B> En <B>Radar → Rules</B>, activa las reglas incluidas que bloquean el pago cuando falla la verificación del código de seguridad (CVC) y cuando falla la del código postal.</>,
    ],
    payouts: <>El dinero de cada venta aparece en tu panel de Stripe al momento. Después de tu primer cobro real, Stripe programa el primer depósito al banco para dentro de 7 a 14 días, según tu tipo de negocio, país y riesgo. De ahí en adelante deposita según el calendario que elijas en la sección de depósitos (<B>Payouts</B>) de tu panel.</>,
    disputes: <>Reembolsos y disputas se manejan en tu cuenta de Stripe. Si un cliente abre una disputa, Stripe te avisa por correo y la contestas desde tu panel con el detalle del pedido.</>,
    refunds: <><B>Si reembolsas, Stripe no te devuelve su tarifa.</B> En un pedido de $20 la tarifa es de unos $0.88 y no vuelve, aunque devuelvas todo. El reembolso sale de tu saldo de Stripe: si no alcanza, Stripe lo deja pendiente hasta que entren ventas nuevas, y si tu saldo queda en negativo puede cobrar la diferencia de tu cuenta de banco.</>,
  },
  trouble: {
    h: 'Si algo falla',
    cols: ['Problema', 'Qué hacer'],
    rows: [
      { a: 'Stripe me devolvió a MENIUS sin terminar', b: <>Tocar <B>Continuar en Stripe</B> en Configuración. Sigues donde quedaste.</> },
      { a: 'Stripe no acepta mi teléfono para la verificación', b: 'Usar la app de autenticación en lugar del SMS.' },
      { a: 'No encuentro mi banco en la lista', b: 'Elegir la opción de escribir el routing y el número de cuenta a mano.' },
      { a: 'El recuadro no cambia después de terminar', b: 'Recargar Configuración. Si sigue igual después de unos minutos, Stripe lo está revisando.' },
      { a: 'Perdí el acceso a mi cuenta de Stripe', b: 'Usar los códigos de respaldo del paso 4. Sin ellos, el soporte de Stripe te pide verificar tu identidad.' },
    ],
    privacy: 'MENIUS no ve tu SSN, el número completo de tu cuenta de banco ni tu contraseña de Stripe, y no puede cambiar tu cuenta de banco: eso queda entre tú y Stripe.',
  },
  other: '¿Otra cosa?',
  contact: (wa, mail) => (
    <>
      {wa ? <>Escríbenos por <a href={wa} target="_blank" rel="noopener noreferrer" className="font-medium text-violet-700 underline">WhatsApp</a> o a </> : 'Escríbenos a '}
      <a href={`mailto:${mail}`} className="font-medium text-violet-700 underline">{mail}</a>
      {SUPPORT_CONTACT.phoneDisplay ? ` o llama al ${SUPPORT_CONTACT.phoneDisplay}.` : '.'}
    </>
  ),
};

const EN: Guide = {
  back: 'Back to Settings',
  title: 'How to connect Stripe',
  intro: 'With Stripe connected, your customers pay by card, Apple Pay or Google Pay when they order, and the money goes into your own Stripe account.',
  before: {
    h: 'Before you start',
    time: 'About 15 minutes, one time only',
    p1: <>MENIUS never touches that money: no commission per order, and no part in refunds or disputes.</>,
    p2: <>Stripe charges its fee on each payment and takes it out of the charge. In the US it is <B>2.9% + 30¢</B> per domestic card payment; in other countries, whatever Stripe shows you.</>,
    have: 'Have these at hand:',
    items: [
      'Your phone, for verification codes.',
      'An authenticator app (Google Authenticator, Microsoft Authenticator or 1Password).',
      "The business tax ID (EIN in the US). If you're a sole proprietor without an EIN, your SSN.",
      'Legal name, address and phone number of the business.',
      'Date of birth, address and SSN of the representative (the owner or whoever signs).',
      'Routing and account number of the bank where you want to get paid.',
    ],
    device: <>Do it from a computer or your phone, not from the restaurant tablet: the tablet can't change anything about payments.</>,
  },
  steps: {
    h: 'Step by step',
    note: 'Button names below are written exactly as Stripe shows them.',
    items: [
      <>In MENIUS, go to <B>Settings → Payment methods</B> and find the <B>Stripe Connect</B> box.</>,
      <>Tap <B>Connect Stripe</B>. MENIUS takes you to Stripe.</>,
      <><B>Your login.</B> Stripe creates your user with the email of your MENIUS account. Choose a new password.</>,
      <><B>Two-step verification.</B> Scan the QR code with your authenticator app and type the 6-digit code. Save the backup codes it shows you: without them, getting back into the account after losing your phone takes days.</>,
      <><B>Business type.</B> Choose how the business is registered: LLC, corporation or sole proprietor. It must match your tax papers.</>,
      <><B>Business details.</B> Legal name, EIN, address, phone and website. For the website you can use the link to your MENIUS menu.</>,
      <><B>Representative.</B> Details of the owner or whoever signs: name, date of birth, address and SSN.</>,
      <><B>Payout account.</B> Search for your bank or type the routing and account number. That's where your sales money arrives.</>,
      <><B>Stripe offers.</B> Stripe may offer you Radar, Climate and Stripe Tax. The next section says what to answer.</>,
      <><B>Review.</B> Stripe shows a summary. Check that the business name and bank account are right and submit it (<B>Submit</B> or <B>Agree and submit</B>).</>,
      <>Stripe sends you back to MENIUS. Reload <B>Settings</B> and look at the Stripe Connect box.</>,
    ],
    expired: <>If you spend too long on a screen, the Stripe link expires and you land back in MENIUS. Nothing is lost: tap <B>Continue on Stripe</B> and pick up where you left off.</>,
  },
  offers: {
    h: 'Radar, Climate and Stripe Tax',
    p: <>Say no to Climate and Stripe Tax. For Radar, the plan that comes included is enough.</>,
    cols: ['Offer', 'What to answer', 'Why'],
    rows: [
      {
        a: 'Radar (fraud protection)',
        b: <>The included plan (<B>Standard</B>), at no extra cost.</>,
        c: 'It already screens every payment with Stripe’s rules. The paid plans (Lite, Plus, Pro) cost from $0.05 per screened payment or from $10 a month.',
      },
      {
        a: 'Climate',
        b: <>Decline (<B>No thanks</B> or the skip button).</>,
        c: 'If you accept, Stripe sets aside a percentage of your sales for carbon removal projects. It comes out of your money.',
      },
      {
        a: 'Stripe Tax',
        b: <>Decline (<B>Not right now</B> or the skip button).</>,
        c: 'MENIUS already calculates the tax on every order with the rate you set in Settings. With Stripe Tax on, tax would be calculated twice and Stripe would charge you for it.',
      },
    ],
    undo: <>If you accepted one by mistake, turn it off in your Stripe dashboard: type <B>Climate</B> or <B>Tax</B> in the search bar at the top.</>,
  },
  after: {
    h: 'After you sign up',
    p: <>When the box says <B>Connected — Ready to receive payments</B>, MENIUS turns on <B>Online payment</B> for you (if your plan includes it) and lets you know by email. From then on your customers can pay by card, Apple Pay and Google Pay.</>,
    cols: ['What MENIUS says', 'What it means', 'What to do'],
    rows: [
      { a: 'Connected — Ready to receive payments', b: 'Stripe approved the account.', c: 'Check that Online payment is on in Payment methods.' },
      { a: 'Stripe is reviewing your information', b: 'Stripe is checking what you sent.', c: 'Nothing. It usually takes from a few minutes to a couple of business days.' },
      { a: 'Stripe needs more information from you', b: 'A screen was left unfinished.', c: <>Tap <B>Continue on Stripe</B> and finish.</> },
      { a: 'Stripe needs more information by…', b: 'The account can charge, but Stripe is asking for something with a deadline.', c: 'Send it before that date; otherwise Stripe pauses your card payments.' },
      { a: "Stripe didn't approve this account", b: 'Stripe rejected the sign-up.', c: 'Contact us from that same box.' },
    ],
    settingsIntro: <>Before your first charge, make two changes in your Stripe dashboard (the <B>Open my Stripe dashboard</B> button in the same box):</>,
    settings: [
      <><B>Name on the card statement.</B> In <B>Settings → Business details</B> (or type “statement descriptor” in the search bar), check the <i>statement descriptor</i>: it’s what your customer sees on their card statement. Use the name people know, for example BUCCANEER DINER: 5 to 22 characters, plain letters, none of &lt; &gt; \ &apos; &quot; *. “I don’t recognize this charge” is the most common cause of disputes.</>,
      <><B>Fraud rules.</B> In <B>Radar → Rules</B>, turn on the built-in rules that block a payment when the security code (CVC) check fails and when the postal code check fails.</>,
    ],
    payouts: <>Each sale shows up in your Stripe dashboard right away. After your first live charge, Stripe schedules your first bank payout to arrive within 7 to 14 days, depending on your industry, country and risk. After that it pays out on the schedule you choose in the <B>Payouts</B> settings of your dashboard.</>,
    disputes: <>Refunds and disputes are handled in your Stripe account. If a customer opens a dispute, Stripe emails you and you answer it from your dashboard with the order details.</>,
    refunds: <><B>If you refund, Stripe keeps its fee.</B> On a $20 order the fee is about $0.88, and it doesn’t come back even on a full refund. The refund comes out of your Stripe balance: if there isn’t enough, Stripe holds it until new sales come in, and if your balance goes negative it can debit the difference from your bank account.</>,
  },
  trouble: {
    h: 'If something goes wrong',
    cols: ['Problem', 'What to do'],
    rows: [
      { a: 'Stripe sent me back to MENIUS before I finished', b: <>Tap <B>Continue on Stripe</B> in Settings. You pick up where you left off.</> },
      { a: "Stripe won't accept my phone for verification", b: 'Use the authenticator app instead of SMS.' },
      { a: "I can't find my bank in the list", b: 'Choose the option to type the routing and account number by hand.' },
      { a: "The box doesn't change after I finish", b: "Reload Settings. If it's the same after a few minutes, Stripe is reviewing it." },
      { a: 'I lost access to my Stripe account', b: 'Use the backup codes from step 4. Without them, Stripe support will ask you to verify your identity.' },
    ],
    privacy: "MENIUS doesn't see your SSN, your full bank account number or your Stripe password, and can't change your bank account: that stays between you and Stripe.",
  },
  other: 'Anything else?',
  contact: (wa, mail) => (
    <>
      {wa ? <>Message us on <a href={wa} target="_blank" rel="noopener noreferrer" className="font-medium text-violet-700 underline">WhatsApp</a> or write to </> : 'Write to us at '}
      <a href={`mailto:${mail}`} className="font-medium text-violet-700 underline">{mail}</a>
      {SUPPORT_CONTACT.phoneDisplay ? ` or call ${SUPPORT_CONTACT.phoneDisplay}.` : '.'}
    </>
  ),
};

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="bg-white rounded-2xl border border-gray-200 p-5 scroll-mt-20">
      <h2 className="font-semibold text-base text-gray-900 mb-3">{title}</h2>
      <div className="space-y-3 text-sm text-gray-700 leading-relaxed">{children}</div>
    </section>
  );
}

/** Tabla en computadora; en celular cada fila es una tarjeta con sus etiquetas. */
function RowTable({ cols, rows }: { cols: string[]; rows: Row[] }) {
  const three = cols.length === 3;
  return (
    <div className="rounded-xl border border-gray-200 overflow-hidden">
      <div className={`hidden sm:grid ${three ? 'grid-cols-[1fr_1fr_1.4fr]' : 'grid-cols-[1fr_1.4fr]'} bg-gray-50 border-b border-gray-200 text-xs font-semibold text-gray-600`}>
        {cols.map((c) => <div key={c} className="px-3 py-2">{c}</div>)}
      </div>
      <dl className="divide-y divide-gray-200">
        {rows.map((r, i) => (
          <div key={i} className={`grid ${three ? 'sm:grid-cols-[1fr_1fr_1.4fr]' : 'sm:grid-cols-[1fr_1.4fr]'} gap-1 sm:gap-0 px-3 py-3 sm:p-0`}>
            <dt className="font-medium text-gray-900 sm:px-3 sm:py-2.5">{r.a}</dt>
            <dd className="sm:px-3 sm:py-2.5">
              <span className="sm:hidden text-xs font-semibold text-gray-500 block">{cols[1]}</span>
              {r.b}
            </dd>
            {three && (
              <dd className="sm:px-3 sm:py-2.5 text-gray-600">
                <span className="sm:hidden text-xs font-semibold text-gray-500 block mt-1">{cols[2]}</span>
                {r.c}
              </dd>
            )}
          </div>
        ))}
      </dl>
    </div>
  );
}

export default function StripeGuideContent() {
  const { locale } = useDashboardLocale();
  const en = locale === 'en';
  const g = en ? EN : ES;
  const wa = supportWhatsAppUrl(en ? 'Hi, I have a question about connecting Stripe. ' : 'Hola, tengo una duda sobre cómo conectar Stripe. ');
  const mail = supportEmail(en ? 'en' : 'es');

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <Link href="/app/settings#pagos" className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 transition-colors">
          <ArrowLeft className="w-4 h-4" /> {g.back}
        </Link>
        <h1 className="dash-heading mt-3">{g.title}</h1>
        <p className="text-sm text-gray-600 mt-1">{g.intro}</p>
      </div>

      <Section id="antes" title={g.before.h}>
        <p className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-700 bg-violet-50 border border-violet-200 rounded-full px-2.5 py-1">
          <Clock className="w-3.5 h-3.5" /> {g.before.time}
        </p>
        <p>{g.before.p1}</p>
        <p>{g.before.p2}</p>
        <p className="font-medium text-gray-900">{g.before.have}</p>
        <ul className="list-disc pl-5 space-y-1">
          {g.before.items.map((it, i) => <li key={i}>{it}</li>)}
        </ul>
        <p className="text-gray-600">{g.before.device}</p>
      </Section>

      <Section id="pasos" title={g.steps.h}>
        <p className="text-gray-600">{g.steps.note}</p>
        <ol className="space-y-3">
          {g.steps.items.map((it, i) => (
            <li key={i} className="flex gap-3">
              <span className="shrink-0 w-6 h-6 rounded-full bg-violet-600 text-white text-xs font-semibold flex items-center justify-center mt-0.5">{i + 1}</span>
              <span>{it}</span>
            </li>
          ))}
        </ol>
        <p className="rounded-xl bg-gray-50 border border-gray-200 px-3 py-2.5 text-gray-600">{g.steps.expired}</p>
      </Section>

      <Section id="ofertas" title={g.offers.h}>
        <p>{g.offers.p}</p>
        <RowTable cols={g.offers.cols} rows={g.offers.rows} />
        <p className="text-gray-600">{g.offers.undo}</p>
      </Section>

      <Section id="despues" title={g.after.h}>
        <p>{g.after.p}</p>
        <RowTable cols={g.after.cols} rows={g.after.rows} />
        <p className="font-medium text-gray-900 pt-1">{g.after.settingsIntro}</p>
        <ol className="list-decimal pl-5 space-y-2">
          {g.after.settings.map((it, i) => <li key={i}>{it}</li>)}
        </ol>
        <p>{g.after.payouts}</p>
        <p>{g.after.disputes}</p>
        <p>{g.after.refunds}</p>
      </Section>

      <Section id="problemas" title={g.trouble.h}>
        <RowTable cols={g.trouble.cols} rows={g.trouble.rows} />
        <p className="flex items-start gap-2 text-gray-600">
          <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" />
          <span>{g.trouble.privacy}</span>
        </p>
        <p><span className="font-medium text-gray-900">{g.other}</span> {g.contact(wa, mail)}</p>
      </Section>
    </div>
  );
}
