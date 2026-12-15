/**
 * Menu card photos start at opacity 0 (skeleton underneath) and fade in from
 * React's onLoad. On a phone the bytes usually arrive well before the card is
 * hydrated, and React only replays the load event after hydration — so photos
 * that were already downloaded sat behind skeletons for 1–1.5 s and then all
 * appeared at once (measured: Pixel 7 at 6x CPU, Buccaneer, 4.2 s loaded →
 * 5.7 s shown).
 *
 * This inline script runs before the cards are parsed and shows every
 * <img data-early-reveal> the moment it loads; the card's own opacity
 * transition does the fade. React keeps working as before after hydration
 * (it never sets an inline opacity, so it doesn't undo this).
 */
export const EARLY_REVEAL_ATTR = 'data-early-reveal';

const SCRIPT = `(function(){try{document.addEventListener('load',function(e){var t=e.target;if(t&&t.tagName==='IMG'&&t.hasAttribute('${EARLY_REVEAL_ATTR}')&&t.naturalWidth)t.style.opacity='1'},true)}catch(e){}})();`;

// PRUEBA TEMPORAL (2026-12-15, parpadeo de fotos al deslizar en iPhone; el
// emulador no lo reproduce). Sin ?prueba= no hace nada. Quitar al terminar.
//   ?prueba=fotos  → las fotos se decodifican antes de pintarse (decoding=sync)
//   ?prueba=barra  → la barra fija de categorías sin will-change:transform
const PROBE = `(function(){try{var q=new URLSearchParams(location.search).get('prueba');if(q==='fotos'){var f=function(r){if(r.tagName==='IMG')r.decoding='sync';var l=r.querySelectorAll?r.querySelectorAll('img'):[];for(var i=0;i<l.length;i++)l[i].decoding='sync'};new MutationObserver(function(ms){for(var a=0;a<ms.length;a++){var n=ms[a].addedNodes;for(var b=0;b<n.length;b++)if(n[b].nodeType===1)f(n[b])}}).observe(document.documentElement,{childList:true,subtree:true});f(document)}else if(q==='barra'){var s=document.createElement('style');s.textContent='.sticky.z-40{will-change:auto!important}';document.head.appendChild(s)}}catch(e){}})();`;

export function EarlyImageReveal() {
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT + PROBE }} />;
}
