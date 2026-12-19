/**
 * Deep links (?category= / ?item=) from the restaurant's site, Instagram, etc.
 *
 * The menu page is ISR, so its HTML is the same for every visitor and always
 * renders the default view (cover + "Today"). MenuShell only reads the param
 * after hydration and then moves to the section — so the visitor used to see
 * the default view, then the page jumping to the category and the pill bar
 * sliding over (three screen changes in under a second).
 *
 * This inline script runs while the HTML is parsed, before the first paint:
 * if the URL carries a deep link it hides the menu until MenuShell has landed
 * on the section (MenuShell removes the attribute). The timeout is the safety
 * net: the menu is never left hidden if the script below it fails or the
 * section does not exist.
 *
 * ?item= además muestra desde el primer cuadro una ficha provisional (misma
 * forma y medidas que la real) que sube sobre el fondo oscurecido; MenuShell
 * abre la ficha real debajo, ya en su lugar, y quita la provisional cuando la
 * foto está. Antes se veían cuatro pantallas antes de la ficha: tarjetas
 * vacías, página en blanco, el menú en la categoría y recién ahí la ficha
 * subiendo (Pedro 2026-12-19: "se ve todo el proceso").
 *
 * Reading the param here instead of on the server keeps the page cacheable.
 */
export const DEEP_LINK_ATTR = 'data-menu-deeplink';
/** Mientras está, se ve la ficha provisional de un enlace ?item=. */
export const DEEP_LINK_ITEM_ATTR = 'data-menu-deeplink-item';
/** Se pone en window si el cliente cerró la ficha provisional: no se abre la real. */
export const DEEP_LINK_CLOSED_FLAG = '__menuDeepLinkClosed';

// Red de seguridad: con ?item= la ficha provisional se quita sola a los 6 s
// (el teléfono puede tardar más en tener la ficha real que el menú).
const SCRIPT = `(function(){try{var q=location.search;if(!/[?&](category|item)=/.test(q))return;var d=document.documentElement,it=/[?&]item=/.test(q),off=function(){d.removeAttribute('${DEEP_LINK_ATTR}');d.removeAttribute('${DEEP_LINK_ITEM_ATTR}')};d.setAttribute('${DEEP_LINK_ATTR}','');if(it){d.setAttribute('${DEEP_LINK_ITEM_ATTR}','');document.addEventListener('click',function(e){var t=e.target;if(d.hasAttribute('${DEEP_LINK_ITEM_ATTR}')&&t&&t.closest&&t.closest('.menu-dl-close')){window.${DEEP_LINK_CLOSED_FLAG}=1;off()}},true)}setTimeout(off,it?6000:3000)}catch(e){}})();`;

const CSS =
  `html[${DEEP_LINK_ATTR}] #main-content{visibility:hidden}` +
  `.menu-dl-skel{display:none}` +
  `html[${DEEP_LINK_ATTR}] .menu-dl-skel{display:block;height:0;overflow:visible;visibility:visible}` +
  // Con ?item= no van las tarjetas vacías: solo la ficha provisional.
  `.menu-dl-sheet{display:none}` +
  `html[${DEEP_LINK_ITEM_ATTR}] .menu-dl-sheet{display:block}` +
  `html[${DEEP_LINK_ITEM_ATTR}] .menu-dl-skel{display:none}` +
  // Solo transform/opacity: el compositor la anima suave aunque la página
  // esté cargando JS. Misma subida que la ficha real (0,3 s, sin rebote).
  `.menu-dl-bg{animation:menu-dl-fade .3s ease-out both}` +
  `.menu-dl-rise{animation:menu-dl-rise .3s cubic-bezier(.25,1,.5,1) both}` +
  `.menu-dl-pop{animation:menu-dl-pop .25s ease-out both}` +
  `@keyframes menu-dl-fade{from{opacity:0}}` +
  `@keyframes menu-dl-rise{from{transform:translateY(100%)}}` +
  `@keyframes menu-dl-pop{from{opacity:0;transform:scale(.97)}}` +
  `@media (prefers-reduced-motion:reduce){.menu-dl-bg,.menu-dl-rise,.menu-dl-pop{animation:none}}`;

function CloseIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-900">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

/** Renglones grises del nombre, precio y descripción (medidas de la ficha real). */
function TextLines() {
  return (
    <>
      <div className="h-[22px] w-3/5 rounded-md bg-gray-100 mt-[3px]" />
      <div className="h-[18px] w-20 rounded-md bg-gray-100 mt-[12px]" />
      <div className="mt-[18px] space-y-[10px]">
        <div className="h-3.5 w-full rounded-sm bg-gray-100" />
        <div className="h-3.5 w-11/12 rounded-sm bg-gray-100" />
        <div className="h-3.5 w-2/3 rounded-sm bg-gray-100" />
      </div>
    </>
  );
}

function FooterBar() {
  return (
    <div className="border-t border-gray-100 shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="px-5 py-4 flex items-center gap-3">
        <div className="w-32 h-11 rounded-xl bg-gray-100 shrink-0" />
        <div className="flex-1 h-[52px] rounded-2xl bg-gray-100" />
      </div>
    </div>
  );
}

export function DeepLinkGuard() {
  return (
    <>
      {/* While hidden, MenuShell's zero-height .menu-dl-skel shows placeholder
          cards (visibility:visible overrides the hidden parent), so the wait
          reads as loading instead of an empty page. */}
      <style>{CSS}</style>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
      {/* Ficha provisional de ?item= (encima de la real, z-50, que se abre
          debajo). touch-none: el dedo no mueve el menú escondido detrás. */}
      <div aria-hidden="true" className="menu-dl-sheet fixed inset-0 z-[60] touch-none">
        <div className="menu-dl-bg menu-dl-close absolute inset-0 bg-black/40" />
        {/* Teléfono y tablet: hoja desde abajo, 92dvh, foto cuadrada ≤ 50dvh. */}
        <div className="menu-dl-rise lg:hidden fixed inset-x-0 bottom-0 h-[92dvh] bg-white rounded-t-[18px] shadow-2xl overflow-hidden flex flex-col">
          <div className="relative w-full aspect-square max-h-[50dvh] skeleton rounded-none! shrink-0">
            <div className="absolute inset-x-0 top-0 z-10 flex justify-center pt-2">
              <div className="w-10 h-1 rounded-full bg-white/85 shadow-xs" />
            </div>
            <div className="menu-dl-close absolute right-3 top-3 z-10 w-11 h-11 rounded-full bg-white/95 shadow-md flex items-center justify-center">
              <CloseIcon />
            </div>
          </div>
          <div className="flex-1 min-h-0 px-5 pt-4">
            <TextLines />
          </div>
          <FooterBar />
        </div>
        {/* Escritorio: ventana de dos columnas, como la real con foto. */}
        <div className="menu-dl-pop hidden lg:flex fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(920px,calc(100vw-64px))] h-[min(720px,calc(100dvh-56px))] bg-white rounded-[20px] shadow-[0_24px_80px_rgba(0,0,0,0.22)] overflow-hidden">
          <div className="w-[380px] shrink-0 border-r border-gray-100">
            <div className="w-full aspect-4/3 skeleton rounded-none!" />
            <div className="px-5 pt-5">
              <TextLines />
            </div>
          </div>
          <div className="flex-1 min-w-0 flex flex-col">
            <div className="flex-1 min-h-0 px-5 pt-[79px] space-y-3">
              <div className="h-3 w-40 rounded-sm bg-gray-100" />
              <div className="h-5 w-36 rounded-md bg-gray-100 mt-8!" />
              <div className="grid grid-cols-2 gap-2">
                <div className="h-12 rounded-xl bg-gray-100" />
                <div className="h-12 rounded-xl bg-gray-100" />
                <div className="h-12 rounded-xl bg-gray-100" />
              </div>
            </div>
            <FooterBar />
          </div>
          <div className="menu-dl-close absolute right-3 top-1.5 w-11 h-11 rounded-full bg-gray-100 flex items-center justify-center">
            <CloseIcon />
          </div>
        </div>
      </div>
    </>
  );
}
