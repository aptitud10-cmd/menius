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
// emulador no lo reproduce). Sin ?diag= ni ?prueba= no hace nada. Quitar al terminar.
//   ?diag=1          → panel que mide en el teléfono: fotos que entran sin cargar,
//                      fotos recreadas/recargadas, cuadros trabados, scroll por código
//   ?prueba=carga    → todas las fotos cargan de entrada (sin carga diferida)
//   ?prueba=tarjeta  → tarjetas sin esquinas redondeadas ni sombra
//   ?prueba=color    → fondo del área que desliza en magenta: si los destellos
//                      salen magenta, son trozos de pantalla sin pintar a tiempo
//   ?prueba=capas    → cada foto en su propia capa (no se repinta al deslizar)
// (fotos y barra ya se probaron el 2026-12-15: no cambiaron nada; el panel
// ?diag=1 en el iPhone dio 54 de 70 fotos sin cargar al entrar, espera ≤31 ms)
const PROBE = String.raw`(function(){try{var Q=new URLSearchParams(location.search),pr=Q.get('prueba'),dg=Q.get('diag')==='1';var CSS={tarjeta:'#main-content article{border-radius:0!important;box-shadow:none!important;overflow:visible!important}',color:'#main-content{background:#ff00ff!important}',capas:'#main-content img{transform:translateZ(0)}'};if(pr!=='carga'&&!CSS[pr]&&!dg)return;if(CSS[pr]){var st=document.createElement('style');st.textContent=CSS[pr];(document.head||document.documentElement).appendChild(st)}var S={n:0,late:0,wait:0,add:0,del:0,jank:0,worst:0,writes:0,resize:0,reload:0},on=false,lastScroll=0,seen=new WeakSet(),loaded=new WeakSet(),io=null;if(dg&&'IntersectionObserver'in window){io=new IntersectionObserver(function(es){for(var i=0;i<es.length;i++){var e=es[i],im=e.target;if(!e.isIntersecting||im.__dgIn||!on)continue;im.__dgIn=performance.now();S.n++;if(!(im.complete&&im.naturalWidth)){S.late++;im.__dgLate=1}}})}function track(im){if(pr==='carga')im.loading='eager';if(!dg||seen.has(im))return;seen.add(im);im.addEventListener('load',function(){if(loaded.has(im))S.reload++;loaded.add(im);if(im.__dgLate){im.__dgLate=0;var w=Math.round(performance.now()-im.__dgIn);if(w>S.wait)S.wait=w}});if(io)io.observe(im)}function each(r,f){if(r.tagName==='IMG')f(r);var l=r.querySelectorAll?r.querySelectorAll('img'):[];for(var i=0;i<l.length;i++)f(l[i])}new MutationObserver(function(ms){for(var a=0;a<ms.length;a++){var m=ms[a];for(var b=0;b<m.addedNodes.length;b++){var n=m.addedNodes[b];if(n.nodeType!==1)continue;each(n,function(im){track(im);if(on)S.add++})}if(on)for(var c=0;c<m.removedNodes.length;c++){var d=m.removedNodes[c];if(d.nodeType===1)each(d,function(){S.del++})}}}).observe(document.documentElement,{childList:true,subtree:true});each(document,track);if(!dg)return;document.addEventListener('scroll',function(){lastScroll=performance.now()},true);var EP=Element.prototype,cnt=function(){if(on)S.writes++};['scrollTo','scrollBy','scrollIntoView'].forEach(function(k){var o=EP[k];if(o)EP[k]=function(){cnt();return o.apply(this,arguments)}});var d=Object.getOwnPropertyDescriptor(EP,'scrollTop');if(d&&d.set)Object.defineProperty(EP,'scrollTop',{configurable:true,get:d.get,set:function(v){cnt();d.set.call(this,v)}});var prev=0;function loop(t){if(prev&&on&&t-lastScroll<250){var g=t-prev;if(g>50){S.jank++;if(g>S.worst)S.worst=Math.round(g)}}prev=t;requestAnimationFrame(loop)}requestAnimationFrame(loop);var lastH=0;function start(){var p=document.createElement('div');p.setAttribute('style','position:fixed;left:8px;right:8px;bottom:calc(96px + env(safe-area-inset-bottom));z-index:2147483647;background:rgba(0,0,0,.9);color:#fff;font:11px/1.5 ui-monospace,Menlo,monospace;padding:8px 10px;border-radius:10px;pointer-events:none;white-space:pre-wrap');document.body.appendChild(p);var ua=navigator.userAgent,ios=(ua.match(/OS (\d+)_(\d+)/)||[]),br=/CriOS/.test(ua)?'Chrome':/FxiOS/.test(ua)?'Firefox':'Safari';setTimeout(function(){on=true},1500);setInterval(function(){var mc=document.getElementById('main-content');if(mc){var h=mc.scrollHeight;if(lastH&&h!==lastH&&performance.now()-lastScroll<300)S.resize++;lastH=h}p.textContent='DIAG '+br+' iOS '+(ios[1]?ios[1]+'.'+ios[2]:'?')+' · dpr '+devicePixelRatio+' · '+innerWidth+'x'+innerHeight+(pr?' · '+pr:'')+'\nfotos vistas '+S.n+' · sin cargar '+S.late+' · espera '+S.wait+' ms\ncreadas '+S.add+' · quitadas '+S.del+' · recargadas '+S.reload+'\ntrabados '+S.jank+' · peor '+S.worst+' ms\nscroll por código '+S.writes+' · cambios de alto '+S.resize},400)}if(document.body)start();else document.addEventListener('DOMContentLoaded',start)}catch(e){}})();`;

export function EarlyImageReveal() {
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT + PROBE }} />;
}
