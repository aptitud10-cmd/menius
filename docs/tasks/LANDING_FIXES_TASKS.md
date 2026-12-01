# TASKS — Arreglos de la landing

Spec: `docs/specs/LANDING_FIXES.md` · Estado: **espera OK de Pedro**

Reglas:
- un commit por bloque, con rutas explícitas (hay otras sesiones trabajando en el mismo working tree);
- `npm run build` + lint + tests antes de cada commit;
- push solo con el OK visual de Pedro.

## T0 — Línea base
- [ ] T0.1 Build de producción local. Lighthouse mobile en `/` (EN): anotar Performance y Accessibility.
- [ ] T0.2 Capturas "antes" en 375 / 768 / 1280, EN y ES (cookie).

## Bloque 0 — `pricing.ts` (va en el commit de A)
- [ ] 0.1 Crear `src/lib/pricing.ts`, que re-exporta `PRO_MONTHLY`/`PRO_ANNUAL` desde `plans.ts` y define `SETUP_TIERS`, `WEBSITE_ADDON`, `STRIPE_CARD_FEE`, `CALC_CARD_APPROX_PCT`, `APP_COMMISSION_RANGE`, `CHOWNOW_PRICING` y `FREE_PLAN_MAX_DISHES` (desde `plans.ts`), más los helpers `usd()` y `cardFeeLabel()`.
- [ ] 0.2 `landing-v2-copy.ts` y los componentes leen solo de `pricing.ts`. Borrar las constantes viejas y reemplazar los literales `2.9% + 30¢`, `$249–$449`, `15–30%` y `15 dishes`.
- [ ] 0.3 Grep de aceptación (spec §4, Bloque 0) en verde.

## Bloque A — Bugs y consistencia → commit `fix(landing): copy único, tabla accesible y números desde pricing.ts`
- [ ] A1 Hero: un solo `lead` (EN/ES). Borrar `leadPhone` del tipo y del componente, y revisar el corte de líneas en 375.
- [ ] A2 Calculadora: un solo `<p class="calc-note">`, ubicado con CSS grid según el ancho.
- [ ] A3 Tabla: quitar las filas `.grp`. En celular, el `th[scope=row]` pasa a ser una etiqueta visible. Reajustar la regla `nth-child` que oculta filas en celular.
- [ ] A4 Slider: separador entre los extremos.
- [ ] A5 Línea de tarjeta: "approx. 2.9% + 30¢ per order" (EN/ES).
- [ ] A6 Nota del breakeven con `{pct}` del chip activo (EN/ES).
- [ ] A7 "Up to 30%" → "15–30%" en el hero (EN/ES), desde `APP_COMMISSION_RANGE`.
- [ ] A' Tabla suavizada: título nuevo y celdas "Your customers" / "Your brand" (EN/ES).
- [ ] A.test Actualizar `landing-v2-copy.test.ts`: breakeven por %, sin `leadPhone`, números desde `pricing.ts`.
- [ ] A.qa Build + lint + tests.

## Bloque B — Credibilidad → commit `feat(landing): ejemplos marcados, slot de testimonios y fuentes con link`
- [ ] B1 Chip "Example" / "Ejemplo" en el hero cue, el lead de la historia, el sitio y el cierre, y "Example" en los `alt` de las imágenes de demo.
- [ ] B2 `src/lib/landing-testimonials.ts` (array vacío y tipado) + `V2SocialProof.tsx` (devuelve `null` si está vacío), montado entre Pricing y FAQ. Test: vacío → `null`.
- [ ] B3 Fuentes con link y fecha. Verificar que las 3 URLs respondan (con pocas requests).
- [ ] B.qa Build + lint + tests.

## Bloque C — Español en `/es` → commit `feat(landing): /es indexable con hreflang`
- [ ] C1 Helper `buildLandingMetadata(locale)` + `src/app/es/page.tsx`. `/` fijo en `en`, sin `cookies()`. Confirmar en el build que las dos salen estáticas (○).
- [ ] C2 `alternates.languages` (en, es, x-default) y OG locale por idioma.
- [ ] C3 Script inline del layout: `lang` por ruta (`/es` → es, `/` → en, el resto según la cookie).
- [ ] C4 `V2LocaleSwitch` (footer y menú móvil): link real + cookie.
- [ ] C5 `proxy.ts`: `/` con cookie `es` → 307 a `/es`. Probar con curl: sin cookie → 200 EN; con `es` → 307; `/es` → 200.
- [ ] C6 `sitemap.ts`: `/es` + alternates.
- [ ] C7 Revisión del copy ES completo (incluye los textos nuevos de A y B).
- [ ] C.qa Build + lint + tests. Ver el HTML de `/es`: `hreflang` presente y el contenido en ES sin JS.

## Bloque D — Pricing completo → commit `feat(landing): add-on de sitio web en Pricing`
- [ ] D0 **Bloqueado hasta que Pedro confirme el precio y los incluidos (spec §6).**
- [ ] D1 Tarjeta del add-on en Pricing (EN/ES). La sección del sitio en la historia enlaza a `#pricing`.
- [ ] D2 Test de consistencia entre Pricing, FAQ, calculadora, tabla, sticky y metadata.
- [ ] D.qa Build + lint + tests.

## Cierre
- [ ] Q1 Capturas en 8 tamaños (320 → 2560), EN + ES, más revisor independiente; corregir lo que encuentre.
- [ ] Q2 Lighthouse mobile después (`/` y `/es`): tabla antes/después.
- [ ] Q3 Mostrar a Pedro: capturas + resumen por sección + archivos tocados → **OK visual**.
- [ ] Q4 Push a main. Pedro promueve y prueba en el iPhone el toggle y el redirect.
