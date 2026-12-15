import { supportEmail, supportWhatsAppLink } from "@/lib/support-contact";
import { prettyPhone, telHref } from "@/lib/phone-format";

// Texto de la declaración de accesibilidad de MENIUS. Lo usan /accessibility
// (sitio de MENIUS, oscuro, vía V2LegalDoc) y /[slug]/legal/accessibility
// (dentro de la tienda, claro). Se devuelve como elemento (un <div> con los
// h2/p/ul como hijos directos) porque V2LegalDoc lo reparte en secciones.

export const ACCESSIBILITY_UPDATED = { es: "25 de noviembre de 2026", en: "November 25, 2026" };

/** En la tienda: el último recurso es llamar a ESE restaurante, con su número. */
interface StoreContact {
  name: string;
  phone: string | null;
}

function Contact({ en }: { en: boolean }) {
  const lang = en ? "en" : "es";
  const email = supportEmail(lang);
  const wa = supportWhatsAppLink(lang);
  return (
    <ul>
      <li>
        <strong>Email:</strong>{" "}
        <a href={`mailto:${email}`}>{email}</a>
      </li>
      {wa && (
        <li>
          <strong>WhatsApp:</strong>{" "}
          <a href={wa}>{en ? "Send us a message" : "Escríbenos aquí"}</a>
        </li>
      )}
    </ul>
  );
}

function CallFallbackEs({ store }: { store?: StoreContact }) {
  if (store?.phone) {
    return (
      <p>
        Si no puedes completar tu pedido en esta página, llama a {store.name}:{" "}
        <a href={telHref(store.phone)}>{prettyPhone(store.phone)}</a>.
      </p>
    );
  }
  return (
    <p>
      Si no puedes completar un pedido en la página de un restaurante, llama directamente al restaurante: su teléfono
      aparece en su menú. Si no lo encuentras, te ayudamos a contactarlo.
    </p>
  );
}

function CallFallbackEn({ store }: { store?: StoreContact }) {
  if (store?.phone) {
    return (
      <p>
        If you can&apos;t finish your order on this page, call {store.name}:{" "}
        <a href={telHref(store.phone)}>{prettyPhone(store.phone)}</a>.
      </p>
    );
  }
  return (
    <p>
      If you can&apos;t finish an order on a restaurant&apos;s page, call the restaurant directly: its phone number is on
      its menu. If you can&apos;t find it, we&apos;ll help you reach them.
    </p>
  );
}

function ContentEs(className: string, store?: StoreContact) {
  return (
    <div className={className}>
      <h2>Nuestro compromiso</h2>
      <p>
        Queremos que cualquier persona, incluidas las personas con discapacidad, pueda usar MENIUS: este sitio, los
        menús y las páginas de pedidos de los restaurantes, y el panel de los restaurantes. Trabajamos para cumplir
        las Pautas de Accesibilidad para el Contenido Web (WCAG) 2.1, nivel AA.
      </p>

      <h2>Qué hacemos</h2>
      <ul>
        <li>Diseñamos las páginas para que se puedan usar con teclado y con lectores de pantalla como VoiceOver y TalkBack.</li>
        <li>Cuidamos el contraste del texto, el tamaño de los botones en el celular y que los formularios tengan etiquetas claras.</li>
        <li>Antes de publicar cambios importantes revisamos las páginas con herramientas automáticas de accesibilidad y a mano.</li>
        <li>Cuando alguien nos reporta una barrera, la tratamos como un error a corregir.</li>
      </ul>

      <h2>Limitaciones conocidas</h2>
      <ul>
        <li>
          Las fotos, los nombres y las descripciones de los platos los cargan los restaurantes. Algunas fotos pueden no
          tener una descripción completa.
        </li>
        <li>Los mapas de terceros (Google Maps) pueden no ser totalmente accesibles. La dirección siempre aparece también como texto.</li>
      </ul>

      <h2>¿Encontraste una barrera?</h2>
      <p>
        Escríbenos por correo o por WhatsApp y cuéntanos en qué página estabas y qué no pudiste hacer. Respondemos en un máximo de 5
        días hábiles.
      </p>
      <Contact en={false} />
      <CallFallbackEs store={store} />

      <h2>Revisión</h2>
      <p>Revisamos esta declaración al menos una vez al año.</p>
    </div>
  );
}

function ContentEn(className: string, store?: StoreContact) {
  return (
    <div className={className}>
      <h2>Our commitment</h2>
      <p>
        We want everyone, including people with disabilities, to be able to use MENIUS: this website, restaurants&apos;
        menus and ordering pages, and the restaurant dashboard. We work to meet the Web Content Accessibility
        Guidelines (WCAG) 2.1, level AA.
      </p>

      <h2>What we do</h2>
      <ul>
        <li>We design pages to work with a keyboard and with screen readers such as VoiceOver and TalkBack.</li>
        <li>We check text contrast, button sizes on phones, and clear labels on forms.</li>
        <li>Before we publish major changes, we review pages with automated accessibility tools and by hand.</li>
        <li>When someone reports a barrier, we treat it as a bug to fix.</li>
      </ul>

      <h2>Known limitations</h2>
      <ul>
        <li>Dish photos, names and descriptions are added by each restaurant. Some photos may not have a full description.</li>
        <li>Third-party maps (Google Maps) may not be fully accessible. The address is always shown as text too.</li>
      </ul>

      <h2>Found a barrier?</h2>
      <p>
        Email us or message us on WhatsApp and tell us which page you were on and what you couldn&apos;t do. We reply within 5
        business days.
      </p>
      <Contact en />
      <CallFallbackEn store={store} />

      <h2>Review</h2>
      <p>We review this statement at least once a year.</p>
    </div>
  );
}

/** El texto como elemento. `store` solo desde la tienda (pone el teléfono del restaurante). */
export function accessibilityElement(locale: "es" | "en", className: string, store?: StoreContact) {
  return locale === "en" ? ContentEn(className, store) : ContentEs(className, store);
}
