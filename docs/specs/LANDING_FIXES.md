# SPEC — Arreglos de la landing (menius.app)

Estado: **APROBADO por Pedro (2026-12-01), implementado** · falta OK visual antes del push
Página: la landing en vivo (`/`, commit c0450952). No es la v10.
Scope cerrado: solo lo que figura acá.

## 1. Decisiones de Pedro (Bloque 0)

| # | Tema | Decisión |
|---|---|---|
| 1 | Precio Pro | Se queda en **$149/mes · $1,490/año** |
| 2 | Setup | Se queda en **$299 / $499 / $899** según el tamaño del menú; **gratis con el plan anual** |
| 3 | Tabla contra apps | **Se suaviza**: "Your own ordering channel, alongside the apps" |
| 4 | Sitio web | **Pasa a Pricing como add-on.** Es un sitio como el de Buccaneer. **$1,900 pago único**, incluidos en §6 (confirmado por Pedro 2026-12-01) |
| 5 | Español | **Ruta `/es` indexable**, con `hreflang`, `lang` y metadata propia |

## 2. Archivos de la landing

| Archivo | Rol |
|---|---|
| `src/app/page.tsx` | Ruta `/`, metadata y JSON-LD |
| `src/app/es/page.tsx` | **NUEVO**: ruta `/es` |
| `src/lib/pricing.ts` | **NUEVO**: fuente única de números para la landing |
| `src/lib/plans.ts` | Precio de Pro y límites del plan Free (solo lectura) |
| `src/lib/landing-v2-copy.ts` | Copy EN + ES y `calcKeep()` |
| `src/lib/landing-testimonials.ts` | **NUEVO**: array de testimonios, vacío |
| `src/components/landing-v2/*` | Secciones: `V2Header` (hero), `V2Story`, `V2Business`, `V2Calculator`, `V2Closing`, `V2LocaleSwitch`, `V2MobileMenu`, `landing-v2.css` |
| `src/components/landing-v2/V2SocialProof.tsx` | **NUEVO** |
| `src/app/layout.tsx` | Script inline que corrige `<html lang>` |
| `src/proxy.ts` | Redirección de `/` a `/es` según la cookie |
| `src/app/sitemap.ts` | Agrega `/es` con alternates |
| `src/__tests__/landing-v2-copy.test.ts` | Tests de copy y números |

## 3. Qué es real en el diagnóstico original

El prompt original salió del texto extraído del HTML. Resultado de la revisión:

- **Hero y nota de la calculadora duplicados**: las dos versiones están en el DOM. El CSS esconde una según el ancho, así que en pantalla y en el lector de pantalla hay una sola. Google y los scrapers leen las dos. → **Se arregla igual**: un solo texto en el DOM.
- **Tabla**: en desktop ya es semántica (`<th scope="row">`). **En celular hay un bug real de accesibilidad**: el `<th>` de fila se oculta con `display:none` y la etiqueta visible es una fila `aria-hidden`. Resultado: el lector de pantalla no anuncia ningún encabezado de fila. → **Se arregla.**
- **Slider "$1,000$30,000"**: en pantalla ya está separado (flex). → Arreglo mínimo para el texto extraído.
- **Breakeven ~$880**: ya sale de `PRO_MONTHLY` y cambia con el chip (15% → ~$1,250 · 20% → $880 · 25% → $680 · 30% → $560). → **El texto va a nombrar el % elegido**, no un "20%" fijo.
- **`meta next-size-adjust`**: lo genera `next/font`. → **No se toca.**
- **Español**: el ES ya está completo, va por cookie. Lo que falta es una URL propia (`/es`) para que Google lo vea. → Bloque C.

## 4. Requisitos

### Bloque 0 — `src/lib/pricing.ts`
- Exporta: `PRO_MONTHLY`, `PRO_ANNUAL` (re-exportados desde `plans.ts`, **sin duplicar el número**), `SETUP_TIERS`, `WEBSITE_ADDON`, `STRIPE_CARD_FEE` (`{ pct: 2.9, fixedCents: 30 }`), `CALC_CARD_APPROX_PCT` (3), `APP_COMMISSION_RANGE` ([15, 30]), `CHOWNOW_PRICING` y `FREE_PLAN_MAX_DISHES` (desde `plans.ts`).
- Todo el copy de la landing arma sus números con estas constantes y helpers: `usd()` y `cardFeeLabel()` → "2.9% + 30¢".
- **Grep de aceptación** (sobre `src/app/page.tsx`, `src/app/es/`, `src/lib/landing-v2-copy.ts` y `src/components/landing-v2/`): no aparece ningún literal `149`, `1,490`, `1490`, `299`, `499`, `899`, `1,200`, `880`, `2.9%`, `30¢`, `249` ni `449` fuera de `pricing.ts`.
- **Fuera de este grep** (no son la landing): términos, changelog, emails, prompts de IA, `/setup-profesional` y `/start`.

### Bloque A — Bugs y consistencia
- **A1.** El hero tiene un solo `lead`. Se borra `leadPhone`, y se revisa que no rompa la composición en 375.
- **A2.** La nota de la calculadora se renderiza una sola vez. Su posición (columna izquierda en desktop, debajo del resultado en celular) se resuelve con CSS grid, no duplicando el nodo.
- **A3.** Tabla: se quitan las filas `.grp`. En celular, el `<th scope="row">` se muestra como etiqueta encima de la fila: `display:block` o `colspan` visual con CSS. Así hay un solo encabezado de fila, visible y anunciado. Se revisa la regla `nth-child(3/4)` que oculta filas en celular, porque cambia el índice.
- **A4.** Los extremos del slider llevan un separador. En pantalla queda igual.
- **A5.** Línea de tarjeta en la calculadora: "Card processing (approx. 2.9% + 30¢ per order)" / "Tarjeta (aprox. 2.9% + 30¢ por pedido)". El cálculo sigue usando ~3%.
- **A6.** Nota del breakeven: "Below about {breakeven} a month in app sales **at a {pct}% app commission**…". `{pct}` es el chip activo.
- **A7.** Un solo rango en todo el sitio público de la landing: **"15–30%"**. Hero: "Delivery apps take 15–30% of every order." El valor sale de `APP_COMMISSION_RANGE`.
- **A8.** `next-size-adjust`: sin cambios (queda documentado acá).

### Bloque A' — Tabla suavizada (decisión 3)
- Título: **"Your own ordering channel, alongside the apps."** / "Tu propio canal de pedidos, junto a las apps."
- Celdas menos confrontativas, solo con hechos verificables:
  - "Your customers": `Yours` / **`The app keeps the customer relationship`** / `Yours`
  - "Your brand": `Your page, your domain` / **`Listed in the app's marketplace`** / `Branded site and app`
- Se mantienen las filas de precio, tarjeta y contrato (son hechos con fuente).
- El veredicto "Keep the apps for discovery. Move your regulars to direct." se queda: ya es el tono suave.

### Bloque B — Credibilidad
- **B1.** Etiqueta discreta **"Example" / "Ejemplo"** (chip chico, mismo estilo de texto secundario) en: el cue del hero (#021 The Grill House), el lead de la historia (Maria, #021), la sección del sitio (thegrillhouse.com) y el cierre (#022 Sofia). Cada imagen con datos de demo lleva "Example" en su `alt`.
- **B2.** `<V2SocialProof />` lee `LANDING_TESTIMONIALS` de `src/lib/landing-testimonials.ts`: `{ quote, name, role, restaurant, logoSrc?, href? }[]`, de 1 a 3 elementos. **Con el array vacío devuelve `null`** (sin sección, sin título, sin espacio). Va entre Pricing y FAQ. Sin testimonios inventados: el array se commitea vacío.
- **B3.** Fuentes de la tabla: cada competidor con link (`rel="noopener"`, `target="_blank"`) y fecha. "Sources: Uber Eats merchant pricing · DoorDash merchant pricing · ChowNow pricing — checked Nov 2026." Las URLs se verifican antes de commitear. El texto va a 14px, separado de la tabla, y legible en celular.

### Bloque C — Español en `/es`
- **C1.** `src/app/es/page.tsx` renderiza `LandingV2` con `locale='es'`. `/` renderiza siempre `en`. Ninguna de las dos lee cookies, así que pasan a estáticas (mejora de TTFB).
- **C2.** Metadata por idioma con un helper compartido. `alternates`: `canonical` propio, `languages: { en: '/', es: '/es', 'x-default': '/' }`. OG `locale` es `en_US` / `es_US` (público hispano en EE. UU.).
- **C3.** `<html lang>`: el layout raíz no puede leer la ruta sin volverse dinámico (rompería el ISR del menú) y su script sigue igual. Cada página de la landing trae su propio script inline que pone `en` o `es` (así nunca toca el menú de un dominio propio, donde `/` es la tienda). Además, el `div.lv2` ya lleva `lang={locale}`.
- **C4.** Toggle EN · ES: es un link real a `/` o `/es` y además guarda la cookie `menius_locale`, para que `/faq`, `/blog`, etc. sigan el idioma.
- **C5.** `proxy.ts`: un GET a `/` exacto con cookie `es` → **307 a `/es`**, **solo en el dominio principal** (en un dominio propio `/` es el menú del restaurante), con `Cache-Control: private, no-store`. Los bots sin cookie ni `Accept-Language: es` reciben inglés y no se redirigen. `/es` nunca se redirige. Como el Service Worker puede responder `/` sin pasar por el servidor, la página en inglés repite el chequeo de la cookie en un script inline.
- **C6.** `sitemap.ts`: entrada `/es` y alternates `en`/`es` en las dos.
- **C7.** Revisión del ES: español latino neutro con tú, para dueños en EE. UU. "delivery" y "pickup" quedan en inglés donde suenan más naturales. Todos los números salen de `pricing.ts`, en USD.
- **Fuera de scope**: `/faq`, `/blog` y las demás páginas siguen con la cookie.

### Bloque D — Pricing completo
- **D1.** Tarjeta "Add-on: your own website" en Pricing, debajo del plan, con precio, qué incluye y la condición de hosting (§6). La sección "Own website" de la historia toma el precio de `WEBSITE_ADDON` y enlaza a esa tarjeta.
- **D2.** Test (`landing-v2-copy.test.ts`): Pricing, FAQ, calculadora, tabla, sticky y metadata en EN y ES contienen los números de `pricing.ts`, y ningún bloque contiene un precio que no esté en `pricing.ts`.

## 5. No se toca
- Diseño, animaciones y layout, salvo A1–A4, B1–B3 y D1.
- La v10 (D1/D2/D3).
- Bug aparte, anotado: el chat IA dice "Professional setup starting at $149" (`src/app/api/ai/chat/route.ts:620`) y el real es desde $299.

## 6. Add-on sitio web — CONFIRMADO por Pedro (2026-12-01)
Lo que se publica:
- **Precio: $1,900 pago único.**
- **Incluye:**
  - sitio de una página con diseño propio del restaurante (no plantilla), en su dominio;
  - fotos del restaurante: las suyas o una sesión en el local si está en NYC;
  - menú por secciones con botón "Order" a su página MENIUS;
  - horario, mapa y teléfonos;
  - 2 rondas de cambios.
- Cada sitio es un **proyecto propio**, separado de MENIUS (repo y proyecto de Vercel propios, como conny.nyc), en el dominio del restaurante. Decisión de Pedro, 2026-12-01.
- **Hosting incluido mientras sea cliente de MENIUS.** Si se va, el sitio es suyo: se le entrega o se pasa a su hosting. El botón "Order" deja de funcionar, porque apunta a MENIUS.
- No viene gratis con el plan anual.

## 7. Verificación
- Antes de tocar nada: Lighthouse mobile (Performance + Accessibility) sobre build de producción local, en `/` EN.
- Por cada bloque: `npm run build` + lint + `npm test` (landing).
- Capturas en 8 tamaños (320 → 2560), EN y ES, con revisor independiente → **OK visual de Pedro antes del push.**
- Al final: Lighthouse mobile de nuevo (`/` y `/es`) y tabla antes/después.
- Prueba en iPhone real: el toggle EN/ES y el redirect de `/` a `/es` (la que hace Pedro).
- Deploy: push a main solo con OK. Pedro promueve en Vercel.
